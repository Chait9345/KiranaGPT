// Which of the shop's products is a line on a supplier's bill? Names are only
// ever suggested here. The owner confirms, and the confirmed name is remembered
// for that supplier.

import { commonName } from "./kirana-words.ts";

/** A name without capitals, signs and extra spaces, in any script. */
export function textKey(text: string): string {
  return text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}.]+/gu, " ").replace(/\./g, (dot, at: number, all: string) => (/\d/.test(all[at - 1] ?? "") && /\d/.test(all[at + 1] ?? "") ? dot : " ")).replace(/\s+/g, " ").trim();
}

const GRAMS = "kgs?|kilo|kilograms?|किलो|किग्रा|gms?|grams?|g|ग्राम";
const ML = "ltrs?|lt|litres?|liters?|l|लीटर|ml|मिली";
const SIZE = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(?:(${GRAMS})|(${ML}))(?![\\p{L}\\p{M}])`, "iu");
const BIG = /^(k|किलो|किग्रा|l|लीटर)/i;

/** "BISCUIT 100G" is { of: "g", n: 100 } and "Oil 1 L" is { of: "ml", n: 1000 }. */
export function printedSize(text: string): { of: "g" | "ml"; n: number } | null {
  const found = SIZE.exec(text.normalize("NFKC"));
  if (!found) return null;
  const word = found[2] ?? found[3];
  return { of: found[2] ? "g" : "ml", n: Math.round(Number(found[1]) * (BIG.test(word) ? 1000 : 1) * 1000) / 1000 };
}

/** False only when both names show a size and the sizes differ. */
export function sizesAgree(a: string, b: string): boolean {
  const [x, y] = [printedSize(a), printedSize(b)];
  return !x || !y || (x.of === y.of && x.n === y.n);
}

const words = (text: string) =>
  textKey(text.normalize("NFKC").replace(new RegExp(SIZE.source, "giu"), " ")).split(" ").filter((word) => word.length > 1 && !/^[\d.]+$/.test(word)).map(commonName);

/** Bills shorten words: BSCT is biscuit. The letters appear in the same order, starting with the same one. */
function shortFor(short: string, long: string): boolean {
  if (short.length < 3 || short.length >= long.length || short[0] !== long[0]) return false;
  let at = 0;
  for (const letter of long) if (letter === short[at]) at++;
  return at === short.length;
}

function likeness(a: string[], b: string[]): number {
  if (!a.length || !b.length) return 0;
  const scores = a.map((x) => Math.max(...b.map((y) =>
    x === y ? 1 : x.startsWith(y) || y.startsWith(x) ? 0.8 : shortFor(x, y) || shortFor(y, x) ? 0.6 : 0)));
  return (2 * scores.reduce((sum, score) => sum + score, 0)) / (a.length + b.length);
}

/** Products that could be meant, the most alike first. Never one with a different printed size. */
export function alike<T extends { name: string }>(line: string, products: T[]): Array<{ product: T; score: number }> {
  const wanted = words(line);
  return products
    .filter((product) => sizesAgree(line, product.name))
    .map((product) => ({ product, score: likeness(wanted, words(product.name)) }))
    .filter(({ score }) => score >= 0.4)
    .sort((a, b) => b.score - a.score);
}

/** Products a sentence talks about: "चीनी कितनी बची है" is about Sugar. For each word, only the products it fits best. */
export function mentioned<T extends { name: string }>(sentence: string, products: T[], most = 8): T[] {
  const said = new Set(words(sentence));
  const found = products.flatMap((product) => {
    const name = [...new Set(words(product.name))];
    const hits = name.filter((word) => said.has(word));
    return hits.length ? [{ product, hits, share: hits.length / name.length }] : [];
  });
  const best = new Map<string, number>();
  for (const { hits, share } of found) for (const word of hits) best.set(word, Math.max(share, best.get(word) ?? 0));
  return found.filter(({ hits, share }) => hits.some((word) => share === best.get(word))).sort((a, b) => b.share - a.share).slice(0, most).map(({ product }) => product);
}

export const closest = <T extends { name: string }>(line: string, products: T[], most = 3): T[] =>
  alike(line, products).slice(0, most).map(({ product }) => product);

/** One or two letters read differently, like PWDR and PWDK. Numbers must be exactly the same. */
export function nearlySame(a: string, b: string): boolean {
  if (a === b) return true;
  const digits = (text: string) => text.replace(/\D+/g, " ").trim();
  const most = Math.min(2, Math.floor(Math.min(a.length, b.length) / 6));
  if (!most || Math.abs(a.length - b.length) > most || digits(a) !== digits(b)) return false;
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length] <= most;
}
