"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function quickAddInventoryItem(
  _prevState: { ok: boolean; error?: string },
  formData: FormData,
): Promise<{ ok: boolean; error?: string }> {
  const item_name = String(formData.get("item_name") ?? "").trim();
  const stock_level = Number(formData.get("stock_level") ?? 0) || 0;
  const unit_type = String(formData.get("unit_type") ?? "").trim();
  const price_per_unit = Number(formData.get("price_per_unit") ?? 0) || 0;
  const barcode = String(formData.get("barcode") ?? "").trim() || null;

  if (!item_name) {
    return { ok: false, error: "Item name is required" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return { ok: false, error: "Unauthenticated" };
  }

  const { error: insertError } = await supabase.from("inventory").insert({
    owner_id: data.user.id,
    item_name,
    stock_level,
    unit_type,
    price_per_unit,
    barcode,
  });

  if (insertError) {
    return { ok: false, error: insertError.message };
  }

  revalidatePath("/dashboard");
  revalidatePath("/pos");
  revalidatePath("/inventory");
  return { ok: true };
}

export type UpdateInventoryState = { ok: boolean; error?: string };

export async function updateInventoryItem(
  _prevState: UpdateInventoryState,
  formData: FormData,
): Promise<UpdateInventoryState> {
  const id = String(formData.get("id") ?? "").trim();
  const item_name = String(formData.get("item_name") ?? "").trim();
  const stock_level = Number(formData.get("stock_level") ?? 0) || 0;
  const unit_type = String(formData.get("unit_type") ?? "").trim();
  const price_per_unit = Number(formData.get("price_per_unit") ?? 0) || 0;
  const barcode = String(formData.get("barcode") ?? "").trim() || null;

  if (!id) return { ok: false, error: "Missing item id" };
  if (!item_name) return { ok: false, error: "Item name is required" };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return { ok: false, error: "Unauthenticated" };
  }

  const { data: updated, error: updateError } = await supabase
    .from("inventory")
    .update({ item_name, stock_level, unit_type, price_per_unit, barcode })
    .eq("id", id)
    .eq("owner_id", data.user.id)
    .select("id").maybeSingle();

  if (updateError || !updated) {
    return { ok: false, error: "Could not save this item. Check availability and retry." };
  }

  revalidatePath("/pos");
  revalidatePath("/inventory");
  revalidatePath("/dashboard");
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
