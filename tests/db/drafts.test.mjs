import test from "node:test";
import assert from "node:assert/strict";
import { addCustomer, addItem, freshDatabase, shopA, shopB, sqlFile } from "./harness.mjs";

test("drafts and AI records", async (t) => {
  const db = await freshDatabase();
  t.after(() => db.close());
  const as = (shop, text, values = []) => db.as(shop, (s) => s.query(text, values));
  const item = await addItem(db, shopA, { stock_level: 10 });
  const customer = await addCustomer(db, shopA, { total_debt: 500 });
  const start = async () => (await as(shopA, "insert into public.action_drafts (owner_id, kind, payload) values ($1, 'sale', '{}') returning id, version, expires_at > now() + interval '14 minutes' and expires_at <= now() + interval '15 minutes' as soon", [shopA])).rows[0];

  await t.test("a draft changes no stock, no balance and no bill", async () => {
    const draft = await start();
    assert.deepEqual([draft.version, draft.soon], [1, true]);
    assert.equal(Number((await db.one("select stock_level from public.inventory where id = $1", [item])).stock_level), 10);
    assert.equal(Number((await db.one("select total_debt from public.khatabook where id = $1", [customer])).total_debt), 500);
    assert.equal(Number((await db.one("select count(*) n from public.transactions")).n), 0);
  });

  await t.test("another shop and a visitor cannot read, change, plant or confirm one", async () => {
    const { id } = await start();
    assert.equal((await as(shopB, "select * from public.action_drafts")).rowCount, 0);
    assert.equal((await as(shopB, "update public.action_drafts set version = 9 where id = $1", [id])).rowCount, 0);
    await assert.rejects(as(shopB, "insert into public.action_drafts (owner_id, kind, payload) values ($1, 'sale', '{}')", [shopA]), /row-level security/);
    await assert.rejects(as(shopA, "update public.action_drafts set owner_id = $1 where id = $2", [shopB, id]), /row-level security/);
    await assert.rejects(as(null, "select * from public.action_drafts"), /permission denied/);
    await assert.rejects(as(shopA, "delete from public.action_drafts"), /permission denied/);
    await assert.rejects(as(shopA, "insert into public.action_drafts (owner_id, kind, payload) values ($1, 'delete_everything', '{}')", [shopA]), /violates check/);
  });

  await t.test("only the version on the screen can be changed, so two taps cannot both win", async () => {
    const { id } = await start();
    const next = () => as(shopA, "update public.action_drafts set version = 2 where id = $1 and version = 1", [id]);
    const [a, b] = await Promise.all([next(), next()]);
    assert.equal(a.rowCount + b.rowCount, 1);
  });

  await t.test("confirming twice with the draft's id is one sale", async () => {
    const { id } = await start();
    const price = Number((await db.one("select price_per_unit from public.inventory where id = $1", [item])).price_per_unit);
    const sell = () => as(shopA, "select public.checkout_sale($1, $2, 'cash', null, $3) r", [shopA, JSON.stringify([{ inventory_id: item, quantity: 2, price_per_unit: price }]), id]);
    const results = [await sell(), await sell()].map((r) => r.rows[0].r.bill_id);
    assert.equal(results[0], results[1]);
    assert.equal(Number((await db.one("select stock_level from public.inventory where id = $1", [item])).stock_level), 8);
  });

  await t.test("the AI record has no room for words, belongs to one shop and cannot be rewritten", async () => {
    await as(shopA, "insert into public.ai_calls (owner_id, feature, model, ms, ok, tokens_in, tokens_out) values ($1, 'task', 'm', 900, true, 10, 5)", [shopA]);
    assert.equal((await as(shopB, "select * from public.ai_calls")).rowCount, 0);
    await assert.rejects(as(shopB, "insert into public.ai_calls (owner_id, feature, ms, ok) values ($1, 'task', 1, true)", [shopA]), /row-level security/);
    await assert.rejects(as(shopA, "insert into public.ai_calls (owner_id, feature, ms, ok, problem) values ($1, 'task', 1, false, $2)", [shopA, "x".repeat(41)]), /violates check/);
    await assert.rejects(as(shopA, "update public.ai_calls set ms = 1"), /permission denied/);
    await assert.rejects(as(shopA, "delete from public.ai_calls"), /permission denied/);
    const columns = (await db.query("select column_name c from information_schema.columns where table_schema = 'public' and table_name = 'ai_calls'")).rows.map((r) => r.c).sort();
    assert.deepEqual(columns, ["created_at", "feature", "id", "model", "ms", "ok", "owner_id", "problem", "tokens_in", "tokens_out"]);
  });

  await t.test("going back removes both and nothing else", async () => {
    await db.query(await sqlFile("rollback/0010.sql"));
    const left = (await db.query("select to_regclass('public.action_drafts') a, to_regclass('public.ai_calls') b, to_regclass('public.inventory') c")).rows[0];
    assert.deepEqual([left.a, left.b, left.c === null], [null, null, false]);
  });
});
