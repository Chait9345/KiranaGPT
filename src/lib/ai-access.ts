import type { SupabaseClient, User } from "@supabase/supabase-js";
import { after } from "next/server";

import type { AiCall } from "@/lib/ai";
import { createLimiter } from "@/lib/limiter";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Server actions can be called by anyone on the internet, and every AI call
// costs money. So: signed-in shops only, and not too many calls at once. The
// counter lives in one server instance, which is enough to stop a runaway loop.
// The browser tests raise the limit, because they press everything very fast.
const mayCall = createLimiter(Number(process.env.AI_CALL_LIMIT) || 30, 5 * 60 * 1000);

export type AiAccess = { ok: true; user: User; db: SupabaseClient } | { ok: false; error: "signin" | "aiBusy" };

export async function requireAiAccess(): Promise<AiAccess> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  if (!mayCall(user.id)) return { ok: false, error: "aiBusy" };
  return { ok: true, user, db };
}

/** Keeps how long an AI call took and whether it worked, for the shop itself. Never a question, an answer or a photo. */
export const logAi = ({ db, user }: { db: SupabaseClient; user: User }, feature: "bill" | "match" | "assistant" | "task" | "voice" | "dimaag" | "festival" | "guess") => (call: AiCall) => {
  after(async () => {
    const { error } = await db.from("ai_calls").insert({
      owner_id: user.id, feature, model: call.model, ms: Math.round(call.ms), ok: call.ok, problem: call.problem ?? null, tokens_in: call.tokensIn ?? null, tokens_out: call.tokensOut ?? null,
    });
    if (error) console.error("AI call not recorded", error.code);
  });
};
