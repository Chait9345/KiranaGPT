import shop from "../../../../tests/fixtures/assistant/shop.json";
import { jobsOf, scorePicks } from "../../../../tests/eval/score-assistant.mjs";
import { pickWithAi } from "@/lib/dimaag-ai";

// Only on this throwaway branch, never merged.
export const maxDuration = 60;

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const chosen = shop.shops[Number(new URL(request.url).searchParams.get("n") ?? 0)], now = new Date(), results = [];
  for (const locale of ["en", "hi"] as const) {
    const started = Date.now();
    try { results.push({ ...scorePicks(chosen, await pickWithAi(jobsOf(chosen, now), [], locale, now), locale), ms: Date.now() - started }); }
    catch (error) { results.push({ locale, error: String(error), ms: Date.now() - started }); }
  }
  return Response.json({ results });
}
