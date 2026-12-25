import type { SupabaseClient } from "@supabase/supabase-js";

/** The shop's own details, printed on bills and used in payment reminders. */
export type Shop = { name: string; address: string; phone: string; upiId: string; city?: string };
export type Place = { latitude: number; longitude: number };

/** `null` when nothing is saved yet or the read failed. Bills still work without it. */
export async function readShop(db: SupabaseClient, owner: string): Promise<Shop | null> {
  const { data, error } = await db.from("shops").select("name,address,phone,upi_id,city").eq("owner_id", owner).maybeSingle();
  if (error) console.error("Shop details not read", error.code);
  if (!data) return null;
  return { name: String(data.name ?? ""), address: String(data.address ?? ""), phone: String(data.phone ?? ""), upiId: String(data.upi_id ?? ""), city: String(data.city ?? "") };
}

/** Where the shop is, for the weather. Null when the owner gave no city. */
export async function readPlace(db: SupabaseClient, owner: string): Promise<Place | null> {
  const { data } = await db.from("shops").select("latitude,longitude").eq("owner_id", owner).maybeSingle();
  return data?.latitude == null || data.longitude == null ? null : { latitude: Number(data.latitude), longitude: Number(data.longitude) };
}
