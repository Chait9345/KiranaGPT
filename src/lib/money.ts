import { toThousandths } from "./quantity.ts";

/** Rupees to whole paise, so totals never pick up floating-point dust. */
export function toPaise(rupeesValue: number): number {
  return Math.round(rupeesValue * 100);
}

/** One bill line, to the nearest paisa. Works in paise and grams, and matches the database. */
export function lineAmount(price: number, quantity: number): number {
  return Math.round((toPaise(price) * toThousandths(quantity)) / 1000) / 100;
}

export function sumRupees(values: number[]): number {
  return values.reduce((sum, value) => sum + toPaise(value), 0) / 100;
}

/** ₹1,25,000.50: Indian grouping, and paise only when there are any. */
export function rupees(value: unknown): string {
  const n = typeof value === "number" ? value : Number(value ?? 0);
  const paise = Number.isFinite(n) ? toPaise(n) : 0;
  const digits = paise % 100 === 0 ? 0 : 2;
  const text = Math.abs(paise / 100).toLocaleString("en-IN", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${paise < 0 ? "-" : ""}₹${text}`;
}
