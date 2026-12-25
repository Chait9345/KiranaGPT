"use client";

import { localeLabels } from "@/lib/i18n/dictionary";
import { useLocale } from "@/components/providers/LocaleProvider";

/** Shows the language it switches to, in that language, so it can be found by someone who cannot read the page. */
export function LanguageToggle() {
  const { locale, setLocale } = useLocale();
  return (
    <button
      type="button" lang={locale === "en" ? "hi" : "en"} onClick={() => setLocale(locale === "en" ? "hi" : "en")}
      className="grid h-11 min-w-11 place-items-center rounded-xl px-1 text-xs font-semibold text-white"
    >
      <span className="rounded-lg border border-on-deep px-2 py-0.5">{localeLabels[locale === "en" ? "hi" : "en"]}</span>
    </button>
  );
}
