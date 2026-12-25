"use server";

import { revalidatePath } from "next/cache";

import { makePlan, PLAN_VERSION, planKey, type Plan } from "@/lib/buying-plan";
import { FORECAST_VERSION } from "@/lib/forecast";
import { isId } from "@/lib/ids";
import { readPlanData } from "@/lib/plan-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type SavedPlan = { id: string; series: string; version: number; at: string; approvedAt: string | null; plan: Plan; fixed: Record<string, number>; cover: number };
export type PlanResult = { ok: true; saved: SavedPlan } | { ok: false; error: "signin" | "badMoney" | "notRead" | "notSaved" };

const rupeesToPaise = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 10_000_000 ? Math.round(value * 100) : null);

/** Works out a plan from the shop's records as they are now, and keeps it as a new version. It never touches stock. */
export async function planPurchase(input: { budget: number; reserve: number; cover?: number; fixed?: Record<string, number>; series?: string }): Promise<PlanResult> {
  const [budget, reserve] = [rupeesToPaise(input?.budget), rupeesToPaise(input?.reserve ?? 0)];
  if (budget === null || reserve === null) return { ok: false, error: "badMoney" };
  const fixed = Object.fromEntries(Object.entries(input.fixed ?? {}).filter(([id, n]) => isId(id) && typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1_000_000).slice(0, 500));
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const cover = Number.isInteger(input.cover) && input.cover! >= 1 && input.cover! <= 60 ? input.cover : undefined;
  const data = await readPlanData(db, user.id, new Date(), cover);
  if (!data) return { ok: false, error: "notRead" };
  const plan = makePlan(data.items, { budget, reserve }, fixed);

  const series = isId(input.series) ? input.series! : crypto.randomUUID();
  for (let attempt = 0; attempt < 3; attempt++) { // two phones can save the same plan at once
    const { data: before } = await db.from("purchase_plans").select("version").eq("owner_id", user.id).eq("series", series).order("version", { ascending: false }).limit(1).maybeSingle();
    const { data: row, error } = await db.from("purchase_plans").insert({
      owner_id: user.id, series, version: Number(before?.version ?? 0) + 1, budget: budget / 100, reserve: reserve / 100, spent: plan.spent / 100, plan, fixed,
      facts: { key: planKey(plan.lines), settings: data.settings, events: data.events, versions: { forecast: FORECAST_VERSION, plan: PLAN_VERSION } },
    }).select("id,version,created_at").single();
    if (!error) return { ok: true, saved: { id: row.id, series, version: row.version, at: row.created_at, approvedAt: null, plan, fixed, cover: data.settings.cover_days } };
    if (error.code !== "23505") {
      console.error("Plan not saved", error.code);
      break;
    }
  }
  return { ok: false, error: "notSaved" };
}

export type ApproveResult = { ok: true; at: string } | { ok: false; error: "signin" | "stale" | "notRead" | "notSaved" };

/** The owner's decision, kept with the plan. When stock or prices moved since, it has to be looked at again. */
export async function approvePlan(id: string): Promise<ApproveResult> {
  if (!isId(id)) return { ok: false, error: "notSaved" };
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const { data: row } = await db.from("purchase_plans").select("plan,facts,approved_at").eq("owner_id", user.id).eq("id", id).maybeSingle();
  if (!row) return { ok: false, error: "notSaved" };
  if (row.approved_at) return { ok: true, at: String(row.approved_at) };

  const plan = row.plan as Plan;
  const data = await readPlanData(db, user.id, new Date());
  if (!data) return { ok: false, error: "notRead" };
  const now = new Map(data.items.map((item) => [item.id, item]));
  const lines = plan.lines.map((line) => ({ id: line.id, stock: now.get(line.id)?.stock ?? -1, inbound: now.get(line.id)?.inbound ?? 0, cost: now.get(line.id)?.cost ?? 0 }));
  if (planKey(lines) !== (row.facts as { key?: string }).key) return { ok: false, error: "stale" };

  const at = new Date().toISOString();
  const { data: done, error } = await db.from("purchase_plans").update({ approved_at: at }).eq("owner_id", user.id).eq("id", id).is("approved_at", null).select("approved_at").maybeSingle();
  if (error) return { ok: false, error: "notSaved" };
  return { ok: true, at: String(done?.approved_at ?? at) };
}

export type FormState = { ok: boolean; error?: "signin" | "bad" | "notSaved" };

/** Empty is allowed and means "not known". */
function numbers<K extends string>(form: FormData, rules: Record<K, { most: number; whole?: boolean; zero?: boolean }>): Record<K, number | null> | null {
  const out = {} as Record<K, number | null>;
  for (const key of Object.keys(rules) as K[]) {
    const raw = String(form.get(key) ?? "").trim();
    const { most, whole, zero } = rules[key];
    if (!raw) { out[key] = null; continue; }
    const n = Number(raw);
    if (!/^\d+(\.\d{1,3})?$/.test(raw) || n > most || (whole && !Number.isInteger(n)) || (n === 0 && !zero)) return null;
    out[key] = n;
  }
  return out;
}

async function owned<T>(work: (db: Awaited<ReturnType<typeof createSupabaseServerClient>>, owner: string) => PromiseLike<{ error: { code?: string } | null } & T>): Promise<FormState> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const { error } = await work(db, user.id);
  if (error) {
    console.error("Buying settings not saved", error.code);
    return { ok: false, error: "notSaved" };
  }
  for (const path of ["/plan", "/money"]) revalidatePath(path);
  return { ok: true };
}

export async function saveItemPlan(_before: FormState, form: FormData): Promise<FormState> {
  const id = String(form.get("inventory_id") ?? "");
  const values = numbers(form, {
    typical_daily: { most: 100_000 }, reorder_level: { most: 1_000_000 }, pack: { most: 10_000 }, minimum: { most: 1_000_000 }, room: { most: 1_000_000, zero: true },
    shelf_days: { most: 3650, whole: true }, lead_days: { most: 60, whole: true, zero: true }, buy_price: { most: 1_000_000 }, slow_days: { most: 730, whole: true },
  });
  if (!isId(id) || !values || (values.slow_days !== null && values.slow_days < 7)) return { ok: false, error: "bad" };
  return owned((db, owner) => db.from("item_plans").upsert({
    inventory_id: id, owner_id: owner, ...values, essential: form.get("essential") === "on", paused: form.get("paused") === "on", updated_at: new Date().toISOString(),
  }));
}

/** One tap in the list of slow items. */
export async function keepSeasonal(id: string): Promise<FormState> {
  if (!isId(id)) return { ok: false, error: "bad" };
  return owned((db, owner) => db.from("item_plans").upsert({ inventory_id: id, owner_id: owner, paused: true, updated_at: new Date().toISOString() }));
}

export async function savePlanSettings(_before: FormState, form: FormData): Promise<FormState> {
  const day = { most: 60, whole: true, zero: true };
  const values = numbers(form, { lead_days: day, safety_days: day, slow_days: { most: 365, whole: true }, expiry_days: { most: 365, whole: true } });
  if (!values || Object.values(values).some((n) => n === null) || values.slow_days! < 7) return { ok: false, error: "bad" };
  return owned((db, owner) => db.from("plan_settings").upsert({ owner_id: owner, ...values, updated_at: new Date().toISOString() }));
}

export async function addEvent(_before: FormState, form: FormData): Promise<FormState> {
  const [name, starts, ends, percent] = ["name", "starts", "ends", "percent"].map((key) => String(form.get(key) ?? "").trim());
  const isDay = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day));
  if (!name || name.length > 60 || !isDay(starts) || !isDay(ends) || ends < starts || !/^-?\d{1,3}$/.test(percent) || Number(percent) === 0 || Number(percent) < -100 || Number(percent) > 500) return { ok: false, error: "bad" };
  return owned((db, owner) => db.from("demand_events").insert({ owner_id: owner, name, starts, ends, percent: Number(percent) }));
}

export async function removeEvent(id: string): Promise<FormState> {
  if (!isId(id)) return { ok: false, error: "bad" };
  return owned((db, owner) => db.from("demand_events").delete().eq("owner_id", owner).eq("id", id));
}
