import { readFile } from "node:fs/promises";

import expected from "../../../../tests/fixtures/bills/expected.json";
import { scoreBill, summary } from "../../../../tests/eval/score.mjs";
import { askAI, extractJson } from "@/lib/ai";
import { billPrompt, billSchema, toReadBill } from "@/lib/bill-reading";

// Only on this throwaway branch, never merged: reads one made-up bill exactly the
// way the app does, and compares it with what the bill really says.
export const maxDuration = 60;

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const bill = expected[Number(new URL(request.url).searchParams.get("n")) - 1];
  if (!bill) return Response.json({ error: "n is 1 to 6" }, { status: 400 });
  const image = `data:image/jpeg;base64,${(await readFile(bill.photo)).toString("base64")}`;
  const started = Date.now();
  try {
    const read = toReadBill(extractJson(await askAI({ system: billPrompt, text: "Copy this bill.", image, json: { name: "supplier_bill", schema: billSchema }, maxTokens: 6000, timeoutMs: 50_000 })));
    const results = scoreBill(bill, read) as Array<[string, string]>;
    return Response.json({ ms: Date.now() - started, ...summary(results), not_right: results.filter(([, result]) => result !== "right") });
  } catch (error) {
    return Response.json({ ms: Date.now() - started, error: String(error) });
  }
}
