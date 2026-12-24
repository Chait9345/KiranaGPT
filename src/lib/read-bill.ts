import type { SupabaseClient } from "@supabase/supabase-js";

import { billFields, toSavedBill, type SavedBill } from "@/lib/bills";

export const isId = (value: unknown): value is string =>
  typeof value === "string" && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);

/** `null` when this shop has no such bill. Throws when the read fails, which is a different thing. */
export async function getBill(db: SupabaseClient, owner: string, column: "id" | "request_id", value: string): Promise<SavedBill | null> {
  if (!isId(value)) return null;
  const { data, error } = await db.from("transactions").select(billFields).eq("owner_id", owner).eq(column, value).maybeSingle();
  if (error) {
    console.error("Bill not read", error.code);
    throw new Error("Bill not read");
  }
  if (!data) return null;
  const row = data as unknown as Record<string, unknown>;
  if (!row.customer_id) return toSavedBill(row);
  const { data: buyer } = await db.from("khatabook").select("phone_number").eq("owner_id", owner).eq("id", String(row.customer_id)).maybeSingle();
  return toSavedBill(row, String(buyer?.phone_number ?? ""));
}
