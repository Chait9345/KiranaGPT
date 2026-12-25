"use server";

import { revalidatePath } from "next/cache";

import { aiErrorCode, type AiErrorCode } from "@/lib/ai";
import { logAi, requireAiAccess } from "@/lib/ai-access";
import { factsKey, keepNote, readNote } from "@/lib/ai-notes";
import { saveCost } from "@/lib/costs";
import { getLocale } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { FESTIVALS, type Ideas } from "@/lib/outlook";
import { festivalGoods, guessDaily, plainGuess } from "@/lib/outlook-ai";
import { readPlanData } from "@/lib/plan-data";
import { readStock } from "@/lib/shop-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Failed = { ok: false; error: AiErrorCode | "signin" | "shopData" | "bad" };

/** What to stock for a festival. A festival from the calendar has its own dates; for anything else the owner gives the day. */
export async function askFestival(input: { id?: string; name?: string; day?: string }): Promise<{ ok: true; ideas: Ideas } | Failed> {
  const known = FESTIVALS.find((f) => f.id === input?.id);
  const name = known?.en ?? String(input?.name ?? "").trim().slice(0, 60);
  const day = known?.from ?? String(input?.day ?? "");
  if (!name || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return { ok: false, error: "bad" };
  const access = await requireAiAccess();
  if (!access.ok) return access;
  const [locale, stock] = await Promise.all([getLocale(), readStock(access.db, access.user.id)]);
  if (!stock) return { ok: false, error: "shopData" };

  const items = stock.map((i) => ({ id: i.id, name: i.item_name, unit: i.unit_type, price: i.price_per_unit }));
  const kind = `festival:${known?.id ?? factsKey([name.toLowerCase(), day]).slice(0, 16)}`;
  const key = factsKey([locale, name, day, items.map((i) => [i.id, i.name])]);
  const before = await readNote<Ideas>(access.db, access.user.id, kind, key);
  if (before) return { ok: true, ideas: before };
  try {
    const goods = await festivalGoods(name, items, locale, logAi(access, "festival"));
    const ideas: Ideas = { name: known ? known[locale] : name, from: day, to: known?.to ?? day, before: known?.before ?? 4, lang: locale, goods };
    if (goods.length) await keepNote(access.db, access.user.id, kind, key, ideas);
    for (const path of ["/plan", "/dashboard"]) revalidatePath(path);
    return { ok: true, ideas };
  } catch (error) {
    return { ok: false, error: aiErrorCode(error) };
  }
}

/** A first guess for every item without sales and without the owner's own number. Nothing is saved here. */
export async function guessSales(): Promise<{ ok: true; guesses: Record<string, number>; byAi: boolean } | Failed> {
  const access = await requireAiAccess();
  if (!access.ok) return access;
  const data = await readPlanData(access.db, access.user.id, new Date());
  if (!data) return { ok: false, error: "shopData" };
  const unknown = data.items.filter((item) => item.forecast.from === null).map(({ id, name, unit, price, stock }) => ({ id, name, unit, price, stock }));
  if (!unknown.length) return { ok: true, guesses: {}, byAi: false };
  const found = await guessDaily(unknown, logAi(access, "guess")).catch(() => new Map<string, number>());
  return { ok: true, byAi: found.size > 0, guesses: Object.fromEntries(unknown.map((item) => [item.id, found.get(item.id) ?? plainGuess(item.stock)])) };
}

export type SetupState = { ok: boolean; saved?: number; error?: "signin" | "notSaved"; bad?: string };

/** Every box on the page at once. Only what was changed is written. An empty box means "not known". */
export async function saveSetup(rows: Array<{ id: string; cost: string; daily: string; low: string; guess: boolean }>): Promise<SetupState> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const read = (raw: string, most: number, places: number) => {
    const text = String(raw ?? "").trim();
    if (!text || Number(text) === 0) return null;
    return new RegExp(`^\\d+(\\.\\d{1,${places}})?$`).test(text) && Number(text) <= most ? Number(text) : undefined;
  };
  const ready = [];
  for (const row of (Array.isArray(rows) ? rows : []).slice(0, 1000)) {
    const [cost, daily, low] = [read(row?.cost, 1_000_000, 2), read(row?.daily, 100_000, 3), read(row?.low, 1_000_000, 3)];
    if (!isId(row?.id) || cost === undefined || daily === undefined || low === undefined) return { ok: false, bad: String(row?.id ?? "") };
    ready.push({ id: row.id, extras: { buy_price: cost, typical_daily: daily, reorder_level: low, typical_guess: daily !== null && row.guess === true } });
  }
  let saved = 0;
  for (let i = 0; i < ready.length; i += 10) {
    const done = await Promise.all(ready.slice(i, i + 10).map(({ id, extras }) => saveCost(db, user.id, id, extras)));
    saved += done.filter(Boolean).length;
  }
  for (const path of ["/inventory", "/plan", "/money", "/dashboard", "/insights"]) revalidatePath(path);
  return saved === ready.length ? { ok: true, saved } : { ok: false, error: "notSaved" };
}
