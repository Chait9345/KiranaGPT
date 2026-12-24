// One line of a delivery while it is being checked: what the bill says, which
// product it is, and what was counted. Boxes stay text until saving, so an
// unclear number is an empty box and never a silent zero.

import { inOurUnit, usualCase, type ReadBill, type ReadField, type ReadLine } from "./bill-reading.ts";
import type { Product } from "./catalog.ts";
import { textKey } from "./match.ts";
import { readQuantity, toThousandths } from "./quantity.ts";
import { checkCount, shareTotal, type Check } from "./reconcile.ts";

export type Box = "packs" | "cases" | "perCase" | "freePacks" | "freeCases" | "amount" | "counted" | "damaged";

export type FreshProduct = { name: string; unit: string; price: string };

export type DraftLine = Record<Box, string> & {
  key: string;
  /** The item on the bill, word for word. Empty when the line was typed by hand. */
  text: string;
  read: ReadLine | null;
  caseUnit: string;
  product: Product | null;
  /** The owner confirmed this name on an earlier delivery from the same supplier. */
  remembered: boolean;
  /** Products it could be. Only the owner can choose one. */
  suggestions: Product[];
  /** Filled in when it is a product the shop does not have yet. */
  fresh: FreshProduct | null;
  /** The owner chose or described the product, so nothing may change it by itself. */
  decided: boolean;
  /** Printed on the bill but not readable, so it has to be typed in. */
  unclear: Box[];
  /** The date on the packs, as 2026-12-24. Only what the owner reads from them. */
  expiry?: string;
};

const blank: Omit<DraftLine, "key"> = {
  packs: "", cases: "", perCase: "", freePacks: "", freeCases: "", amount: "", counted: "", damaged: "",
  text: "", read: null, caseUnit: "", product: null, remembered: false, suggestions: [], fresh: null, decided: false, unclear: [],
};
export const emptyLine = (key: string): DraftLine => ({ ...blank, key });

const boxOf: Record<ReadField, Box> = { packs: "packs", per_case: "perCase", free_packs: "freePacks", amount: "amount" };
const show = (value: number | null) => (value === null ? "" : String(value));
/** A printed zero for cases or free packs says nothing, so it is left out. */
const showAny = (value: number | null) => (value ? String(value) : "");

export function lineFromReading(read: ReadLine, key: string): DraftLine {
  return {
    ...blank, key, read, text: read.text, caseUnit: read.case_unit,
    packs: read.cases || read.free_packs ? showAny(read.packs) : show(read.packs),
    cases: showAny(read.cases), perCase: read.cases || read.free_cases ? show(read.per_case ?? usualCase(read.case_unit)) : "",
    freePacks: showAny(read.free_packs), freeCases: showAny(read.free_cases), amount: show(read.amount),
    unclear: read.unclear.map((field) => boxOf[field]),
  };
}

/** "GLUCO BISCUIT 100G" becomes "Gluco Biscuit 100g" as the first suggestion for a new product's name. */
export function tidyName(text: string): string {
  if (text !== text.toUpperCase()) return text;
  return text.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (all) => all.toUpperCase());
}

const PIECES = /^(pcs?|pieces?|nos?|units?|ea|each)\.?$/i;
export const freshFrom = (line: Pick<DraftLine, "text" | "read">): FreshProduct => ({
  name: tidyName(line.text),
  unit: !line.read?.pack_unit || PIECES.test(line.read.pack_unit) ? "pcs" : line.read.pack_unit.toLowerCase(),
  price: showAny(line.read?.mrp ?? null),
});

/** Puts a product on the line. Amounts the owner has not touched are turned into the shop's own unit. */
export function withProduct(line: DraftLine, product: Product, known: { perCase?: number | null; remembered?: boolean } = {}): DraftLine {
  const next: DraftLine = { ...line, product, fresh: null, remembered: known.remembered ?? false, unclear: line.unclear.filter((box) => line[box] === "") };
  const read = line.read;
  if (!read) return next;
  for (const [box, amount] of [["packs", read.packs], ["freePacks", read.free_packs]] as const) {
    const before = amount && line.product ? inOurUnit(amount, read.pack_unit, line.product.unit) : amount;
    if (!amount || line[box] !== show(before)) continue;
    const ours = inOurUnit(amount, read.pack_unit, product.unit);
    next[box] = show(ours);
    if (ours === null) next.unclear.push(box);
  }
  if (line.perCase === "" || line.perCase === show(read.per_case)) {
    const sameWord = line.caseUnit !== "" && textKey(line.caseUnit) === textKey(product.unit);
    next.perCase = show(known.perCase ?? (sameWord ? 1 : null)) || line.perCase;
  }
  return next;
}

export const lineUnit = (line: DraftLine) => (line.product?.unit ?? line.fresh?.unit ?? "").trim();
export const countsCases = (line: DraftLine) => line.cases !== "" || line.freeCases !== "";

export type LineNumbers = {
  paid: number; free: number; counted: number; damaged: number; amount: number | null;
  perCase: number | null;
  /** Boxes that are empty but needed, or hold something that is not a sensible number. */
  problems: Partial<Record<Box, "empty" | "bad">>;
};

const times = (a: number, b: number) => Math.round((toThousandths(a) * toThousandths(b)) / 1000) / 1000;
const plus = (a: number, b: number) => (toThousandths(a) + toThousandths(b)) / 1000;

export function lineNumbers(line: DraftLine): LineNumbers {
  const unit = lineUnit(line);
  const problems: LineNumbers["problems"] = {};
  const read = (box: Box, needed = false, decimals = 3): number => {
    const raw = line[box].trim();
    if (!raw) {
      if (needed || line.unclear.includes(box)) problems[box] = "empty";
      return 0;
    }
    if (new RegExp(`^\\d{1,7}(\\.\\d{1,${decimals}})?$`).test(raw)) return Number(raw);
    problems[box] = "bad";
    return 0;
  };
  /** Whole things cannot be counted in parts. */
  const whole = (value: number, box: Box) => {
    if (value > 0 && !problems[box] && readQuantity(String(value), unit) === null) problems[box] = "bad";
    return value;
  };

  const onBill = [line.packs, line.cases, line.freePacks, line.freeCases].some((box) => box.trim() !== "");
  const [packs, cases, freePacks, freeCases] = [read("packs", !onBill), read("cases"), read("freePacks"), read("freeCases")];
  const perCase = read("perCase", cases + freeCases > 0);
  const counted = whole(read("counted", true), "counted");
  const damaged = whole(read("damaged"), "damaged");
  if (damaged > counted && !problems.counted) problems.damaged = "bad";
  const paid = whole(plus(packs, times(cases, perCase)), "packs");
  const free = whole(plus(freePacks, times(freeCases, perCase)), "freePacks");
  if (paid + free + counted === 0 && !Object.keys(problems).length) problems.packs = "empty";
  const amount = line.amount.trim() || line.unclear.includes("amount") ? read("amount", false, 2) : null;
  return {
    paid, free, counted, damaged, problems,
    amount: problems.amount ? null : amount,
    perCase: perCase > 0 && cases + freeCases > 0 ? perCase : null,
  };
}

/** Ready to save: a product is chosen or fully described, and every needed box makes sense. */
export function lineReady(line: DraftLine): boolean {
  const fresh = line.fresh;
  const known = line.product !== null || (fresh !== null && fresh.name.trim() !== "" && Number(fresh.price) > 0 && /^\d{1,7}(\.\d{1,2})?$/.test(fresh.price.trim()));
  // An amount that could not be read never stops the goods from going into stock.
  return known && Object.entries(lineNumbers(line).problems).every(([box, problem]) => box === "amount" && problem === "empty");
}

export type Totals = {
  /** Null when an amount is missing, so there is nothing to compare. */
  sum: number | null;
  /** Tax, discount and round-off: the bill total minus the lines. */
  other: number;
  /** Too big to be tax or discount, so something was probably misread. */
  suspicious: boolean;
  /** What each line really cost. */
  costs: Array<number | null>;
};

/** `returned` is the money for goods taken back. The bill total is already lower by it. */
export function totals(amounts: Array<number | null>, printedTotal: number | null, share: boolean, returned = 0): Totals {
  const billTotal = printedTotal === null ? null : Math.round((printedTotal + returned) * 100) / 100;
  if (!amounts.length || amounts.some((amount) => amount === null)) return { sum: null, other: 0, suspicious: false, costs: amounts };
  const sum = Math.round((amounts as number[]).reduce((all, amount) => all + amount * 100, 0)) / 100;
  const other = billTotal === null ? 0 : Math.round((billTotal - sum) * 100) / 100;
  return { sum, other, suspicious: Math.abs(other) > sum * 0.3, costs: share && billTotal !== null && other !== 0 ? shareTotal(amounts, billTotal) : amounts };
}

export const checkLine = (n: LineNumbers, cost: number | null): Check => checkCount({ ...n, cost });

export const returnedMoney = (returned: ReadBill["returned"]): number => returned.reduce((sum, { amount }) => sum + Math.round((amount ?? 0) * 100), 0) / 100;

/** Sharing is on by default only when the difference could really be tax or discount. */
export function sharesByDefault(bill: ReadBill): boolean {
  const { sum, other, suspicious } = totals(bill.lines.map((line) => line.amount), bill.total, false, returnedMoney(bill.returned));
  return sum !== null && other !== 0 && !suspicious;
}
