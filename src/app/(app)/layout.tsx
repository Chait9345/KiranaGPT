import type { ReactNode } from "react";

import { redirect } from "next/navigation";

import { AppSidebar } from "@/components/shell/AppSidebar";
import { FloatingActionButton } from "@/components/shell/FloatingActionButton";
import { MobileNav } from "@/components/shell/MobileNav";
import { TopBar } from "@/components/shell/TopBar";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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