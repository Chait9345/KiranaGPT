import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addItem, freshDatabase, shopA, shopB, sqlFile } from "./harness.mjs";
import { checkCount } from "../../src/lib/reconcile.ts";

const line = (fields) => ({ bill_text: "BISCUIT 100G", bill_key: "biscuit 100g", paid: 10, free: 0, counted: 10, damaged: 0, amount: 90, cost: 90, ...fields });
const bill = (fields) => ({ supplier: "Sample Distributors", supplier_key: "sample distributors", bill_no: "SD-1042", bill_key: "sd1042", bill_date: "2026-12-24", bill_total: 90, from_photo: true, ...fields });

const receive = (db, shop, delivery, lines, request = randomUUID()) => db.as(shop, async (s) =>
  (await s.query("select public.save_delivery($1, $2, $3) r", [JSON.stringify(delivery), JSON.stringify(lines), request])).rows[0].r);
const fix = (db, shop, lineId, kind, quantity, amount = null, request = randomUUID()) => db.as(shop, async (s) =>
  (await s.query("select public.fix_delivery_line($1, $2, $3, $4, $5) r", [lineId, kind, quantity, amount, request])).rows[0].r);
const call = (db, shop, name, id) => db.as(shop, async (s) => (await s.query(`select public.${name}($1) r`, [id])).rows[0].r);
const sell = (db, shop, item, quantity, price, request = randomUUID()) => db.as(shop, async (s) =>
  (await s.query("select public.checkout_sale($1, $2, 'cash', null, $3) r", [shop, JSON.stringify([{ inventory_id: item, quantity, price_per_unit: price }]), request])).rows[0].r);
const stock = async (db, item) => Number((await db.one("select stock_level from public.inventory where id = $1", [item])).stock_level);
const lineOf = async (db, delivery) => (await db.one("select id from public.delivery_lines where delivery_id = $1 order by place", [delivery])).id;

test("receiving goods", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());

  await t.test("10 paid + 2 free, 10 counted, 1 sold, 2 replaced: stock 10, 9, 11, and retries change nothing", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    const [saving, selling, fixing] = [randomUUID(), randomUUID(), randomUUID()];
    const lines = [line({ inventory_id: item, free: 2 })];
    const first = await receive(db, shopA, bill(), lines, saving);
    const second = await receive(db, shopA, bill(), lines, saving);
    assert.deepEqual([first.repeated, second.repeated, first.delivery_id === second.delivery_id], [false, true, true]);
    assert.equal(await stock(db, item), 10);

    const saved = await db.one("select owed::float, paid::float, free::float, counted::float, damaged::float, cost::float from public.delivery_lines where delivery_id = $1", [first.delivery_id]);
    const check = checkCount(saved);
    assert.deepEqual([saved.owed, check.short, check.open, check.unitCost, check.billCost], [2, 2, 2, 9, 7.5]);

    await sell(db, shopA, item, 1, 10, selling);
    await sell(db, shopA, item, 1, 10, selling);
    assert.equal(await stock(db, item), 9);

    const missing = await lineOf(db, first.delivery_id);
    assert.equal((await fix(db, shopA, missing, "replaced", 2, null, fixing)).repeated, false);
    assert.equal((await fix(db, shopA, missing, "replaced", 2, null, fixing)).repeated, true);
    assert.equal(await stock(db, item), 11);
    await assert.rejects(fix(db, shopA, missing, "replaced", 1), /More than is missing/);
    assert.equal(await stock(db, item), 11);
  });

  await t.test("12 counted with 1 damaged: none short, 11 sellable, and money back adds no stock", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    const { delivery_id } = await receive(db, shopA, bill({ bill_no: "2", bill_key: "2" }), [line({ inventory_id: item, paid: 12, counted: 12, damaged: 1 })]);
    assert.equal(await stock(db, item), 11);
    const damaged = await lineOf(db, delivery_id);
    await assert.rejects(fix(db, shopA, damaged, "credit", 1), /Check amount/);
    await fix(db, shopA, damaged, "credit", 1, 7.5);
    assert.equal(await stock(db, item), 11);
    await assert.rejects(fix(db, shopA, damaged, "replaced", 1), /More than is missing/);
  });

  await t.test("part of it can come back in different ways", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    const { delivery_id } = await receive(db, shopA, bill({ bill_no: "3", bill_key: "3" }), [line({ inventory_id: item, paid: 20, counted: 14, damaged: 1 })]);
    const id = await lineOf(db, delivery_id);
    await fix(db, shopA, id, "replaced", 3);
    await fix(db, shopA, id, "credit", 2, 18);
    await assert.rejects(fix(db, shopA, id, "closed", 3), /More than is missing/);
    await fix(db, shopA, id, "closed", 2);
    assert.equal(await stock(db, item), 16);
    await assert.rejects(fix(db, shopA, id, "closed", 1), /More than is missing/);
  });

  await t.test("the same request with other numbers is refused, and says which delivery it was", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    const request = randomUUID();
    const { delivery_id } = await receive(db, shopA, bill({ bill_no: "4", bill_key: "4" }), [line({ inventory_id: item })], request);
    await assert.rejects(receive(db, shopA, bill({ bill_no: "4", bill_key: "4" }), [line({ inventory_id: item, counted: 9 })], request),
      (error) => /already used/.test(error.message) && error.detail === delivery_id);
    assert.equal(await stock(db, item), 10);

    const id = await lineOf(db, (await receive(db, shopA, bill({ bill_no: "4b", bill_key: "4b" }), [line({ inventory_id: item, counted: 5 })])).delivery_id);
    const fixing = randomUUID();
    await fix(db, shopA, id, "replaced", 1, null, fixing);
    await assert.rejects(fix(db, shopA, id, "replaced", 2, null, fixing), /already used/);
  });

  await t.test("the same bill twice is noticed, unless the owner says it is a different one", async () => {
    const item = await addItem(db, shopA, { stock_level: 0 });
    const lines = [line({ inventory_id: item })];
    const first = await receive(db, shopA, bill({ bill_no: "INV/77", bill_key: "inv77" }), lines);
    await assert.rejects(receive(db, shopA, bill({ bill_no: "INV 77", bill_key: "inv77", bill_date: "2026-12-20" }), lines),
      (error) => /already received/.test(error.message) && error.detail === first.delivery_id);
    assert.equal(await stock(db, item), 10);
    await receive(db, shopA, bill({ supplier: "Other Agency", supplier_key: "other agency", bill_no: "INV/77", bill_key: "inv77" }), lines);
    await receive(db, shopA, bill({ bill_no: "INV/77", bill_key: "inv77", again: true }), lines);
    assert.equal(await stock(db, item), 30);

    const plain = { bill_no: null, bill_key: null, bill_total: 512.5 };
    const noNumber = await receive(db, shopA, bill(plain), lines);
    await assert.rejects(receive(db, shopA, bill(plain), lines), /already received/);
    await receive(db, shopA, bill({ ...plain, bill_total: 513 }), lines);
    await call(db, shopA, "cancel_delivery", noNumber.delivery_id);
    await receive(db, shopA, bill(plain), lines); // the cancelled one no longer counts
  });

  await t.test("a new product is made once, with only what was counted", async () => {
    const fresh = { item_name: "Neem Soap 125g", unit_type: "pcs", price_per_unit: 28 };
    const lines = [line({ new_item: fresh, bill_key: "neem soap 125g", paid: 12, counted: 11 }), line({ new_item: fresh, bill_key: "neem soap 125g free", paid: 0, free: 1, counted: 1, amount: null, cost: null })];
    const request = randomUUID();
    await receive(db, shopA, bill({ bill_no: "5", bill_key: "5" }), lines, request);
    await receive(db, shopA, bill({ bill_no: "5", bill_key: "5" }), lines, request);
    const { rows } = await db.query("select stock_level::float, price_per_unit::float from public.inventory where item_name = 'Neem Soap 125g'");
    assert.deepEqual(rows, [{ stock_level: 12, price_per_unit: 28 }]);
    await assert.rejects(receive(db, shopA, bill({ bill_no: "6", bill_key: "6" }), [line({ new_item: { item_name: " ", price_per_unit: 1 } })]), /new product/);
  });

  await t.test("a confirmed name is remembered for that supplier, and can be corrected", async () => {
    const [right, wrong] = [await addItem(db, shopA), await addItem(db, shopA)];
    const known = () => db.query("select s.name, i.inventory_id, i.per_case::float from public.supplier_items i join public.suppliers s on s.id = i.supplier_id where bill_key = 'prl g 70g' order by s.name").then((r) => r.rows);
    await receive(db, shopA, bill({ bill_no: "8", bill_key: "8" }), [line({ inventory_id: wrong, bill_key: "prl g 70g", per_case: 24 })]);
    await receive(db, shopA, bill({ supplier: "SAMPLE DISTRIBUTORS", bill_no: "9", bill_key: "9" }), [line({ inventory_id: right, bill_key: "prl g 70g" })]);
    assert.deepEqual(await known(), [{ name: "SAMPLE DISTRIBUTORS", inventory_id: right, per_case: 24 }]);
    await receive(db, shopA, bill({ supplier: null, supplier_key: null, bill_no: "10", bill_key: "10" }), [line({ inventory_id: wrong, bill_key: "prl g 70g" })]);
    assert.equal((await known()).length, 1);
  });

  await t.test("one bad line saves nothing at all", async () => {
    const [good, kilo] = [await addItem(db, shopA, { stock_level: 5 }), await addItem(db, shopA, { item_name: "Rice", unit_type: "kg", stock_level: 1.5 })];
    const before = (await db.one("select count(*)::int n from public.deliveries")).n;
    let no = 100;
    const save = (...lines) => receive(db, shopA, bill({ bill_no: String(++no), bill_key: String(no) }), lines);
    for (const bad of [{ counted: -1 }, { counted: 1.5 }, { damaged: 11 }, { damaged: -1 }, { paid: null }, { counted: null }, { paid: 0, counted: 0 }, { paid: 2_000_000 }, { paid: "x" }]) {
      await assert.rejects(save(line({ inventory_id: good }), line({ inventory_id: good, ...bad })), undefined, JSON.stringify(bad));
    }
    await assert.rejects(save(line({ inventory_id: good }), line({ inventory_id: randomUUID() })), /Product unavailable/);
    await assert.rejects(save(line({ inventory_id: good }), line({ inventory_id: kilo, counted: 0.0001 })), /Check quantities/);
    await assert.rejects(save(), /Delivery is empty/);
    assert.deepEqual([await stock(db, good), (await db.one("select count(*)::int n from public.deliveries")).n], [5, before]);
    await save(line({ inventory_id: kilo, paid: 50, counted: 49.75 }));
    assert.equal(await stock(db, kilo), 51.25);
  });

  await t.test("a mistake can be taken back while the goods are still there", async () => {
    const item = await addItem(db, shopA, { stock_level: 3 });
    const { delivery_id } = await receive(db, shopA, bill({ bill_no: "20", bill_key: "20" }), [line({ inventory_id: item, counted: 8 })]);
    const id = await lineOf(db, delivery_id);
    const came = await fix(db, shopA, id, "replaced", 2);
    assert.equal(await stock(db, item), 13);
    assert.equal((await call(db, shopA, "undo_delivery_fix", came.fix_id)).repeated, false);
    assert.equal((await call(db, shopA, "undo_delivery_fix", came.fix_id)).repeated, true);
    assert.equal(await stock(db, item), 11);
    await fix(db, shopA, id, "replaced", 1);

    await sell(db, shopA, item, 4, 10); // 8 left, but 9 came with this delivery
    await assert.rejects(call(db, shopA, "cancel_delivery", delivery_id), /already sold/);
    await db.query("update public.inventory set stock_level = 12 where id = $1", [item]);
    assert.equal((await call(db, shopA, "cancel_delivery", delivery_id)).repeated, false);
    assert.equal((await call(db, shopA, "cancel_delivery", delivery_id)).repeated, true);
    assert.equal(await stock(db, item), 3);
    await assert.rejects(fix(db, shopA, id, "replaced", 1), /unavailable/);
  });

  await t.test("saved deliveries cannot be edited or deleted", async () => {
    for (const table of ["deliveries", "delivery_lines", "delivery_fixes", "delivery_cancellations"]) {
      for (const text of [`update public.${table} set created_at = now()`, `delete from public.${table}`]) {
        await assert.rejects(db.as(shopA, (s) => s.query(text)), /permission denied/, text);
      }
    }
  });

  await t.test("two phones: one delivery saves once, and a sale at the same moment is not lost", async () => {
    const [a, b] = [await addItem(db, shopA, { stock_level: 5 }), await addItem(db, shopA, { stock_level: 5 })];
    const request = randomUUID();
    const lines = [line({ inventory_id: b }), line({ inventory_id: a })];
    const both = await Promise.all([1, 2].map(() => receive(db, shopA, bill({ bill_no: "30", bill_key: "30" }), lines, request)));
    assert.deepEqual(both.map((r) => r.repeated).sort(), [false, true]);
    await Promise.all(Array.from({ length: 6 }, (_, i) => (i % 2
      ? sell(db, shopA, i % 4 === 1 ? a : b, 1, 10)
      : receive(db, shopA, bill({ bill_no: `31-${i}`, bill_key: `31${i}` }), lines))));
    assert.deepEqual([await stock(db, a) + await stock(db, b)], [10 + 20 + 60 - 3]);
  });

  await t.test("another shop sees and changes nothing", async () => {
    const mine = await addItem(db, shopA);
    const { delivery_id } = await receive(db, shopA, bill({ bill_no: "40", bill_key: "40" }), [line({ inventory_id: mine, counted: 1 })]);
    const id = await lineOf(db, delivery_id);
    const { fix_id } = await fix(db, shopA, id, "replaced", 1);
    for (const owner of [shopB, null]) {
      for (const table of ["suppliers", "deliveries", "delivery_lines", "delivery_fixes", "delivery_cancellations", "supplier_items"]) {
        const seen = await db.as(owner, (s) => s.query(`select * from public.${table}`)).then((r) => r.rowCount, (e) => e.message);
        assert.ok(owner ? seen === 0 : /permission denied/.test(seen), `${table}: ${seen}`);
      }
      const refused = owner ? /unavailable/ : /authentication required/;
      await assert.rejects(receive(db, owner, bill(), [line({ inventory_id: mine })]), refused);
      await assert.rejects(fix(db, owner, id, "replaced", 1), refused);
      await assert.rejects(call(db, owner, "undo_delivery_fix", fix_id), refused);
      await assert.rejects(call(db, owner, "cancel_delivery", delivery_id), refused);
    }
    // A row of their own cannot be hung on this shop's delivery either.
    await assert.rejects(db.as(shopB, (s) => s.query(
      "insert into public.delivery_lines (owner_id, delivery_id, place, item_name, paid, free, counted, damaged) values ($1, $2, 1, 'x', 1, 0, 1, 0)", [shopB, delivery_id])), /foreign key/);
  });

  await t.test("a product or a whole account can still be removed", async () => {
    const item = await addItem(db, shopB);
    await receive(db, shopB, bill(), [line({ inventory_id: item, counted: 8 })]);
    await db.query("delete from public.inventory where id = $1", [item]);
    const left = await db.one("select inventory_id, item_name, counted::float from public.delivery_lines where owner_id = $1", [shopB]);
    assert.deepEqual(left, { inventory_id: null, item_name: "Biscuit 100 g", counted: 8 });
    await db.query("delete from auth.users where id = $1", [shopB]);
    assert.equal((await db.one("select count(*)::int n from public.deliveries where owner_id = $1", [shopB])).n, 0);
  });
});

test("0007 adds only its own tables, and the rollback removes them again", async (t) => {
  const db = await freshDatabase({ until: "0006" });
  t.after(() => db.close());
  const item = await addItem(db, shopA, { stock_level: 7 });
  const picture = async () => (await db.one(await sqlFile("tests/structure.sql"))).structure;
  const before = await picture();
  await db.query(await sqlFile("migrations/0007_receiving.sql"));
  await db.query(await sqlFile("migrations/0007_receiving.sql")); // running it twice is harmless
  await receive(db, shopA, bill(), [line({ inventory_id: item })]);
  await db.query(await sqlFile("rollback/0007.sql"));
  assert.equal(await picture(), before);
  assert.equal(await stock(db, item), 17);
});
