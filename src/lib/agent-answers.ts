// Answers about money and stock, worked out from the records. No AI in here.

import type { Task } from "./quick-task.ts";
import type { Say } from "./agent-words.ts";
import { peopleNamed } from "./drafts.ts";
import { daysLeft, type Forecast } from "./forecast.ts";
import { rupees } from "./money.ts";
import type { MoneyData } from "./money-data.ts";
import type { PlanData } from "./plan-data.ts";
import { quantityText } from "./quantity.ts";
import { costOf, datedStock, margins, marginOf, slowStock, stockWorth, whatIf, type MoneyItem, type Profit } from "./shop-money.ts";
import type { Customer } from "./shop-facts.ts";
import { formatDay, istDay } from "./time.ts";
import { spokenItems, spokenQuantity } from "./voice.ts";

const MOST = 8;
const list = (first: string, lines: string[]) => [first, ...lines.slice(0, MOST).map((line) => `- ${line}`)].join("\n");

/** One item, or the sentence that asks which one. */
function oneItem<T extends { name: string }>(task: Task, items: T[], say: Say): T | string {
  if (!task.items.length) return say("sayItem");
  const found = spokenItems(task.items[0].names, items);
  if (!found.length) return say("noItem", { name: task.items[0].names[0] });
  return found.length === 1 ? found[0] : say("whichItem", { list: found.slice(0, 6).map((i) => i.name).join(", ") });
}

export function profitAnswer(p: Profit, task: Task, say: Say): string {
  const when = say(task.period);
  if (!p.bills) return say("noSales", { when });
  if (p.gross === null) return say("profitUnknown", { when, sales: rupees(p.sales) });
  return [say("profit", { when, gross: rupees(p.gross), sales: rupees(p.sales), cost: rupees(p.cost) }),
    p.uncostedSales > 0 && say("profitPart", { known: rupees(p.costedSales), unknown: rupees(p.uncostedSales) }), say("profitNote")].filter(Boolean).join(" ");
}

export function balanceAnswer(task: Task, customers: Customer[], say: Say): string {
  if (!task.customer.length) return say("sayMore");
  const found = peopleNamed(task.customer, customers);
  if (!found.length) return say("noCustomer", { name: task.customer[0] });
  // The names only: the balances of people who were not asked about stay out.
  if (found.length > 1) return say("balanceSeveral", { list: found.slice(0, 6).map((c) => c.customer_name).join(", ") });
  return say("balance", { name: found[0].customer_name, balance: rupees(found[0].total_debt), limit: rupees(found[0].credit_limit) });
}

export function rangeText(left: { from: number; to: number | null }, say: Say): string {
  if (left.to === null) return say("daysMore", { n: left.from });
  return left.from === left.to ? say("days", { n: left.from }) : say("daysRange", left as { from: number; to: number });
}

export function forecastAnswer(task: Task, data: PlanData, say: Say): string {
  const items = data.items.map((i) => ({ ...i }));
  if (!task.items.length) {
    const soon = items.flatMap((i) => { const left = daysLeft(i.stock, i.forecast); return left && left.from < i.forecast.days ? [{ i, left }] : []; }).sort((a, b) => a.left.from - b.left.from);
    return soon.length ? list(say("runsOut"), soon.map(({ i, left }) => `${i.name}: ${quantityText(i.stock, i.unit)}, ${rangeText(left, say)}`)) : say("runsOutNone", { n: items.filter((i) => i.forecast.expected === null).length });
  }
  const item = oneItem(task, items, say);
  if (typeof item === "string") return item;
  const ahead = Math.min(60, Math.max(1, Math.round(task.days ?? item.forecast.days)));
  const f: Forecast = data.forecastFor(item.id, ahead);
  const left = daysLeft(item.stock, f);
  const values = { name: item.name, left: quantityText(item.stock, item.unit), days: f.usableDays };
  if (!left) return say("tooFew", values);
  const amount = (n: number) => quantityText(Math.round(n * 10) / 10, item.unit);
  return [say(f.from === "owner" ? "lastsOwner" : "lasts", { ...values, range: rangeText(left, say) }),
    task.days !== null && f.low !== null && say("need", { n: ahead, need: amount(f.expected!), low: amount(f.low), high: amount(f.high!) })].filter(Boolean).join(" ");
}

export function moneyAnswer(task: Task, data: MoneyData, say: Say, now: Date): string {
  const slow = slowStock(data.items, now, data.settings.slow_days);
  const worth = stockWorth(data.items);
  const worthOf = (n: number | null) => (n === null ? say("notKnown") : rupees(n));
  if (task.kind === "money") {
    return [say("money", { stock: rupees(worth.worth), udhaar: rupees(data.outstanding), slow: rupees(slow.reduce((sum, s) => sum + (s.worth ?? 0), 0)), days: data.settings.slow_days }), worth.unknown > 0 && say("moneyUnknown", { n: worth.unknown })].filter(Boolean).join(" ");
  }
  if (task.kind === "slow") return slow.length ? list(say("slow", { days: data.settings.slow_days }), slow.map((s) => `${s.name}: ${quantityText(s.stock, s.unit)}, ${worthOf(s.worth)}`)) : say("slowNone");
  if (task.kind === "expiry") {
    const dated = datedStock(data.batches, data.items, istDay(now), data.settings.expiry_days);
    return dated.length ? list(say("expiry"), dated.map((d) => `${d.name}: ${quantityText(d.remaining, d.unit)}, ${d.state === "bestBefore" ? say("best", { date: formatDay(d.expiry!) }) : say(d.days < 0 ? "expired" : "expires", { n: Math.abs(d.days) })}, ${worthOf(d.worth)}`)) : say("expiryNone", { days: data.settings.expiry_days });
  }
  if (task.kind === "margin" && !task.items.length) {
    const all = margins(data.items), poor = all.filter((m) => m.kind === "loss" || m.kind === "low").sort((a, b) => a.percent! - b.percent!);
    return poor.length ? list(say("marginsLow"), poor.map((m) => `${m.name}: ${m.each! < 0 ? say("loss", { each: rupees(-m.each!) }) : `${m.percent}%`}`)) : say("marginsFine", { n: all.filter((m) => m.kind === "unknown").length });
  }
  const item: MoneyItem | string = oneItem(task, data.items, say);
  if (typeof item === "string") return item;
  const cost = costOf(item);
  if (task.kind === "margin") {
    const m = marginOf(item.price, cost);
    return m.each === null ? say("marginUnknown", { name: item.name, price: rupees(item.price) }) : say("margin", { name: item.name, price: rupees(item.price), cost: rupees(cost), each: rupees(m.each), percent: m.percent! });
  }
  if (task.amount === null || !task.what) return say("whatIfUnclear");
  const w = whatIf({ price: item.price, cost }, task.what === "price" ? { price: task.amount } : task.what === "cost" ? { cost: task.amount } : { costBy: task.what === "cost_up" ? task.amount : -task.amount });
  if (w.then.each === null || w.now.each === null || w.cost === null || w.cost < 0) return say("marginUnknown", { name: item.name, price: rupees(item.price) });
  return say("whatIf", { name: item.name, price: rupees(w.price), cost: rupees(w.cost), each: rupees(w.then.each), percent: w.then.percent!, nowEach: rupees(w.now.each), nowPercent: w.now.percent! });
}

export function stockAnswer(task: Task, items: Array<{ name: string; unit: string; stock: number; price: number }>, say: Say): string {
  const item = oneItem(task, items, say);
  return typeof item === "string" ? item : say("stock", { name: item.name, left: quantityText(item.stock, item.unit), price: rupees(item.price) });
}

/** Where the owner puts more of an item into the stock count. The number is typed in there and saved by hand. */
export function addAnswer(task: Task, items: Array<{ id: string; name: string; unit: string }>, say: Say): { reply: string; href?: string } {
  if (!task.items.length) return { reply: say("sayItem") };
  const { names, quantity, unit } = task.items[0];
  const found = spokenItems(names, items);
  if (found.length > 1) return { reply: say("whichItem", { list: found.slice(0, 6).map((i) => i.name).join(", ") }), href: `/inventory?${new URLSearchParams({ find: found[0].name })}` };
  const amount = found.length ? spokenQuantity(quantity, unit, found[0].unit) : quantity;
  const values: Record<string, string> = found.length ? { edit: found[0].id, ...(amount ? { add: String(amount) } : {}) } : { addItem: "1", prefillItem: names[0], prefillQty: amount ? String(amount) : "", prefillUnit: unit };
  return { reply: say("add", { name: found[0]?.name ?? names[0] }), href: `/inventory?${new URLSearchParams(values)}` };
}
