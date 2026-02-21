import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(req: NextRequest) {
  // Initialize response
  let res = NextResponse.next({
    request: {
      headers: req.headers,
    },
  });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  // 1. Guard Clause: If variables are missing, don't crash the Edge function
  if (!url || !anonKey) {
    console.warn("Middleware: Missing Supabase Environment Variables");
    return res;
  }

  try {
    // 2. Initialize Supabase Client (Static Import)
    const supabase = createServerClient(url, anonKey, {
      cookies: {
        getAll() {
          return req.cookies.getAll();
        },
        setAll(cookiesToSet) {
          // Update request cookies so Server Components can see them immediately
          cookiesToSet.forEach(({ name, value }) => req.cookies.set(name, value));
          
          // Re-initialize response with updated request headers
          res = NextResponse.next({
            request: {
              headers: req.headers,
            },
          });

          // Set cookies on the actual response sent back to the browser
          cookiesToSet.forEach(({ name, value, options }) =>
            res.cookies.set(name, value, options)
          );
        },
      },
    });

    // 3. Refresh session (This prevents "Logged Out" errors on page refresh)
    await supabase.auth.getUser();

  } catch (error) {
    console.error("Middleware Auth Error:", error);
  }

  return res;
}

// 4. Optimized Matcher: Excludes all PWA assets to prevent 500 errors on icons/manifests
export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|manifest.json|icons|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};