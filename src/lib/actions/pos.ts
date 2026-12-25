"use server";

import { revalidatePath } from "next/cache";

import { toSavedBill, type PaymentMethod, type SavedBill } from "@/lib/bills";
import { stockFields, type Row } from "@/lib/catalog";
import { isId } from "@/lib/ids";
import { getBill } from "@/lib/read-bill";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CheckoutError =
  | "empty" | "quantity" | "stock" | "price" | "product" | "customer" | "limit" | "used" | "expired" | "signin" | "setup" | "unknown";

export type SaleRequest = {
  requestId: string;
  items: Array<{ id: string; quantity: number; price: number }>;
  payment: PaymentMethod;
  customerId: string | null;
};

export type SaleResult =
  | { ok: true; bill: SavedBill }
  /** `items` holds the shop's newest stock and prices. `bill` is the one this request already made. */
  | { ok: false; error: CheckoutError; items?: Row[]; bill?: SavedBill };

// Messages raised by the checkout_sale database function.
const refusals: Array<[RegExp, CheckoutError]> = [
  [/authentication required/i, "signin"],
  [/cart is empty/i, "empty"],
  [/already used/i, "used"],
  [/check quantities/i, "quantity"],
  [/insufficient stock/i, "stock"],
  [/expired stock/i, "expired"],
  [/check price/i, "price"],
  [/product unavailable/i, "product"],
  [/customer unavailable|check payment type/i, "customer"],
  [/credit limit/i, "limit"],
];
const staleCart: CheckoutError[] = ["quantity", "stock", "price", "product"];

function refreshScreens() {
  for (const path of ["/dashboard", "/pos", "/inventory", "/ledger", "/insights", "/bills"]) revalidatePath(path);
}

export async function checkoutPos(input: SaleRequest): Promise<SaleResult> {
  const items = Array.isArray(input?.items) ? input.items : [];
  if (!items.length) return { ok: false, error: "empty" };
  if (!isId(input.requestId) || items.some((it) => !isId(it?.id) || !(it.quantity > 0) || !Number.isFinite(it.quantity) || !Number.isFinite(it.price))) {
    return { ok: false, error: "quantity" };
  }
  const udhaar = input.payment === "udhaar";
  if (!["cash", "upi", "udhaar"].includes(input.payment) || (udhaar && !isId(input.customerId))) return { ok: false, error: "customer" };

  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  // One database transaction: stock, udhaar and the bill change together or not
  // at all. The database uses its own prices; ours are only compared.
  const { data, error } = await db.rpc("checkout_sale", {
    p_owner_id: user.id,
    p_items: items.map((it) => ({ inventory_id: it.id, quantity: it.quantity, price_per_unit: it.price })),
    p_payment: input.payment,
    p_customer_id: isId(input.customerId) ? input.customerId : null,
    p_request_id: input.requestId,
  });

  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") return { ok: false, error: "setup" };
    const known = refusals.find(([pattern]) => pattern.test(error.message))?.[1];
    if (!known) console.error("Checkout failed", error.code);
    if (known === "used") {
      const bill = await getBill(db, user.id, "request_id", input.requestId).catch(() => null);
      return { ok: false, error: "used", bill: bill ?? undefined };
    }
    if (known && staleCart.includes(known)) {
      const { data: rows } = await db.from("inventory").select(stockFields).eq("owner_id", user.id).in("id", items.map((it) => it.id)).overrideTypes<Row[], { merge: false }>();
      return { ok: false, error: known, items: rows ?? undefined };
    }
    return { ok: false, error: known ?? "unknown" };
  }

  refreshScreens();
  // Saved. Even if reading it back fails, the sale itself must never look failed.
  const saved = data as { bill_id: string; bill_no: number; total: number; items: unknown; created_at: string };
  const bill = await getBill(db, user.id, "id", saved.bill_id).catch(() => null);
  return { ok: true, bill: bill ?? toSavedBill({
    id: saved.bill_id, bill_no: saved.bill_no, created_at: saved.created_at, total_amount: saved.total, items: saved.items,
    payment_status: udhaar ? "pending" : "paid", payment_method: udhaar ? null : input.payment, customer_id: udhaar ? input.customerId : null,
  }) };
}

/** Did a sale that never got an answer go through? */
export async function findSale(requestId: string): Promise<{ ok: true; bill: SavedBill | null } | { ok: false }> {
  if (!isId(requestId)) return { ok: false };
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false };
  try {
    return { ok: true, bill: await getBill(db, user.id, "request_id", requestId) };
  } catch {
    return { ok: false };
  }
}

export type CancelResult = { ok: true } | { ok: false; error: "signin" | "paidBack" | "notSaved" };

/** Puts the stock back and takes the amount off the customer's udhaar. The bill stays in the list, marked cancelled. */
export async function cancelBill(id: string): Promise<CancelResult> {
  if (!isId(id)) return { ok: false, error: "notSaved" };
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const { error } = await db.rpc("cancel_sale", { p_bill_id: id });
  if (error) {
    if (/balance is less/i.test(error.message)) return { ok: false, error: "paidBack" };
    console.error("Bill not cancelled", error.code);
    return { ok: false, error: "notSaved" };
  }
  refreshScreens();
  revalidatePath(`/bills/${id}`);
  return { ok: true };
}
