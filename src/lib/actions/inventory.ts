"use server";

import { revalidatePath } from "next/cache";

import { readTypedCode } from "@/lib/barcode";
import { stockFields, type Row } from "@/lib/catalog";
import { parseItemForm, type FormError } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type ItemState = { ok: boolean; error?: FormError | "signin" | "notSaved"; item?: Row };

function refreshStockScreens() {
  for (const path of ["/dashboard", "/pos", "/inventory", "/insights"]) revalidatePath(path);
}

export async function quickAddInventoryItem(_previous: ItemState, formData: FormData): Promise<ItemState> {
  const item = parseItemForm(formData);
  if (!item.ok) return item;

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const { data, error } = await supabase.from("inventory").insert({ owner_id: user.id, ...item.value })
    .select(stockFields).single<Row>();
  if (error) {
    console.error("Item not added", error.code);
    return { ok: false, error: "notSaved" };
  }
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
  refreshStockScreens();
  return { ok: true };
}

export type StockLookupResult =
  | { ok: true; found: true; item_name: string; stock_level: number; unit_type: string }
  | { ok: true; found: false }
  | { ok: false; error: string };

export async function checkStockByName(query: string): Promise<StockLookupResult> {
  const q = String(query ?? "").trim();
  if (!q) return { ok: false, error: "Missing item name" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return { ok: false, error: "Unauthenticated" };
  }

  const { data: rows, error: queryError } = await supabase
    .from("inventory")
    .select("item_name,stock_level,unit_type")
    .eq("owner_id", data.user.id)
    .ilike("item_name", `%${q}%`)
    .limit(1);

  if (queryError) return { ok: false, error: queryError.message };
  if (!rows || !rows.length) return { ok: true, found: false };

  const row = rows[0] as Record<string, unknown>;
  return {
    ok: true,
    found: true,
    item_name: String(row.item_name ?? ""),
    stock_level: Number(row.stock_level ?? 0) || 0,
    unit_type: String(row.unit_type ?? ""),
  };
}
