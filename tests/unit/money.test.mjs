import test from "node:test";
import assert from "node:assert/strict";
import { datedStock, marginOf, margins, slowStock, stockWorth, toProfit, whatIf } from "../../src/lib/shop-money.ts";

const now = new Date("2026-12-25T06:00:00Z");
const ago = (days) => new Date(now.getTime() - days * 86_400_000).toISOString();
const item = (id, more = {}, facts = {}) => ({ id, name: id, unit: "pcs", stock: 10, price: 12, lastCost: null, slowDays: null, paused: false, ...more, facts: { sold: null, came: null, first: null, since: ago(90), costed: 0, worth: 0, ...facts } });

test("profit: unknown costs stay out and are named, udhaar is a sale but not money in hand", () => {
  const p = toProfit({ bills: 2, sales: 50, cash: 0, upi: 30, udhaar: 20, costed_sales: 20, cost: 15, uncosted_sales: 30, paid_back_cash: 20, paid_back_upi: 0, supplier_credit: 0, written_off: 0, written_off_unknown: 0, counted_short: 0 });
  assert.deepEqual([p.gross, p.sales, p.received, p.complete], [5, 50, 50, false]);
  assert.equal(toProfit({ sales: 50, uncosted_sales: 50 }).gross, null); // not known is not zero
  assert.equal(toProfit({ sales: 20, costed_sales: 20, cost: 15 }).complete, true);
});

test("margins: per piece and in percent, also when the price is zero or the cost unknown", () => {
  assert.deepEqual(marginOf(10, 7.5), { each: 2.5, percent: 25, kind: "good" });
  assert.deepEqual(marginOf(34, 35), { each: -1, percent: -2.9, kind: "loss" });
  assert.equal(marginOf(100, 97).kind, "low");
  assert.deepEqual([marginOf(0, 5).kind, marginOf(10, null).kind], ["noPrice", "unknown"]);
  assert.equal(margins([item("a", { lastCost: 9 }, { costed: 4, worth: 32 })])[0].cost, 8); // what is really in stock counts first
});

test("slow stock: not new goods, not seasonal ones, and the owner's own limit counts", () => {
  const slow = slowStock([
    item("sold long ago", {}, { sold: ago(40), costed: 10, worth: 70 }), item("sold last week", {}, { sold: ago(6) }), item("new", {}, { came: ago(5), first: ago(5), since: ago(5) }),
    item("restocked", {}, { sold: ago(50), came: ago(3) }), item("rakhi", { paused: true }, { sold: ago(120) }), item("never sold", {}, { since: ago(60) }),
    item("umbrella", { slowDays: 200 }, { sold: ago(100) }), item("empty", { stock: 0 }, { sold: ago(100) }),
  ], now, 30);
  assert.deepEqual(slow.map((s) => [s.id, s.why, s.days, s.worth]), [["sold long ago", "slow", 40, 70], ["never sold", "neverSold", 60, null]]);
});

test("what the stock is worth counts only known costs and says how many are missing", () => {
  assert.deepEqual(stockWorth([item("a", {}, { costed: 10, worth: 75 }), item("b"), item("c", {}, { costed: 4, worth: 20 }), item("d", { stock: 0 })]), { worth: 95, unknown: 2, items: 3 });
});

test("dates: expired, soon and best before are different things", () => {
  const batch = (id, expiry, kind = "expiry", more = {}) => ({ id, itemId: "a", label: "", expiry, kind, mrp: null, remaining: 4, unitCost: 5, ...more });
  const dated = datedStock([batch("old", "2026-12-24"), batch("today", "2026-12-25"), batch("later", "2027-03-01"), batch("bb", "2026-12-01", "best_before"), batch("none", null), batch("unknown cost", "2026-12-30", "expiry", { unitCost: null })], [item("a")], "2026-12-25", 30);
  assert.deepEqual(dated.map((d) => [d.id, d.state, d.days, d.worth]), [["bb", "bestBefore", -24, 20], ["old", "expired", -1, 20], ["today", "soon", 0, 20], ["unknown cost", "soon", 5, null]]);
});

test("what if: arithmetic only", () => {
  assert.deepEqual(whatIf({ price: 160, cost: 140 }, { costBy: 5 }), { price: 160, cost: 145, now: { each: 20, percent: 12.5, kind: "good" }, then: { each: 15, percent: 9.4, kind: "good" } });
  assert.equal(whatIf({ price: 10, cost: null }, { price: 12 }).then.kind, "unknown");
});
