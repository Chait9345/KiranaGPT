import test from "node:test";
import assert from "node:assert/strict";
import { addCustomer, addItem, freshDatabase, shopA, shopB } from "./harness.mjs";

const line = (inventory_id, quantity, price_per_unit) => ({ inventory_id, quantity, price_per_unit });

function sell(s, owner, items, { status = "paid", customer = null } = {}) {
  return s.query("select public.checkout_sale($1, $2::jsonb, $3, $4) as bill", [owner, JSON.stringify(items), status, customer])
    .then((r) => r.rows[0].bill);
}

/** Everything a sale may change, so a refused sale can be proven to change nothing. */
async function snapshot(db) {
  const { rows } = await db.query(`
    select 'item' as kind, id::text, stock_level::text as value from public.inventory
    union all select 'customer', id::text, total_debt::text from public.khatabook
    union all select 'bill', id::text, total_amount::text from public.transactions order by 1, 2`);
  return rows;
}

async function refusedWithoutChange(db, work, message) {
  const before = await snapshot(db);
  await assert.rejects(work, message);
  assert.deepEqual(await snapshot(db), before, "a refused sale must not change stock, udhaar or bills");
}

test("checkout", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("cash sale saves one bill, lowers stock and leaves udhaar alone", async () => {
    const soap = await addItem(db, shopA, { item_name: "Soap", stock_level: 5, price_per_unit: 25 });
    const oil = await addItem(db, shopA, { item_name: "Oil 1 L", stock_level: 3, price_per_unit: 140.5 });
    const bill = await db.as(shopA, (s) => sell(s, shopA, [line(soap, 2, 25), line(oil, 1, 140.5)]));

    assert.equal(Number(bill.total), 190.5);
    const saved = await db.one("select * from public.transactions where id = $1", [bill.bill_id]);
    assert.equal(saved.owner_id, shopA);
    assert.equal(saved.payment_status, "paid");
    assert.equal(saved.customer_id, null);
    assert.equal(Number(saved.total_amount), 190.5);
    assert.equal(saved.items.length, 2);
    assert.deepEqual(saved.items.map((l) => l.item_name).sort(), ["Oil 1 L", "Soap"]);
    assert.equal((await db.one("select stock_level from public.inventory where id = $1", [soap])).stock_level, 3);
    assert.equal((await db.one("select stock_level from public.inventory where id = $1", [oil])).stock_level, 2);
  });

  await t.test("udhaar sale adds the exact total to the right customer", async () => {
    const item = await addItem(db, shopA, { price_per_unit: 12.5 });
    const buyer = await addCustomer(db, shopA, { total_debt: 100 });
    const other = await addCustomer(db, shopA, { total_debt: 40 });
    await db.as(shopA, (s) => sell(s, shopA, [line(item, 3, 12.5)], { status: "pending", customer: buyer }));
    assert.equal(Number((await db.one("select total_debt from public.khatabook where id = $1", [buyer])).total_debt), 137.5);
    assert.equal(Number((await db.one("select total_debt from public.khatabook where id = $1", [other])).total_debt), 40);
  });

  await t.test("two phones buying the last piece: one sale, one refusal, never below zero", async () => {
    const item = await addItem(db, shopA, { stock_level: 1 });
    const first = await db.session(shopA);
    const second = await db.session(shopA);
    await sell(first, shopA, [line(item, 1, 10)]);
    // Blocked by the first phone's lock until that sale is saved.
    const refused = assert.rejects(sell(second, shopA, [line(item, 1, 10)]), /Insufficient stock/);
    await new Promise((resolve) => setTimeout(resolve, 150));
    await first.commit();
    await refused;
    await second.rollback();
    assert.equal((await db.one("select stock_level from public.inventory where id = $1", [item])).stock_level, 0);
    const { count } = await db.one("select count(*)::int as count from public.transactions where items @> $1", [JSON.stringify([{ inventory_id: item }])]);
    assert.equal(count, 1);
  });

  await t.test("carts with the same items in opposite order never lock each other out", async () => {
    const a = await addItem(db, shopA, { item_name: "A", stock_level: 100 });
    const b = await addItem(db, shopA, { item_name: "B", stock_level: 100 });
    const rounds = Array.from({ length: 24 }, (_, i) => i % 2 ? [line(a, 1, 10), line(b, 1, 10)] : [line(b, 1, 10), line(a, 1, 10)]);
    await Promise.all(rounds.map((items) => db.as(shopA, (s) => sell(s, shopA, items))));
    assert.equal((await db.one("select stock_level from public.inventory where id = $1", [a])).stock_level, 76);
    assert.equal((await db.one("select stock_level from public.inventory where id = $1", [b])).stock_level, 76);
  });

  await t.test("one bad line cancels the whole cart", async () => {
    const good = await addItem(db, shopA, { stock_level: 9 });
    const empty = await addItem(db, shopA, { stock_level: 0 });
    const buyer = await addCustomer(db, shopA);
    await refusedWithoutChange(db, () => db.as(shopA, (s) =>
      sell(s, shopA, [line(good, 1, 10), line(empty, 1, 10)], { status: "pending", customer: buyer })), /Insufficient stock/);
  });

  await t.test("a price that changed after the cart was made is refused", async () => {
    const item = await addItem(db, shopA, { price_per_unit: 55 });
    await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 50)])), /Check price/);
  });

  await t.test("a sale past the credit limit is refused, one exactly at the limit is allowed", async () => {
    const item = await addItem(db, shopA, { price_per_unit: 50, stock_level: 20 });
    const buyer = await addCustomer(db, shopA, { total_debt: 400, credit_limit: 500 });
    await refusedWithoutChange(db, () => db.as(shopA, (s) =>
      sell(s, shopA, [line(item, 3, 50)], { status: "pending", customer: buyer })), /Credit limit reached/);
    await db.as(shopA, (s) => sell(s, shopA, [line(item, 2, 50)], { status: "pending", customer: buyer }));
    assert.equal(Number((await db.one("select total_debt from public.khatabook where id = $1", [buyer])).total_debt), 500);
  });

  await t.test("the same item twice in a cart is counted together", async () => {
    const item = await addItem(db, shopA, { stock_level: 3 });
    await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopA, [line(item, 2, 10), line(item, 2, 10)])), /Insufficient stock/);
    await db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10), line(item, 2, 10)]));
    assert.equal((await db.one("select stock_level from public.inventory where id = $1", [item])).stock_level, 0);
  });

  await t.test("zero, negative, fractional, text and missing quantities are refused", async () => {
    const item = await addItem(db, shopA);
    for (const quantity of [0, -1, 1.5, "2", null]) {
      await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopA, [line(item, quantity, 10)])), /Check quantities/);
    }
    await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopA, [])), /Cart is empty/);
  });

  await t.test("payment type and customer must agree", async () => {
    const item = await addItem(db, shopA);
    const buyer = await addCustomer(db, shopA);
    for (const options of [{ status: "pending" }, { status: "paid", customer: buyer }, { status: "free" }, { status: null }]) {
      await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopA, [line(item, 1, 10)], options)), /Check payment type/);
    }
  });

  await t.test("a shop cannot sell another shop's stock, bill its customer or act as it", async () => {
    const theirs = await addItem(db, shopB);
    const mine = await addItem(db, shopA);
    const theirCustomer = await addCustomer(db, shopB);
    await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopA, [line(theirs, 1, 10)])), /Product unavailable/);
    await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopA, [line(mine, 1, 10)], { status: "pending", customer: theirCustomer })), /Customer unavailable/);
    await refusedWithoutChange(db, () => db.as(shopA, (s) => sell(s, shopB, [line(theirs, 1, 10)])), /Shop authentication required/);
    await refusedWithoutChange(db, () => db.as(null, (s) => sell(s, shopA, [line(mine, 1, 10)])), /Shop authentication required/);
  });
});
