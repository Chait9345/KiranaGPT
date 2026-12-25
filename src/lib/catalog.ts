import type { SupabaseClient } from "@supabase/supabase-js";

import { barcodeSpellings } from "./barcode.ts";
import { cleanUnit } from "./units.ts";
import { otherNames } from "./kirana-words.ts";

export const stockFields = "id,item_name,stock_level,price_per_unit,unit_type,barcode";
export const customerFields = "id,customer_name,phone_number,total_debt,credit_limit";
export type Kind = "inventory" | "khatabook";
export type Row = Record<string, unknown> & { id: string };
export type Page = { ok: true; rows: Row[]; next: string | null } | { ok: false };
export type Mode = "search" | "barcode" | "customer";

export type Product = { id: string; name: string; unit: string; price: number; stock: number; barcode: string };

export function toProduct(row: Row): Product {
  const number = (value: unknown) => (Number.isFinite(Number(value ?? 0)) ? Number(value ?? 0) : 0);
  return {
    id: row.id, name: String(row.item_name ?? "Item"), unit: cleanUnit(String(row.unit_type ?? "")),
    price: number(row.price_per_unit), stock: number(row.stock_level), barcode: String(row.barcode ?? ""),
  };
}

const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const size = 40;

export async function readPage(
  db: SupabaseClient, owner: string, kind: Kind, term: string,
  cursor: string | null, mode: Mode = "search",
): Promise<Page> {
  if (!owner || (kind !== "inventory" && kind !== "khatabook") ||
      typeof term !== "string" || term.length > 160 || (cursor !== null && !uuid.test(cursor))) return { ok: false };
  const stock = kind === "inventory";
  const q = term.trim();
  try {
    const request = db.from(kind).select(stock ? stockFields : customerFields).eq("owner_id", owner);
    if (mode === "customer") {
      if (stock || !uuid.test(q)) return { ok: false };
      request.eq("id", q);
    } else if (mode === "barcode") {
      if (!stock || !q) return { ok: false };
      request.in("barcode", barcodeSpellings(q));
    } else if (mode === "search" && q) {
      // Quote values for PostgREST's logical filter grammar. Never interpolate field names.
      const literal = (value: string) => JSON.stringify(value);
      const pattern = literal("%" + q.replace(/[\\%_]/g, "\\$&") + "%");
      // Another name must start a word: "jaggery" finds Gur, not Yogurt.
      const others = otherNames(q).flatMap((name) => [name + "%", "% " + name + "%"]);
      request.or(stock
        ? ["item_name.ilike." + pattern, ...others.map((name) => "item_name.ilike." + literal(name)), ...barcodeSpellings(q).map((code) => "barcode.eq." + literal(code))].join(",")
        : "customer_name.ilike." + pattern + ",phone_number.ilike." + pattern);
    } else if (mode !== "search") return { ok: false };
    if (cursor) request.gt("id", cursor);
    const { data, error } = await request.order("id").limit(size + 1).overrideTypes<Row[], { merge: false }>();
    if (error || !data) {
      console.error("Catalog read failed", kind, error?.code);
      return { ok: false };
    }
    const rows: Row[] = data.slice(0, size);
    return { ok: true, rows, next: data.length > size ? rows[size - 1].id : null };
  } catch {
    return { ok: false };
  }
}
