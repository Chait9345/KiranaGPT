// Private copy of KiranaGPT's backend for testing: Postgres + PostgREST (the
// real Supabase data API) plus small stand-ins for login, storage and the AI.
// Nothing here talks to the live project.
//
//   TEST_DATABASE_URL  admin connection to a local Postgres
//   POSTGREST_BIN      path to the postgrest binary
//
// Then run the app with the variables printed in tests/bench/env.mjs.
import { spawn } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { createServer, request as httpRequest } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import pg from "pg";
import { applyMigrations } from "../db/harness.mjs";
import { ANON_KEY, GATEWAY_PORT, JWT_SECRET, PASSWORD, REST_PORT, sign } from "./env.mjs";
import { seed } from "./seed.mjs";

const adminUrl = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:55432/postgres";
const DB = "kirana_bench";

const admin = new pg.Client({ connectionString: adminUrl });
await admin.connect();
await admin.query(`drop database if exists ${DB} with (force)`);
await admin.query(`create database ${DB}`);
await admin.end();

const url = new URL(adminUrl);
url.pathname = `/${DB}`;
const db = new pg.Pool({ connectionString: url.href, max: 5 });
{
  const client = await db.connect();
  await applyMigrations(client);
  await seed(client);
  client.release();
}

const restUrl = new URL(url);
restUrl.username = "authenticator";
const conf = path.join(await mkdtemp(path.join(tmpdir(), "bench-")), "postgrest.conf");
await writeFile(conf, [
  `db-uri = "${restUrl.href}"`, `db-schemas = "public"`, `db-anon-role = "anon"`,
  `jwt-secret = "${JWT_SECRET}"`, `server-host = "127.0.0.1"`, `server-port = ${REST_PORT}`,
  `db-max-rows = 1000`, `log-level = "error"`,
].join("\n"));
const rest = spawn(process.env.POSTGREST_BIN ?? "postgrest", [conf], { stdio: "inherit" });
rest.on("exit", (code) => { console.error("PostgREST stopped", code); process.exit(1); });
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => { rest.kill(); process.exit(0); });

const refreshTokens = new Map();
const faults = []; // { method?, match, status, body, delay, times }
const calls = [];
let speech = []; // what the made-up speech service hears next
let aiReplies = [];
let demoOpen = true; // the switch for demo shops in the project's sign-in settings

const json = (res, status, body) => {
  res.writeHead(status, { "content-type": "application/json", "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" });
  res.end(body === undefined ? "" : JSON.stringify(body));
};
const read = async (req) => { const chunks = []; for await (const c of req) chunks.push(c); return Buffer.concat(chunks); };

function verify(token) {
  const [h, p, s] = String(token ?? "").split(".");
  if (!s || createHmac("sha256", JWT_SECRET).update(`${h}.${p}`).digest("base64url") !== s) return null;
  const claims = JSON.parse(Buffer.from(p, "base64url").toString());
  return claims.exp > Date.now() / 1000 ? claims : null;
}
const publicUser = (u) => ({ id: u.id, aud: "authenticated", role: "authenticated", email: u.email, app_metadata: {}, user_metadata: {}, created_at: u.created_at, is_anonymous: u.is_anonymous });
function newSession(user, seconds = 3600, refresh_token = randomUUID()) {
  if (!refreshTokens.has(refresh_token)) refreshTokens.set(refresh_token, { user, next: null });
  const expires_at = Math.floor(Date.now() / 1000) + seconds;
  return {
    access_token: sign({ sub: user.id, email: user.email, role: "authenticated", aud: "authenticated", exp: expires_at, is_anonymous: user.is_anonymous }),
    token_type: "bearer", expires_in: seconds, expires_at, refresh_token, user: publicUser(user),
  };
}
const findUser = async (email) => (await db.query("select * from auth.users where email = $1", [String(email ?? "").toLowerCase()])).rows[0];

async function auth(req, res, target) {
  const body = req.method === "POST" ? JSON.parse((await read(req)).toString() || "{}") : {};
  if (target.pathname.endsWith("/token")) {
    if (target.searchParams.get("grant_type") === "refresh_token") {
      calls.push("renewed");
      // Each token works once. The one before the current one gives the current one again, like the live service.
      const used = refreshTokens.get(body.refresh_token);
      if (!used) return json(res, 400, { code: 400, error_code: "refresh_token_not_found", msg: "Invalid Refresh Token: Refresh Token Not Found" });
      if (used.next && refreshTokens.get(used.next)?.next) return json(res, 400, { code: 400, error_code: "refresh_token_already_used", msg: "Invalid Refresh Token: Already Used" });
      used.next ??= randomUUID();
      return json(res, 200, newSession(used.user, 3600, used.next));
    }
    const user = await findUser(body.email);
    if (!user || body.password !== PASSWORD) return json(res, 400, { code: 400, error_code: "invalid_credentials", msg: "Invalid login credentials" });
    return json(res, 200, newSession(user, body.email.startsWith("short-session") ? 5 : 3600));
  }
  if (target.pathname.endsWith("/user")) {
    const claims = verify(req.headers.authorization?.replace("Bearer ", ""));
    if (!claims?.sub) return json(res, 403, { code: 403, error_code: "bad_jwt", msg: "invalid JWT" });
    const { rows: [user] } = await db.query("select * from auth.users where id = $1", [claims.sub]);
    return user ? json(res, 200, publicUser(user)) : json(res, 403, { code: 403, error_code: "user_not_found", msg: "User not found" });
  }
  if (target.pathname.endsWith("/signup")) {
    if (!body.email) {
      if (!demoOpen) return json(res, 422, { code: 422, error_code: "anonymous_provider_disabled", msg: "Anonymous sign-ins are disabled" });
      const { rows: [visitor] } = await db.query("insert into auth.users (is_anonymous) values (true) returning *");
      return json(res, 200, newSession(visitor));
    }
    if (await findUser(body.email)) return json(res, 422, { code: 422, error_code: "user_already_exists", msg: "User already registered" });
    const { rows: [user] } = await db.query("insert into auth.users (email) values ($1) returning *", [body.email.toLowerCase()]);
    // The live project asks new owners to confirm their email, so no session comes back.
    return json(res, 200, body.email.startsWith("confirm") ? publicUser(user) : newSession(user));
  }
  if (target.pathname.endsWith("/logout")) return json(res, 204);
  return json(res, 404, { msg: "not in the bench" });
}

function proxyToRest(req, res, target) {
  const headers = { ...req.headers, host: `127.0.0.1:${REST_PORT}` };
  delete headers.apikey;
  const out = httpRequest({ host: "127.0.0.1", port: REST_PORT, method: req.method, path: target.pathname.replace("/rest/v1", "") + target.search, headers }, (up) => {
    res.writeHead(up.statusCode, up.headers);
    up.pipe(res);
  });
  out.on("error", (e) => json(res, 502, { message: e.message }));
  req.pipe(out);
}

createServer(async (req, res) => {
  try {
    const target = new URL(req.url, "http://bench");
    if (req.method === "OPTIONS") return json(res, 204);
    if (target.pathname === "/ready") return json(res, 200, { ok: true });
    if (target.pathname.startsWith("/bench/")) {
      const body = JSON.parse((await read(req)).toString() || "{}");
      if (target.pathname === "/bench/reset") {
        faults.length = 0; calls.length = 0; aiReplies = []; speech = []; demoOpen = true;
        await db.query("truncate public.transactions, public.inventory, public.khatabook, auth.users cascade");
        await seed(db);
        return json(res, 200, { ok: true });
      }
      if (target.pathname === "/bench/fail") { faults.push({ times: 1, status: 500, body: { message: "bench fault" }, ...body }); return json(res, 200, { ok: true }); }
      if (target.pathname === "/bench/heal") { faults.length = 0; return json(res, 200, { ok: true }); }
      if (target.pathname === "/bench/ai") { aiReplies = body.replies; return json(res, 200, { ok: true }); }
      if (target.pathname === "/bench/speech") { speech = body.replies; return json(res, 200, { ok: true }); }
      if (target.pathname === "/bench/calls") return json(res, 200, calls);
      if (target.pathname === "/bench/demo") { demoOpen = body.open; return json(res, 200, { ok: true }); }
      if (target.pathname === "/bench/signout") { refreshTokens.clear(); return json(res, 200, { ok: true }); }
      if (target.pathname === "/bench/sql") return json(res, 200, (await db.query(body.text, body.values)).rows);
    }

    const fault = faults.find((f) => new RegExp(f.match).test(`${req.method} ${target.pathname}${target.search}`));
    if (!target.pathname.startsWith("/auth/")) calls.push(`${req.method} ${target.pathname}${target.search}`);
    if (fault) {
      if (--fault.times <= 0) faults.splice(faults.indexOf(fault), 1);
      if (fault.delay) await new Promise((r) => setTimeout(r, fault.delay));
      if (fault.status) { await read(req); return json(res, fault.status, fault.body); }
    }

    if (target.pathname.startsWith("/auth/v1")) return await auth(req, res, target);
    if (target.pathname.startsWith("/rest/v1")) return proxyToRest(req, res, target);
    if (target.pathname.startsWith("/storage/v1")) {
      // Same answer as the live project: the receipts bucket has no upload rule.
      await read(req);
      return json(res, 400, { statusCode: "403", error: "Unauthorized", message: "new row violates row-level security policy" });
    }
    // Made-up, mild weather: it changes no forecast. And one town that exists.
    if (target.pathname === "/weather") {
      const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + 330 * 60_000 + i * 86_400_000).toISOString().slice(0, 10));
      return json(res, 200, { daily: { time: days, temperature_2m_max: days.map(() => 27), temperature_2m_min: days.map(() => 17), precipitation_sum: days.map(() => 0) } });
    }
    if (target.pathname === "/places") return json(res, 200, target.searchParams.get("name") === "Indore" ? { results: [{ country_code: "IN", latitude: 22.71792, longitude: 75.8333 }] } : {});
    if (target.pathname.endsWith("/audio/transcriptions")) {
      const form = await new Response(await read(req), { headers: { "content-type": req.headers["content-type"] } }).formData();
      const file = form.get("file");
      calls.push({ speech: { model: form.get("model"), language: form.get("language"), name: file.name, bytes: file.size } });
      const reply = speech.length > 1 ? speech.shift() : speech[0] ?? { text: "" };
      if (reply.status) return json(res, reply.status, { error: { message: "bench speech failure" } });
      return json(res, 200, reply);
    }
    if (target.pathname.endsWith("/chat/completions")) {
      const body = JSON.parse((await read(req)).toString());
      calls.push({ ai: body });
      const reply = aiReplies.length > 1 ? aiReplies.shift() : aiReplies[0] ?? { content: '{"items":[],"insights":[]}' };
      if (reply.delay) await new Promise((r) => setTimeout(r, reply.delay));
      if (reply.retryAfter) res.setHeader("retry-after", String(reply.retryAfter));
      if (reply.status) return json(res, reply.status, { error: { message: reply.error ?? "bench AI failure" } });
      return json(res, 200, { id: "bench", model: body.model, choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: typeof reply.content === "string" ? reply.content : JSON.stringify(reply.content) } }] });
    }
    return json(res, 404, { message: "not in the bench" });
  } catch (error) {
    json(res, 500, { message: String(error) });
  }
}).listen(GATEWAY_PORT, "127.0.0.1", () => console.log(`Bench ready on http://127.0.0.1:${GATEWAY_PORT} (anon key ${ANON_KEY.slice(0, 12)}…)`));
