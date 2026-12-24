// How well does the AI read supplier bills? Needs a real key and costs a few
// paise a run, so it is not part of the normal checks:
//
//   GROQ_API_KEY=... npm run eval:bills
//   GROQ_API_KEY=... npm run eval:bills -- path/to/expected.json
//
// The six bills in the repo are made up. For a true number, photograph real
// bills (with the shop's permission), write down what they say in the same
// format, and keep both outside the repo.
import { readFile } from "node:fs/promises";
import { askAI, extractJson } from "../../src/lib/ai.ts";
import { billPrompt, billSchema, toReadBill } from "../../src/lib/bill-reading.ts";
import { scoreBill, summary } from "./score.mjs";

const list = JSON.parse(await readFile(process.argv[2] ?? "tests/fixtures/bills/expected.json", "utf8"));
const all = [];
for (const { photo, about, ...expected } of list) {
  const image = `data:image/jpeg;base64,${(await readFile(photo)).toString("base64")}`;
  const started = Date.now();
  try {
    const read = toReadBill(extractJson(await askAI({ system: billPrompt, text: "Copy this bill.", image, json: { name: "supplier_bill", schema: billSchema }, maxTokens: 8000, timeoutMs: 45_000 })));
    const results = scoreBill(expected, read);
    all.push(...results);
    const { fields, right, empty, wrong } = summary(results);
    console.log(`${photo} (${about}): ${right}/${fields} right, ${empty} left empty, ${wrong} wrong, ${((Date.now() - started) / 1000).toFixed(1)} s`);
    for (const [field, result] of results) if (result !== "right") console.log(`   ${field}: ${result}`);
  } catch (error) {
    console.log(`${photo}: failed (${error.message})`);
  }
}
const { fields, right, empty, wrong } = summary(all);
console.log(`\nAll together: ${right}/${fields} right, ${empty} left empty, ${wrong} wrong`);
