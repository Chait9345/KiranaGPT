// Shops run on Indian time. The server runs on UTC, where "today" would only
// start at 5:30 in the morning.
const IST_OFFSET_MS = 330 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Midnight in India, `daysAgo` days before `now`. */
export function istDayStart(now: Date = new Date(), daysAgo = 0): Date {
  const day = Math.floor((now.getTime() + IST_OFFSET_MS) / DAY_MS) - daysAgo;
  return new Date(day * DAY_MS - IST_OFFSET_MS);
}

/** 24 Dec, 4:15 pm */
export function formatIst(value: string | number | Date): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
  });
}

/** 24 Dec 2026, for a day like 2026-12-24 or a moment in time. */
export function formatDay(value: string): string {
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00+05:30` : value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
}
