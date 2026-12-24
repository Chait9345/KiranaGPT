import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addCustomer, addItem, freshDatabase, shopA, shopB, sqlFile } from "./harness.mjs";

const rpc = (db, shop, name, ...values) => db.as(shop, async (s) => (await s.query(`select public.${name}(${values.map((_, i) => `$${i + 1}`).join(", ")}) r`, values)).rows[0].r);
let billNo = 0;
const line = (item, more = {}) => ({ inventory_id: item, bill_text: "X", bill_key: "x", paid: 10, free: 0, counted: 10, damaged: 0, amount: 90, cost: 90, ...more });
const receive = (db, shop, lines, request = randomUUID()) => rpc(db, shop, "save_delivery",
  JSON.stringify({ supplier: "Sample", supplier_key: "sample", bill_no: String(++billNo), bill_key: String(billNo), bill_date: "2026-12-24", bill_total: 90, from_photo: false }), JSON.stringify(lines), request);
const sell = (db, shop, items, pay = "cash", customer = null, request = randomUUID()) =>
  rpc(db, shop, "checkout_sale", shop, JSON.stringify(items.map(([id, quantity, price]) => ({ inventory_id: id, quantity, price_per_unit: price }))), pay, customer, request);
const now = async (db, item) => { const r = await db.one("select stock_level::float s, costed_qty::float q, costed_value::float v from public.inventory where id = $1", [item]); return [r.s, r.q, r.v]; };
const facts = (db, shop) => rpc(db, shop, "money_facts", "2000-01-01", "2100-01-01");
const batches = async (db, item) => (await db.query("select remaining::float r from public.batches where inventory_id = $1 order by expiry, created_at", [item])).rows.map((b) => b.r);
/** Everything that ever came in is still in the shop, was sold, was thrown away or was paid back. */
async function addsUp(db, item) {
  const moves = (await db.query("select kind, cost::float c, (detail->>'left')::float l, (detail->>'known')::float k from public.stock_moves where inventory_id = $1", [item])).rows;
  const [, , value] = await now(db, item);
  const sum = moves.reduce((all, m) => all + (m.c ?? 0) - (m.k ?? 0), 0);
  assert.ok(Math.abs(sum - value) < 0.001, `moves ${sum}, stock ${value}`);
}

test("what goods cost, from the delivery to the profit", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("the example: 12 packs for ₹90, two sold at ₹10, on udhaar, paid back later", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    const buyer = await addCustomer(db, shopA);
    await receive(db, shopA, [line(item, { paid: 10, free: 2, counted: 12 })]);
    assert.deepEqual(await now(db, item), [12, 12, 90]);
    const sale = await sell(db, shopA, [[item, 2, 10]], "udhaar", buyer);
    assert.equal(Number(sale.items[0].cost), 15);
    assert.deepEqual(await now(db, item), [10, 10, 75]);
    let f = await facts(db, shopA);
    assert.deepEqual([f.sales, f.costed_sales, f.cost, f.uncosted_sales, f.cash, f.upi, f.udhaar, f.paid_back_cash].map(Number), [20, 20, 15, 0, 0, 0, 20, 0]);
    await rpc(db, shopA, "record_payment", buyer, 20, "cash", randomUUID());
    f = await facts(db, shopA);
    assert.deepEqual([f.sales, f.cost, f.cash, f.paid_back_cash].map(Number), [20, 15, 0, 20]); // paid back is not a second sale
    await rpc(db, shopA, "cancel_sale", sale.bill_id).catch((e) => assert.match(e.message, /Balance is less/));
  });

  await t.test("stock without a cost is sold first, and its profit stays unknown", async () => {
    const item = await addItem(db, shopA, { stock_level: 5 });
    await receive(db, shopA, [line(item)]);
    assert.deepEqual(await now(db, item), [15, 10, 90]);
    assert.equal((await sell(db, shopA, [[item, 3, 10]])).items[0].cost, null);
    assert.equal((await sell(db, shopA, [[item, 4, 10]])).items[0].cost, null); // two without a cost and two with
    assert.deepEqual(await now(db, item), [8, 8, 72]);
    assert.equal(Number((await sell(db, shopA, [[item, 1, 10]])).items[0].cost), 9);
    await addsUp(db, item);
  });

  await t.test("the owner can say what old stock cost, once", async () => {
    const item = await addItem(db, shopA, { stock_level: 4 });
    await rpc(db, shopA, "set_stock_cost", item, 7.5);
    assert.deepEqual(await now(db, item), [4, 4, 30]);
    await assert.rejects(rpc(db, shopA, "set_stock_cost", item, 9), /already known/);
    for (const wrong of [0, -1, 1.234, null]) await assert.rejects(rpc(db, shopA, "set_stock_cost", item, wrong), /Check amount/);
    await addsUp(db, item);
  });

  await t.test("the average moves with each delivery, and a cancelled bill brings its own cost back", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    await receive(db, shopA, [line(item, { cost: 100, amount: 100 })]);
    await receive(db, shopA, [line(item, { cost: 140, amount: 140 })]);
    const sale = await sell(db, shopA, [[item, 5, 10]]);
    assert.equal(Number(sale.items[0].cost), 60);
    await receive(db, shopA, [line(item, { cost: 200, amount: 200 })]);
    await rpc(db, shopA, "cancel_sale", sale.bill_id);
    assert.deepEqual(await now(db, item), [30, 30, 440]);
    await addsUp(db, item);
  });

  await t.test("missing packs that come later cost nothing extra, money back lowers the cost", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    const { delivery_id } = await receive(db, shopA, [line(item, { paid: 10, free: 2, counted: 10 })]);
    await sell(db, shopA, [[item, 1, 10]]);
    const { id } = await db.one("select id from public.delivery_lines where delivery_id = $1", [delivery_id]);
    const fix = await rpc(db, shopA, "fix_delivery_line", id, "replaced", 1, null, randomUUID());
    assert.deepEqual(await now(db, item), [10, 10, 81]);
    const credit = await rpc(db, shopA, "fix_delivery_line", id, "credit", 1, 7.5, randomUUID());
    assert.deepEqual(await now(db, item), [10, 10, 73.5]);
    await rpc(db, shopA, "undo_delivery_fix", credit.fix_id);
    await rpc(db, shopA, "undo_delivery_fix", fix.fix_id);
    assert.deepEqual(await now(db, item), [9, 9, 81]);
    await addsUp(db, item);
  });

  await t.test("money back after everything is sold is not lost, and none came at first still gets its cost", async () => {
    const item = await addItem(db, shopB, { stock_level: 0 });
    const { delivery_id } = await receive(db, shopB, [line(item, { paid: 10, counted: 9, damaged: 0 })]);
    await sell(db, shopB, [[item, 9, 10]]);
    const { id } = await db.one("select id from public.delivery_lines where delivery_id = $1", [delivery_id]);
    const credit = await rpc(db, shopB, "fix_delivery_line", id, "credit", 1, 9, randomUUID());
    assert.equal(Number((await facts(db, shopB)).supplier_credit), 9);
    await rpc(db, shopB, "undo_delivery_fix", credit.fix_id);
    assert.equal(Number((await facts(db, shopB)).supplier_credit), 0);

    const late = await addItem(db, shopB, { stock_level: 0 });
    const second = await receive(db, shopB, [line(late, { counted: 0 })]);
    const { id: missing } = await db.one("select id from public.delivery_lines where delivery_id = $1", [second.delivery_id]);
    await rpc(db, shopB, "fix_delivery_line", missing, "replaced", 10, null, randomUUID());
    assert.deepEqual(await now(db, late), [10, 10, 90]);
  });

  await t.test("a cancelled delivery takes its cost and its batch out again", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    await receive(db, shopA, [line(item, { cost: 50, amount: 50 })]);
    const { delivery_id } = await receive(db, shopA, [line(item, { cost: 90, expiry: "2099-01-01" })]);
    assert.deepEqual([await now(db, item), await batches(db, item)], [[20, 20, 140], [10]]);
    await rpc(db, shopA, "cancel_delivery", delivery_id);
    assert.deepEqual([await now(db, item), await batches(db, item)], [[10, 10, 50], [0]]);
    await addsUp(db, item);
  });

  await t.test("correcting the stock by hand is recorded, and nobody can write costs or records directly", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    await receive(db, shopA, [line(item)]);
    await db.as(shopA, (s) => s.query("update public.inventory set stock_level = 8, costed_value = 9999, costed_qty = 1 where id = $1", [item]));
    assert.deepEqual(await now(db, item), [8, 8, 72]);
    await db.as(shopA, (s) => s.query("update public.inventory set stock_level = 12, price_per_unit = 11 where id = $1", [item]));
    assert.deepEqual(await now(db, item), [12, 8, 72]);
    await db.as(shopA, (s) => s.query("update public.inventory set stock_level = 12, price_per_unit = 12 where id = $1", [item]));
    const kinds = (await db.query("select kind, change::float c from public.stock_moves where inventory_id = $1 order by id", [item])).rows.map((m) => `${m.kind} ${m.c}`);
    assert.deepEqual(kinds, ["opening 0", "delivery 10", "count -2", "count 4"]);
    for (const sql of ["insert into public.stock_moves (owner_id, inventory_id, kind, change, stock_after) select owner_id, id, 'count', 1, 1 from public.inventory", "delete from public.stock_moves", "update public.batches set remaining = 0"]) {
      await assert.rejects(db.as(shopA, (s) => s.query(sql)), /permission denied/);
    }
    await addsUp(db, item);
  });

  await t.test("the same sale sent twice moves stock and cost once", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    await receive(db, shopA, [line(item)]);
    const request = randomUUID();
    const [one, two] = await Promise.all([sell(db, shopA, [[item, 2, 10]], "cash", null, request), sell(db, shopA, [[item, 2, 10]], "cash", null, request)]);
    assert.equal(one.bill_id, two.bill_id);
    assert.deepEqual(await now(db, item), [8, 8, 72]);
  });
});

test("batches and dates", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("two dates stay apart, the earliest goes first, and a cancelled bill puts each back", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    await receive(db, shopA, [line(item, { expiry: "2099-06-01", batch: "B2" })]);
    await receive(db, shopA, [line(item, { expiry: "2099-01-01", batch: "B1", cost: 100 })]);
    assert.deepEqual(await batches(db, item), [10, 10]);
    const sale = await sell(db, shopA, [[item, 12, 10]]);
    assert.deepEqual(await batches(db, item), [0, 8]);
    await rpc(db, shopA, "cancel_sale", sale.bill_id);
    assert.deepEqual(await batches(db, item), [10, 10]);
  });

  await t.test("goods past their expiry cannot be sold, 'best before' only warns", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    await receive(db, shopA, [line(item, { paid: 4, counted: 4, expiry: "2020-01-01" }), line(item, { paid: 6, counted: 6, expiry: "2020-01-01", date_kind: "best_before" })]);
    await assert.rejects(sell(db, shopA, [[item, 7, 10]]), /Expired stock/);
    await sell(db, shopA, [[item, 6, 10]]);
    assert.deepEqual((await batches(db, item)).sort(), [0, 4]);
    await assert.rejects(sell(db, shopA, [[item, 1, 10]]), /Expired stock/);
  });

  await t.test("throwing away expired goods: once, with its cost, from the right batch", async () => {
    const item = await addItem(db, shopB, { stock_level: 0 });
    await receive(db, shopB, [line(item, { paid: 4, counted: 4, cost: 40, expiry: "2020-01-01" })]);
    await receive(db, shopB, [line(item, { paid: 6, counted: 6, cost: 60, expiry: "2099-01-01" })]);
    const { id: batch } = await db.one("select id from public.batches where inventory_id = $1 order by expiry limit 1", [item]);
    const request = randomUUID();
    await assert.rejects(rpc(db, shopB, "write_off", item, batch, 5, "expired", randomUUID()), /Check quantities/);
    await rpc(db, shopB, "write_off", item, batch, 4, "expired", request);
    assert.equal((await rpc(db, shopB, "write_off", item, batch, 4, "expired", request)).repeated, true);
    assert.deepEqual([await now(db, item), await batches(db, item)], [[6, 6, 60], [0, 6]]);
    assert.equal(Number((await facts(db, shopB)).written_off), 40);
    await sell(db, shopB, [[item, 6, 10]]);
  });

  await t.test("a date for stock that is already there: never for more than there is", async () => {
    const item = await addItem(db, shopA, { stock_level: 5 });
    const add = (n, date = "2099-01-01") => rpc(db, shopA, "add_batch", item, n, date, "expiry", null, null, null);
    const { batch_id } = await add(3);
    await assert.rejects(add(3), /Check quantities/);
    await assert.rejects(add(1, null), /Check date/);
    await rpc(db, shopA, "correct_batch", batch_id, 1);
    await add(4);
    await assert.rejects(rpc(db, shopA, "correct_batch", batch_id, 2), /Check quantities/);
    await db.as(shopA, (s) => s.query("update public.inventory set stock_level = 2 where id = $1", [item])); // counted fewer than the batches say
    assert.equal((await batches(db, item)).reduce((a, b) => a + b, 0), 2);
  });

  await t.test("another shop sees and changes nothing", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    await receive(db, shopA, [line(item, { expiry: "2099-01-01" })]);
    const { id: batch } = await db.one("select id from public.batches where inventory_id = $1", [item]);
    for (const who of [shopB, null]) {
      await assert.rejects(rpc(db, who, "write_off", item, batch, 1, "lost", randomUUID()), /unavailable|authentication|permission/);
      await assert.rejects(rpc(db, who, "set_stock_cost", item, 5), /unavailable|authentication|permission/);
      await assert.rejects(rpc(db, who, "correct_batch", batch, 1), /unavailable|authentication|permission/);
      await assert.rejects(rpc(db, who, "add_batch", item, 1, "2099-01-01", "expiry", null, null, null), /unavailable|authentication|permission/);
    }
    assert.equal((await db.as(shopB, (s) => s.query("select 1 from public.stock_moves m join public.inventory i on i.id = m.inventory_id where i.owner_id <> $1", [shopB]))).rowCount, 0);
    assert.equal((await db.as(shopB, (s) => s.query("select 1 from public.batches where inventory_id = $1", [item]))).rowCount, 0);
  });
});

test("totals per day, empty shelves, and a shop from before this update", async (t) => {
  const db = await freshDatabase({ until: "0007" });
  t.after(() => db.close());
  const item = await addItem(db, shopA, { stock_level: 7 });
  const sale = await sell(db, shopA, [[item, 2, 10]]);
  const before = await db.one("select stock_level, price_per_unit, item_name from public.inventory where id = $1", [item]);
  const structure = async () => JSON.parse((await db.one(await sqlFile("tests/structure.sql"))).structure);
  const old = await structure();
  await db.query(await sqlFile("migrations/0008_costs_batches.sql"));
  await db.query(await sqlFile("migrations/0008_costs_batches.sql")); // running it twice is harmless
  assert.deepEqual(await db.one("select stock_level, price_per_unit, item_name from public.inventory where id = $1", [item]), before);

  await rpc(db, shopA, "cancel_sale", sale.bill_id); // a bill from before has no cost to bring back
  assert.deepEqual(await now(db, item), [7, 0, 0]);
  await sell(db, shopA, [[item, 7, 10]]);
  await db.query("update public.transactions set created_at = '2026-12-20T19:00:00Z' where owner_id = $1 and id <> $2", [shopA, sale.bill_id]); // 00:30 on the 21st in India
  await db.query("update public.stock_moves set created_at = '2026-12-20T19:00:00Z' where stock_after = 0");
  const daily = await rpc(db, shopA, "daily_sales", "2026-12-01");
  assert.deepEqual(daily, { open_days: ["2026-12-21"], items: { [item]: [["2026-12-21", 7]] } });
  const [[empty, from, until]] = await rpc(db, shopA, "empty_periods", "2026-12-01");
  assert.deepEqual([empty, new Date(from).toISOString(), until], [item, "2026-12-20T19:00:00.000Z", null]);
  assert.equal(new Date((await rpc(db, shopA, "stock_facts"))[item].sold).toISOString(), "2026-12-20T19:00:00.000Z");
  assert.deepEqual(await rpc(db, shopB, "daily_sales", "2026-12-01"), { open_days: [], items: {} });

  // A bill from before bills listed amounts still counts as sold, with an unknown cost.
  await db.query("insert into public.transactions (owner_id, items, total_amount, payment_status) values ($1, '[{\"item_name\": \"Old\"}]', 55, 'paid')", [shopB]);
  const f = await facts(db, shopB);
  assert.deepEqual([f.sales, f.costed_sales, f.uncosted_sales].map(Number), [55, 0, 55]);

  await db.query(await sqlFile("rollback/0008.sql"));
  assert.deepEqual(await structure(), old);
  await sell(db, shopA, [[await addItem(db, shopA), 1, 10]]);
});
