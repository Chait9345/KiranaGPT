"use client";

import { Languages } from "lucide-react";

import { locales, localeLabels } from "@/lib/i18n/dictionary";
import { useLocale } from "@/components/providers/LocaleProvider";
import { cn } from "@/lib/utils";

export function LanguageToggle() {
  const { locale, setLocale, t } = useLocale();

  return (
    <div
      className="inline-flex items-center gap-1 rounded-xl bg-card p-1 text-foreground"
      role="group"
      aria-label={t("topbar.language")}
    >
      <Languages className="ml-1 h-4 w-4 max-sm:hidden text-muted-foreground" aria-hidden="true" />
      {locales.map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLocale(l)}
          className={cn(
            "min-h-11 rounded-lg px-3 text-[13px] font-medium transition-colors",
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
