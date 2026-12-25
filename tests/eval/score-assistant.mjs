// How good an answer is: the facts it must hold, nothing made up, and the language of the question.
import { questionLanguage } from "../../src/lib/question-language.ts";
import { checkCount } from "../../src/lib/reconcile.ts";
import { onlyKnownNumbers, toDoList } from "../../src/lib/todo.ts";

const hindi = /[\u0900-\u097F]/;
/** ₹1,850 and ₹१८५० are the same amount. */
const plain = (text) => text.normalize("NFKC").replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x966)).replace(/(\d),(?=\d)/g, "$1").replace(/[’‘]/g, "'");

export function scoreAnswer({ ask, expect = [], never = [] }, answer, facts) {
  const text = plain(answer), wrong = [];
  for (const part of expect) if (!new RegExp(part, "i").test(text)) wrong.push(`does not say ${part}`);
  for (const part of never) if (new RegExp(part, "i").test(text)) wrong.push(`says ${part}`);
  if (!onlyKnownNumbers(answer, JSON.stringify(facts) + ask)) wrong.push("a number that is not in the facts");
  if (hindi.test(answer) !== (questionLanguage(ask) === "hindi")) wrong.push(`not in ${questionLanguage(ask)}`);
  return { ask, right: !wrong.length, ...(wrong.length ? { wrong } : {}), answer };
}

/** `first` names the kinds that may come first, because goods and money already paid for matter most. */
export function scorePicks({ name, first }, picks, locale) {
  const wrong = [];
  if (picks.length !== 3) wrong.push(`${picks.length} jobs`);
  if (!first.includes(picks[0]?.todo.kind)) wrong.push(`${picks[0]?.todo.kind} came first`);
  for (const { todo, reason } of picks) {
    if (!reason) wrong.push(`${todo.id}: no usable reason`);
    else if (hindi.test(reason) !== (locale === "hi")) wrong.push(`${todo.id}: wrong language`);
  }
  return { shop: `${name}, ${locale}`, right: !wrong.length, ...(wrong.length ? { wrong } : {}), picks: picks.map(({ todo, reason }) => `${todo.id}: ${reason}`) };
}

/** The to-do list of a made-up shop, worked out by the app's own code. */
export function jobsOf({ due, costs, items, customers }, now) {
  const before = (days) => new Date(now.getTime() - days * 24 * 60 * 60 * 1000).toISOString();
  return toDoList({
    now, items, costs: new Map(Object.entries(costs)),
    customers: customers.map(({ quiet_days, ...customer }) => ({ ...customer, last_transaction_at: before(quiet_days) })),
    deliveries: due.map(({ supplier, name, unit, paid, free, counted, cost, days }, i) => ({
      id: `delivery-${i}`, savedAt: before(days), supplier, billNo: "", billDate: null, total: cost, cancelled: false,
      lines: [{ id: String(i), itemId: null, name, unit, text: name, paid, free, counted, damaged: 0, amount: cost, cost, fixes: [], check: checkCount({ paid, free, counted, damaged: 0, cost }) }],
    })),
  });
}
