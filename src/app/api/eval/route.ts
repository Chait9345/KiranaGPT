import { readFile } from "node:fs/promises";

import { askAI, extractJson } from "@/lib/ai";
import { billPrompt, billSchema, toReadBill } from "@/lib/bill-reading";

// Only on this throwaway branch, never merged: reads one made-up bill with the
// real AI so the result can be compared with what the bill says.
export const maxDuration = 60;
const photos = ["public/samples/bill-1.jpg", "public/samples/bill-2.jpg", "public/samples/bill-3.jpg", "public/samples/bill-4.jpg", "tests/fixtures/bills/bill-5.jpg", "tests/fixtures/bills/bill-6.jpg"];

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const photo = photos[Number(new URL(request.url).searchParams.get("n")) - 1];
  if (!photo) return Response.json({ error: "n is 1 to 6" }, { status: 400 });
  const image = `data:image/jpeg;base64,${(await readFile(photo)).toString("base64")}`;
  const started = Date.now();
  try {
    const answer = await askAI({ system: billPrompt, text: "Copy this bill.", image, json: { name: "supplier_bill", schema: billSchema }, maxTokens: 8000, timeoutMs: 45_000 });
    return Response.json({ photo, ms: Date.now() - started, raw: answer, read: toReadBill(extractJson(answer)) });
  } catch (error) {
    return Response.json({ photo, ms: Date.now() - started, error: String(error) }, { status: 502 });
  }
}
