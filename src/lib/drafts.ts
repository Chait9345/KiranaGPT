// A sale or payment that was asked for in words and is not confirmed yet. This
// file decides what in it is clear and what the owner still has to say. It never
// saves anything.

import type { SaidItem, Task } from "./quick-task.ts";
import { inOurUnit } from "./bill-reading.ts";
import { sameSound } from "./letters.ts";
import { printedSize, textKey } from "./match.ts";
import { lineAmount, sumRupees } from "./money.ts";
import { readQuantity } from "./quantity.ts";
import type { Customer, StockItem } from "./shop-facts.ts";
import { spokenItems } from "./voice.ts";

export type Option = { id: string; name: string; detail: number };
export type DraftItem = {
  said: string;
  /** What was asked for, kept so it can be worked out again after a correction. */
  names: string[]; asked: { quantity: number | null; unit: string };
  id: string | null; name: string; unit: string; quantity: number | null; price: number; amount: number; left: number;
  options: Option[];
  problem: "which" | "notFound" | "quantity" | "unit" | "stock" | null;
};
export type DraftPerson = { said: string; names: string[]; id: string | null; name: string; balance: number; limit: number; options: Option[]; problem: "which" | "notFound" | "limit" | "tooMuch" | null };
export type SaleDraft = { kind: "sale"; items: DraftItem[]; customer: DraftPerson | null; pay: "cash" | "upi" | "udhaar" | null; total: number; after: number | null; ready: boolean };
export type PaymentDraft = { kind: "payment"; customer: DraftPerson; amount: number | null; pay: "cash" | "upi"; after: number | null; ready: boolean };
export type Draft = SaleDraft | PaymentDraft;
export type Shop = { items: Array<StockItem & { sellable: number }>; customers: Customer[] };

const HONORIFICS = /(^|\s)(ji|jee|bhai|bhaiya|didi|sir|madam|aunty|uncle|sahab|saab|जी|भाई|भैया|दीदी|साहब|अंकल|आंटी)(?=\s|$)/giu;
const nameKey = (name: string) => textKey(name.replace(HONORIFICS, " "));

/** Everyone the name could mean. Two people with the same name are always two. */
export function peopleNamed(names: string[], customers: Customer[]): Customer[] {
  const said = [...new Set(names.map(nameKey).filter(Boolean))];
  const exact = customers.filter((c) => said.includes(nameKey(c.customer_name)));
  const part = customers.filter((c) => { const own = nameKey(c.customer_name).split(" "); return said.some((name) => name.split(" ").every((word) => own.some((mine) => mine === word || sameSound(mine, word)))); });
  // "Sharma" fits Sharma and Ravi Sharma: the owner chooses, even when one fits exactly.
  return part.length ? part : exact;
}

function person(said: string, names: string[], customers: Customer[], chosen: string | null): DraftPerson {
  const found = chosen ? customers.filter((c) => c.id === chosen) : peopleNamed(names, customers);
  const one = found.length === 1 ? found[0] : null;
  return {
    said, names, id: one?.id ?? null, name: one?.customer_name ?? said, balance: one?.total_debt ?? 0, limit: one?.credit_limit ?? 0,
    options: one ? [] : found.slice(0, 6).map((c) => ({ id: c.id, name: c.customer_name, detail: c.total_debt })), problem: one ? null : found.length ? "which" : "notFound",
  };
}

/** "One litre of oil" is one packet of "Oil 1 L". Null when it is not a whole number of packets. */
function wholePacks(asked: string, name: string): number | null {
  const [want, pack] = [printedSize(asked), printedSize(name)];
  if (!want || !pack || want.of !== pack.of || !pack.n) return null;
  return Number.isInteger(want.n / pack.n) ? want.n / pack.n : null;
}

function item(from: Pick<DraftItem, "said" | "names" | "asked">, shop: Shop, chosen: string | null): DraftItem {
  const all = shop.items.map((i) => ({ ...i, name: i.item_name }));
  const found = chosen ? all.filter((i) => i.id === chosen) : spokenItems(from.names, all);
  const one = found.length === 1 ? found[0] : null;
  const base = { ...from, id: one?.id ?? null, name: one?.item_name ?? from.said, unit: one?.unit_type ?? "", price: one?.price_per_unit ?? 0, left: one?.sellable ?? 0, options: one ? [] : found.slice(0, 6).map((i) => ({ id: i.id, name: i.item_name, detail: i.price_per_unit })), quantity: null, amount: 0 };
  if (!one) return { ...base, problem: found.length ? "which" : "notFound" };
  const asked = from.asked.quantity;
  if (asked === null || asked <= 0) return { ...base, problem: "quantity" };
  const ours = inOurUnit(asked, from.asked.unit, one.unit_type) ?? wholePacks(`${asked} ${from.asked.unit}`, one.item_name);
  if (ours === null) return { ...base, problem: "unit" };
  const quantity = readQuantity(String(ours), one.unit_type);
  if (quantity === null) return { ...base, problem: "quantity" };
  return { ...base, quantity, amount: lineAmount(one.price_per_unit, quantity), problem: quantity > one.sellable ? "stock" : null };
}

/** Puts everything together again from what was asked and what the records say now. */
export function settle(draft: Draft, shop: Shop, chosen: { items: Array<string | null>; customer: string | null } = { items: draft.kind === "sale" ? draft.items.map((i) => i.id) : [], customer: draft.customer?.id ?? null }): Draft {
  const customer = draft.customer && person(draft.customer.said, draft.customer.names, shop.customers, chosen.customer);
  if (draft.kind === "payment") {
    const after = customer?.id && draft.amount !== null ? sumRupees([customer.balance, -draft.amount]) : null;
    const who = { ...customer!, problem: customer!.problem ?? (after !== null && after < 0 ? "tooMuch" as const : null) };
    return { ...draft, customer: who, after, ready: !who.problem && draft.amount !== null && draft.amount > 0 };
  }
  const items = draft.items.map((line, i) => item(line, shop, chosen.items[i] ?? null));
  const total = sumRupees(items.map((line) => line.amount));
  const after = draft.pay === "udhaar" && customer?.id ? sumRupees([customer.balance, total]) : null;
  const who = customer && { ...customer, problem: customer.problem ?? (after !== null && after > customer.limit ? "limit" as const : null) };
  return {
    ...draft, items, customer: who, total, after,
    ready: items.length > 0 && items.every((line) => !line.problem) && draft.pay !== null && !(draft.pay === "udhaar" && !who) && !(who && draft.pay === "udhaar" && who.problem),
  };
}

const asked = (said: SaidItem): Pick<DraftItem, "said" | "names" | "asked"> => ({ said: said.names[0], names: said.names, asked: { quantity: said.quantity, unit: said.unit } });

/** Null when the sentence has nothing to sell or no payment in it. */
export function startDraft(task: Task, shop: Shop): Draft | null {
  const who = task.customer.length ? person(task.customer[0], task.customer, shop.customers, null) : null;
  if (task.kind === "payment") {
    if (!who) return null;
    return settle({ kind: "payment", customer: who, amount: task.amount, pay: task.pay === "upi" ? "upi" : "cash", after: null, ready: false }, shop);
  }
  if (!task.items.length) return null;
  // A name without "udhaar" does not mean udhaar. The owner chooses how it is paid.
  return settle({ kind: "sale", items: task.items.filter((i) => !i.remove).map((i) => item(asked(i), shop, null)), customer: who, pay: task.pay, total: 0, after: null, ready: false }, shop);
}

/** Applies a correction. Everything that was not mentioned stays as it was. */
/** `missed` is true when part of the correction could not be placed. The owner is told. */
export function correct(draft: Draft, task: Task, shop: Shop): { draft: Draft; missed: boolean } {
  let missed = task.doubtful;
  const customer = task.customer.length ? person(task.customer[0], task.customer, shop.customers, null) : draft.customer;
  if (draft.kind === "payment") return { draft: settle({ ...draft, customer: customer!, amount: task.amount ?? draft.amount, pay: task.pay === "upi" || task.pay === "cash" ? task.pay : draft.pay }, shop), missed };
  let items = [...draft.items];
  for (const said of task.items) {
    if (said.unsaid) { // no name was said: clear only when there is one item, and the AI does not mean another
      const only = draft.items.length === 1 ? items[0] : undefined;
      if (!only || (said.names.length > 0 && !spokenItems(said.names, [{ name: only.name }]).length && !only.names.some((name) => said.names.some((other) => textKey(name) === textKey(other))))) { missed = true; continue; }
      items = said.remove ? [] : [{ ...only, asked: { quantity: said.quantity ?? only.asked.quantity, unit: said.unit || only.asked.unit } }];
      continue;
    }
    const match = spokenItems(said.names, items.map((line) => ({ line, name: line.name })));
    const byWords = match.length ? match.map((m) => m.line) : items.filter((line) => line.names.some((name) => said.names.some((other) => textKey(name) === textKey(other))));
    if (said.remove) { if (byWords.length !== 1) missed = true; else items = items.filter((line) => line !== byWords[0]); continue; }
    if (byWords.length === 1) items = items.map((line) => (line === byWords[0] ? { ...line, asked: { quantity: said.quantity ?? line.asked.quantity, unit: said.unit || line.asked.unit } } : line));
    else if (!byWords.length) items.push(item(asked(said), shop, null));
    else missed = true;
  }
  // "do nahi, teen kar do" names no item: clear only when there is one.
  if (!task.items.length && task.amount !== null && items.length === 1) items = [{ ...items[0], asked: { ...items[0].asked, quantity: task.amount } }];
  return { draft: settle({ ...draft, items, customer, pay: task.pay ?? draft.pay }, shop), missed };
}

/** Everything on the card, to notice when a correction changed nothing. */
export const sameCard = (a: Draft, b: Draft): boolean => {
  const all = (d: Draft) => JSON.stringify([draftKey(d), d.customer?.id, d.customer?.said, d.kind === "sale" ? d.items.map((i) => [i.said, i.asked]) : null]);
  return all(a) === all(b);
};

/** What the owner agrees to. When any of it is different later, it is shown again first. */
export const draftKey = (draft: Draft): string => JSON.stringify(draft.kind === "sale"
  ? [draft.items.map((i) => [i.id, i.quantity, i.price]), draft.pay, draft.pay === "udhaar" ? [draft.customer?.id, draft.after] : null, draft.total, draft.ready]
  : [draft.customer.id, draft.customer.balance, draft.amount, draft.pay, draft.ready]);

/** For the AI, to understand a correction. No balances and no phone numbers. */
export const draftInWords = (draft: Draft): string => (draft.kind === "sale"
  ? `Sale of ${draft.items.map((i) => `${i.asked.quantity ?? "?"} ${i.unit || i.asked.unit} ${i.name}`).join(", ") || "nothing"}${draft.pay ? `, ${draft.pay}` : ""}${draft.customer ? `, for ${draft.customer.said}` : ""}`
  : `Payment of ${draft.amount ?? "?"} from ${draft.customer.said}`);
