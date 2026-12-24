// How well a spoken phrase was understood: what to do, which item, how much.
import { spokenItems, spokenQuantity } from "../../src/lib/voice.ts";

export function scorePhrase(phrase, meant, stock) {
  const found = ["sell", "add_stock", "check_stock"].includes(meant.action) ? spokenItems([meant.item, ...meant.names], stock) : [];
  const names = found.map((item) => item.name);
  const one = found.length === 1 ? found[0] : null;
  const quantity = one ? spokenQuantity(meant.quantity, meant.unit, one.unit) : meant.quantity;
  const wrong = [];
  if (![phrase.action].flat().includes(meant.action)) wrong.push(`action ${meant.action}`);
  if (phrase.finds && (phrase.any ? !phrase.finds.some((name) => names.includes(name)) : JSON.stringify(names) !== JSON.stringify(phrase.finds))) wrong.push(`item ${JSON.stringify(names)} from ${JSON.stringify([meant.item, ...meant.names])}`);
  if (phrase.quantity !== undefined && quantity !== phrase.quantity) wrong.push(`quantity ${quantity}`);
  return { said: phrase.said, right: !wrong.length, ...(wrong.length ? { wrong } : {}) };
}
