import test from "node:test";
import assert from "node:assert/strict";
import { addCustomer, addItem, freshDatabase, shopA, shopB, sqlFile } from "./harness.mjs";

test("one shop never sees or changes another", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const item = await addItem(db, shopA);
  const customer = await addCustomer(db, shopA, { phone_number: "0000000000", total_debt: 75 });
  const { id: bill } = await db.one("insert into public.transactions (owner_id, customer_id, items, total_amount, payment_status) values ($1, $2, '[]', 75, 'pending') returning id", [shopA, customer]);
  const { id: payment } = await db.one("insert into public.khata_payments (owner_id, customer_id, customer_name, amount, method, balance_after, request_id) values ($1, $2, 'Test customer', 5, 'cash', 75, gen_random_uuid()) returning id", [shopA, customer]);
  await db.query("insert into public.shops (owner_id, name) values ($1, 'Shop A')", [shopA]);

  for (const [who, owner] of [["another shop", shopB], ["a signed-out visitor", null]]) {
    await t.test(`${who} reads nothing`, async () => {
      for (const table of ["inventory", "khatabook", "transactions", "khata_payments", "bill_cancellations", "shops"]) {
        const seen = await db.as(owner, (s) => s.query(`select * from public.${table}`)).then((r) => r.rowCount, (e) => e.message);
        assert.ok(seen === 0 || (!owner && /permission denied/.test(seen)), `${table}: ${seen}`);
      }
    });
    await t.test(`${who} changes nothing`, async () => {
      assert.equal((await db.as(owner, (s) => s.query("update public.inventory set stock_level = 999 where id = $1", [item]))).rowCount, 0);
      assert.equal((await db.as(owner, (s) => s.query("update public.khatabook set total_debt = 0 where id = $1", [customer]))).rowCount, 0);
      await assert.rejects(db.as(owner, (s) => s.query("delete from public.transactions")), /permission denied/);
      for (const call of [`cancel_sale('${bill}')`, `undo_payment('${payment}')`, `record_payment('${customer}', 5, 'cash', gen_random_uuid())`]) {
        await assert.rejects(db.as(owner, (s) => s.query(`select public.${call}`)), /unavailable|authentication required|permission denied/, call);
      }
      await assert.rejects(db.as(owner, (s) => s.query("insert into public.inventory (owner_id, item_name) values ($1, 'planted')", [shopA])), /row-level security/);
      await assert.rejects(db.as(owner, (s) => s.query("insert into public.khatabook (owner_id, customer_name) values ($1, 'planted')", [shopA])), /row-level security/);
    });
  }

  await t.test("a shop cannot hand its own rows to another shop", async () => {
    await assert.rejects(db.as(shopA, (s) => s.query("update public.inventory set owner_id = $1 where id = $2", [shopB, item])), /row-level security/);
  });

  await t.test("the owner still sees everything", async () => {
    assert.equal((await db.as(shopA, (s) => s.query("select * from public.inventory"))).rowCount, 1);
    assert.equal((await db.as(shopA, (s) => s.query("select * from public.khatabook"))).rowCount, 1);
    assert.equal((await db.as(shopA, (s) => s.query("select * from public.transactions"))).rowCount, 1);
  });

  await t.test("editing a customer works and stamps the edit time", async () => {
    await db.as(shopA, (s) => s.query("update public.khatabook set credit_limit = 900 where id = $1", [customer]));
    const row = await db.one("select credit_limit, updated_at from public.khatabook where id = $1", [customer]);
    assert.equal(Number(row.credit_limit), 900);
    assert.ok(row.updated_at);
  });
});

// The repo may be ahead of the live project: a migration is written and tested
// here first. live_until says which one the live project has.
test("the migrations up to live_until build exactly what the live project has", async (t) => {
  const { live_until, ...live } = JSON.parse(await sqlFile("structure.json"));
  const db = await freshDatabase({ until: live_until });
  t.after(() => db.close());
  assert.deepEqual(JSON.parse((await db.one(await sqlFile("tests/structure.sql"))).structure), live);
});
