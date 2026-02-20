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
  });

  if (insertError) {
    return { ok: false, error: insertError.message };
  }

  revalidatePath("/inventory");
  return { ok: true };
}
