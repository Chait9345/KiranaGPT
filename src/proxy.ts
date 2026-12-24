import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

import { getSupabaseEnv } from "@/lib/supabase/env";

/**
 * A sign-in lasts an hour and is then renewed. Pages may not write cookies, so
 * the renewal happens here, on the way to the page. While the hour is not over
 * this only reads the cookie and asks nobody. Whether someone may see a page is
 * still decided by the page itself and by the database.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  if (!request.cookies.getAll().some(({ name }) => name.startsWith("sb-"))) return response;

  const { url, anonKey } = getSupabaseEnv();
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookies) {
        cookies.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request }); // the page gets the renewed sign-in
        cookies.forEach(({ name, value, options }) => response.cookies.set(name, value, options)); // and so does the phone
      },
    },
  });
  await supabase.auth.getSession();
  return response;
}

export const config = {
  // Everything except the app's own files.
  matcher: ["/((?!_next/|api/|serwist/|icons/|samples/|offline|.*\\.(?:png|ico|svg|jpg|json|js)$).*)"],
};
