"use client";

import Image from "next/image";
import Link from "next/link";

import { MobileSidebar } from "@/components/shell/MobileSidebar";
import { VoiceCommandButton } from "@/components/shell/VoiceCommandButton";
import { LanguageToggle } from "@/components/shell/LanguageToggle";
import { useLocale } from "@/components/providers/LocaleProvider";

export function TopBar({ title }: { title: string }) {
  const { t } = useLocale();

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 pt-[env(safe-area-inset-top)]">
        <div className="md:hidden">
          <MobileSidebar />
        </div>
        <Link href="/dashboard" className="hidden items-center md:flex" aria-label="KiranaGPT home">
          <Image src="/logo.png" alt="KiranaGPT" width={120} height={32} priority className="h-6 w-auto" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-sm font-semibold tracking-tight md:hidden">{title}</h1>
        </div>
        <div className="flex items-center gap-2">
          <LanguageToggle />
          <VoiceCommandButton />
          <div className="hidden text-xs text-muted-foreground lg:block">{t("topbar.tagline")}</div>
        </div>
      </div>
    </header>
  );
}
