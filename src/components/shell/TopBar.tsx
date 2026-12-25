"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";

import { MobileSidebar } from "@/components/shell/MobileSidebar";
import { VoiceCommandButton } from "@/components/shell/VoiceCommandButton";
import { LanguageToggle } from "@/components/shell/LanguageToggle";
import { useLocale } from "@/components/providers/LocaleProvider";

export function TopBar({ title }: { title: string }) {
  const { t } = useLocale();

  return (
    <header className="sticky top-0 z-40 bg-primary text-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-1 px-2 md:gap-3 md:px-4 pt-[env(safe-area-inset-top)]">
        <div className="md:hidden">
          <MobileSidebar />
        </div>
        <Link href="/dashboard" className="hidden min-h-11 items-center text-lg font-semibold md:flex" aria-label="KiranaGPT">
          KiranaGPT
        </Link>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold tracking-tight md:hidden">{title}</div>
        </div>
        <div className="flex items-center gap-1 md:gap-2">
          <LanguageToggle />
          <Link href="/assistant" aria-label={t("nav.askKiranaGpt")} className="grid h-11 w-11 place-items-center rounded-xl md:hidden"><MessageCircle className="h-6 w-6" aria-hidden="true" /></Link>
          <VoiceCommandButton />
          <div className="hidden text-[13px] text-on-deep lg:block">{t("topbar.tagline")}</div>
        </div>
      </div>
    </header>
  );
}
