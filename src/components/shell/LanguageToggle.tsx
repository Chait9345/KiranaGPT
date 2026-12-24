"use client";

import { useLocale } from "@/components/providers/LocaleProvider";
import { localeLabels } from "@/lib/i18n/dictionary";

/** Shows the other language, in its own script, so anyone can find their way back. */
export function LanguageToggle() {
  const { locale, setLocale } = useLocale();
  const other = locale === "en" ? "hi" : "en";
  return (
    <button type="button" lang={other} onClick={() => setLocale(other)} className="inline-flex h-11 items-center rounded-xl px-2.5 text-sm font-semibold text-primary">
      {localeLabels[other]}
    </button>
  );
}
