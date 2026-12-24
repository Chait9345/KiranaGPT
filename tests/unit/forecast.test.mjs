import test from "node:test";
import assert from "node:assert/strict";
import { addDays, daysLeft, daysOf, forecast, tryOut } from "../../src/lib/forecast.ts";
import { makePlan, neededOf, planKey, simplePlan } from "../../src/lib/buying-plan.ts";

const today = "2026-12-25";
/** Same numbers every run. */
const random = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const series = (n, sell) => Array.from({ length: n }, (_, i) => { const day = addDays(today, i - n); return { day, sold: Math.max(0, Math.round(sell(i, new Date(`${day}T00:00:00Z`).getUTCDay()))) }; });

test("no sales: no made-up forecast, only what the owner typed in, and it says so", () => {
  const none = forecast({ days: [], today, ahead: 3 });
  assert.deepEqual([none.mode, none.expected, none.from], ["none", null, null]);
  const owner = forecast({ days: series(3, () => 9), today, ahead: 3, typicalDaily: 4 });
  assert.deepEqual([owner.mode, owner.expected, owner.from, owner.low], ["none", 12, "owner", null]);
  assert.equal(daysLeft(10, none), null);
});

test("little history: the plain average, with a wide range and a warning", () => {
  const f = forecast({ days: series(12, (i) => 4 + (i % 3)), today, ahead: 3, typicalDaily: 99 });
  assert.deepEqual([f.mode, f.method, f.from], ["limited", "average28", "sales"]);
  assert.ok(f.expected > 14 && f.expected < 16 && f.low < f.expected && f.high > f.expected && f.warnings.includes("short"));
});

test("days without bills or without stock say nothing about demand", () => {
  const openDays = new Set(["2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23"]);
  const sales = new Map([["2026-12-20", 4], ["2026-12-21", 1], ["2026-12-23", 6]]);
  const at = (text) => Date.parse(text);
  const days = daysOf({ sales, openDays, empty: [[at("2026-12-21T12:00:00+05:30"), at("2026-12-23T08:00:00+05:30")]], from: "2026-12-19", today: "2026-12-25" });
  assert.deepEqual(days.map((d) => [d.day.slice(8), d.sold, d.why]), [
    ["19", null, "closed"], ["20", 4, undefined], ["21", null, "ranOut"], ["22", null, "empty"], ["23", 6, "ranOut"], ["24", null, "closed"],
  ]);
});

test("the future never leaks into a try-out", () => {
  const known = series(60, (i) => (i < 59 ? 5 : 5));
  const changed = known.map((d, i) => (i === 59 ? { ...d, sold: 500 } : d));
  const until = (list) => tryOut(list.slice(0, 59), 1, ["average28", "weekday", "smooth", "rare"]);
  assert.deepEqual(until(known), until(changed));
  // Standing on day 40, only days 0 to 39 may matter: changing later days changes what is compared with, not the guess.
  const guess = (list) => tryOut(list.slice(0, 41), 1, ["average28"], 1)[0].bias;
  assert.equal(guess(known), 0);
  assert.equal(guess(known.map((d, i) => (i === 40 ? { ...d, sold: 8 } : d))), -3);
});

test("the weekday method is chosen when weekends really sell more, and the average when it does not matter", () => {
  const weekend = forecast({ days: series(70, (_, w) => (w === 0 || w === 6 ? 20 : 4)), today, ahead: 1 });
  assert.equal(weekend.method, "weekday");
  assert.ok(weekend.score.mae < tryOut(series(70, (_, w) => (w === 0 || w === 6 ? 20 : 4)), 1, ["average28"])[0].mae);
  assert.equal(forecast({ days: series(70, () => 6), today, ahead: 3 }).method, "average28");
  const rare = forecast({ days: series(84, (i) => (i % 9 === 0 ? 5 : 0)), today, ahead: 7 });
  assert.ok(rare.warnings.includes("rare") && rare.expected > 2 && rare.expected < 6, JSON.stringify(rare));
});

test("a festival changes the forecast only when the owner says by how much", () => {
  const days = series(40, () => 10);
  const plain = forecast({ days, today, ahead: 2 });
  const busy = forecast({ days, today, ahead: 2, events: [{ from: "2026-12-26", to: "2026-12-26", percent: 50 }] });
  assert.deepEqual([plain.expected, plain.extra, busy.expected, busy.extra], [20, 0, 25, 5]);
  assert.ok(busy.warnings.includes("event"));
});

test("the same records give the same forecast", () => {
  const next = random(7);
  const days = series(60, () => 5 + next() * 6);
  assert.deepEqual(forecast({ days, today, ahead: 3 }), forecast({ days: structuredClone(days), today, ahead: 3 }));
});

const known = (expected, days = 3) => ({ mode: "enough", days, expected, low: expected, high: expected, from: "sales", method: "average28", score: null, usableDays: 60, soldDays: 60, warnings: [], extra: 0, version: "1" });
const unknown = { ...known(0), mode: "none", expected: null, from: null };
const item = (id, more = {}) => ({ id, name: id, unit: "pcs", stock: 0, inbound: 0, forecast: known(9), cost: 10, price: 12, safetyDays: 0, pack: 1, minimum: 0, room: null, shelfDays: null, reorderLevel: null, essential: false, paused: false, ...more });
const rupees = (n) => n * 100;
const why = (plan, id) => plan.leftOut.find((x) => x.id === id)?.why;

test("₹5,000 with ₹300 kept back never spends more than ₹4,700", () => {
  const next = random(3);
  for (let round = 0; round < 60; round++) {
    const items = Array.from({ length: 25 }, (_, i) => item(`i${i}`, { cost: Math.round(500 + next() * 40_000) / 100, price: 500, forecast: known(1 + Math.floor(next() * 40)), pack: [1, 6, 12][i % 3], minimum: i % 4 ? 0 : 10, essential: i % 5 === 0 }));
    const plan = makePlan(items, { budget: rupees(5000), reserve: rupees(300) });
    assert.ok(plan.spent <= rupees(4700), String(plan.spent));
    assert.equal(plan.spent, plan.lines.reduce((sum, l) => sum + l.paise, 0));
    for (const line of plan.lines) {
      const source = items.find((x) => x.id === line.id);
      assert.equal(line.quantity % source.pack, 0);
      assert.ok(line.quantity > 0 && line.quantity >= source.minimum && line.quantity <= Math.max(line.wanted, source.minimum));
      assert.ok(line.paise >= Math.round(source.cost * 100 * line.quantity));
    }
    assert.deepEqual(makePlan([...items].reverse(), { budget: rupees(5000), reserve: rupees(300) }), plan); // same facts, same plan
  }
});

test("why something is left out", () => {
  const plan = makePlan([
    item("costless", { cost: null }), item("coming", { inbound: 9 }), item("plenty", { stock: 50 }), item("nothing known", { forecast: unknown }),
    item("level", { forecast: unknown, reorderLevel: 6, stock: 2 }), item("seasonal", { paused: true }), item("full", { room: 0 }),
    item("spoils", { shelfDays: 3, minimum: 100 }), item("dear", { cost: 5000 }),
  ], { budget: rupees(1000), reserve: 0 });
  for (const [id, reason] of Object.entries({ costless: "noCost", coming: "inbound", plenty: "enough", "nothing known": "noDemand", seasonal: "paused", full: "noRoom", spoils: "minimum", dear: "budget" })) assert.equal(why(plan, id), reason, id);
  assert.deepEqual(plan.lines.map((l) => [l.id, l.quantity, l.basis]), [["level", 4, "level"]]);
  assert.equal(plan.leftOut.find((x) => x.id === "costless").needs, 9);
});

test("no money, or too little for the smallest order: an empty plan that says why", () => {
  for (const [budget, reserve] of [[0, 0], [300, 300], [100, 500], [NaN, 0], [-5, 0]]) {
    const plan = makePlan([item("rice")], { budget: rupees(budget), reserve: rupees(reserve) });
    assert.deepEqual([plan.lines.length, plan.spent, why(plan, "rice")], [0, 0, "budget"]);
  }
  assert.equal(why(makePlan([item("tea", { minimum: 24 })], { budget: rupees(200), reserve: 0 }), "tea"), "budget");
});

test("packs, room, grams and goods on their way", () => {
  assert.deepEqual(neededOf(item("a", { pack: 12, forecast: known(13) })).wanted, 24);
  assert.deepEqual(neededOf(item("b", { stock: 2, inbound: 3 })).wanted, 4);
  assert.deepEqual(neededOf(item("c", { unit: "kg", forecast: known(1.3), pack: 0 })).wanted, 1.5);
  assert.deepEqual(neededOf(item("d", { room: 7, pack: 3 })).wanted, 6);
  assert.deepEqual(neededOf(item("e", { safetyDays: 3, shelfDays: 4 })).wanted, 12); // not six days, because it spoils after four
});

test("daily needs are not pushed out by a high margin", () => {
  const plan = makePlan([item("salt", { essential: true, cost: 20, price: 22 }), item("perfume", { cost: 20, price: 40 })], { budget: rupees(180), reserve: 0 });
  assert.deepEqual(plan.lines.map((l) => [l.id, l.quantity]), [["salt", 9]]);
});

test("the owner's own amounts stay, and the rest is planned around them", () => {
  const items = [item("a"), item("b"), item("c")];
  const plan = makePlan(items, { budget: rupees(200), reserve: 0 }, { a: 15, b: 0 });
  assert.deepEqual(plan.lines.map((l) => [l.id, l.quantity]).sort(), [["a", 15], ["c", 5]]);
  assert.equal(makePlan(items, { budget: rupees(100), reserve: 0 }, { a: 15 }).lines.some((l) => l.id === "a"), false); // too dear is too dear
});

test("no better plan exists: compared with trying everything on small shops", () => {
  const next = random(11);
  const value = (x, q) => { const sure = Math.max(0, x.forecast.expected - x.stock); const c = Math.min(q, sure) + 0.4 * Math.max(0, q - sure); const u = x.stock <= 0 || x.stock / (x.forecast.expected / 3) < 1.5; return c * (x.price * 100 + Math.max(0, x.price - x.cost) * 100) * (x.essential ? 3 : 1) * (u ? 1.5 : 1); };
  for (let round = 0; round < 40; round++) {
    const items = Array.from({ length: 4 }, (_, i) => item(`i${i}`, { cost: 5 + Math.floor(next() * 40), price: 50, forecast: known(2 + Math.floor(next() * 4)), stock: Math.floor(next() * 3), essential: i === 0 }));
    const limit = 60 + Math.floor(next() * 200);
    const plan = makePlan(items, { budget: rupees(limit), reserve: 0 });
    let best = 0;
    const walk = (i, left, sum) => { if (i === items.length) { best = Math.max(best, sum); return; } const need = neededOf(items[i]); const most = typeof need === "object" ? need.wanted : 0; for (let q = 0; q <= most && q * items[i].cost <= left; q++) walk(i + 1, left - q * items[i].cost, sum + value(items[i], q)); };
    walk(0, limit, 0);
    const ours = plan.lines.reduce((sum, l) => sum + value(items.find((x) => x.id === l.id), l.quantity), 0);
    assert.ok(Math.abs(ours - best) < 1, `${ours} of ${best}`);
  }
});

test("a plan notices when stock or price changed", () => {
  const line = { id: "a", stock: 1, inbound: 0, cost: 10 };
  for (const change of [{ stock: 2 }, { cost: 10.5 }, { inbound: 1 }]) assert.notEqual(planKey([line]), planKey([{ ...line, ...change }]));
  assert.ok(simplePlan([item("a")], rupees(1000)).length === 1);
});

test("2,000 items with a big budget are planned quickly", () => {
  const next = random(5);
  const items = Array.from({ length: 2000 }, (_, i) => item(`i${i}`, { cost: 5 + next() * 300, price: 350, forecast: known(1 + Math.floor(next() * 30)) }));
  const started = performance.now();
  const plan = makePlan(items, { budget: rupees(50_000), reserve: rupees(2000) });
  assert.ok(plan.spent <= rupees(48_000));
  assert.ok(performance.now() - started < 5000, `${performance.now() - started} ms`);
});

test("when an item suddenly sells twice as much, the weeks before stop counting", () => {
  const f = forecast({ days: series(60, (i) => (i < 50 ? 10 : 20) + (i % 3)), today, ahead: 3 });
  assert.ok(f.expected > 60 && f.expected < 66, String(f.expected));
  assert.ok(forecast({ days: series(60, (i) => 10 + (i % 3) + (i === 58 ? 8 : 0)), today, ahead: 3 }).expected < 37); // one good day is not a change
});
