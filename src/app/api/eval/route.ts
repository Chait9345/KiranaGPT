import { readFile } from "node:fs/promises";
import Groq from "groq-sdk";
import sharp from "sharp";

// Only on this throwaway branch, never merged. Reads one of the made-up bills
// with the settings in the address, so prompts can be compared quickly.
export const maxDuration = 60;
const photos = ["public/samples/bill-1.jpg", "public/samples/bill-2.jpg", "public/samples/bill-3.jpg", "public/samples/bill-4.jpg", "tests/fixtures/bills/bill-5.jpg", "tests/fixtures/bills/bill-6.jpg"];

type Config = { system: string; text?: string; format?: unknown; maxTokens?: number; side?: number; tiles?: number; model?: string; temperature?: number };

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams;
  const photo = photos[Number(params.get("n")) - 1];
  if (!photo) return Response.json({ error: "n is 1 to 6" }, { status: 400 });
  const [name, at] = [params.get("c") ?? "", params.get("at") ?? ""];
  if (!/^[a-z0-9-]+$/.test(name) || !/^[0-9a-f]{40}$/.test(at)) return Response.json({ error: "c and at are needed" }, { status: 400 });
  const config = (await (await fetch(`https://raw.githubusercontent.com/Chait9345/KiranaGPT/${at}/tests/eval/configs/${name}.json`)).json()) as Config;

  const source = sharp(await readFile(photo));
  const { width = 0, height = 0 } = await source.metadata();
  const side = config.side ?? 1800;
  const jpeg = async (region?: { left: number; top: number; width: number; height: number }) => {
    let image = sharp(await readFile(photo));
    if (region) image = image.extract(region);
    return `data:image/jpeg;base64,${(await image.resize({ width: side, height: side, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer()).toString("base64")}`;
  };
  const images = [await jpeg()];
  if (config.tiles === 2) {
    const half = Math.round(height * 0.55);
    images.push(await jpeg({ left: 0, top: 0, width, height: half }), await jpeg({ left: 0, top: height - half, width, height: half }));
  }
  const started = Date.now();
  try {
    const answer = await new Groq({ apiKey: process.env.GROQ_API_KEY, maxRetries: 0 }).chat.completions.create({
      model: config.model ?? "qwen/qwen3.8-27b", reasoning_effort: "none", max_completion_tokens: config.maxTokens ?? 3000, temperature: config.temperature ?? 0,
      messages: [{ role: "system", content: config.system }, { role: "user", content: [{ type: "text", text: config.text ?? "Copy this bill." }, ...images.map((url) => ({ type: "image_url", image_url: { url } }))] }],
      ...(config.format ? { response_format: config.format } : {}),
    } as never, { timeout: 45_000 });
    const result = answer as unknown as { choices: Array<{ message: { content: string }; finish_reason: string }>; usage: unknown };
    return Response.json({ photo, size: [width, height], ms: Date.now() - started, usage: result.usage, finish: result.choices[0].finish_reason, raw: result.choices[0].message.content });
  } catch (error) {
    const problem = error as { status?: number; message?: string; headers?: Headers };
    return Response.json({ photo, ms: Date.now() - started, status: problem.status, error: String(problem.message ?? error).replace(/org_\w+/g, "org"), retry: problem.headers?.get?.("retry-after") }, { status: 200 });
  }
}
