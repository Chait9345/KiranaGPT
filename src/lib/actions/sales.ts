"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

type RecordSaleResult = { ok: true } | { ok: false; error: string };

export async function recordSale(
  _prevState: RecordSaleResult,
  formData: FormData,
): Promise<RecordSaleResult> {
  const inventory_id = String(formData.get("inventory_id") ?? "").trim();
  const customer_idRaw = formData.get("customer_id");
  const customer_id = customer_idRaw == null ? null : String(customer_idRaw).trim() || null;
  const quantity = Number(formData.get("quantity") ?? 1) || 0;
  const payment_status = String(formData.get("payment_status") ?? "paid").trim();
  const amount = Number(formData.get("amount") ?? 0) || 0;

  if (!inventory_id) return { ok: false, error: "Missing inventory_id" };
  if (quantity <= 0) return { ok: false, error: "Quantity must be > 0" };
  if (!Number.isFinite(amount) || amount < 0) return { ok: false, error: "Amount must be >= 0" };
  if (payment_status !== "paid" && payment_status !== "pending") {
    return { ok: false, error: "payment_status must be 'paid' or 'pending'" };
  }
  if (payment_status === "pending" && !customer_id) {
    return { ok: false, error: "customer_id is required when payment_status is pending" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, error: "Unauthenticated" };
  }

  const owner_id = userData.user.id;

  // Look up the item name for the transaction row, then run the whole
  // sale through the same atomic checkout_sale() RPC used by the POS
  // screen (see supabase/migrations/0002_atomic_checkout.sql) instead
  // of a separate read-then-write path that could race with it.
  const { data: invRow, error: invErr } = await supabase
    .from("inventory")
    .select("id,item_name")
    .eq("id", inventory_id)
    .eq("owner_id", owner_id)
    .maybeSingle();

  if (invErr) return { ok: false, error: invErr.message };
  if (!invRow) return { ok: false, error: "Inventory item not found" };

  const item_name = String((invRow as Record<string, unknown>).item_name ?? "");
  const price_per_unit = quantity > 0 ? amount / quantity : amount;

  const { error: rpcError } = await supabase.rpc("checkout_sale", {
    p_owner_id: owner_id,
    p_items: [
      {
        inventory_id,
        item_name,
        quantity,
        price_per_unit,
      },
    ],
    p_payment_status: payment_status,
    p_customer_id: payment_status === "pending" ? customer_id : null,
  });

  if (rpcError) return { ok: false, error: rpcError.message };

  revalidatePath("/inventory");
  revalidatePath("/ledger");
  revalidatePath("/insights");

  return { ok: true };
}
