import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { addCustomer, addItem, freshDatabase, shopA, shopB } from "./harness.mjs";

// Three hundred things a shop does, in a random but repeatable order. After
// them, every way of adding up the money and the goods must agree.
const random = (seed) => () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const near = (a, b, what) => assert.ok(Math.abs(Number(a) - Number(b)) < 0.011, `${what}: ${a} and ${b}`);

for (const seed of [1, 2, 3]) {
  test(`a busy shop adds up in every way (${seed})`, async (t) => {
    const db = await freshDatabase();
    t.after(() => db.close());
    const next = random(seed), pick = (list) => list[Math.floor(next() * list.length)];
    const rpc = (name, ...values) => db.as(shopA, async (s) => (await s.query(`select public.${name}(${values.map((_, i) => `$${i + 1}`).join(", ")}) r`, values)).rows[0].r);
    const items = [], people = [];
    for (let i = 0; i < 6; i++) items.push(await addItem(db, shopA, { item_name: `Item ${i}`, stock_level: i < 2 ? 20 : 0, price_per_unit: 10 + 7 * i }));
    for (let i = 0; i < 3; i++) people.push(await addCustomer(db, shopA, { customer_name: `P${i}`, total_debt: 0, credit_limit: 5000 }));
    const other = await addItem(db, shopB, { stock_level: 9 });
    const price = async (id) => Number((await db.one("select price_per_unit p from public.inventory where id = $1", [id])).p);
    const sales = [], did = {}, refused = {};
    let bill = 0;

    const ACTIONS = {
      async receive() {
        const paid = 5 + Math.floor(next() * 20), free = Math.floor(next() * 4), counted = paid + free - Math.floor(next() * 3), damaged = Math.floor(next() * 2);
        const amount = Math.round(paid * (5 + next() * 20) * 100) / 100;
        const line = { inventory_id: pick(items), bill_text: "X", bill_key: "x", paid, free, counted, damaged, amount, cost: amount, ...(next() < 0.4 ? { expiry: "2099-01-01" } : {}) };
        bill++;
        await rpc("save_delivery", JSON.stringify({ supplier: "S", supplier_key: "s", bill_no: String(bill), bill_key: String(bill), bill_date: "2026-12-24", bill_total: amount, from_photo: false }), JSON.stringify([line]), randomUUID());
      },
      async sell() {
        const id = pick(items), request = randomUUID(), pay = pick(["cash", "upi", "udhaar"]);
        const lines = JSON.stringify([{ inventory_id: id, quantity: 1 + Math.floor(next() * 4), price_per_unit: await price(id) }]);
        const sale = await rpc("checkout_sale", shopA, lines, pay, pay === "udhaar" ? pick(people) : null, request);
        sales.push(sale.bill_id);
      },
      async cancel() { if (sales.length) { const id = pick(sales); await rpc("cancel_sale", id); sales.splice(sales.indexOf(id), 1); } },
      async pay() { await rpc("record_payment", pick(people), 5 + Math.floor(next() * 40), pick(["cash", "upi"]), randomUUID()); },
      async loose() { await rpc("write_off", pick(items), null, 1, "damaged", randomUUID()); },
      async price() { await db.as(shopA, (s) => s.query("update public.inventory set price_per_unit = $1 where id = $2", [10 + Math.floor(next() * 50), pick(items)])); },
    };
    const order = ["receive", "receive", "sell", "sell", "sell", "sell", "sell", "cancel", "pay", "loose", "price"];
    for (let i = 0; i < 300; i++) {
      const name = pick(order);
      // Selling more than there is, or paying more than is owed, is refused. That is part of the test.
      await ACTIONS[name]().then(() => { did[name] = (did[name] ?? 0) + 1; }, (e) => { assert.match(e.message, name === "loose" ? /Check quantities|stock/i : /stock|owe|balance|less|left|more|cancel/i, name); refused[name] = (refused[name] ?? 0) + 1; });
    }
    assert.ok(did.sell > 40 && did.receive > 20 && did.pay > 3 && did.cancel > 3 && did.loose > 3 && refused.sell > 0, JSON.stringify({ did, refused }));

    const f = await rpc("money_facts", "2000-01-01", "2100-01-01");
    const rows = (text) => db.query(text, [shopA]).then((r) => r.rows);
    const [real] = await rows(`select coalesce(sum(total_amount), 0) sales, coalesce(sum(total_amount) filter (where payment_status = 'paid' and payment_method = 'cash'), 0) cash, coalesce(sum(total_amount) filter (where payment_method = 'upi'), 0) upi, coalesce(sum(total_amount) filter (where payment_status = 'pending'), 0) udhaar
      from public.transactions t where owner_id = $1 and not exists (select 1 from public.bill_cancellations c where c.bill_id = t.id)`);
    for (const key of ["sales", "cash", "upi", "udhaar"]) near(f[key], real[key], key);
    near(Number(f.cash) + Number(f.upi) + Number(f.udhaar), f.sales, "ways to pay");
    near(Number(f.costed_sales) + Number(f.uncosted_sales), f.sales, "known and unknown cost");

    const [owe] = await rows("select sum(total_debt) n from public.khatabook where owner_id = $1");
    const [paid] = await rows("select coalesce(sum(amount), 0) n from public.khata_payments where owner_id = $1");
    near(owe.n, Number(real.udhaar) - Number(paid.n), "what customers owe");

    // Goods: every item's stock is what its recorded moves add up to, and so is what it cost.
    for (const r of await rows("select i.item_name n, i.stock_level s, i.costed_qty q, i.costed_value v, (select sum(change) from public.stock_moves m where m.inventory_id = i.id) moved, (select sum(remaining) from public.batches b where b.inventory_id = i.id) dated from public.inventory i where owner_id = $1")) {
      near(r.s, r.moved, `${r.n} stock`);
      assert.ok(Number(r.s) >= 0 && Number(r.q) >= 0 && Number(r.q) <= Number(r.s) && Number(r.v) >= -0.001 && Number(r.dated ?? 0) <= Number(r.s), JSON.stringify(r));
    }
    // Money: what was paid for goods is still on the shelf, was sold, or was lost.
    const [shelf] = await rows("select sum(costed_value) n from public.inventory where owner_id = $1");
    const [bought] = await rows("select sum(cost) n from public.delivery_lines where owner_id = $1");
    const gone = Number(f.cost) + Number(f.cost_in_uncosted) + Number(f.written_off);
    assert.ok(Math.abs(Number(bought.n) - Number(shelf.n) - gone) < 0.01 * did.sell, `bought ${bought.n}, on the shelf ${shelf.n}, gone ${gone}`); // each bill line is rounded to a paisa
    assert.equal(Number((await db.one("select stock_level from public.inventory where id = $1", [other])).stock_level), 9);
  });
}
