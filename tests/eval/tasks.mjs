// Bills, payments, corrections and plans in words, with the real AI:
//   GROQ_API_KEY=... npm run eval:tasks
import { readFileSync } from "node:fs";
import { makeShop, runPhrase, summary } from "./score-task.mjs";

const fixture = JSON.parse(readFileSync(new URL("../fixtures/tasks/phrases.json", import.meta.url), "utf8"));
const shop = makeShop(fixture);
const rows = [];
for (const phrase of fixture.phrases) {
  const started = Date.now();
  const row = await runPhrase(phrase, shop).catch((error) => ({ said: phrase.said, right: false, wrong: [String(error)], items: null }));
  rows.push({ ...row, ms: Date.now() - started });
  console.log(row.right ? "ok   " : "WRONG", phrase.said, row.right ? "" : `-> ${row.wrong.join(", ")}`);
}
console.log(summary(rows));
