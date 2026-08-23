import { cookies } from "next/headers";

import { isLocale, translate, type Locale } from "@/lib/i18n/dictionary";

export const LOCALE_COOKIE = "locale";

/** Reads the shopkeeper's language preference for use in Server Components/Actions. */
export async function getLocale(): Promise<Locale> {
  const store = await cookies();
  const raw = store.get(LOCALE_COOKIE)?.value;
  return isLocale(raw) ? raw : "en";
}

export async function serverT(key: string): Promise<string> {
  const locale = await getLocale();
  return translate(locale, key);
}
