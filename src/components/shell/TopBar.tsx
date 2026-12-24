"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { LanguageToggle } from "@/components/shell/LanguageToggle";
import { MobileSidebar } from "@/components/shell/MobileSidebar";
import { VoiceCommandButton } from "@/components/shell/VoiceCommandButton";

export function TopBar() {
  const { t } = useLocale();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card pt-[env(safe-area-inset-top)]">
      <div className="flex h-14 items-center px-2 md:px-4">
        <div className="md:hidden"><MobileSidebar /></div>
        <Link href="/dashboard" className="min-w-0 flex-1 truncate px-1 font-semibold tracking-tight md:px-2 md:text-lg">KiranaGPT</Link>
        <LanguageToggle />
        <Link href="/assistant" aria-label={t("nav.ask")} className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-foreground"><MessageCircle className="h-5 w-5" /></Link>
        <VoiceCommandButton />
      </div>
    </header>
  );
}
