import type { SupabaseClient, User } from "@supabase/supabase-js";

import { createSupabaseServerClient } from "@/lib/supabase/server";

// Server actions can be called by anyone on the internet, and every AI call
// costs money. So: signed-in shops only, and not too many calls at once. The
// counter lives in one server instance, which is enough to stop a runaway loop.
const WINDOW_MS = 5 * 60 * 1000;
const LIMIT = 30;
const recent = new Map<string, number[]>();

export type AiAccess = { ok: true; user: User; db: SupabaseClient } | { ok: false; error: "signin" | "aiBusy" };

export async function requireAiAccess(): Promise<AiAccess> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const now = Date.now();
  const calls = (recent.get(user.id) ?? []).filter((time) => now - time < WINDOW_MS);
  if (calls.length >= LIMIT) return { ok: false, error: "aiBusy" };
  calls.push(now);
  recent.set(user.id, calls);
  return { ok: true, user, db };
}
