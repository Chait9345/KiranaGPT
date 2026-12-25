import { commonName } from "./kirana-words.ts";

export type Goods = "atta" | "besan" | "biscuit" | "chai" | "chawal" | "chini" | "dal" | "doodh" | "namak" | "noodles" | "packet" | "sabun" | "tel";

// The product word comes first in this list, so "milk biscuit" is a biscuit and "rice bran oil" is oil.
const PICTURES: Array<[Goods, string[]]> = [
  ["biscuit", ["biscuit"]], ["noodles", ["noodles"]], ["sabun", ["soap"]], ["tel", ["oil"]], ["chai", ["tea"]], ["atta", ["atta"]], ["besan", ["besan"]],
  ["dal", ["dal", "toor", "moong", "chana", "urad", "masoor"]], ["chini", ["sugar"]], ["namak", ["salt"]], ["doodh", ["milk"]], ["chawal", ["rice"]],
];

/** A plain picture for a kind of goods. Never a brand, and a plain packet when the name is not known. */
export function goodsFor(name: string): Goods {
  const words = new Set(name.split(/[\s,()/-]+/).filter(Boolean).map(commonName));
  return PICTURES.find(([, kinds]) => kinds.some((kind) => words.has(kind)))?.[0] ?? "packet";
}
