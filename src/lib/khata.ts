import type { SupabaseClient } from "@supabase/supabase-js";

import { sumRupees } from "@/lib/money";

/** One line in a customer's khata. A plus amount is udhaar taken, a minus is money or a bill given back. */
export type KhataEntry = {
  id: string;
  at: string;
  kind: "bill" | "cancelled" | "payment" | "undone";
  amount: number;
  billId?: string;
  billNo?: number | null;
  method?: "cash" | "upi";
  /** A payment that has not been taken back yet. */
  canUndo?: boolean;
};

export type Khata = {
  entries: KhataEntry[];
  /** What was owed before the first entry shown. */
  before: number;
  /** Older entries exist but are not listed. */
  more: boolean;
};

const LIMIT = 200;
const number = (value: unknown) => (Number.isFinite(Number(value ?? 0)) ? Number(value ?? 0) : 0);

/** Newest first. `null` means the read failed. */
export async function readKhata(db: SupabaseClient, owner: string, customerId: string, balance: number): Promise<Khata | null> {
  const [bills, payments] = await Promise.all([
    db.from("transactions").select("id,bill_no,created_at,total_amount,bill_cancellations(created_at)")
      .eq("owner_id", owner).eq("customer_id", customerId).eq("payment_status", "pending").order("created_at", { ascending: false }).limit(LIMIT),
    db.from("khata_payments").select("id,created_at,amount,method,undoes")
      .eq("owner_id", owner).eq("customer_id", customerId).order("created_at", { ascending: false }).limit(LIMIT),
  ]);
  if (bills.error || payments.error) {
    console.error("Khata not read", bills.error?.code, payments.error?.code);
    return null;
  }

  const entries: KhataEntry[] = [];
  for (const row of bills.data as Array<Record<string, unknown>>) {
    const bill = { billId: String(row.id), billNo: row.bill_no == null ? null : number(row.bill_no) };
    const amount = number(row.total_amount);
    entries.push({ id: String(row.id), at: String(row.created_at), kind: "bill", amount, ...bill });
    const cancelled = [row.bill_cancellations].flat().find(Boolean) as { created_at?: string } | undefined;
    if (cancelled) entries.push({ id: `${row.id}-cancelled`, at: String(cancelled.created_at), kind: "cancelled", amount: -amount, ...bill });
  }
  const undone = new Set((payments.data as Array<Record<string, unknown>>).map((row) => row.undoes).filter(Boolean));
  for (const row of payments.data as Array<Record<string, unknown>>) {
    const method = row.method === "upi" ? "upi" as const : "cash" as const;
    if (row.undoes) entries.push({ id: String(row.id), at: String(row.created_at), kind: "undone", amount: number(row.amount), method });
    else entries.push({ id: String(row.id), at: String(row.created_at), kind: "payment", amount: -number(row.amount), method, canUndo: !undone.has(row.id) });
  }

  entries.sort((a, b) => b.at.localeCompare(a.at));
  const more = bills.data.length === LIMIT || payments.data.length === LIMIT;
  return { entries, more, before: sumRupees([balance, ...entries.map((e) => -e.amount)]) };
}
