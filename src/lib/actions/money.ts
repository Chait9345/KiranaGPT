"use server";

import { revalidatePath } from "next/cache";

import { isId } from "@/lib/ids";
import { sumRupees } from "@/lib/money";
import { readProfit } from "@/lib/money-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDay, istDayStart } from "@/lib/time";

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

export async function saveMonthlyCosts(_before: MoneyState, form: FormData): Promise<MoneyState> {
  const raw = String(form.get("monthly") ?? "").trim();
  if (raw && !/^\d{1,8}(\.\d{1,2})?$/.test(raw)) return { ok: false, error: "failed" };
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const { error } = await db.from("plan_settings").upsert({ owner_id: user.id, monthly_costs: raw ? Number(raw) : null, updated_at: new Date().toISOString() });
  if (error) {
    console.error("Monthly costs not saved", error.code);
    return { ok: false, error: "failed" };
  }
  revalidatePath("/money");
  return { ok: true };
}

/** What should be there is worked out here from the bills, never taken from the phone. */
export async function saveCashCount(_before: MoneyState, form: FormData): Promise<MoneyState> {
  const read = (key: string, empty: number | null) => { const raw = String(form.get(key) ?? "").trim(); return raw === "" ? empty : /^\d{1,8}(\.\d{1,2})?$/.test(raw) ? Number(raw) : null; };
  const [opening, out, counted] = [read("opening", 0), read("out", 0), read("counted", null)];
  if (opening === null || out === null || counted === null) return { ok: false, error: "failed" };
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const now = new Date();
  const today = await readProfit(db, istDayStart(now), new Date(now.getTime() + 60_000));
  if (!today) return { ok: false, error: "failed" };
  const { error } = await db.from("cash_counts").upsert({ owner_id: user.id, day: istDay(now), opening, taken_out: out, expected: sumRupees([opening, today.cash, today.paidBack.cash, -out]), counted, updated_at: now.toISOString() });
  if (error) {
    console.error("Cash count not saved", error.code);
    return { ok: false, error: "failed" };
  }
  revalidatePath("/money");
  return { ok: true };
}
