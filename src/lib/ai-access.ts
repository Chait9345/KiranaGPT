import type { SupabaseClient, User } from "@supabase/supabase-js";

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
