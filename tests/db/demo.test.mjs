import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addCustomer, addItem, freshDatabase, shopA, sqlFile } from "./harness.mjs";

test("the clean-up removes old demo shops with everything in them, and nothing else", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const [oldDemo, newDemo] = [randomUUID(), randomUUID()];
  await db.query("insert into auth.users (id, is_anonymous, created_at) values ($1, true, now() - interval '31 days'), ($2, true, now() - interval '29 days')", [oldDemo, newDemo]);
  await db.query("update auth.users set created_at = now() - interval '2 years' where id = $1", [shopA]); // a real, old shop

  const shops = [oldDemo, newDemo, shopA];
  for (const shop of shops) {
    const item = await addItem(db, shop, { stock_level: 0 });
    const customer = await addCustomer(db, shop);
    await db.as(shop, async (s) => {
      await s.query("insert into public.shops (owner_id, name) values ($1, 'Shop')", [shop]);
      await s.query("select public.save_delivery($1, $2, $3)", [
        JSON.stringify({ supplier: "Sample Distributors", supplier_key: "sample distributors", bill_no: "1", bill_key: "1", bill_date: "2026-12-24", bill_total: 90, from_photo: false }),
        JSON.stringify([{ inventory_id: item, bill_text: "BISCUIT", bill_key: "biscuit", paid: 10, free: 2, counted: 10, damaged: 0, amount: 90, cost: 90 }]), randomUUID(),
      ]);
      await s.query("select public.checkout_sale($1, $2, 'udhaar', $3, $4)", [shop, JSON.stringify([{ inventory_id: item, quantity: 2, price_per_unit: 10 }]), customer, randomUUID()]);
      await s.query("select public.record_payment($1, 5, 'cash', gen_random_uuid())", [customer]);
    });
  }

  const { rows: tables } = await db.query("select table_name from information_schema.columns where table_schema = 'public' and column_name = 'owner_id' order by 1");
  const everyTable = tables.map(({ table_name }) => `select '${table_name}' as place, count(*)::int as n from public.${table_name} where owner_id = $1`).join(" union all ");
  const count = async (shop) => (await db.query(everyTable, [shop])).rows;
  const [filled, ...others] = [await count(oldDemo), await count(newDemo), await count(shopA)];
  assert.ok(filled.filter(({ n }) => n > 0).length >= 8, JSON.stringify(filled));

  await db.query(await sqlFile("demo-cleanup.sql"));
  assert.deepEqual((await count(oldDemo)).filter(({ n }) => n > 0), []);
  assert.deepEqual([await count(newDemo), await count(shopA)], others);
  assert.equal((await db.query("select 1 from auth.users where id = any($1)", [shops])).rowCount, 2);
});
