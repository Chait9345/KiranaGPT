import type { ReactNode } from "react";

import { redirect } from "next/navigation";

import { AppSidebar } from "@/components/shell/AppSidebar";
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
      <TopBar />
      <div className="mx-auto flex max-w-7xl">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-60 shrink-0 border-r border-border bg-card md:block">
          <AppSidebar />
        </aside>
        <main className="min-w-0 flex-1 px-4 pt-5 pb-[calc(var(--menu-height)+1.25rem)]">{children}</main>
      </div>
      <MobileNav />
    </div>
  );
}