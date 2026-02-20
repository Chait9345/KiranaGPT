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

  const { data: invRow, error: invErr } = await supabase
    .from("inventory")
    .select("id,item_name,stock_level")
    .eq("id", inventory_id)
    .eq("owner_id", owner_id)
    .maybeSingle();

  if (invErr) return { ok: false, error: invErr.message };
  if (!invRow) return { ok: false, error: "Inventory item not found" };

  const currentStock = Number((invRow as Record<string, unknown>).stock_level ?? 0) || 0;
  const newStock = currentStock - quantity;
  if (newStock < 0) {
    return { ok: false, error: `Insufficient stock. Current: ${currentStock}` };
  }

  const item_name = String((invRow as Record<string, unknown>).item_name ?? "");

  const { error: stockErr } = await supabase
    .from("inventory")
    .update({ stock_level: newStock })
    .eq("id", inventory_id)
    .eq("owner_id", owner_id);

  if (stockErr) return { ok: false, error: stockErr.message };

  const { error: txErr } = await supabase.from("transactions").insert({
    owner_id,
    inventory_id,
    customer_id,
    item_name,
    quantity,
    amount,
    payment_status,
  });

  if (txErr) return { ok: false, error: txErr.message };

  if (payment_status === "pending" && customer_id) {
    const { data: cust, error: custErr } = await supabase
      .from("khatabook")
      .select("id,total_debt")
      .eq("id", customer_id)
      .eq("owner_id", owner_id)
      .maybeSingle();

    if (custErr) return { ok: false, error: custErr.message };
    if (!cust) return { ok: false, error: "Customer not found" };

    const currentDebt = Number((cust as Record<string, unknown>).total_debt ?? 0) || 0;
    const { error: debtErr } = await supabase
      .from("khatabook")
      .update({ total_debt: currentDebt + amount })
      .eq("id", customer_id)
      .eq("owner_id", owner_id);

    if (debtErr) return { ok: false, error: debtErr.message };
  }

  revalidatePath("/inventory");
  revalidatePath("/ledger");
  revalidatePath("/insights");

  return { ok: true };
}
