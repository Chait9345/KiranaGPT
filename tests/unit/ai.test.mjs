// What the app does when the AI provider has a bad day, tried against a stand-in for it.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { askAI, extractJson } from "../../src/lib/ai.ts";

const asked = []; // the models that were asked, in order
let replies = [];
const server = createServer(async (req, res) => {
  let body = "";
  for await (const part of req) body += part;
  asked.push(JSON.parse(body).model);
  const { status = 200, text = "", headers = {}, never } = replies.shift() ?? {};
  if (never) return; // no answer at all
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(status === 200 ? { choices: [{ message: { content: text } }] } : { error: { message: "stand-in" } }));
});
test.before(async () => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  Object.assign(process.env, { GROQ_API_KEY: "stand-in", GROQ_BASE_URL: `http://127.0.0.1:${server.address().port}` });
  console.error = () => {}; // the app logs each failure
});
test.after(() => { server.closeAllConnections(); server.close(); });
const ask = (list, more = {}) => { asked.length = 0; replies = list; return askAI({ system: "s", text: "t", ...more }); };
const code = (expected) => (error) => error.code === expected;

test("a model that was shut down: the next one answers", async () => {
  assert.equal(await ask([{ status: 404 }, { text: "hello" }]), "hello");
  assert.deepEqual(asked, ["openai/gpt-oss-120b", "openai/gpt-oss-20b"]);
  assert.equal(await ask([{ text: "" }, { text: "hello" }]), "hello"); // and when it answers with nothing
});

test("every model fails: a safe reason, never the provider's own words", async () => {
  await assert.rejects(ask([{ status: 400 }, { status: 500 }]), code("aiFailed"));
  await assert.rejects(ask([{ status: 429 }, { status: 429 }]), code("aiBusy"));
  await assert.rejects(ask([{ never: true }], { timeoutMs: 1_600 }), code("aiTimeout"));
});

test("too many questions at once: it waits as long as the provider asks, then tries again", async () => {
  const busy = { status: 429, headers: { "retry-after": "0.1" } };
  assert.equal(await ask([busy, busy, { text: "hello" }], { timeoutMs: 12_000 }), "hello");
  assert.equal(asked.length, 3);
});

test("an answer that is not proper JSON is refused, and one with extra words around it is still read", () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Here it is: {"a":1} Hope this helps.'), { a: 1 });
  for (const broken of ["sorry, no", '{"a":', ""]) assert.throws(() => extractJson(broken), code("aiFailed"));
});
