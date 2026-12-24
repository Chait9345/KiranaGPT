"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CheckoutError =
  | "empty" | "quantity" | "stock" | "price" | "product" | "customer" | "limit" | "signin" | "setup" | "unknown";

export type SavedSale = {
  id: string;
  savedAt: string;
  payment: "paid" | "pending";
  total: number;
  lines: Array<{ name: string; unit: string; quantity: number; price: number; amount: number }>;
  customer: { name: string; phone: string; balance: number } | null;
};

type CheckoutResult = { ok: true; sale: SavedSale } | { ok: false; error: CheckoutError };

// Messages raised by the checkout_sale database function.
const refusals: Array<[RegExp, CheckoutError]> = [
  [/authentication required/i, "signin"],
  [/cart is empty/i, "empty"],
  [/check quantities/i, "quantity"],
  [/insufficient stock/i, "stock"],
  [/check price/i, "price"],
  [/product unavailable/i, "product"],
  [/customer unavailable|check payment type/i, "customer"],
  [/credit limit/i, "limit"],
];

export async function checkoutPos(input: {
  items: Array<{ inventory_id: string; quantity: number; price_per_unit: number }>;
  payment_status: "paid" | "pending";
  customer_id: string | null;
}): Promise<CheckoutResult> {
  const items = Array.isArray(input?.items) ? input.items : [];
  if (!items.length) return { ok: false, error: "empty" };
  if (items.some((it) => !it?.inventory_id || !Number.isInteger(it.quantity) || it.quantity <= 0 || !Number.isFinite(it.price_per_unit))) {
    return { ok: false, error: "quantity" };
  }
  const payment = input.payment_status;
  if (payment !== "paid" && payment !== "pending") return { ok: false, error: "customer" };
  const customerId = payment === "pending" ? input.customer_id : null;
  if (payment === "pending" && !customerId) return { ok: false, error: "customer" };

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  // One database transaction: stock, udhaar and the bill change together or not
  // at all. The database uses its own prices; ours are only compared.
  const { data, error } = await supabase.rpc("checkout_sale", {
    p_owner_id: user.id,
    p_items: items.map(({ inventory_id, quantity, price_per_unit }) => ({ inventory_id, quantity, price_per_unit })),
    p_payment_status: payment,
    p_customer_id: customerId,
  });

  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return { ok: false, error: "setup" };
    const known = refusals.find(([pattern]) => pattern.test(error.message));
    if (!known) console.error("Checkout failed", error.code);
    return { ok: false, error: known?.[1] ?? "unknown" };
  }

  for (const path of ["/dashboard", "/pos", "/inventory", "/ledger", "/insights"]) revalidatePath(path);

  const bill = data as { bill_id: string; total: number; items: Array<Record<string, unknown>> };
  let customer: SavedSale["customer"] = null;
  if (customerId) {
    const { data: row } = await supabase.from("khatabook").select("customer_name,phone_number,total_debt")
      .eq("owner_id", user.id).eq("id", customerId).maybeSingle();
    if (row) customer = { name: String(row.customer_name ?? ""), phone: String(row.phone_number ?? ""), balance: Number(row.total_debt ?? 0) };
  }

  return {
    ok: true,
    sale: {
      id: String(bill.bill_id),
      savedAt: new Date().toISOString(),
      payment,
      total: Number(bill.total),
      lines: bill.items.map((l) => ({
        name: String(l.item_name ?? ""), unit: String(l.unit_type ?? ""),
        quantity: Number(l.quantity), price: Number(l.price_per_unit), amount: Number(l.amount),
      })),
      customer,
    },
  };
}
