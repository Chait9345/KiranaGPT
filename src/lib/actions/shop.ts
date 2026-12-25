"use server";

import { revalidatePath } from "next/cache";

import { parseShop, type FormError } from "@/lib/forms";
import { findCity } from "@/lib/weather";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ShopState = { ok: boolean; error?: FormError | "signin" | "notSaved" | "cityInvalid" };

export async function saveShop(_previous: ShopState, form: FormData): Promise<ShopState> {
  const shop = parseShop(form);
  if (!shop.ok) return shop;
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const city = String(form.get("city") ?? "").trim().slice(0, 80);
  const { data: before } = await db.from("shops").select("city,latitude,longitude").eq("owner_id", user.id).maybeSingle();
  const same = city !== "" && before?.city === city && before.latitude != null;
  const found = !city || same ? null : await findCity(city);
  if (city && !same && found === null) return { ok: false, error: "cityInvalid" };
  const place = same ? {} : { city: city || null, latitude: found?.latitude ?? null, longitude: found?.longitude ?? null };
  const { error } = await db.from("shops").upsert({ owner_id: user.id, ...shop.value, ...place, updated_at: new Date().toISOString() });
  if (error) {
    console.error("Shop details not saved", error.code);
    return { ok: false, error: "notSaved" };
  }
  for (const path of ["/pos", "/settings", "/ledger", "/bills", "/dashboard", "/plan"]) revalidatePath(path, "layout");
  return { ok: true };
}
