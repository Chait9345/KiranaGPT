import type { SupabaseClient } from "@supabase/supabase-js";

/** The shop's own details, printed on bills and used in payment reminders. */
export type Shop = { name: string; address: string; phone: string; upiId: string };

/** `null` when nothing is saved yet or the read failed. Bills still work without it. */
export async function readShop(db: SupabaseClient, owner: string): Promise<Shop | null> {
  const { data, error } = await db.from("shops").select("name,address,phone,upi_id").eq("owner_id", owner).maybeSingle();
  if (error) console.error("Shop details not read", error.code);
  if (!data) return null;
  return { name: String(data.name ?? ""), address: String(data.address ?? ""), phone: String(data.phone ?? ""), upiId: String(data.upi_id ?? "") };
}
