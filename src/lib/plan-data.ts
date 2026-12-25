import type { SupabaseClient } from "@supabase/supabase-js";

import type { PlanItem } from "@/lib/buying-plan";
import { readCosts, readDeliveries } from "@/lib/deliveries";
import { daysOf, forecast, type Day, type Event, type Forecast } from "@/lib/forecast";
import { readIdeas } from "@/lib/ai-notes";
import { comingFestivals, outlookEvents, type Ideas, type Weather } from "@/lib/outlook";
import { readPlace } from "@/lib/shop";
import { readWeather } from "@/lib/weather";
import { readStock } from "@/lib/shop-data";
import type { StockItem } from "@/lib/shop-facts";
import { istDay, istDayStart } from "@/lib/time";

export type PlanSettings = { lead_days: number; cover_days: number; safety_days: number; reserve: number; slow_days: number; expiry_days: number; monthly_costs: number | null };
export const usualSettings: PlanSettings = { lead_days: 1, cover_days: 3, safety_days: 1, reserve: 0, slow_days: 30, expiry_days: 30, monthly_costs: null };

/** What the owner said about buying one item. Everything can be empty. */
export type ItemPlan = {
  inventory_id: string; typical_daily: number | null; reorder_level: number | null; pack: number | null; minimum: number | null; room: number | null;
  shelf_days: number | null; lead_days: number | null; buy_price: number | null; slow_days: number | null; essential: boolean; paused: boolean;
};
const itemFields = ["typical_daily", "reorder_level", "pack", "minimum", "room", "shelf_days", "lead_days", "buy_price", "slow_days"] as const;
export type DemandEvent = Event & { id: string; name: string };

type Row = Record<string, unknown>;
const orNull = (value: unknown) => (value == null ? null : Number(value));
const HISTORY_DAYS = 90;

/** Reads every page of a table. Null when it failed. */
async function all(label: string, page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { code?: string } | null }>): Promise<Row[] | null> {
  const rows: Row[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data, error } = await page(from, from + 999);
    if (error || !Array.isArray(data)) {
      console.error("Buying facts not read", label, error?.code);
      return null;
    }
    rows.push(...(data as Row[]));
    if (data.length < 1000) break;
  }
  return rows;
}

export async function readPlanSettings(db: SupabaseClient, owner: string): Promise<PlanSettings | null> {
  const { data, error } = await db.from("plan_settings").select(Object.keys(usualSettings).join(",")).eq("owner_id", owner).maybeSingle();
  if (error) {
    console.error("Buying settings not read", error.code);
    return null;
  }
  return { ...usualSettings, ...Object.fromEntries(Object.entries((data ?? {}) as Row).map(([key, value]) => [key, orNull(value)])) };
}

export async function readItemPlans(db: SupabaseClient, owner: string): Promise<Map<string, ItemPlan> | null> {
  const rows = await all("item_plans", (from, to) => db.from("item_plans").select(`inventory_id,essential,paused,${itemFields.join(",")}`).eq("owner_id", owner).order("inventory_id").range(from, to));
  return rows && new Map(rows.map((row) => [String(row.inventory_id), {
    inventory_id: String(row.inventory_id), essential: row.essential === true, paused: row.paused === true,
    ...Object.fromEntries(itemFields.map((key) => [key, orNull(row[key])])),
  } as ItemPlan]));
}

export async function readEvents(db: SupabaseClient, owner: string, from: string): Promise<DemandEvent[] | null> {
  const { data, error } = await db.from("demand_events").select("id,name,starts,ends,percent").eq("owner_id", owner).gte("ends", from).order("starts").limit(100);
  if (error) return null;
  return data.map((row) => ({ id: String(row.id), name: String(row.name), from: String(row.starts), to: String(row.ends), percent: Number(row.percent) }));
}

/** Goods past their expiry date, per item. They are in the shop but cannot be sold. */
export async function readExpired(db: SupabaseClient, owner: string, today: string): Promise<Map<string, number> | null> {
  const rows = await all("batches", (from, to) => db.from("batches").select("inventory_id,remaining").eq("owner_id", owner).eq("date_kind", "expiry").gt("remaining", 0).lt("expiry", today).order("id").range(from, to));
  if (!rows) return null;
  const expired = new Map<string, number>();
  for (const row of rows) expired.set(String(row.inventory_id), (expired.get(String(row.inventory_id)) ?? 0) + Number(row.remaining));
  return expired;
}

export type PlanData = {
  settings: PlanSettings; plans: Map<string, ItemPlan>; events: DemandEvent[]; stock: StockItem[];
  /** What the AI said about festivals, and the coming days. Null without a city or an answer. */
  ideas: Ideas[]; weather: Weather | null;
  /** The past days of one item, without today. */
  daysFor: (id: string) => Day[];
  /** How much of one item will probably sell in the coming days. */
  forecastFor: (id: string, ahead: number) => Forecast;
  items: PlanItem[];
};

/**
 * Everything a buying plan stands on, read once for the whole shop. Null when any
 * part could not be read: a plan from half the facts would look right and be wrong.
 */
export async function readPlanData(db: SupabaseClient, owner: string, now: Date, cover?: number): Promise<PlanData | null> {
  const today = istDay(now);
  const start = istDayStart(now, HISTORY_DAYS);
  const [stock, daily, empty, facts, usual, plans, events, expired, costs, deliveries, weather, ideas] = await Promise.all([
    readStock(db, owner), db.rpc("daily_sales", { p_from: istDay(start) }), db.rpc("empty_periods", { p_from: start.toISOString() }), db.rpc("stock_facts"),
    readPlanSettings(db, owner), readItemPlans(db, owner), readEvents(db, owner, today), readExpired(db, owner, today), readCosts(db, owner),
    readDeliveries(db, owner, { size: 200, onlyOpen: true }), readPlace(db, owner).then((place) => place && readWeather(place)), readIdeas(db, owner, today),
  ]);
  if (!stock || !usual || !plans || !events || !expired || !costs || !deliveries || daily.error || empty.error || facts.error) {
    console.error("Buying facts not read", daily.error?.code, empty.error?.code, facts.error?.code);
    return null;
  }

  const settings = { ...usual, cover_days: cover ?? usual.cover_days };
  const sold = daily.data as { open_days: string[]; items: Record<string, Array<[string, number]>> };
  const openDays = new Set(sold.open_days);
  const gone = new Map<string, Array<[number, number]>>();
  for (const [id, from, to] of empty.data as Array<[string, string, string | null]>) gone.set(id, [...(gone.get(id) ?? []), [Date.parse(from), to ? Date.parse(to) : now.getTime()]]);
  const known = facts.data as Record<string, { since: string }>;
  const inbound = new Map<string, number>();
  for (const line of deliveries.flatMap((d) => d.lines)) if (line.itemId) inbound.set(line.itemId, (inbound.get(line.itemId) ?? 0) + line.check.open);

  const daysFor = (id: string) => {
    const since = known[id] ? istDay(new Date(known[id].since)) : today;
    return daysOf({ sales: new Map((sold.items[id] ?? []).map(([day, n]) => [day, Number(n)])), openDays, empty: gone.get(id) ?? [], from: since > istDay(start) ? since : istDay(start), today });
  };
  // The browser tests run on the real date, and a festival would change their numbers. They switch the calendar off.
  const festivals = process.env.FESTIVALS === "off" ? [] : comingFestivals(today);
  const names = new Map(stock.map((item) => [item.id, item.item_name]));
  const eventsFor = (id: string) => [...events, ...outlookEvents({ id, name: names.get(id) ?? "" }, { festivals, ideas, weather })];
  const forecastFor = (id: string, ahead: number) => forecast({ days: daysFor(id), today, ahead, typicalDaily: plans.get(id)?.typical_daily ?? null, events: eventsFor(id) });

  const items = stock.map((item): PlanItem => {
    const own = plans.get(item.id);
    return {
      id: item.id, name: item.item_name, unit: item.unit_type,
      stock: Math.max(0, item.stock_level - (expired.get(item.id) ?? 0)), inbound: inbound.get(item.id) ?? 0,
      forecast: forecastFor(item.id, Math.max(1, (own?.lead_days ?? settings.lead_days) + settings.cover_days)),
      // What the owner typed in last is what the supplier asks now. Otherwise what it really cost the last time.
      cost: own?.buy_price ?? costs.get(item.id) ?? null, price: item.price_per_unit, safetyDays: settings.safety_days,
      pack: own?.pack ?? 0, minimum: own?.minimum ?? 0, room: own?.room ?? null, shelfDays: own?.shelf_days ?? null, reorderLevel: own?.reorder_level ?? null,
      essential: own?.essential ?? false, paused: own?.paused ?? false,
    };
  });
  return { settings, plans, events, ideas, weather, stock, daysFor, forecastFor, items };
}
