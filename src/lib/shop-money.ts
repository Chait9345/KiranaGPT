// Profit, blocked money, slow stock, margins and dates. Every number comes from
// the shop's records. What is not known is counted apart and never guessed.

import { toPaise } from "./money.ts";
import { toThousandths } from "./quantity.ts";

const num = (value: unknown) => (Number.isFinite(Number(value)) ? Number(value) : 0);
const rupee = (paise: number) => Math.round(paise) / 100;

export type Profit = {
  bills: number; sales: number; cash: number; upi: number; udhaar: number;
  /** Udhaar paid back. Money that came in, but not a new sale. */
  paidBack: { cash: number; upi: number };
  /** Cash and UPI from sales and from udhaar paid back. Not what is in the drawer: other money is not recorded. */
  received: number;
  /** Sales minus what those goods cost. Null when no sale had a known cost. */
  gross: number | null;
  cost: number; costedSales: number;
  /** Sales of goods nobody knows the cost of. They are not in the profit. */
  uncostedSales: number;
  /** Money the supplier gave back for goods that were already sold. It is in the profit. */
  supplierCredit: number;
  writtenOff: number; writtenOffUnknown: number; countedShort: number;
  complete: boolean;
};

export function toProfit(facts: Record<string, unknown>): Profit {
  const f = (key: string) => num(facts?.[key]);
  const known = f("costed_sales") > 0;
  return {
    bills: f("bills"), sales: f("sales"), cash: f("cash"), upi: f("upi"), udhaar: f("udhaar"), paidBack: { cash: f("paid_back_cash"), upi: f("paid_back_upi") },
    received: rupee(toPaise(f("cash")) + toPaise(f("upi")) + toPaise(f("paid_back_cash")) + toPaise(f("paid_back_upi"))),
    gross: known ? rupee(toPaise(f("costed_sales")) - toPaise(f("cost")) + toPaise(f("supplier_credit"))) : null,
    cost: rupee(toPaise(f("cost"))), costedSales: f("costed_sales"), uncostedSales: f("uncosted_sales"), supplierCredit: f("supplier_credit"),
    writtenOff: rupee(toPaise(f("written_off"))), writtenOffUnknown: f("written_off_unknown"), countedShort: rupee(toPaise(f("counted_short"))),
    complete: f("uncosted_sales") === 0,
  };
}

export type ItemFacts = { sold: string | null; came: string | null; first: string | null; since: string; costed: number; worth: number };
export type MoneyItem = {
  id: string; name: string; unit: string; stock: number; price: number;
  facts: ItemFacts;
  /** Cost of the last delivery, or typed in. Used for the margin when none of the stock has a cost. */
  lastCost: number | null;
  slowDays: number | null; paused: boolean;
  /** How much the owner says sells in a day. */
  typical?: number | null;
};

/** What the stock cost, as far as that is known. */
export function stockWorth(items: MoneyItem[]) {
  const unknown = items.filter((i) => i.stock > 0 && toThousandths(i.stock) > toThousandths(i.facts.costed));
  return { worth: rupee(items.reduce((sum, i) => sum + toPaise(i.facts.worth), 0)), unknown: unknown.length, items: items.filter((i) => i.stock > 0).length };
}

export type Slow = { id: string; name: string; unit: string; stock: number; lastSold: string | null; days: number; worth: number | null; why: "slow" | "neverSold" };

/**
 * Nothing sold for longer than the owner's limit. An item that came in recently
 * is new, not slow, and seasonal items are left alone.
 */
export function slowStock(items: MoneyItem[], now: Date, usualDays: number): Slow[] {
  const ago = (when: string) => Math.floor((now.getTime() - Date.parse(when)) / 86_400_000);
  return items.flatMap((i): Slow[] => {
    if (i.stock <= 0 || i.paused) return [];
    const limit = i.slowDays ?? usualDays;
    // Since the last sale, or since it can first be seen in the shop. New goods start the count again.
    const start = [i.facts.sold ?? i.facts.first ?? i.facts.since, i.facts.came].filter((d): d is string => Boolean(d)).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
    const days = ago(start);
    if (days < limit) return [];
    return [{ id: i.id, name: i.name, unit: i.unit, stock: i.stock, lastSold: i.facts.sold, days, worth: i.facts.costed > 0 ? i.facts.worth : null, why: i.facts.sold ? "slow" : "neverSold" }];
  }).sort((a, b) => (b.worth ?? -1) - (a.worth ?? -1) || b.days - a.days);
}

export const LOW_MARGIN = 5; // percent of the selling price

export type Margin = { id: string; name: string; unit: string; price: number; cost: number | null; each: number | null; percent: number | null; kind: "good" | "low" | "loss" | "unknown" | "noPrice" };

export function marginOf(price: number, cost: number | null): Pick<Margin, "each" | "percent" | "kind"> {
  if (cost === null) return { each: null, percent: null, kind: "unknown" };
  if (price <= 0) return { each: null, percent: null, kind: "noPrice" };
  const each = rupee(toPaise(price) - cost * 100);
  const percent = Math.round((each / price) * 1000) / 10;
  return { each, percent, kind: each < 0 ? "loss" : percent < LOW_MARGIN ? "low" : "good" };
}
/** The average cost of the stock there is, else of the last delivery. */
export const costOf = (i: MoneyItem): number | null => (i.facts.costed > 0 ? Math.round((i.facts.worth / i.facts.costed) * 10_000) / 10_000 : i.lastCost);
export const margins = (items: MoneyItem[]): Margin[] => items.map((i) => ({ id: i.id, name: i.name, unit: i.unit, price: i.price, cost: costOf(i), ...marginOf(i.price, costOf(i)) }));

export type Batch = { id: string; itemId: string; label: string; expiry: string | null; kind: "expiry" | "best_before"; mrp: number | null; remaining: number; unitCost: number | null };
export type Dated = Batch & { name: string; unit: string; state: "expired" | "soon" | "bestBefore"; days: number; worth: number | null };

/** Goods past their date or close to it. "Best before" may still be sold, but should be looked at. */
export function datedStock(batches: Batch[], items: MoneyItem[], today: string, within: number): Dated[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  return batches.flatMap((b): Dated[] => {
    const item = byId.get(b.itemId);
    if (!item || !b.expiry || b.remaining <= 0) return [];
    const days = Math.round((Date.parse(b.expiry) - Date.parse(today)) / 86_400_000);
    if (days > within) return [];
    const cost = b.unitCost ?? costOf(item);
    return [{ ...b, name: item.name, unit: item.unit, days, state: b.kind === "best_before" ? "bestBefore" : days < 0 ? "expired" : "soon", worth: cost === null ? null : rupee(cost * 100 * b.remaining) }];
  }).sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
}

/** "What if": only arithmetic on numbers from the question and the records. Nothing is changed. */
export function whatIf(item: { price: number; cost: number | null }, change: { price?: number; cost?: number; costBy?: number; priceBy?: number }) {
  const price = change.price ?? item.price + (change.priceBy ?? 0);
  const cost = change.cost ?? (item.cost === null ? null : item.cost + (change.costBy ?? 0));
  return { price: rupee(toPaise(price)), cost: cost === null ? null : rupee(cost * 100), now: marginOf(item.price, item.cost), then: marginOf(price, cost) };
}
