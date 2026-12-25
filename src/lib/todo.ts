// What needs the owner next, worked out from the shop's own records. The dashboard
// shows the first three, Dimaag AI shows all of them, and the AI may only choose from
// this list. So every suggestion is about something real and opens the right page.

import type { Delivery } from "./deliveries.ts";
import type { Translate, TranslationKey } from "./i18n/dictionary.ts";
import { rupees } from "./money.ts";
import { quantityText } from "./quantity.ts";
import { isLowStock, LOW_STOCK_BELOW, overdue, type Customer, type StockItem } from "./shop-facts.ts";
import { formatDay } from "./time.ts";

type Words = { key: TranslationKey; values?: Record<string, string | number> };
export type ToDo = { id: string; kind: "supplier" | "cost" | "stock" | "udhaar"; urgency: "high" | "medium" | "low"; href: string; title: Words; reason: Words };
/** Days are kept as they are stored, and written out in the owner's language here. */
const dated = (values: Words["values"], t: Translate) => (values?.day ? { ...values, day: formatDay(String(values.day), t("lang")) } : values);
/** The same thing in the owner's language, ready to show. */
export type ToDoRow = Pick<ToDo, "id" | "kind" | "urgency" | "href"> & { title: string; reason: string };
export const todoRow = ({ id, kind, urgency, href, title, reason }: ToDo, t: Translate): ToDoRow =>
  ({ id, kind, urgency, href, title: t(title.key, title.values), reason: t(reason.key, dated(reason.values, t)) });

const DAY_MS = 24 * 60 * 60 * 1000;

export function toDoList({ deliveries, items, costs, customers, now }: {
  /** Deliveries with something still due from the supplier. */
  deliveries: Delivery[];
  items: StockItem[];
  /** What one pack cost the last time it came. */
  costs: Map<string, number>;
  customers: Customer[];
  now: Date;
}): ToDo[] {
  const due = deliveries.flatMap((delivery) => delivery.lines.filter((line) => line.check.open > 0).map((line) => {
    const worth = line.check.open * (line.check.billCost ?? 0);
    const values = { supplier: delivery.supplier, n: quantityText(line.check.open, line.unit), item: line.name, day: delivery.savedAt, amount: rupees(worth) };
    return { worth, todo: {
      id: `line-${line.id}`, kind: "supplier", urgency: "high", href: `/receive/${delivery.id}`,
      title: { key: delivery.supplier ? "todo.supplier" : "todo.supplierPlain", values }, reason: { key: worth > 0 ? "todo.supplierWorth" : "todo.supplierSince", values },
    } satisfies ToDo };
  })).sort((a, b) => b.worth - a.worth).map(({ todo }) => todo);

  const losing = items.flatMap((item) => {
    const cost = costs.get(item.id);
    if (!cost || item.price_per_unit <= 0 || cost <= item.price_per_unit) return [];
    return [{ loss: cost - item.price_per_unit, todo: {
      id: `cost-${item.id}`, kind: "cost", urgency: "high", href: `/inventory?edit=${item.id}`,
      title: { key: "todo.cost", values: { item: item.item_name } }, reason: { key: "todo.costWhy", values: { cost: rupees(cost), price: rupees(item.price_per_unit) } },
    } satisfies ToDo }];
  }).sort((a, b) => b.loss - a.loss).map(({ todo }) => todo);

  const low = items.filter((item) => isLowStock(item.stock_level, item.low_at)).sort((a, b) => a.stock_level - b.stock_level || a.item_name.localeCompare(b.item_name));
  const order = low.map((item): ToDo => ({
    id: `stock-${item.id}`, kind: "stock", urgency: item.stock_level <= 0 ? "high" : item.stock_level <= (item.low_at ?? LOW_STOCK_BELOW) / 2 ? "medium" : "low", href: `/inventory?edit=${item.id}`, title: { key: "todo.order", values: { item: item.item_name } },
    reason: item.stock_level > 0 ? { key: "todo.low", values: { n: quantityText(item.stock_level, item.unit_type) } } : { key: "todo.out" },
  }));

  const quiet = new Set(overdue(customers, now).map((customer) => customer.id));
  const collect = customers.filter((c) => c.total_debt > 0 && (quiet.has(c.id) || c.total_debt >= c.credit_limit)).sort((a, b) => b.total_debt - a.total_debt).map((c): ToDo => {
    const days = c.last_transaction_at ? Math.floor((now.getTime() - new Date(c.last_transaction_at).getTime()) / DAY_MS) : 0;
    const values = { name: c.customer_name, amount: rupees(c.total_debt), days };
    return {
      id: `udhaar-${c.id}`, kind: "udhaar", urgency: "medium", href: `/ledger/${c.id}`, title: { key: "todo.collect", values },
      reason: { key: quiet.has(c.id) && days > 0 ? "todo.quiet" : "todo.limit", values },
    };
  });

  const out = low.filter((item) => item.stock_level <= 0).length;
  return [...due, ...losing, ...order.slice(0, out), ...collect, ...order.slice(out)];
}

/** One of each kind first, so three low items never hide a delivery that is short. */
export function firstOnes(list: ToDo[], most = 3): ToDo[] {
  const kinds = new Set<string>();
  const firsts = list.filter((todo) => !kinds.has(todo.kind) && kinds.add(todo.kind));
  return [...firsts, ...list.filter((todo) => !firsts.includes(todo))].slice(0, most);
}

/** True when a sentence uses only numbers that are in the facts it was written from. */
export function onlyKnownNumbers(sentence: string, facts: string): boolean {
  const digits = (text: string) => text.normalize("NFKC").replace(/[\u0966-\u096F]/g, (digit) => String(digit.charCodeAt(0) - 0x966)); // ५ is 5
  const numbers = (text: string) => (digits(text).match(/\d[\d,]*(?:\.\d+)?/g) ?? []).map((n) => Number(n.replace(/,/g, "")));
  const known = new Set(numbers(facts));
  return numbers(sentence).every((n) => known.has(n));
}
