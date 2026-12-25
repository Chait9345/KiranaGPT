import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { Ideas } from "@/lib/outlook";

/** A short fingerprint of the facts an answer was made from. */
export const factsKey = (facts: unknown): string => createHash("sha256").update(JSON.stringify(facts)).digest("hex").slice(0, 32);

/** The kept answer, if it was made from these same facts. */
export async function readNote<T>(db: SupabaseClient, owner: string, kind: string, key: string): Promise<T | null> {
  const { data } = await db.from("ai_notes").select("facts_key,body").eq("owner_id", owner).eq("kind", kind).maybeSingle();
  return data?.facts_key === key ? (data.body as T) : null;
}

export async function keepNote(db: SupabaseClient, owner: string, kind: string, key: string, body: unknown): Promise<void> {
  const { error } = await db.from("ai_notes").upsert({ owner_id: owner, kind, facts_key: key, body, created_at: new Date().toISOString() });
  if (error) console.error("AI answer not kept", error.code);
}

/** What the AI already said about festivals that are not over. */
export async function readIdeas(db: SupabaseClient, owner: string, today: string): Promise<Ideas[]> {
  const { data } = await db.from("ai_notes").select("body").eq("owner_id", owner).like("kind", "festival:%").order("created_at", { ascending: false }).limit(30);
  return (data ?? []).map((row) => row.body as Ideas).filter((idea) => Array.isArray(idea?.goods) && typeof idea.to === "string" && idea.to >= today);
}
