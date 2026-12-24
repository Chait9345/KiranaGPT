"use server";

import { revalidatePath } from "next/cache";

import { isId } from "@/lib/ids";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type MoneyState = { ok: boolean; error?: "signin" | "failed" };

/** Every rule is checked again by the database function, which is the only thing that can change stock or cost. */
async function call(name: string, values: Record<string, unknown>): Promise<MoneyState> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const { error } = await db.rpc(name, values);
  if (error) {
    if (!/^P0001$/.test(error.code ?? "")) console.error("Not saved", name, error.code);
    return { ok: false, error: "failed" };
  }
  for (const path of ["/money", "/plan", "/dashboard", "/pos", "/inventory"]) revalidatePath(path);
  return { ok: true };
}
const amount = (form: FormData, key: string) => { const raw = String(form.get(key) ?? "").trim(); return /^\d{1,7}(\.\d{1,3})?$/.test(raw) ? Number(raw) : null; };
const day = (form: FormData, key: string) => { const raw = String(form.get(key) ?? "").trim(); return /^\d{4}-\d{2}-\d{2}$/.test(raw) && !Number.isNaN(Date.parse(raw)) ? raw : null; };

export async function saveStockCost(_before: MoneyState, form: FormData): Promise<MoneyState> {
  const [id, cost] = [String(form.get("item") ?? ""), amount(form, "cost")];
  return isId(id) && cost ? call("set_stock_cost", { p_item: id, p_unit_cost: cost }) : { ok: false, error: "failed" };
}

export async function saveBatch(_before: MoneyState, form: FormData): Promise<MoneyState> {
  const [id, quantity, expiry] = [String(form.get("item") ?? ""), amount(form, "quantity"), day(form, "expiry")];
  if (!isId(id) || !quantity || !expiry) return { ok: false, error: "failed" };
  return call("add_batch", { p_item: id, p_quantity: quantity, p_expiry: expiry, p_kind: form.get("kind") === "best_before" ? "best_before" : "expiry", p_label: null, p_made_on: null, p_mrp: amount(form, "mrp") });
}

/** The same `requestId` can only ever count once. */
export async function writeOff(input: { itemId: string; batchId: string | null; quantity: number; reason: "expired" | "damaged" | "lost"; requestId: string }): Promise<MoneyState> {
  if (!isId(input?.itemId) || !isId(input.requestId) || (input.batchId !== null && !isId(input.batchId)) || !(input.quantity > 0) || !["expired", "damaged", "lost"].includes(input.reason)) return { ok: false, error: "failed" };
  return call("write_off", { p_item: input.itemId, p_batch: input.batchId, p_quantity: input.quantity, p_reason: input.reason, p_request_id: input.requestId });
}
