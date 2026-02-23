"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

type PosItem = {
  inventory_id: string;
  item_name: string;
  unit_type: string;
  price_per_unit: number;
  quantity: number;
};

type CheckoutResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
    };

export async function checkoutPos(input: {
  items: PosItem[];
  payment_status: "paid" | "pending";
  customer_id: string | null;
}): Promise<CheckoutResult> {
  const items = (input.items ?? []).filter((it) => it && it.inventory_id && it.quantity > 0);
  if (!items.length) return { ok: false, error: "Cart is empty" };

  if (input.payment_status !== "paid" && input.payment_status !== "pending") {
    return { ok: false, error: "Invalid payment_status" };
  }

  if (input.payment_status === "pending" && !input.customer_id) {
    return { ok: false, error: "Customer required for Udhaar" };
  }

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, error: "Unauthenticated" };
  }

  const owner_id = userData.user.id;

  let totalAmount = 0;
  for (const it of items) {
    totalAmount += (Number(it.price_per_unit) || 0) * (Number(it.quantity) || 0);
  }

  if (input.payment_status === "pending" && input.customer_id) {
    const { data: cust, error: custErr } = await supabase
      .from("khatabook")
      .select("id,total_debt,credit_limit")
      .eq("id", input.customer_id)
      .eq("owner_id", owner_id)
      .maybeSingle();

    if (custErr) return { ok: false, error: custErr.message };
    if (!cust) return { ok: false, error: "Customer not found" };

    const currentDebt = Number((cust as any).total_debt ?? 0) || 0;
    const limit = Number((cust as any).credit_limit ?? 2000) || 2000;
    if (currentDebt + totalAmount > limit) {
      return { ok: false, error: "Credit limit reached for this customer" };
    }
  }

  for (const it of items) {
    const { data: invRow, error: invErr } = await supabase
      .from("inventory")
      .select("id,stock_level,item_name")
      .eq("id", it.inventory_id)
      .eq("owner_id", owner_id)
      .maybeSingle();

    if (invErr) return { ok: false, error: invErr.message };
    if (!invRow) return { ok: false, error: "Inventory item not found" };

    const currentStock = Number((invRow as any).stock_level ?? 0) || 0;
    const qty = Number(it.quantity) || 0;
    if (qty <= 0) return { ok: false, error: "Invalid quantity" };

    const newStock = currentStock - qty;
    if (newStock < 0) {
      return { ok: false, error: `Insufficient stock for ${String((invRow as any).item_name ?? "item")}` };
    }

    const { error: updErr } = await supabase
      .from("inventory")
      .update({ stock_level: newStock })
      .eq("id", it.inventory_id)
      .eq("owner_id", owner_id);

    if (updErr) return { ok: false, error: updErr.message };

    const { error: txErr } = await supabase.from("transactions").insert({
      owner_id,
      inventory_id: it.inventory_id,
      customer_id: input.customer_id,
      item_name: it.item_name,
      quantity: qty,
      amount: (Number(it.price_per_unit) || 0) * qty,
      payment_status: input.payment_status,
    });

    if (txErr) return { ok: false, error: txErr.message };
  }

  if (input.payment_status === "pending" && input.customer_id) {
    const { data: cust, error: custErr } = await supabase
      .from("khatabook")
      .select("id,total_debt")
      .eq("id", input.customer_id)
      .eq("owner_id", owner_id)
      .maybeSingle();

    if (custErr) return { ok: false, error: custErr.message };
    if (!cust) return { ok: false, error: "Customer not found" };

    const currentDebt = Number((cust as any).total_debt ?? 0) || 0;
    const { error: debtErr } = await supabase
      .from("khatabook")
      .update({ total_debt: currentDebt + totalAmount })
      .eq("id", input.customer_id)
      .eq("owner_id", owner_id);

    if (debtErr) return { ok: false, error: debtErr.message };
  }

  revalidatePath("/inventory");
  revalidatePath("/ledger");
  revalidatePath("/insights");
  revalidatePath("/pos");

  return { ok: true };
}
