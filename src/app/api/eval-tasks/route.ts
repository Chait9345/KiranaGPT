import fixture from "../../../../tests/fixtures/tasks/phrases.json";
import { makeShop, runPhrase } from "../../../../tests/eval/score-task.mjs";

// Only on this throwaway branch, never merged: asks the real AI what made-up sentences mean.
export const maxDuration = 300;

export async function GET(request: Request) {
  if (process.env.VERCEL_ENV !== "preview") return new Response("Not found", { status: 404 });
  const params = new URL(request.url).searchParams, ids = (params.get("ids") ?? "").split(",").filter(Boolean).map(Number), from = Number(params.get("from") ?? 0), n = Math.min(30, Number(params.get("n") ?? 8));
  const shop = makeShop(fixture as never), rows: unknown[] = []; let call: unknown = null;
  for (const [i, phrase] of [...fixture.phrases.entries()].filter(([i]) => (ids.length ? ids.includes(i) : i >= from && i < from + n))) {
    if (rows.length && (call as { ms?: number } | null)) await new Promise((r) => setTimeout(r, 8500)); // the free plan allows a few a minute
    const started = Date.now(); call = null;
    try {
      const { task, ...row } = await runPhrase(phrase as never, shop, (c: unknown) => { call = c; });
      rows.push({ i, ...row, ...(row.right ? {} : { task }), ms: Date.now() - started, call });
    } catch (error) { rows.push({ i, said: phrase.said, error: String(error), ms: Date.now() - started }); }
  }
  return Response.json(rows);
}
