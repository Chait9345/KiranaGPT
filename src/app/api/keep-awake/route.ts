import { createClient } from "@supabase/supabase-js";

import { getSupabaseEnv } from "@/lib/supabase/env";

// Supabase pauses a free project that sees little use for a week, and then
// nothing in the app works. Vercel calls this a few times a day (vercel.json).
// Nobody is signed in here, so row security hides every row: only the visit counts.
export const dynamic = "force-dynamic";

export async function GET() {
  const { url, anonKey } = getSupabaseEnv();
  const db = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const reads = await Promise.all(["inventory", "khatabook", "transactions"].map((table) => db.from(table).select("id").limit(1)));
  const ok = reads.every(({ error }) => !error);
  if (!ok) console.error("Database check failed", reads.map(({ error }) => error?.code ?? "ok").join(" "));
  return Response.json({ ok }, { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
