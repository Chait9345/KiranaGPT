"use server";

import { revalidatePath } from "next/cache";

import { readTypedCode } from "@/lib/barcode";
import { stockFields, type Row } from "@/lib/catalog";
import { parseItemExtras, parseItemForm, type FormError } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { saveCost } from "@/lib/costs";

export type ItemState = { ok: boolean; error?: FormError | "signin" | "notSaved"; item?: Row };

function refreshStockScreens() {
  for (const path of ["/dashboard", "/pos", "/inventory", "/insights", "/plan", "/money"]) revalidatePath(path);
}

export async function quickAddInventoryItem(_previous: ItemState, formData: FormData): Promise<ItemState> {
  const item = parseItemForm(formData);
  if (!item.ok) return item;
  const extras = parseItemExtras(formData);
  if (!extras.ok) return extras;

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const { data, error } = await supabase.from("inventory").insert({ owner_id: user.id, ...item.value })
    .select(stockFields).single<Row>();
  if (error) {
    console.error("Item not added", error.code);
    return { ok: false, error: "notSaved" };
  }
  if (!await saveCost(supabase, user.id, data.id, extras.value)) return { ok: true, item: data }; // the item itself is safe
  refreshStockScreens();
  return { ok: true, item: data };
}

/** Remembers which product a barcode belongs to. The owner picks the product; names are never matched for them. */
export async function linkBarcode(id: string, barcode: string): Promise<ItemState> {
  const code = readTypedCode(barcode);
  if (!code) return { ok: false, error: "notSaved" };

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const { data, error } = await supabase.from("inventory").update({ barcode: code.code })
    .eq("id", String(id)).eq("owner_id", user.id).select(stockFields).maybeSingle<Row>();
  if (error || !data) {
    console.error("Barcode not linked", error?.code);
    return { ok: false, error: "notSaved" };
  }
  refreshStockScreens();
  return { ok: true, item: data };
}

export async function updateInventoryItem(_previous: ItemState, formData: FormData): Promise<ItemState> {
  const id = String(formData.get("id") ?? "").trim();
  const item = parseItemForm(formData);
  if (!item.ok) return item;
  const extras = parseItemExtras(formData);
  if (!extras.ok) return extras;

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const { data: updated, error } = await supabase.from("inventory")
    .update({ ...item.value, last_updated: new Date().toISOString() })
    .eq("id", id).eq("owner_id", user.id).select("id").maybeSingle();
  if (error || !updated) {
    console.error("Item not updated", error?.code);
    return { ok: false, error: "notSaved" };
  }
  if (!await saveCost(supabase, user.id, id, extras.value)) return { ok: false, error: "notSaved" };
  refreshStockScreens();
  return { ok: true };
}
