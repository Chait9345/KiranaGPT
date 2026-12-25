import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addCustomer, addItem, freshDatabase, shopA, shopB, sqlFile } from "./harness.mjs";

test("customers on every bill, the cash count and kept answers", async (t) => {
  const before = await freshDatabase({ until: "0010" });
  const structure = async (db) => JSON.parse((await db.one(await sqlFile("tests/structure.sql"))).structure);
  const old = await structure(before);
  await before.close();

  const db = await freshDatabase();
  t.after(() => db.close());
  const as = (shop, text, values = []) => db.as(shop, (s) => s.query(text, values));
  const item = await addItem(db, shopA, { stock_level: 20, price_per_unit: 50 });
  const buyer = await addCustomer(db, shopA, { total_debt: 300, credit_limit: 320 });
  const sell = (pay, customer, id = randomUUID(), shop = shopA) => as(shop, "select public.checkout_sale($1, $2, $3, $4, $5) r", [shop, JSON.stringify([{ inventory_id: item, quantity: 1, price_per_unit: 50 }]), pay, customer, id]).then((r) => r.rows[0].r);
  const debt = async () => Number((await db.one("select total_debt from public.khatabook where id = $1", [buyer])).total_debt);

  await t.test("a cash or UPI bill keeps the customer's name and never touches what they owe", async () => {
    for (const pay of ["cash", "upi"]) {
      const { bill_id } = await sell(pay, buyer);
      const bill = await db.one("select * from public.transactions where id = $1", [bill_id]);
      assert.deepEqual([bill.customer_id, bill.payment_status, bill.payment_method, bill.balance_after], [buyer, "paid", pay, null]);
      assert.ok(bill.customer_name);
      assert.equal(await debt(), 300);
      await as(shopA, "select public.cancel_sale($1)", [bill_id]);
      assert.equal(await debt(), 300);
    }
  });

  await t.test("without a customer it still works, udhaar still needs one and still has its limit", async () => {
    await sell("cash", null);
    await assert.rejects(sell("udhaar", null), /Check payment type/);
    await assert.rejects(sell("udhaar", buyer), /Credit limit reached/);
    await assert.rejects(sell("cash", randomUUID()), /Customer unavailable/);
  });

  await t.test("the same request with another customer is refused, and repeated it is one bill", async () => {
    const id = randomUUID();
    const [a, b] = [await sell("cash", buyer, id), await sell("cash", buyer, id)];
    assert.equal(a.bill_id, b.bill_id);
    await assert.rejects(sell("cash", null, id), /already used/);
  });

  await t.test("cash counts and kept answers belong to one shop", async () => {
    await as(shopA, "insert into public.cash_counts (day, opening, expected, counted) values ('2026-12-25', 500, 700, 690)");
    await as(shopA, "insert into public.ai_notes (kind, facts_key, body) values ('dimaag', 'x', '[]')");
    for (const table of ["cash_counts", "ai_notes"]) {
      assert.equal((await as(shopB, `select * from public.${table}`)).rowCount, 0);
      await assert.rejects(as(null, `select * from public.${table}`), /permission denied/);
      await assert.rejects(as(shopA, `update public.${table} set owner_id = $1`, [shopB]), /row-level security/);
    }
    await assert.rejects(as(shopA, "insert into public.cash_counts (day, opening, expected, counted) values ('2026-12-26', -1, 0, 0)"), /violates check/);
  });

  await t.test("going back restores the old structure and keeps the bills", async () => {
    const bills = Number((await db.one("select count(*) n from public.transactions")).n);
    await db.query(await sqlFile("rollback/0011.sql"));
    assert.deepEqual(await structure(db), old);
    assert.equal(Number((await db.one("select count(*) n from public.transactions")).n), bills);
  });
});
