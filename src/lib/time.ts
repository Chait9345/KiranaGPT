// Shops run on Indian time. The server runs on UTC, where "today" would only
// start at 5:30 in the morning.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight in India, `daysAgo` days before `now`. */
export function istDayStart(now: Date = new Date(), daysAgo = 0): Date {
  const day = Math.floor((now.getTime() + IST_OFFSET_MS) / DAY_MS) - daysAgo;
  return new Date(day * DAY_MS - IST_OFFSET_MS);
}

const MONTHS = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  hi: ["जनवरी", "फ़रवरी", "मार्च", "अप्रैल", "मई", "जून", "जुलाई", "अगस्त", "सितंबर", "अक्टूबर", "नवंबर", "दिसंबर"],
};
const month = (n: number, lang: string) => MONTHS[lang === "hi" ? "hi" : "en"][n];

// Written out here because phones and the server do not always format dates the
// same way, and a page must not change after it has loaded.
function inIndia(value: string | number | Date): Date | null {
  const time = new Date(value).getTime();
  return Number.isNaN(time) ? null : new Date(time + IST_OFFSET_MS); // read with getUTC…
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** The day of the week in India. */
export const istWeekday = (date: Date): string => WEEKDAYS[new Date(date.getTime() + IST_OFFSET_MS).getUTCDay()];

/** The day in India as 2026-12-24. */
export const istDay = (date: Date): string => new Date(date.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

/** 24 Dec, 4:15 pm. `lang` is t("lang"). */
export function formatIst(value: string | number | Date, lang = "en"): string {
  const date = inIndia(value);
  if (!date) return "";
  const hour = date.getUTCHours();
  return `${date.getUTCDate()} ${month(date.getUTCMonth(), lang)}, ${hour % 12 || 12}:${String(date.getUTCMinutes()).padStart(2, "0")} ${hour < 12 ? "am" : "pm"}`;
}

/** 24 Dec 2026, for a day like 2026-12-24 or a moment in time. */
export function formatDay(value: string, lang = "en"): string {
  const date = inIndia(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00+05:30` : value);
  return date ? `${date.getUTCDate()} ${month(date.getUTCMonth(), lang)} ${date.getUTCFullYear()}` : "";
}
