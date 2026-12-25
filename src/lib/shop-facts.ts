// The shop's numbers, worked out in one place. Dashboard, Stock, Dimaag and the
// assistant all use these, so they can never disagree with each other.

import { rupees } from "./money.ts";
import { cleanUnit } from "./units.ts";

export const LOW_STOCK_BELOW = 5;
/** `level` is the owner's own limit for one item. */
export const isLowStock = (stock: number, level?: number | null) => stock < (level ?? LOW_STOCK_BELOW);

export type StockItem = { id: string; item_name: string; stock_level: number; price_per_unit: number; unit_type: string; barcode: string; expiry_date: string | null; low_at?: number | null; buy_price?: number | null };
export type Customer = { id: string; customer_name: string; phone: string; total_debt: number; credit_limit: number; last_transaction_at: string | null };
export type BillLine = { item_name: string; unit: string; quantity: number; amount: number };
export type Bill = {
  id: string; no: number | null; created_at: string; payment: "cash" | "upi" | "udhaar"; total_amount: number; customer_id: string | null; customer: string; items: BillLine[];
  cancelled: boolean;
};

const num = (value: unknown) => {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const paise = (value: number) => Math.round(value * 100);

export function toStockItem(row: Record<string, unknown>): StockItem {
  const own = [row.item_plans].flat()[0] as { reorder_level?: unknown; buy_price?: unknown } | null | undefined;
  return {
    id: String(row.id), item_name: String(row.item_name ?? ""), unit_type: cleanUnit(String(row.unit_type ?? "")),
    stock_level: num(row.stock_level), price_per_unit: num(row.price_per_unit), barcode: String(row.barcode ?? ""),
    expiry_date: row.expiry_date ? String(row.expiry_date) : null,
    low_at: own?.reorder_level == null ? null : num(own.reorder_level), buy_price: own?.buy_price == null ? null : num(own.buy_price),
  };
}

export function toCustomer(row: Record<string, unknown>): Customer {
  return {
    id: String(row.id), customer_name: String(row.customer_name ?? ""), phone: String(row.phone_number ?? ""), total_debt: num(row.total_debt),
    credit_limit: num(row.credit_limit ?? 2000), last_transaction_at: row.last_transaction_at ? String(row.last_transaction_at) : null,
  };
}

export function toBill(row: Record<string, unknown>): Bill {
  const lines = Array.isArray(row.items) ? (row.items as Array<Record<string, unknown>>) : [];
  return {
    id: String(row.id), no: row.bill_no == null ? null : num(row.bill_no), created_at: String(row.created_at ?? ""),
    payment: row.payment_status === "pending" ? "udhaar" : row.payment_method === "upi" ? "upi" : "cash",
    cancelled: [row.bill_cancellations].flat().some(Boolean),
    total_amount: num(row.total_amount), customer_id: row.customer_id ? String(row.customer_id) : null, customer: String(row.customer_name ?? ""),
    items: lines.map((l) => ({ item_name: String(l?.item_name ?? ""), unit: String(l?.unit_type ?? ""), quantity: num(l?.quantity), amount: num(l?.amount) })),
  };
}

export function stockFacts(items: StockItem[]) {
  return {
    products: items.length,
    value: items.reduce((sum, i) => sum + paise(i.stock_level * i.price_per_unit), 0) / 100,
    low: items.filter((i) => isLowStock(i.stock_level, i.low_at))
      .sort((a, b) => a.stock_level - b.stock_level || a.item_name.localeCompare(b.item_name)),
  };
}

export function creditFacts(customers: Customer[]) {
  const debtors = customers.filter((c) => c.total_debt > 0).sort((a, b) => b.total_debt - a.total_debt);
  return { outstanding: customers.reduce((sum, c) => sum + paise(c.total_debt), 0) / 100, debtors };
}

export type SalesTotals = { bills: number; total: number; cash: number; upi: number; udhaar: number };

/** Totals for bills from `from` (included) up to `to` (not included). Cancelled bills never count. */
export function salesBetween(bills: Bill[], from: Date, to?: Date): SalesTotals {
  const inRange = bills.filter((b) => {
    if (b.cancelled) return false;
    const time = new Date(b.created_at).getTime();
    return time >= from.getTime() && (!to || time < to.getTime());
  });
  const add = (list: Bill[]) => list.reduce((sum, b) => sum + paise(b.total_amount), 0) / 100;
  return {
    bills: inRange.length,
    total: add(inRange),
    cash: add(inRange.filter((b) => b.payment === "cash")),
    upi: add(inRange.filter((b) => b.payment === "upi")),
    udhaar: add(inRange.filter((b) => b.payment === "udhaar")),
  };
}

/** What brought in the most money since `from`. Cancelled bills never count. */
export function bestSellers(bills: Bill[], from: Date, most = 8): BillLine[] {
  const sold = new Map<string, BillLine>();
  for (const bill of bills) {
    if (bill.cancelled || new Date(bill.created_at).getTime() < from.getTime()) continue;
    for (const line of bill.items) {
      const key = `${line.item_name}|${line.unit}`;
      const before = sold.get(key) ?? { ...line, quantity: 0, amount: 0 };
      sold.set(key, { ...before, quantity: Math.round((before.quantity + line.quantity) * 1000) / 1000, amount: (paise(before.amount) + paise(line.amount)) / 100 });
    }
  }
  return [...sold.values()].sort((a, b) => b.amount - a.amount).slice(0, most);
}

/** Udhaar paid back. Taking a payment back adds an entry of its own, and `undoes` says which payment it was. */
export type Payment = { id: string; customer: string; created_at: string; amount: number; method: "cash" | "upi"; undoes: string | null };

export function toPayment(row: Record<string, unknown>): Payment {
  return {
    id: String(row.id), customer: String(row.customer_name ?? ""), created_at: String(row.created_at ?? ""),
    amount: num(row.amount), method: row.method === "upi" ? "upi" : "cash", undoes: row.undoes ? String(row.undoes) : null,
  };
}

export function collectedSince(payments: Payment[], from: Date) {
  const add = (method?: Payment["method"]) => payments
    .filter((p) => new Date(p.created_at).getTime() >= from.getTime() && (!method || p.method === method))
    .reduce((sum, p) => sum + (p.undoes ? -paise(p.amount) : paise(p.amount)), 0) / 100;
  return { total: add(), cash: add("cash"), upi: add("upi") };
}

/** Payments that still count, the newest first. */
export function standingPayments(payments: Payment[]): Payment[] {
  const undone = new Set(payments.map((p) => p.undoes));
  return payments.filter((p) => !p.undoes && !undone.has(p.id));
}

/** Who took udhaar since `from`, and how much altogether. */
export function udhaarTaken(bills: Bill[], from: Date): Array<{ customer: string; amount: number }> {
  const taken = new Map<string, { customer: string; amount: number }>();
  for (const bill of bills) {
    if (bill.cancelled || bill.payment !== "udhaar" || new Date(bill.created_at).getTime() < from.getTime()) continue;
    const key = bill.customer_id ?? bill.customer;
    const before = taken.get(key)?.amount ?? 0;
    taken.set(key, { customer: bill.customer || "name not known", amount: (paise(before) + paise(bill.total_amount)) / 100 });
  }
  return [...taken.values()];
}

/** Money for the AI is written out, so it copies "₹62.50" instead of retyping 62.5. */
export const salesInWords = (s: SalesTotals) => ({ bills: s.bills, total: rupees(s.total), cash: rupees(s.cash), upi: rupees(s.upi), udhaar: rupees(s.udhaar) });

/** Owes a lot and has had no udhaar activity for a while: worth a polite reminder. */
export function overdue(customers: Customer[], now: Date, minimum = 1000, quietDays = 7): Customer[] {
  const cutoff = now.getTime() - quietDays * 24 * 60 * 60 * 1000;
  return creditFacts(customers).debtors.filter((c) => {
    const last = c.last_transaction_at ? new Date(c.last_transaction_at).getTime() : 0;
    return c.total_debt > minimum && last < cutoff;
  });
}
