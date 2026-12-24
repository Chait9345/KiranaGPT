// Builds a throwaway database from the repo's own migrations, so every test
// runs against the same structure as the live project without touching it.
import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const adminUrl = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:55432/postgres";

const host = new URL(adminUrl).hostname;
if (!["127.0.0.1", "localhost", "postgres", "::1", "[::1]"].includes(host)) {
  throw new Error(`Database tests only run on a private local database, not on ${host}`);
}

export const shopA = "aaaaaaaa-0000-4000-8000-000000000001";
export const shopB = "bbbbbbbb-0000-4000-8000-000000000002";

export const sqlFile = (name) => readFile(path.join(root, "supabase", name), "utf8");

/** `until` stops after that migration number, to test what a later one does to real data. */
export async function applyMigrations(client, until = "9999") {
  await client.query(await sqlFile("tests/local-supabase.sql"));
  const files = (await readdir(path.join(root, "supabase/migrations"))).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files.filter((f) => f.slice(0, 4) <= until)) await client.query(await sqlFile(`migrations/${file}`));
}

export async function freshDatabase({ until } = {}) {
  const name = `kirana_test_${process.pid}_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();

  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  const db = new pg.Client({ connectionString: url.href });
  try {
    // Roles belong to the whole server, so on a new one two test files would try
    // to create them at the same moment. One at a time.
    await admin.query("select pg_advisory_lock(20261224)");
    await admin.query(`create database ${name}`);
    await db.connect();
    await applyMigrations(db, until);
    await db.query("insert into auth.users (id, email) values ($1, 'a@example.test'), ($2, 'b@example.test')", [shopA, shopB]);
    await admin.query("select pg_advisory_unlock(20261224)");
  } catch (error) {
    // Open connections would keep the test run waiting forever.
    await db.end().catch(() => {});
    await admin.end().catch(() => {});
    throw error;
  }

  const extra = new Set();

  /** Opens a transaction the way Supabase does for a signed-in shop (or a signed-out visitor). */
  async function session(owner) {
    const client = new pg.Client({ connectionString: url.href });
    await client.connect();
    extra.add(client);
    await client.query("begin");
    await client.query(`set local role ${owner ? "authenticated" : "anon"}`);
    await client.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify(owner ? { sub: owner, role: "authenticated" } : { role: "anon" }),
    ]);
    return {
      query: (text, values) => client.query(text, values),
      async commit() { await client.query("commit"); await this.close(); },
      async rollback() { await client.query("rollback").catch(() => {}); await this.close(); },
      async close() { extra.delete(client); await client.end(); },
    };
  }

  /** Runs `work` as one request from a shop: commits on success, rolls back on error. */
  async function as(owner, work) {
    const s = await session(owner);
    try {
      const result = await work(s);
      await s.commit();
      return result;
    } catch (error) {
      await s.rollback();
      throw error;
    }
  }

  return {
    query: (text, values) => db.query(text, values),
    one: async (text, values) => (await db.query(text, values)).rows[0],
    session,
    as,
    async close() {
      await Promise.all([...extra].map((c) => c.end().catch(() => {})));
      await db.end();
      await admin.query(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}

export async function addItem(db, owner, fields = {}) {
  const row = { item_name: "Biscuit 100 g", stock_level: 10, price_per_unit: 10, unit_type: "pcs", ...fields };
  const keys = Object.keys(row);
  const { id } = await db.one(
    `insert into public.inventory (owner_id, ${keys.join(", ")}) values ($1, ${keys.map((_, i) => `$${i + 2}`).join(", ")}) returning id`,
    [owner, ...Object.values(row)],
  );
  return id;
}

export async function addCustomer(db, owner, fields = {}) {
  const row = { customer_name: "Test customer", total_debt: 0, credit_limit: 2000, ...fields };
  const keys = Object.keys(row);
  const { id } = await db.one(
    `insert into public.khatabook (owner_id, ${keys.join(", ")}) values ($1, ${keys.map((_, i) => `$${i + 2}`).join(", ")}) returning id`,
    [owner, ...Object.values(row)],
  );
  return id;
}
