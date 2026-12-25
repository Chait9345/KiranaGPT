// How much of an item will probably sell. Plain statistics on the shop's own
// bills: no AI, no guessed history, and the same answer for the same records.
//
// A day counts as "nothing sold" only when the shop made bills that day and the
// item was there. Days without any bill, and days without stock, are left out.

export const FORECAST_VERSION = "1";

/** Below 7 usable days there is nothing to go on. From 28 days each weekday was seen four times. */
export const LIMITED_FROM = 7;
export const ENOUGH_FROM = 28;
/** With fewer days on which it sold, one lucky day would decide everything. */
const ENOUGH_SALES = 8;
/** A cleverer method must be at least this much better than the plain average, or the average is used. */
const MUST_BEAT = 0.95;
const Z80 = 1.28; // four times out of five the real number should be inside

/** `null` when the day says nothing about demand. */
export type Day = { day: string; sold: number | null; why?: "closed" | "empty" | "ranOut" };
export type Method = "average28" | "average7" | "weighted" | "smooth" | "weekday" | "rare";
export type Mode = "none" | "limited" | "enough";
export type Score = { method: Method; mae: number; wape: number | null; bias: number; inside: number | null; tries: number };

export type Forecast = {
  mode: Mode;
  /** Days looked ahead. */
  days: number;
  /** Null when there is neither enough history nor the owner's own number. */
  expected: number | null;
  low: number | null;
  high: number | null;
  /** Where the number comes from. An owner's estimate is never mixed up with sales. */
  from: "sales" | "owner" | null;
  method: Method | null;
  score: Score | null;
  usableDays: number;
  soldDays: number;
  warnings: Array<"short" | "gaps" | "ranOut" | "rare" | "event">;
  /** What a festival or market day adds, when the owner entered one. */
  extra: number;
  version: string;
};

const DAY = 86_400_000;
const at = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const addDays = (day: string, n: number): string => new Date(at(day) + n * DAY).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(at(day)).getUTCDay();
const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const round = (n: number) => Math.round(n * 1000) / 1000;

/**
 * One item's days, oldest first, up to but not including `today`: today is not over yet.
 * `empty` are the times it was not in the shop, as moments.
 */
export function daysOf({ sales, openDays, empty, from, today }: {
  sales: Map<string, number>; openDays: Set<string>; empty: Array<[number, number]>; from: string; today: string;
}): Day[] {
  const first = [...sales.keys()].sort()[0];
  const start = first && first < from ? first : from;
  const days: Day[] = [];
  for (let day = start; day < today; day = addDays(day, 1)) {
    const sold = sales.get(day) ?? 0;
    const opens = at(day) - 330 * 60_000; // midnight in India
    const missing = empty.reduce((sum, [a, b]) => sum + Math.max(0, Math.min(b, opens + DAY) - Math.max(a, opens)), 0);
    if (!openDays.has(day)) days.push({ day, sold: null, why: "closed" });
    else if (sold === 0 && missing > DAY / 2) days.push({ day, sold: null, why: "empty" });
    else if (sold > 0 && missing > 0) days.push({ day, sold, why: "ranOut" });
    else days.push({ day, sold });
  }
  // On a day it ran out, more might have sold. It counts only when it sold at least the usual amount anyway.
  const usual = mean(days.flatMap((d) => (d.sold !== null && d.why !== "ranOut" ? [d.sold] : [])));
  return days.map((d) => (d.why === "ranOut" && d.sold! < usual ? { ...d, sold: null } : d));
}

type Known = Array<{ day: string; sold: number; weekday: number }>;
const withWeekdays = (days: Array<{ day: string; sold: number }>): Known => days.map((d) => ({ day: d.day, sold: d.sold, weekday: weekday(d.day) }));
const last = (known: Known, n: number) => known.slice(-n);

/** Each method answers one question: how much sells on that weekday, judged only by the days before. */
const METHODS: Record<Method, (known: Known, target: number) => number> = {
  average28: (known) => mean(last(known, 28).map((d) => d.sold)),
  average7: (known) => mean(last(known, 7).map((d) => d.sold)),
  weighted: (known) => {
    const recent = last(known, 28).reverse();
    const weights = recent.map((_, i) => 4 - Math.floor(i / 7));
    return recent.reduce((sum, d, i) => sum + d.sold * weights[i], 0) / Math.max(1, weights.reduce((a, b) => a + b, 0));
  },
  smooth: (known) => known.reduce((level, d, i) => (i ? level + 0.2 * (d.sold - level) : d.sold), 0),
  weekday: (known, target) => {
    const recent = last(known, 56);
    const overall = mean(recent.map((d) => d.sold));
    const same = recent.filter((d) => d.weekday === target).map((d) => d.sold);
    return (overall * 2 + same.reduce((a, b) => a + b, 0)) / (2 + same.length); // pulled towards the average, because few days are seen
  },
  // For things that sell on few days: how much at a time, over how many days between (Croston, with the Syntetos-Boylan correction).
  rare: (known) => {
    let size = 0, gap = 0, since = 0, seen = false;
    for (const { sold } of known) {
      since += 1;
      if (sold <= 0) continue;
      [size, gap] = seen ? [size + 0.1 * (sold - size), gap + 0.1 * (since - gap)] : [sold, since];
      seen = true;
      since = 0;
    }
    return seen ? (0.95 * size) / Math.max(gap, 1) : 0;
  },
};

const spread = (known: Known) => {
  const recent = last(known, 56).map((d) => d.sold);
  const middle = mean(recent);
  return Math.sqrt(recent.reduce((sum, n) => sum + (n - middle) ** 2, 0) / Math.max(1, recent.length - 1));
};
/** How far off it can be: the days differ from each other, and the average itself is only known from so many days. */
const widthOf = (known: Known, ahead: number) => Z80 * spread(known) * Math.sqrt(ahead * (1 + ahead / Math.max(1, Math.min(28, known.length))));

/**
 * When an item suddenly sells far more or less than before, the days before say
 * little about tomorrow. The last week or two are compared with the four weeks
 * before them, and only a difference that chance hardly ever makes counts.
 */
function sinceItChanged(known: Known): Known {
  for (const n of [7, 14]) {
    const now = known.slice(-n), before = known.slice(-n - 28, -n);
    if (before.length < 14) continue;
    const noise = spread(before) * Math.sqrt(1 / n + 1 / before.length);
    if (Math.abs(mean(now.map((d) => d.sold)) - mean(before.map((d) => d.sold))) > 3.5 * Math.max(noise, 0.1)) return now;
  }
  return known;
}
/** One number for each day asked about. Only one method looks at the day itself, so the others are worked out once. */
function perDay(method: Method, known: Known, weekdays: number[]): number[] {
  if (method === "weekday") return weekdays.map((day) => Math.max(0, METHODS.weekday(known, day)));
  const each = Math.max(0, METHODS[method](known, 0));
  return weekdays.map(() => each);
}

/**
 * Tries each method on the past, the way it would have been used: standing on a
 * day, knowing only the days before it, and comparing with what really sold next.
 */
export function tryOut(days: Array<{ day: string; sold: number }>, ahead: number, methods: Method[], most = 28): Score[] {
  const known = withWeekdays(days);
  const starts: number[] = [];
  for (let i = Math.max(LIMITED_FROM, known.length - ahead - most + 1); i + ahead <= known.length; i++) starts.push(i);
  const tries = starts.map((i) => {
    const before = known.slice(0, i), next = known.slice(i, i + ahead);
    return { before, weekdays: next.map((d) => d.weekday), sold: next.reduce((sum, d) => sum + d.sold, 0), width: widthOf(before, ahead) };
  });
  return methods.map((method) => {
    let off = 0, signed = 0, real = 0, inside = 0;
    for (const { before, weekdays, sold, width } of tries) {
      const guess = perDay(method, before, weekdays).reduce((a, b) => a + b, 0);
      off += Math.abs(guess - sold);
      signed += guess - sold;
      real += sold;
      if (sold >= guess - width - 1e-9 && sold <= guess + width + 1e-9) inside += 1;
    }
    const n = starts.length;
    return { method, mae: n ? round(off / n) : 0, wape: real > 0 ? round(off / real) : null, bias: n ? round(signed / n) : 0, inside: n ? round(inside / n) : null, tries: n };
  });
}

export type Event = { from: string; to: string; percent: number };
/** 20 means a fifth more, -50 half as much. The strongest one counts when two overlap. */
const upliftOn = (day: string, events: Event[]) => events.filter((e) => day >= e.from && day <= e.to).reduce((most, e) => (Math.abs(e.percent) > Math.abs(most) ? e.percent : most), 0) / 100;

export function forecast({ days, today, ahead, typicalDaily = null, events = [] }: {
  days: Day[]; today: string; ahead: number;
  /** What the owner says usually sells in a day. Only used without enough history. */
  typicalDaily?: number | null;
  events?: Event[];
}): Forecast {
  const known = withWeekdays(days.flatMap((d) => (d.sold === null ? [] : [{ day: d.day, sold: d.sold }])));
  const soldDays = known.filter((d) => d.sold > 0).length;
  const targets = Array.from({ length: ahead }, (_, i) => addDays(today, i));
  const mode: Mode = known.length < LIMITED_FROM || soldDays < 2 ? "none" : known.length < ENOUGH_FROM || soldDays < ENOUGH_SALES ? "limited" : "enough";
  const warnings: Forecast["warnings"] = [];
  if (mode !== "enough") warnings.push("short");
  if (days.length >= 7 && known.length < days.length / 2) warnings.push("gaps");
  if (days.some((d) => d.why === "ranOut" || d.why === "empty")) warnings.push("ranOut");
  const base = { mode, days: ahead, usableDays: known.length, soldDays, warnings, version: FORECAST_VERSION };

  const withEvents = (each: number[]) => {
    const plain = each.reduce((a, b) => a + b, 0);
    const extra = each.reduce((sum, n, i) => sum + n * upliftOn(targets[i], events), 0);
    if (extra) warnings.push("event");
    return { plain, extra: round(extra) };
  };

  if (mode === "none") {
    if (typicalDaily === null || !(typicalDaily > 0)) return { ...base, expected: null, low: null, high: null, from: null, method: null, score: null, extra: 0 };
    const { plain, extra } = withEvents(targets.map(() => typicalDaily));
    return { ...base, expected: round(plain + extra), low: null, high: null, from: "owner", method: null, score: null, extra };
  }

  const isRare = soldDays / known.length < 0.5;
  if (isRare) warnings.push("rare");
  // With little history there is not enough to choose by, so it stays with the plain average.
  const methods: Method[] = mode === "limited" ? ["average28"] : ["average28", "average7", "weighted", "smooth", "weekday", ...(isRare ? ["rare" as const] : [])];
  const scores = tryOut(known, Math.min(ahead, Math.max(1, Math.floor(known.length / 4))), methods);
  const plainScore = scores[0];
  const recent = mode === "enough" && !isRare ? sinceItChanged(known) : known;
  const best = recent !== known ? scores.find((s) => s.method === "average7")! : scores.slice(1).filter((s) => s.tries > 0 && s.mae < plainScore.mae * MUST_BEAT).sort((a, b) => a.mae - b.mae)[0] ?? plainScore;
  const { plain, extra } = withEvents(perDay(recent !== known ? "average28" : best.method, recent, targets.map(weekday)));
  const width = widthOf(recent, ahead) * (mode === "limited" ? 1.5 : 1);
  const expected = plain + extra;
  return {
    ...base, expected: round(expected), low: round(Math.max(0, expected - width)), high: round(expected + width),
    from: "sales", method: best.method, score: best.tries ? best : null, extra,
  };
}

/** How many days the stock lasts, as a range. Null when there is not enough to say. */
export function daysLeft(stock: number, f: Forecast): { from: number; to: number | null } | null {
  if (f.expected === null || f.expected <= 0) return null;
  const perDay = (n: number) => n / f.days;
  if (f.from === "owner") return { from: Math.floor(stock / perDay(f.expected)), to: Math.floor(stock / perDay(f.expected)) };
  return { from: Math.floor(stock / perDay(f.high!)), to: f.low! > 0 ? Math.floor(stock / perDay(f.low!)) : null };
}
