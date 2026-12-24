// The arithmetic of a delivery: what should have come, what did, and what each
// pack really cost. Works in thousandths and paise, so nothing is ever a
// fraction of a paisa or a gram off. The database keeps the same rule for what
// is still owed (delivery_lines.owed), and a test compares the two.

import { toPaise } from "./money.ts";
import { toThousandths } from "./quantity.ts";

/** Everything in the shop's own unit. `cost` is the whole line in rupees, or null when not known. */
export type Count = { paid: number; free: number; counted: number; damaged: number; cost: number | null };

/** What the supplier has done since about missing or damaged packs. */
export type Settled = { replaced: number; credited: number; creditAmount: number; closed: number };
export const nothingSettled: Settled = { replaced: 0, credited: 0, creditAmount: 0, closed: 0 };

export type Check = {
  /** Paid and free packs together: what the bill promises. */
  expected: number;
  short: number;
  extra: number;
  /** Good packs that went into stock, with replacements. */
  good: number;
  /** Packs the supplier still has to make good. */
  open: number;
  /** Rupees for one good pack, after replacements and money back. */
  unitCost: number | null;
  /** Rupees for one pack if everything on the bill had come. */
  billCost: number | null;
};

const perPack = (rupees: number, packs: number) =>
  packs > 0 ? Math.round((toPaise(rupees) * 1000) / toThousandths(packs)) / 100 : null;
const minus = (a: number, b: number) => Math.max(toThousandths(a) - toThousandths(b), 0) / 1000;
const plus = (...values: number[]) => values.reduce((sum, value) => sum + toThousandths(value), 0) / 1000;

export function checkCount(line: Count, settled: Settled = nothingSettled): Check {
  const expected = plus(line.paid, line.free);
  const short = minus(expected, line.counted);
  const good = plus(line.counted, -line.damaged, settled.replaced);
  const spent = line.cost === null ? null : Math.max(toPaise(line.cost) - toPaise(settled.creditAmount), 0) / 100;
  return {
    expected, short, good,
    extra: minus(line.counted, expected),
    open: minus(plus(short, line.damaged), plus(settled.replaced, settled.credited, settled.closed)),
    unitCost: spent === null ? null : perPack(spent, good),
    billCost: line.cost === null ? null : perPack(line.cost, expected),
  };
}

/**
 * Tax, discount and round-off are usually printed once, at the bottom. This
 * shares them over the lines by amount, so the parts add up to the bill total
 * to the paisa. It needs every amount: with one missing, nothing is shared.
 */
export function shareTotal(amounts: Array<number | null>, total: number): Array<number | null> {
  const paise = amounts.map((amount) => (amount === null ? NaN : toPaise(amount)));
  const sum = paise.reduce((all, value) => all + value, 0);
  if (!(sum > 0)) return amounts;
  const target = toPaise(total);
  let before = 0;
  let given = 0;
  return paise.map((value) => {
    before += value;
    const part = Math.round((target * before) / sum) - given;
    given += part;
    return part / 100;
  });
}
