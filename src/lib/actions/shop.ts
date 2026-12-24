"use server";

import { revalidatePath } from "next/cache";

import { parseShop, type FormError } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ShopState = { ok: boolean; error?: FormError | "signin" | "notSaved" };

export async function saveShop(_previous: ShopState, form: FormData): Promise<ShopState> {
  const shop = parseShop(form);
  if (!shop.ok) return shop;
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const { error } = await db.from("shops").upsert({ owner_id: user.id, ...shop.value, updated_at: new Date().toISOString() });
  if (error) {
    console.error("Shop details not saved", error.code);
    return { ok: false, error: "notSaved" };
  }
  for (const path of ["/pos", "/settings", "/ledger", "/bills", "/dashboard"]) revalidatePath(path, "layout");
  return { ok: true };
}
