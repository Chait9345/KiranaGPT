// How good are the forecast and the buying plan? Made-up shops only, the same
// ones every run. No AI and no internet:
//   npm run eval:forecast
//
// The last 28 days of each series are a test the forecast never saw: standing on
// each of those days it knows only the days before.
import { addDays, daysOf, forecast } from "../../src/lib/forecast.ts";
import { makePlan, simplePlan } from "../../src/lib/buying-plan.ts";

const TODAY = "2026-12-25", DAYS = 120, TEST = 28, SERIES = 60;
export const random = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
/** A whole number around `mean`, the way customers come: sometimes none, sometimes many. */
export function poisson(mean, next) {
  if (mean <= 0) return 0;
  if (mean > 40) return Math.max(0, Math.round(mean + Math.sqrt(mean) * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next())));
  const limit = Math.exp(-mean);
  let n = 0;
  for (let p = next(); p > limit; p *= next()) n++;
  return n;
}
const weekend = (i) => [0, 6].includes(new Date(Date.parse(`${addDays(TODAY, i - DAYS)}T00:00:00Z`)).getUTCDay());
/** How much people want on day i, on average. */
export const SHAPES = {
  "steady": (base) => () => base,
  "growing by half in 4 months": (base) => (i) => base * (0.8 + (0.4 * i) / DAYS),
  "falling by a third in 4 months": (base) => (i) => base * (1.2 - (0.4 * i) / DAYS),
  "doubles in the last weeks": (base) => (i) => base * (i < 95 ? 1 : 2),
  "busy weekends": (base) => (i) => base * (weekend(i) ? 2 : 0.6),
  "sells on few days": (base) => (i, next) => (next() < 0.2 ? base * 2 : 0),
};
const WAYS = {
  "this app": (days, today, ahead) => forecast({ days, today, ahead }),
  "average of 28 days": (days, _, ahead) => simple(days, 28, ahead),
  "average of 7 days": (days, _, ahead) => simple(days, 7, ahead),
  "same as the last days": (days, _, ahead) => simple(days, ahead, ahead),
};
/** What a notebook would say: missing days count as nothing sold. */
const simple = (days, n, ahead) => { const recent = days.slice(-n); return { expected: (recent.reduce((s, d) => s + (d.sold ?? 0), 0) / Math.max(1, recent.length)) * ahead }; };

function measure(shape, { ahead, emptyEvery = 0, closed = 0 }) {
  const result = Object.fromEntries(Object.keys(WAYS).map((name) => [name, { off: 0, real: 0, signed: 0, inside: 0, n: 0, none: 0 }]));
  for (let s = 0; s < SERIES; s++) {
    const next = random(1000 + s * 7919);
    const want = SHAPES[shape]([2, 6, 20][s % 3]);
    const wanted = Array.from({ length: DAYS }, (_, i) => poisson(want(i, next), next));
    const shut = Array.from({ length: DAYS }, () => next() < closed);
    // Out of stock for a day and a half now and then: what is sold is less than what was wanted.
    const empty = Array.from({ length: DAYS }, (_, i) => emptyEvery > 0 && (i + s) % emptyEvery < 2);
    const all = daysOf({
      sales: new Map(wanted.flatMap((n, i) => (n && !shut[i] && !empty[i] ? [[addDays(TODAY, i - DAYS), n]] : []))), openDays: new Set(shut.flatMap((x, i) => (x ? [] : [addDays(TODAY, i - DAYS)]))),
      empty: empty.flatMap((x, i) => (x ? [[Date.parse(`${addDays(TODAY, i - DAYS)}T00:00:00+05:30`), Date.parse(`${addDays(TODAY, i - DAYS + 1)}T00:00:00+05:30`)]] : [])), from: addDays(TODAY, -DAYS), today: TODAY,
    });
    for (let i = DAYS - TEST; i + ahead <= DAYS; i++) {
      const real = wanted.slice(i, i + ahead).reduce((a, b) => a + b, 0);
      for (const [name, way] of Object.entries(WAYS)) {
        const f = way(all.slice(0, i), addDays(TODAY, i - DAYS), ahead), r = result[name];
        if (f.expected === null) { r.none++; continue; }
        r.off += Math.abs(f.expected - real); r.signed += f.expected - real; r.real += real; r.n++;
        if (f.low !== undefined && real >= f.low - 1e-9 && real <= f.high + 1e-9) r.inside++;
      }
    }
  }
  return Object.fromEntries(Object.entries(result).map(([name, r]) => [name, { wape: r.off / r.real, bias: r.signed / r.real, inside: name === "this app" ? r.inside / r.n : null }]));
}

export function forecastRows() {
  const rows = [];
  for (const ahead of [3, 7]) {
    for (const shape of Object.keys(SHAPES)) rows.push([shape, ahead, measure(shape, { ahead })]);
    rows.push(["steady, but often out of stock", ahead, measure("steady", { ahead, emptyEvery: 7 })]);
    rows.push(["steady, no bills on every fifth day", ahead, measure("steady", { ahead, closed: 0.2 })]);
  }
  return rows;
}

/** Shops with 60 items. Both plans see the same facts, then the customers come. */
export function planRows() {
  const rows = [];
  for (const budget of [2000, 5000, 10_000]) {
    const sum = { ours: blank(), simple: blank() };
    for (let s = 0; s < 40; s++) {
      const next = random(5000 + s * 104729);
      const items = [], truth = new Map();
      for (let i = 0; i < 60; i++) {
        const base = 0.5 + next() * 7, cost = Math.round(500 + next() * 15_000) / 100, pack = [1, 6, 12][Math.floor(next() * 3)], days = 4;
        const history = Array.from({ length: 60 }, (_, d) => ({ day: addDays(TODAY, d - 60), sold: poisson(base, next) }));
        const f = forecast({ days: history, today: TODAY, ahead: days });
        items.push({ id: `i${i}`, name: `i${i}`, unit: "pcs", stock: Math.floor(next() * base * 5), inbound: 0, forecast: f, cost, price: Math.round(cost * (1.05 + next() * 0.3) * 100) / 100, safetyDays: 1, pack, minimum: 0, room: null, shelfDays: null, reorderLevel: null, essential: i % 6 === 0, paused: false });
        truth.set(`i${i}`, Array.from({ length: 18 }, () => poisson(base, next)));
      }
      const limit = budget * 90; // a tenth is kept back
      const started = performance.now();
      const plan = makePlan(items, { budget: budget * 100, reserve: budget * 10 });
      sum.ours.ms.push(performance.now() - started);
      judge(sum.ours, items, truth, plan.lines, limit);
      judge(sum.simple, items, truth, simplePlan(items, limit), limit);
    }
    rows.push([budget, sum.ours, sum.simple]);
  }
  return rows;
}
const blank = () => ({ over: 0, packs: 0, wanted: 0, served: 0, dailyWanted: 0, dailyServed: 0, missed: 0, earned: 0, spent: 0, idle: 0, ms: [] });
function judge(sum, items, truth, lines, limit) {
  const bought = new Map(lines.map((l) => [l.id, l.quantity]));
  const spent = lines.reduce((s, l) => s + l.paise, 0);
  if (spent > limit) sum.over++;
  sum.spent += spent / 100;
  for (const item of items) {
    const n = bought.get(item.id) ?? 0;
    if (n % item.pack) sum.packs++;
    const soon = truth.get(item.id).slice(0, 4).reduce((a, b) => a + b, 0), long = truth.get(item.id).reduce((a, b) => a + b, 0);
    const served = Math.min(soon, item.stock + n);
    sum.wanted += soon; sum.served += served; sum.missed += (soon - served) * item.price; sum.earned += (served - Math.min(soon, item.stock)) * (item.price - item.cost);
    if (item.essential) { sum.dailyWanted += soon; sum.dailyServed += served; }
    sum.idle += Math.max(0, Math.min(n, item.stock + n - long)) * item.cost; // still there after 18 days
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const pct = (n) => `${Math.round(n * 100)}%`;
  console.log("| What the item does | Days ahead | This app | 28-day average | 7-day average | Same as last days | Too high (+) or low (-) | Inside the range |\n|---|---|---|---|---|---|---|---|");
  for (const [shape, ahead, r] of forecastRows()) console.log(`| ${shape} | ${ahead} | ${Object.values(r).map((x) => pct(x.wape)).join(" | ")} | ${r["this app"].bias > 0 ? "+" : ""}${pct(r["this app"].bias)} | ${pct(r["this app"].inside)} |`);
  console.log("\n| Budget | Plan | Over the money | Broken packs | Wants served | Daily needs served | Sales missed | Earned on what was bought | Spent | Still unsold after 18 days | Slowest |\n|---|---|---|---|---|---|---|---|---|---|---|");
  for (const [budget, ours, simple] of planRows()) for (const [name, r] of [["this app", ours], ["emptiest first", simple]]) console.log(`| ₹${budget.toLocaleString("en-IN")} | ${name} | ${r.over} | ${r.packs} | ${pct(r.served / r.wanted)} | ${pct(r.dailyServed / r.dailyWanted)} | ₹${Math.round(r.missed / 40)} | ₹${Math.round(r.earned / 40)} | ₹${Math.round(r.spent / 40)} | ₹${Math.round(r.idle / 40)} | ${r.ms.length ? `${Math.max(...r.ms).toFixed(0)} ms` : ""} |`);
}
