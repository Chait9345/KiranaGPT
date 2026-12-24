import { cookies } from "next/headers";

import { isLocale, translate, type Locale, type Translate } from "@/lib/i18n/dictionary";

export const LOCALE_COOKIE = "locale";

/** Reads the shopkeeper's language preference for use in Server Components/Actions. */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const raw = store.get(LOCALE_COOKIE)?.value;
  return isLocale(raw) ? raw : "en";
}

/** Text lookup in the shopkeeper's language for Server Components. */
export async function getTranslate(): Promise<Translate> {
  const locale = await getLocale();
  return (key, values) => translate(locale, key, values);
}
