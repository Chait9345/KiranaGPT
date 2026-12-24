import type { SupabaseClient } from "@supabase/supabase-js";

import { isId } from "@/lib/read-bill";
import { checkCount, type Check, type Settled } from "@/lib/reconcile";

export type FixKind = "replaced" | "credit" | "closed";
export type SavedFix = { id: string; at: string; kind: FixKind; quantity: number; amount: number | null; undone: boolean };

export type SavedLine = {
  id: string;
  /** Null when the product was removed from the shop since then. */
  itemId: string | null;
  name: string;
  unit: string;
  text: string;
  paid: number;
  free: number;
  counted: number;
  damaged: number;
  amount: number | null;
  cost: number | null;
  fixes: SavedFix[];
  check: Check;
};

export type Delivery = {
  id: string;
  savedAt: string;
  supplier: string;
  billNo: string;
  billDate: string | null;
  total: number | null;
  cancelled: boolean;
  lines: SavedLine[];
};

type Data = Record<string, unknown>;
const number = (value: unknown) => (Number.isFinite(Number(value ?? 0)) ? Number(value ?? 0) : 0);
const orNull = (value: unknown) => (value == null ? null : number(value));
const rows = (value: unknown): Data[] => (Array.isArray(value) ? (value as Data[]) : []);

const lineFields = "id,place,inventory_id,item_name,unit_type,bill_text,paid,free,counted,damaged,amount,cost,delivery_fixes(id,created_at,kind,quantity,amount,undoes)";
const deliveryFields = `id,created_at,supplier_name,bill_no,bill_date,bill_total,delivery_cancellations(delivery_id),delivery_lines!inner(${lineFields})`;

function toLine(row: Data): SavedLine {
  const undone = new Set(rows(row.delivery_fixes).map((fix) => fix.undoes).filter(Boolean));
  const fixes = rows(row.delivery_fixes).filter((fix) => !fix.undoes).map((fix) => ({
    id: String(fix.id), at: String(fix.created_at), kind: fix.kind as FixKind, quantity: number(fix.quantity), amount: orNull(fix.amount), undone: undone.has(fix.id),
  })).sort((a, b) => a.at.localeCompare(b.at));
  const add = (kind: FixKind, of: "quantity" | "amount") => fixes.reduce((sum, fix) => (fix.kind === kind && !fix.undone ? sum + (fix[of] ?? 0) : sum), 0);
  const settled: Settled = { replaced: add("replaced", "quantity"), credited: add("credit", "quantity"), creditAmount: add("credit", "amount"), closed: add("closed", "quantity") };
  const count = { paid: number(row.paid), free: number(row.free), counted: number(row.counted), damaged: number(row.damaged), cost: orNull(row.cost) };
  return {
    id: String(row.id), itemId: row.inventory_id ? String(row.inventory_id) : null,
    name: String(row.item_name ?? ""), unit: String(row.unit_type ?? ""), text: String(row.bill_text ?? ""),
    ...count, amount: orNull(row.amount), fixes, check: checkCount(count, settled),
  };
}

function toDelivery(row: Data): Delivery {
  return {
    id: String(row.id), savedAt: String(row.created_at ?? ""), supplier: String(row.supplier_name ?? ""),
    billNo: String(row.bill_no ?? ""), billDate: row.bill_date ? String(row.bill_date) : null, total: orNull(row.bill_total),
    cancelled: [row.delivery_cancellations].flat().some(Boolean),
    lines: rows(row.delivery_lines).sort((a, b) => number(a.place) - number(b.place)).map(toLine),
  };
}

/** Packs the supplier still has to make good. */
export const openLines = (delivery: Delivery) => (delivery.cancelled ? [] : delivery.lines.filter((line) => line.check.open > 0));

/** `null` means the read failed, which is not the same as "none". */
export async function readDeliveries(db: SupabaseClient, owner: string, { from = 0, size = 30, onlyOpen = false } = {}): Promise<Delivery[] | null> {
  let query = db.from("deliveries").select(deliveryFields).eq("owner_id", owner);
  // Only lines that had something missing or damaged. The settled ones are dropped below.
  if (onlyOpen) query = query.gt("delivery_lines.owed", 0);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id").range(from, from + size - 1);
  if (error) {
    console.error("Deliveries not read", error.code);
    return null;
  }
  const found = (data as unknown as Data[]).map(toDelivery);
  return onlyOpen ? found.filter((delivery) => openLines(delivery).length > 0) : found;
}

/** `null` when this shop has no such delivery. Throws when the read fails. */
export async function readDelivery(db: SupabaseClient, owner: string, id: string): Promise<Delivery | null> {
  if (!isId(id)) return null;
  const { data, error } = await db.from("deliveries").select(deliveryFields).eq("owner_id", owner).eq("id", id).maybeSingle();
  if (error) {
    console.error("Delivery not read", error.code);
    throw new Error("Delivery not read");
  }
  return data ? toDelivery(data as unknown as Data) : null;
}

/** What one good pack cost the last time it came, for each product that has ever been received with an amount. */
export async function readCosts(db: SupabaseClient, owner: string, { before, items }: { before?: string; items?: string[] } = {}): Promise<Map<string, number> | null> {
  let query = db.from("delivery_lines").select(`${lineFields},deliveries!inner(created_at,delivery_cancellations(delivery_id))`)
    .eq("owner_id", owner).not("cost", "is", null).not("inventory_id", "is", null);
  if (before) query = query.lt("created_at", before);
  if (items) query = query.in("inventory_id", items);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id").limit(1000);
  if (error) {
    console.error("Costs not read", error.code);
    return null;
  }
  const costs = new Map<string, number>();
  for (const row of data as unknown as Data[]) {
    const { delivery_cancellations: cancelled } = [row.deliveries].flat()[0] as Data;
    const line = toLine(row);
    if ([cancelled].flat().some(Boolean) || !line.check.unitCost || costs.has(line.itemId!)) continue;
    costs.set(line.itemId!, line.check.unitCost);
  }
  return costs;
}
