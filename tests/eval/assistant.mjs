// Does the assistant answer from the shop's facts, and does Dimaag pick sensible
// jobs? Needs a real key, so it is not part of the normal checks:
//
//   GROQ_API_KEY=... npm run eval:assistant
//
// The shop is made up. Read the printed answers as well: a rule can only check
// that the right facts are there, that no number is made up, and the language.
import { readFile } from "node:fs/promises";
import { answerFromFacts } from "../../src/lib/assistant-ai.ts";
import { pickWithAi } from "../../src/lib/dimaag-ai.ts";
import { jobsOf, scoreAnswer, scorePicks } from "./score-assistant.mjs";

const { facts, questions, shops } = JSON.parse(await readFile("tests/fixtures/assistant/shop.json", "utf8"));
const pause = () => new Promise((resolve) => setTimeout(resolve, 25_000)); // the free plan allows about three a minute

async function measure(name, jobs) {
  let right = 0;
  for (const job of jobs) {
    const result = await job().catch((error) => ({ right: false, wrong: [error.message] }));
    if (result.right) right++;
    console.log(result.right ? " ok " : "BAD ", JSON.stringify(result));
    await pause();
  }
  console.log(`${name}: ${right} of ${jobs.length} right\n`);
}

await measure("Assistant", questions.map((question) => async () => scoreAnswer(question, await answerFromFacts(facts, question.ask, question.history ?? []), facts)));
const now = new Date();
await measure("Dimaag", shops.flatMap((shop) => ["en", "hi"].map((locale) => async () => scorePicks(shop, await pickWithAi(jobsOf(shop, now), [], locale, now), locale))));
