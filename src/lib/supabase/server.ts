import { cookies } from "next/headers";

import { createServerClient } from "@supabase/ssr";
import type { CookieOptionsWithName } from "@supabase/ssr";

import { getSupabaseEnv } from "@/lib/supabase/env";

export async function createSupabaseServerClient() {
  const { url, anonKey } = getSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: CookieOptionsWithName[]) {
        try {
          cookiesToSet.forEach((cookie) => {
            const { name, value, ...options } = cookie as any;
            if (typeof name === 'string' && typeof value === 'string') {
              cookieStore.set(name, value, options);
            }
          });
        } catch {
          // ignore
        }
      },
    },
  });
}
