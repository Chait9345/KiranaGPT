// Does the AI understand what the owner says? Needs a real key, so it is not
// part of the normal checks:
//
//   GROQ_API_KEY=... npm run eval:voice
//
// This starts from text. How well a phone turns speech into text can only be
// tried on a phone.
import { readFile } from "node:fs/promises";
import { understand } from "../../src/lib/voice-ai.ts";
import { scorePhrase } from "./score-voice.mjs";

const { stock, phrases, unseen } = JSON.parse(await readFile("tests/fixtures/voice/phrases.json", "utf8"));
for (const [name, list] of [["The prompt was improved with these", phrases], ["Written before the prompt was tried on them", unseen]]) {
  let right = 0;
  for (const phrase of list) {
    try {
      const result = scorePhrase(phrase, await understand(phrase.said), stock);
      if (result.right) right++;
      else console.log(`   ${phrase.said}: ${result.wrong.join(", ")}`);
    } catch (error) {
      console.log(`   ${phrase.said}: failed (${error.message})`);
    }
    await new Promise((resolve) => setTimeout(resolve, 7000)); // the free plan allows about nine a minute
  }
  console.log(`${name}: ${right} of ${list.length} right`);
}
