import shop from "../../../../tests/fixtures/assistant/shop.json";
import { scoreAnswer } from "../../../../tests/eval/score-assistant.mjs";
import { answerFromFacts } from "@/lib/assistant-ai";

// Only on this throwaway branch, never merged: asks the real AI about a made-up shop.
export const maxDuration = 60;

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams, from = Number(params.get("from") ?? 0), n = Math.min(4, Number(params.get("n") ?? 3));
  const results = [];
  for (const question of shop.questions.slice(from, from + n)) {
    const started = Date.now();
    const history = ("history" in question ? question.history : []) as Array<{ role: "user" | "assistant"; content: string }>;
    try { results.push({ ...scoreAnswer(question as never, await answerFromFacts(shop.facts, question.ask, history), shop.facts), ms: Date.now() - started }); }
    catch (error) { results.push({ ask: question.ask, error: String(error), ms: Date.now() - started }); }
  }
  return Response.json({ from, of: shop.questions.length, results });
}
