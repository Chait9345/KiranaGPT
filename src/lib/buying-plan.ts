// What to buy with the money there is. Only arithmetic: no AI, never a made-up
// price, never a rupee over the budget. All money is in whole paise.

import type { Forecast } from "./forecast.ts";
import { toPaise } from "./money.ts";
import { smallUnit, toThousandths } from "./quantity.ts";

export type PlanItem = {
  id: string; name: string; unit: string;
  /** What can really be sold: without goods past their expiry date. */
  stock: number;
  /** Goods the supplier still owes on a bill that is already in the app. */
  inbound: number;
  /** For the days the purchase must last: until the supplier comes, plus until the next purchase. */
  forecast: Forecast;
  /** Rupees for one, from the last delivery or typed in by the owner. Null when nobody knows. */
  cost: number | null;
  price: number;
  safetyDays: number;
  /** Comes in packs of this many. */
  pack: number;
  /** The least the supplier delivers. */
  minimum: number;
  /** The most there is room for. */
  room: number | null;
  /** Goods must be sold within this many days. */
  shelfDays: number | null;
  /** Used without any sales or estimate: order when fewer are left. */
  reorderLevel: number | null;
  essential: boolean;
  /** Seasonal, or left out by the owner on purpose. */
  paused: boolean;
};

export type LeftOut = "paused" | "noDemand" | "enough" | "inbound" | "noCost" | "noRoom" | "minimum" | "budget";
export type PlanLine = {
  id: string; name: string; unit: string; quantity: number; pack: number; cost: number; paise: number;
  /** What was asked for before looking at the money. */
  wanted: number;
  stock: number; inbound: number; expected: number | null; days: number;
  basis: "sales" | "owner" | "level"; mode: Forecast["mode"]; usableDays: number; essential: boolean;
  /** Runs out before a new delivery could come. */
  urgent: boolean;
  /** Costs more than it sells for. Set only when it does. */
  loss?: true;
};
export type Plan = {
  budget: number; reserve: number;
  /** The most that may be spent. */
  limit: number;
  spent: number;
  lines: PlanLine[];
  leftOut: Array<{ id: string; name: string; why: LeftOut; needs?: number }>;
  version: string;
};

export const PLAN_VERSION = "1";
const MOST_STEPS = 6000; // the money is looked at in steps of a rupee, or bigger ones for a big budget
const MOST_CHOICES = 40;

const upTo = (n: number, pack: number) => Math.ceil((toThousandths(n) - 1e-6) / toThousandths(pack)) * pack;
const downTo = (n: number, pack: number) => Math.floor((toThousandths(n) + 1e-6) / toThousandths(pack)) * pack;
const tidy = (n: number) => toThousandths(n) / 1000;

/** How much of one item is missing, before looking at the money. */
export function neededOf(item: PlanItem): { wanted: number; sure: number; basis: PlanLine["basis"] } | LeftOut {
  if (item.paused) return "paused";
  const { expected, days, from } = item.forecast;
  const pack = item.pack > 0 ? item.pack : smallUnit(item.unit) ? 0.5 : 1;
  const have = item.stock + item.inbound;
  let target: number, sure: number, basis: PlanLine["basis"];
  if (expected !== null && from) {
    const perDay = expected / days;
    const cover = item.shelfDays ? Math.min(days + item.safetyDays, item.shelfDays) : days + item.safetyDays;
    [target, sure, basis] = [perDay * cover, perDay * Math.min(days, cover), from];
  } else if (item.reorderLevel !== null && item.reorderLevel > 0) {
    [target, sure, basis] = [item.stock < item.reorderLevel ? item.reorderLevel : 0, item.reorderLevel, "level"];
    if (item.stock >= item.reorderLevel) return "enough";
  } else return "noDemand";

  const gap = target - have;
  if (gap <= 1e-9) return target - item.stock > 1e-9 ? "inbound" : "enough";
  let wanted = upTo(gap, pack);
  if (item.room !== null) {
    wanted = Math.min(wanted, downTo(item.room - have, pack));
    if (wanted <= 0) return "noRoom";
  }
  if (wanted < item.minimum) {
    wanted = upTo(item.minimum, pack);
    // Rather nothing than goods that spoil or do not fit.
    const most = item.shelfDays && expected ? (expected / days) * item.shelfDays - have : Infinity;
    if ((item.room !== null && have + wanted > item.room) || wanted > most) return "minimum";
  }
  return { wanted: tidy(wanted), sure: Math.max(0, sure - have), basis };
}

/**
 * What one more pack is worth to the shop, in paise: the sales it saves, plus
 * what is earned on them when the cost is known. Goods for the expected sales
 * count in full, the safety stock on top four tenths. Items the owner calls
 * essential count three times, so a high margin never pushes out the daily needs.
 * Items that run out before the next delivery count half as much again.
 */
function worth(item: PlanItem, quantity: number, sure: number, urgent: boolean): number {
  const covered = Math.min(quantity, sure) + 0.4 * Math.max(0, quantity - sure);
  const each = toPaise(item.price) + Math.max(0, toPaise(item.price) - toPaise(item.cost!));
  return covered * Math.max(each, 1) * (item.essential ? 3 : 1) * (urgent ? 1.5 : 1);
}

/**
 * Never spends more than budget minus reserve. Up to ₹6,000 the money is looked
 * at rupee by rupee, above that in bigger steps, and an item with very many
 * possible amounts is tried in 40 of them. So it is the best plan for a small
 * budget and very close to it for a big one.
 */
export function makePlan(items: PlanItem[], money: { budget: number; reserve: number }, fixed: Record<string, number> = {}): Plan {
  const [budget, reserve] = [money.budget, money.reserve].map((n) => Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));
  const limit = Math.max(0, budget - reserve);
  const leftOut: Plan["leftOut"] = [];
  type Choice = { quantity: number; paise: number; worth: number };
  const wants: Array<{ item: PlanItem; line: Omit<PlanLine, "quantity" | "paise">; choices: Choice[] }> = [];

  for (const item of [...items].sort((a, b) => a.id.localeCompare(b.id))) {
    const own = fixed[item.id];
    if (own === 0) { leftOut.push({ id: item.id, name: item.name, why: "paused" }); continue; }
    let need = neededOf(item);
    if (own > 0) need = { wanted: own, sure: own, basis: typeof need === "object" ? need.basis : item.forecast.from ?? "level" };
    if (typeof need === "string") { leftOut.push({ id: item.id, name: item.name, why: need }); continue; }
    if (item.cost === null || !(item.cost > 0)) { leftOut.push({ id: item.id, name: item.name, why: "noCost", needs: need.wanted }); continue; }
    const pack = own > 0 ? own : item.pack > 0 ? item.pack : smallUnit(item.unit) ? 0.5 : 1;
    const least = own > 0 ? own : Math.max(pack, upTo(item.minimum, pack));
    const perDay = item.forecast.expected ? item.forecast.expected / item.forecast.days : 0;
    const urgent = item.stock <= 0 || (perDay > 0 && (item.stock + item.inbound) / perDay < item.forecast.days / 2);
    const count = Math.round((need.wanted - least) / pack) + 1;
    const step = Math.max(1, Math.ceil(count / MOST_CHOICES));
    const choices: Choice[] = [];
    for (let i = 0; i < count; i += step) choices.push({ quantity: tidy(least + i * pack), paise: 0, worth: 0 });
    if (choices.at(-1)?.quantity !== need.wanted) choices.push({ quantity: need.wanted, paise: 0, worth: 0 });
    for (const choice of choices) {
      choice.paise = Math.ceil((toPaise(item.cost) * toThousandths(choice.quantity)) / 1000);
      choice.worth = worth(item, choice.quantity, need.sure, urgent);
    }
    wants.push({
      item, choices, line: { id: item.id, name: item.name, unit: item.unit, pack, cost: item.cost, wanted: need.wanted, stock: item.stock, inbound: item.inbound,
        expected: item.forecast.expected, days: item.forecast.days, basis: need.basis, mode: item.forecast.mode, usableDays: item.forecast.usableDays, essential: item.essential, urgent, ...(toPaise(item.cost) > toPaise(item.price) ? { loss: true as const } : {}) },
    });
  }

  // Each item once, with one of its possible amounts, for the most worth within the money (a multiple-choice knapsack).
  // What the owner typed in goes first and is only left out when it cannot be paid for.
  let free = limit;
  const chosen = new Map<string, Choice>();
  for (const want of wants.filter(({ item }) => fixed[item.id] > 0)) {
    if (want.choices[0].paise <= free) { chosen.set(want.item.id, want.choices[0]); free -= want.choices[0].paise; }
  }
  const open = wants.filter(({ item }) => !(fixed[item.id] > 0));
  const grid = Math.max(100, Math.ceil(free / MOST_STEPS / 100) * 100);
  const steps = Math.floor(free / grid);
  let best = new Float64Array(steps + 1);
  const picks = open.map(({ choices }) => {
    const next = Float64Array.from(best), pick = new Uint8Array(steps + 1);
    choices.forEach((choice, n) => {
      const size = Math.ceil(choice.paise / grid);
      for (let left = size; left <= steps; left++) {
        const value = best[left - size] + choice.worth;
        if (value > next[left] + 1e-6) { next[left] = value; pick[left] = n + 1; }
      }
    });
    best = next;
    return pick;
  });
  for (let i = open.length - 1, left = steps; i >= 0; i--) {
    const n = picks[i][left];
    if (!n) continue;
    const choice = open[i].choices[n - 1];
    chosen.set(open[i].item.id, choice);
    left -= Math.ceil(choice.paise / grid);
  }
  // Rounding up to whole steps can leave a little money over. It is used while something still fits.
  let spent = [...chosen.values()].reduce((sum, c) => sum + c.paise, 0);
  for (let more = true; more;) {
    more = false;
    let top: { id: string; choice: Choice; gain: number; extra: number } | null = null;
    for (const { item, choices } of open) {
      const now = chosen.get(item.id);
      for (const choice of choices) {
        const extra = choice.paise - (now?.paise ?? 0), gain = choice.worth - (now?.worth ?? 0);
        if (extra > 0 && gain > 0 && spent + extra <= limit && (!top || gain / extra > top.gain / top.extra)) top = { id: item.id, choice, gain, extra };
      }
    }
    if (top) { chosen.set(top.id, top.choice); spent += top.extra; more = true; }
  }

  const lines: PlanLine[] = [];
  for (const { item, line } of wants) {
    const choice = chosen.get(item.id);
    if (choice) lines.push({ ...line, quantity: choice.quantity, paise: choice.paise });
    else leftOut.push({ id: item.id, name: item.name, why: "budget", needs: line.wanted });
  }
  lines.sort((a, b) => Number(b.urgent) - Number(a.urgent) || Number(b.essential) - Number(a.essential) || b.paise - a.paise || a.name.localeCompare(b.name));
  return { budget, reserve, limit, spent: lines.reduce((sum, l) => sum + l.paise, 0), lines, leftOut, version: PLAN_VERSION };
}

/** What a shop without this plan might do: buy the emptiest first until the money is gone. Only for comparing. */
export function simplePlan(items: PlanItem[], limit: number): Array<{ id: string; quantity: number; paise: number }> {
  let left = limit;
  return items.map((item) => ({ item, need: neededOf(item) })).filter((x): x is { item: PlanItem; need: { wanted: number; sure: number; basis: PlanLine["basis"] } } => typeof x.need === "object" && x.item.cost !== null)
    .sort((a, b) => a.item.stock - b.item.stock || a.item.id.localeCompare(b.item.id)).flatMap(({ item, need }) => {
      const paise = Math.ceil((toPaise(item.cost!) * toThousandths(need.wanted)) / 1000);
      if (paise > left) return [];
      left -= paise;
      return [{ id: item.id, quantity: need.wanted, paise }];
    });
}

/** The facts a plan stands on. When they change before it is approved, it has to be looked at again. */
export const planKey = (lines: Array<Pick<PlanLine, "id" | "stock" | "inbound" | "cost">>): string =>
  lines.map((l) => `${l.id}:${toThousandths(l.stock)}:${toThousandths(l.inbound)}:${toPaise(l.cost)}`).sort().join("|");
