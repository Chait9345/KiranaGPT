import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addCustomer, addItem, freshDatabase, shopA, shopB, sqlFile } from "./harness.mjs";
import { lineAmount } from "../../src/lib/money.ts";
import { looseUnits, smallUnit } from "../../src/lib/quantity.ts";

const line = (inventory_id, quantity, price_per_unit) => ({ inventory_id, quantity, price_per_unit });
const sell = (s, owner, items, { customer = null, payment = customer ? "udhaar" : "cash", key = randomUUID() } = {}) =>
  s.query("select public.checkout_sale($1, $2::jsonb, $3, $4, $5) as bill", [owner, JSON.stringify(items), payment, customer, key]).then((r) => r.rows[0].bill);
const pay = (s, customer, amount, key = randomUUID(), method = "cash") =>
  s.query("select public.record_payment($1, $2, $3, $4) as paid", [customer, amount, method, key]).then((r) => r.rows[0].paid);

const stockOf = async (db, id) => Number((await db.one("select stock_level from public.inventory where id = $1", [id])).stock_level);
const debtOf = async (db, id) => Number((await db.one("select total_debt from public.khatabook where id = $1", [id])).total_debt);
const billCount = async (db) => (await db.one("select count(*)::int as n from public.transactions")).n;

async function everything(db) {
  const { rows } = await db.query(`
    select 'item' as kind, id::text, stock_level::text as value from public.inventory
    union all select 'customer', id::text, total_debt::text from public.khatabook
    union all select 'bill', id::text, total_amount::text from public.transactions
    union all select 'payment', id::text, amount::text from public.khata_payments
    union all select 'cancelled', bill_id::text, '' from public.bill_cancellations order by 1, 2`);
  return rows;
}
async function refused(db, work, message) {
  const before = await everything(db);
  await assert.rejects(work, message);
  assert.deepEqual(await everything(db), before, "a refusal must not change anything");
}

test("bills", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("each shop counts its own bills from 1, with no gaps even when many phones sell at once", async () => {
    const a = await addItem(db, shopA, { stock_level: 100 });
    const b = await addItem(db, shopB, { stock_level: 100 });
    await Promise.all(Array.from({ length: 20 }, (_, i) => (i % 2 ? db.as(shopA, (s) => sell(s, shopA, [line(a, 1, 10)])) : db.as(shopB, (s) => sell(s, shopB, [line(b, 1, 10)])))));
    for (const shop of [shopA, shopB]) {
      const { rows } = await db.query("select bill_no::int as n from public.transactions where owner_id = $1 order by 1", [shop]);
      assert.deepEqual(rows.map((r) => r.n), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    }
  });

  await t.test("the same request twice gives the same bill and changes stock once", async () => {
    const item = await addItem(db, shopA, { stock_level: 5 });
    const buyer = await addCustomer(db, shopA);
    const key = randomUUID();
    const cart = [line(item, 2, 10)];
    const first = await db.as(shopA, (s) => sell(s, shopA, cart, { customer: buyer, key }));
    const again = await db.as(shopA, (s) => sell(s, shopA, cart, { customer: buyer, key }));
    assert.deepEqual([first.repeated, again.repeated], [false, true]);
    assert.equal(again.bill_id, first.bill_id);
    assert.equal(again.bill_no, first.bill_no);
    assert.deepEqual(again.items, first.items);
    assert.equal(await stockOf(db, item), 3);
    assert.equal(await debtOf(db, buyer), 20);
  });

  await t.test("a double tap that arrives at the same moment still makes one bill", async () => {
    const item = await addItem(db, shopA, { stock_level: 1 });
    const key = randomUUID();
    const before = await billCount(db);
    const bills = await Promise.all([1, 2, 3].map(() => db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)], { key }))));
    assert.equal(new Set(bills.map((b) => b.bill_id)).size, 1);
    assert.equal(await billCount(db), before + 1);
    assert.equal(await stockOf(db, item), 0);
  });

  await t.test("a used request with a different cart, customer or payment is refused", async () => {
    const item = await addItem(db, shopA, { stock_level: 9 });
    const buyer = await addCustomer(db, shopA);
    const key = randomUUID();
    await db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)], { key }));
    for (const [cart, options] of [[[line(item, 2, 10)], {}], [[line(item, 1, 11)], {}], [[line(item, 1, 10)], { payment: "upi" }], [[line(item, 1, 10)], { customer: buyer }]]) {
      await refused(db, () => db.as(shopA, (s) => sell(s, shopA, cart, { ...options, key })), /already used for a different cart/);
    }
  });

  await t.test("a refused sale uses up neither the request nor a bill number", async () => {
    const item = await addItem(db, shopA, { stock_level: 1 });
    const key = randomUUID();
    const { last } = await db.one("select max(bill_no)::int as last from public.transactions where owner_id = $1", [shopA]);
    await refused(db, () => db.as(shopA, (s) => sell(s, shopA, [line(item, 2, 10)], { key })), /Insufficient stock/);
    const bill = await db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)], { key }));
    assert.equal(bill.bill_no, last + 1);
  });

  await t.test("the bill keeps the cart's order, the customer's name and the new balance", async () => {
    const items = await Promise.all(["Zeera", "Atta", "Maida"].map((item_name) => addItem(db, shopA, { item_name })));
    const buyer = await addCustomer(db, shopA, { customer_name: "Asha", total_debt: 5 });
    const bill = await db.as(shopA, (s) => sell(s, shopA, items.map((i) => line(i, 1, 10)), { customer: buyer }));
    assert.deepEqual(bill.items.map((l) => l.item_name), ["Zeera", "Atta", "Maida"]);
    await db.query("update public.khatabook set customer_name = 'Asha Devi', total_debt = 0 where id = $1", [buyer]);
    const saved = await db.one("select customer_name, balance_after from public.transactions where id = $1", [bill.bill_id]);
    assert.deepEqual([saved.customer_name, Number(saved.balance_after)], ["Asha", 35]);
  });

  await t.test("cash, UPI and udhaar are kept apart, and udhaar needs a customer", async () => {
    const item = await addItem(db, shopA, { stock_level: 9 });
    const buyer = await addCustomer(db, shopA);
    const kept = async (options) => {
      const { bill_id } = await db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)], options));
      const row = await db.one("select payment_status, payment_method from public.transactions where id = $1", [bill_id]);
      return [row.payment_status, row.payment_method];
    };
    assert.deepEqual(await kept({}), ["paid", "cash"]);
    assert.deepEqual(await kept({ payment: "upi" }), ["paid", "upi"]);
    assert.deepEqual(await kept({ customer: buyer }), ["pending", null]);
    assert.deepEqual(await kept({ payment: "upi", customer: buyer }), ["paid", "upi"]); // since 0011
    for (const options of [{ payment: "udhaar" }, { payment: "card" }, { payment: null }]) {
      await refused(db, () => db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)], options)), /Check payment type/);
    }
  });

  await t.test("a shop cannot edit or delete a saved bill", async () => {
    for (const statement of ["update public.transactions set total_amount = 1", "delete from public.transactions"]) {
      await assert.rejects(db.as(shopA, (s) => s.query(statement)), /permission denied/);
    }
  });
});

test("loose goods", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("two ₹25 packs and 250 g at ₹50 a kilo make ₹62.50", async () => {
    const pack = await addItem(db, shopA, { price_per_unit: 25, stock_level: 6 });
    const sugar = await addItem(db, shopA, { price_per_unit: 50, stock_level: 10, unit_type: "Kg" });
    const bill = await db.as(shopA, (s) => sell(s, shopA, [line(pack, 2, 25), line(sugar, 0.25, 50)]));
    assert.equal(bill.total, 62.5);
    assert.equal(await stockOf(db, pack), 4);
    assert.equal(await stockOf(db, sugar), 9.75);
  });

  await t.test("a hundred small sales leave no rounding dust in the stock", async () => {
    const rice = await addItem(db, shopA, { price_per_unit: 90, stock_level: 10, unit_type: "kg" });
    for (let i = 0; i < 100; i++) await db.as(shopA, (s) => sell(s, shopA, [line(rice, 0.1, 90)]));
    assert.equal(await stockOf(db, rice), 0);
    await refused(db, () => db.as(shopA, (s) => sell(s, shopA, [line(rice, 0.001, 90)])), /Insufficient stock/);
  });

  await t.test("half a packet and less than a gram are refused", async () => {
    const pack = await addItem(db, shopA);
    const sugar = await addItem(db, shopA, { unit_type: "kg" });
    await refused(db, () => db.as(shopA, (s) => sell(s, shopA, [line(pack, 0.5, 10)])), /sold whole/);
    await refused(db, () => db.as(shopA, (s) => sell(s, shopA, [line(pack, 0.5, 10), line(pack, 0.5, 10)])), /sold whole/);
    await refused(db, () => db.as(shopA, (s) => sell(s, shopA, [line(sugar, 0.0005, 10)])), /Check quantities/);
  });

  await t.test("the app and the database agree on which units are loose", async () => {
    for (const unit of [...looseUnits, " KG ", "Ltr", "pcs", "Pc", "g", "ml", "packet", "dozen", "", "keg"]) {
      const { loose } = await db.one("select public.is_loose_unit($1) as loose", [unit]);
      assert.equal(loose, smallUnit(unit) !== null, `"${unit}"`);
    }
  });

  await t.test("the app and the database round every line the same way", async () => {
    for (const [price, quantity] of [[33.35, 0.3], [90, 0.333], [1.15, 0.5], [0.01, 0.001], [19.99, 0.75], [1.005, 1], [8.35, 0.1], [1234.56, 12.345]]) {
      const cents = Math.round(price * 100) / 100;
      const { amount } = await db.one("select round($1::numeric * $2::numeric, 2) as amount", [String(cents), String(quantity)]);
      assert.equal(lineAmount(cents, quantity), Number(amount), `${quantity} at ${cents}`);
    }
  });
});

test("cancelling a bill", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const cancel = (owner, bill) => db.as(owner, (s) => s.query("select public.cancel_sale($1) as done", [bill])).then((r) => r.rows[0].done);

  await t.test("stock and udhaar go back once, however often it is pressed", async () => {
    const soap = await addItem(db, shopA, { stock_level: 5 });
    const sugar = await addItem(db, shopA, { stock_level: 2, unit_type: "kg", price_per_unit: 50 });
    const buyer = await addCustomer(db, shopA, { total_debt: 100 });
    const bill = await db.as(shopA, (s) => sell(s, shopA, [line(soap, 2, 10), line(sugar, 0.5, 50)], { customer: buyer }));
    const answers = await Promise.all([cancel(shopA, bill.bill_id), cancel(shopA, bill.bill_id)]);
    assert.deepEqual(answers.map((a) => a.repeated).sort(), [false, true]);
    assert.deepEqual([await stockOf(db, soap), await stockOf(db, sugar), await debtOf(db, buyer)], [5, 2, 100]);
    assert.equal(await billCount(db), 1); // the bill itself stays on record
  });

  await t.test("refused when the customer has already paid it back", async () => {
    const item = await addItem(db, shopA);
    const buyer = await addCustomer(db, shopA);
    const bill = await db.as(shopA, (s) => sell(s, shopA, [line(item, 3, 10)], { customer: buyer }));
    await db.as(shopA, (s) => pay(s, buyer, 10));
    await refused(db, () => cancel(shopA, bill.bill_id), /Balance is less/);
  });

  await t.test("another shop cannot cancel it, and a removed product does not block it", async () => {
    const item = await addItem(db, shopA);
    const bill = await db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)]));
    await refused(db, () => cancel(shopB, bill.bill_id), /Bill unavailable/);
    await db.query("delete from public.inventory where id = $1", [item]);
    assert.equal((await cancel(shopA, bill.bill_id)).ok, true);
  });
});

test("udhaar payments", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("a payment lowers the balance once, even when sent twice", async () => {
    const buyer = await addCustomer(db, shopA, { total_debt: 500 });
    const key = randomUUID();
    const paid = await Promise.all([1, 2].map(() => db.as(shopA, (s) => pay(s, buyer, 120.5, key, "upi"))));
    assert.deepEqual(paid[0], paid[1]);
    assert.equal(await debtOf(db, buyer), 379.5);
    await refused(db, () => db.as(shopA, (s) => pay(s, buyer, 50, key)), /already used/);
  });

  await t.test("more than the balance, zero, negative and part-paise amounts are refused", async () => {
    const buyer = await addCustomer(db, shopA, { total_debt: 100 });
    for (const [amount, message] of [[100.01, /more than the balance/], [0, /Check amount/], [-5, /Check amount/], [1.005, /Check amount/], [null, /Check amount/]]) {
      await refused(db, () => db.as(shopA, (s) => pay(s, buyer, amount)), message);
    }
    await refused(db, () => db.as(shopA, (s) => pay(s, buyer, 5, randomUUID(), "cheque")), /Check payment method/);
  });

  await t.test("two phones taking money at once can never go below zero", async () => {
    const buyer = await addCustomer(db, shopA, { total_debt: 100 });
    const results = await Promise.allSettled([1, 2].map(() => db.as(shopA, (s) => pay(s, buyer, 60))));
    assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
    assert.equal(await debtOf(db, buyer), 40);
  });

  await t.test("a payment can be taken back once, and both entries stay", async () => {
    const buyer = await addCustomer(db, shopA, { total_debt: 100 });
    const { payment_id } = await db.as(shopA, (s) => pay(s, buyer, 70));
    const undo = () => db.as(shopA, (s) => s.query("select public.undo_payment($1) as done", [payment_id])).then((r) => r.rows[0].done);
    assert.deepEqual([(await undo()).repeated, (await undo()).repeated], [false, true]);
    assert.equal(await debtOf(db, buyer), 100);
    assert.equal((await db.one("select count(*)::int as n from public.khata_payments where customer_id = $1", [buyer])).n, 2);
  });

  await t.test("a shop cannot edit or delete a payment", async () => {
    for (const statement of ["update public.khata_payments set amount = 1", "delete from public.khata_payments"]) {
      await assert.rejects(db.as(shopA, (s) => s.query(statement)), /permission denied/);
    }
  });
});

test("0006 on a shop that already has bills", async (t) => {
  const db = await freshDatabase({ until: "0005" });
  t.after(() => db.close());
  const structure = async () => JSON.parse((await db.one(await sqlFile("tests/structure.sql"))).structure);
  const before = await structure();

  const item = await addItem(db, shopA, { stock_level: 7 });
  const buyer = await addCustomer(db, shopA, { customer_name: "Asha", total_debt: 30 });
  await db.query(`insert into public.transactions (owner_id, customer_id, items, total_amount, payment_status, created_at) values
    ($1, null, '[]', 10, 'paid', '2026-12-24 12:00+00'), ($1, $3, '[]', 30, 'pending', '2026-12-24 11:00+00'), ($2, null, '[]', 5, 'paid', '2026-12-24 13:00+00')`, [shopA, shopB, buyer]);
  const rows = () => db.query("select owner_id, total_amount::float as total, bill_no::int as no, payment_method as method, customer_name from public.transactions order by created_at").then((r) => r.rows);
  const numbered = [
    { owner_id: shopA, total: 30, no: 1, method: null, customer_name: "Asha" },
    { owner_id: shopA, total: 10, no: 2, method: "cash", customer_name: null },
    { owner_id: shopB, total: 5, no: 1, method: "cash", customer_name: null },
  ];

  await t.test("old bills are numbered by date and nothing else changes", async () => {
    await db.query(await sqlFile("migrations/0006_bills_loose_goods_payments.sql"));
    assert.deepEqual(await rows(), numbered);
    assert.equal(await stockOf(db, item), 7);
    assert.equal(await debtOf(db, buyer), 30);
    const next = await db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)]));
    assert.equal(next.bill_no, 3);
  });

  await t.test("running it again is harmless", async () => {
    await db.query(await sqlFile("migrations/0006_bills_loose_goods_payments.sql"));
    assert.deepEqual((await rows()).slice(0, 3), numbered);
  });

  await t.test("the rollback puts the old structure back and keeps the bills", async () => {
    await db.query(await sqlFile("rollback/0006.sql"));
    await db.query(await sqlFile("migrations/0005_checkout_live_schema.sql"));
    assert.deepEqual(await structure(), before);
    assert.equal(await billCount(db), 4);
  });

  await t.test("the rollback stops when stock has grams", async () => {
    await db.query(await sqlFile("migrations/0006_bills_loose_goods_payments.sql"));
    await db.query("update public.inventory set stock_level = 1.25, unit_type = 'kg' where id = $1", [item]);
    await assert.rejects(db.query(await sqlFile("rollback/0006.sql")), /grams or ml/);
    await db.query("rollback");
    assert.equal(await stockOf(db, item), 1.25);
  });
});
