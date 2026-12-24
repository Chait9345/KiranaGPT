import sharp from "sharp";

import { askAI, extractJson } from "@/lib/ai";
import { billPrompt, billSchema, toReadBill } from "@/lib/bill-reading";

// Only on this throwaway branch, never merged: reads real receipts from a public
// research set (ICDAR 2019 SROIE) the way the app reads a photo. Nothing is kept.
export const maxDuration = 60;

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const trim = new URL(request.url).searchParams.has("trim");
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter((id) => /^\d{3}$/.test(id)).slice(0, 3);
  const results = [];
  for (const id of ids) {
    const started = Date.now();
    try {
      const photo = await fetch(`https://raw.githubusercontent.com/zzzDavid/ICDAR-2019-SROIE/master/data/img/${id}.jpg`);
      if (!photo.ok) throw new Error(`photo ${photo.status}`);
      const whole = Buffer.from(await photo.arrayBuffer());
      const small = await sharp(trim ? await sharp(whole).median(5).trim({ threshold: 40 }).toBuffer() : whole).resize({ width: 1800, height: 1800, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
      const image = `data:image/jpeg;base64,${small.toString("base64")}`;
      const answer = await askAI({ system: billPrompt, text: "Copy this bill.", image, json: { name: "supplier_bill", schema: billSchema }, maxTokens: 6000, timeoutMs: 50_000 });
      const raw = extractJson(answer);
      results.push({ id, ms: Date.now() - started, raw, read: toReadBill(raw) });
    } catch (error) {
      results.push({ id, ms: Date.now() - started, error: String(error) });
    }
  }
  return Response.json({ results });
}
