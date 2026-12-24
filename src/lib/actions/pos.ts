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

  // Whole checkout runs as a single atomic DB transaction (see
  // supabase/migrations/0002_atomic_checkout.sql) so concurrent
  // checkouts can't oversell stock, and a mid-cart failure rolls back
  // everything instead of leaving a half-committed sale.
  const { error: rpcError } = await supabase.rpc("checkout_sale", {
    p_owner_id: owner_id,
    p_items: items.map((it) => ({
      inventory_id: it.inventory_id,
      item_name: it.item_name,
      quantity: Number(it.quantity) || 0,
      price_per_unit: Number(it.price_per_unit) || 0,
    })),
    p_payment_status: input.payment_status,
    p_customer_id: input.payment_status === "pending" ? input.customer_id : null,
  });

  if (rpcError) {
    if (rpcError.code === "PGRST202" || rpcError.code === "42883") {
      return { ok: false, error: "Checkout is not configured. Sale not saved. Your cart is still here." };
    }
    return { ok: false, error: rpcError.message };
  }

  revalidatePath("/inventory");
  revalidatePath("/ledger");
  revalidatePath("/insights");
  revalidatePath("/pos");

  return { ok: true };
}
