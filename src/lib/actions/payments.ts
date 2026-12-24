"use server";

import { revalidatePath } from "next/cache";

import { isId } from "@/lib/read-bill";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type PaymentError = "amount" | "tooMuch" | "customer" | "used" | "signin" | "notSaved";
export type PaymentResult = { ok: true; balance: number } | { ok: false; error: PaymentError };

const refusals: Array<[RegExp, PaymentError]> = [
  [/authentication required/i, "signin"],
  [/check amount/i, "amount"],
  [/more than the balance/i, "tooMuch"],
  [/already used/i, "used"],
  [/customer unavailable|payment unavailable/i, "customer"],
];

async function call(name: "record_payment" | "undo_payment", values: Record<string, unknown>, customerId: string): Promise<PaymentResult> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const { data, error } = await db.rpc(name, values);
  if (error) {
    const known = refusals.find(([pattern]) => pattern.test(error.message))?.[1];
    if (!known) console.error("Payment not saved", error.code);
    return { ok: false, error: known ?? "notSaved" };
  }
  for (const path of ["/dashboard", "/pos", "/ledger", "/insights", `/ledger/${customerId}`]) revalidatePath(path);
  return { ok: true, balance: Number((data as { balance?: unknown })?.balance ?? 0) };
}

/** Money received against udhaar. The same `requestId` can only ever count once. */
export async function recordPayment(input: { customerId: string; amount: number; method: "cash" | "upi"; requestId: string }): Promise<PaymentResult> {
  if (!isId(input?.customerId) || !isId(input.requestId)) return { ok: false, error: "customer" };
  if (!Number.isFinite(input.amount) || input.amount <= 0) return { ok: false, error: "amount" };
  return call("record_payment", {
    p_customer_id: input.customerId, p_amount: input.amount, p_method: input.method === "upi" ? "upi" : "cash", p_request_id: input.requestId,
  }, input.customerId);
}

export async function undoPayment(paymentId: string, customerId: string): Promise<PaymentResult> {
  if (!isId(paymentId) || !isId(customerId)) return { ok: false, error: "customer" };
  return call("undo_payment", { p_payment_id: paymentId }, customerId);
}
