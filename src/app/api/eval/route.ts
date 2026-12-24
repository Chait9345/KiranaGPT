import { readFile } from "node:fs/promises";
import sharp from "sharp";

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
  const params = new URL(request.url).searchParams;
  let picture = sharp(await readFile(bill.photo));
  const { width = 0, height = 0 } = await picture.metadata();
  const trim = params.get("trim"); // cut this share off every side
  if (trim) { const [x, y] = [Math.round(width * Number(trim)), Math.round(height * Number(trim))]; picture = sharp(await picture.extract({ left: x, top: y, width: width - 2 * x, height: height - 2 * y }).toBuffer()); }
  const now = await picture.metadata();
  const shape = Number(params.get("shape")); // the least height as a share of the width
  if (shape && now.height! < now.width! * shape) picture = sharp(await picture.extend({ bottom: Math.round(now.width! * shape) - now.height!, background: "#fff" }).toBuffer());
  const side = Number(params.get("side") ?? 0);
  if (side) picture = sharp(await picture.resize({ width: side, height: side, fit: "inside" }).toBuffer());
  const final = await picture.jpeg({ quality: 88 }).toBuffer({ resolveWithObject: true });
  const image = `data:image/jpeg;base64,${final.data.toString("base64")}`;
  const started = Date.now();
  try {
    const read = toReadBill(extractJson(await askAI({ system: billPrompt, text: "Copy this bill.", image, json: { name: "supplier_bill", schema: billSchema }, maxTokens: 6000, timeoutMs: 50_000 })));
    const results = scoreBill(bill, read) as Array<[string, string]>;
    return Response.json({ size: [final.info.width, final.info.height], ms: Date.now() - started, ...summary(results), not_right: results.filter(([, result]) => result !== "right") });
  } catch (error) {
    return Response.json({ ms: Date.now() - started, error: String(error) });
  }
}
