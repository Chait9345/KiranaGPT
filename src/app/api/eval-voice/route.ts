import phrases from "../../../../tests/fixtures/voice/phrases.json";
import { scorePhrase } from "../../../../tests/eval/score-voice.mjs";
import { understand } from "@/lib/voice-ai";

// Only on this throwaway branch, never merged: asks the real AI what made-up phrases mean.
export const maxDuration = 60;

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams, from = Number(params.get("from") ?? 0), n = Math.min(10, Number(params.get("n") ?? 8));
  const results = [];
  const list = params.get("set") === "unseen" ? phrases.unseen : phrases.phrases;
  for (const phrase of list.slice(from, from + n)) {
    const started = Date.now();
    try {
      results.push({ ...scorePhrase(phrase, await understand(phrase.said), phrases.stock), ms: Date.now() - started });
      if (Date.now() - started > 3000) results.at(-1)!.ms = Date.now() - started;
    } catch (error) {
      results.push({ said: phrase.said, error: String(error), ms: Date.now() - started });
    }
  }
  return Response.json({ from, right: results.filter((r) => "right" in r && r.right).length, of: results.length, results });
}
