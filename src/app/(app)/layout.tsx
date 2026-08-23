import type { ReactNode } from "react";

import { redirect } from "next/navigation";

import { AppSidebar } from "@/components/shell/AppSidebar";
import { FloatingActionButton } from "@/components/shell/FloatingActionButton";
import { MobileNav } from "@/components/shell/MobileNav";
import { TopBar } from "@/components/shell/TopBar";
import { createSupabaseServerClient } from "@/lib/supabase/server";

// Server Actions (Smart Scan, voice commands, chat) and the Insights
// page's own SSR call all round-trip to Groq. Vercel's default function
// duration is too short for that plus a cold start, so raise it for
// everything under this route group - the platform silently caps this
// to whatever the plan actually allows, so it's safe to ask for more.
export const maxDuration = 60;

export default async function AppLayout({ children }: { children: ReactNode }) {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    redirect("/sign-in");
  }

  return (
    <div className="min-h-dvh bg-background">
      <div className="mx-auto flex max-w-6xl">
        <div className="sticky top-0 hidden h-dvh md:block">
          <AppSidebar />
        </div>
        <div className="min-w-0 flex-1">
          <TopBar title="KiranaGPT" />
          <main className="px-4 py-5 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-5">
            <div className="mx-auto max-w-6xl">{children}</div>
          </main>
        </div>
      </div>

      <FloatingActionButton />
      <MobileNav />
    </div>
  );
}