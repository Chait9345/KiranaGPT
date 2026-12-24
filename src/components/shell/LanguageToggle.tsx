"use client";

import { Languages } from "lucide-react";

import { locales, localeLabels } from "@/lib/i18n/dictionary";
import { useLocale } from "@/components/providers/LocaleProvider";
import { cn } from "@/lib/utils";

export function LanguageToggle() {
  const { locale, setLocale, t } = useLocale();

  return (
    <div
      className="inline-flex items-center gap-1 rounded-xl border border-border bg-card/40 p-1"
      role="group"
      aria-label={t("topbar.language")}
    >
      <Languages className="ml-1 h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
      {locales.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLocale(l)}
          className={cn(
            "rounded-lg px-2 py-1 text-xs font-medium transition-colors",
            l === locale ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
          )}
          aria-pressed={l === locale}
        >
          {localeLabels[l]}
        </button>
      ))}
    </div>
  );
}
