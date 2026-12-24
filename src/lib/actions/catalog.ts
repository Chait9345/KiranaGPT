"use server";

import { readPage, type Kind, type Mode, type Page } from "@/lib/catalog";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function lookup(kind: Kind, term: string, cursor: string | null, mode: Mode = "search"): Promise<Page> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false };
  return readPage(db, user.id, kind, term, cursor, mode);
}
