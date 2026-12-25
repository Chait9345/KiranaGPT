import type { SupabaseClient } from "@supabase/supabase-js";

import { recordPayment } from "@/lib/actions/payments";
import { checkoutPos } from "@/lib/actions/pos";
import { saveDelivery } from "@/lib/actions/receive";
import type { PaymentMethod } from "@/lib/bills";
import { istDay } from "@/lib/time";

// Everything here is made up, and the names say so. Each visitor gets a shop of
// their own, filled through the same functions a real shop uses.

const SHOP = "Demo Kirana Store";
const SUPPLIER = "Sample Distributors";

/** Name, stock before the delivery below, selling price, unit. */
const ITEMS: Array<[string, number, number, string]> = [
  ["Basmati Rice", 42, 96, "kg"], ["Sugar", 18.5, 46, "kg"], ["Toor Dal", 12, 148, "kg"], ["Sunflower Oil 1 L", 14, 155, "pcs"],
  ["Gluco Biscuit 100 g", 0, 10, "pcs"], ["Neem Soap 125 g", 3, 28, "pcs"], ["Assam Tea 250 g", 9, 140, "pcs"], ["Iodised Salt 1 kg", 2, 24, "pcs"],
  ["Milk 500 ml", 0, 34, "pcs"], ["Washing Powder 1 kg", 0, 68, "pcs"], ["Instant Noodles 70 g", 30, 14, "pcs"], ["Matchbox", 2, 2, "pcs"],
];
/** Name, old udhaar, limit, days since the last bill or payment. */
const CUSTOMERS: Array<[string, number, number, number]> = [["Sunita (demo)", 1850, 2000, 12], ["Ramesh (demo)", 300, 2000, 2], ["Farah (demo)", 0, 3000, 0]];
/** Name on the bill, item, paid, free, counted, amount. Two packs are missing, and the milk costs more than it sells for. */
const DELIVERY: Array<[string, string, number, number, number, number]> = [
  ["WASHING POWDER 1KG", "Washing Powder 1 kg", 10, 2, 10, 620], ["IODISED SALT 1KG", "Iodised Salt 1 kg", 20, 0, 20, 390], ["MILK 500ML", "Milk 500 ml", 24, 0, 24, 840],
];
/** Made-up past sales, so the forecast has something to go on: name, usual amount a day, what one cost, pack, and the last day it sold. */
const PAST: Array<[string, number, number, number, number]> = [
  ["Basmati Rice", 9, 78, 25, 1], ["Sugar", 6, 40, 10, 1], ["Toor Dal", 3.5, 128, 10, 1], ["Sunflower Oil 1 L", 6, 138, 12, 1], ["Gluco Biscuit 100 g", 14, 7.5, 24, 1],
  ["Neem Soap 125 g", 4, 22, 12, 1], ["Iodised Salt 1 kg", 3, 19.5, 20, 1], ["Milk 500 ml", 12, 35, 12, 1], ["Washing Powder 1 kg", 2, 62, 10, 1], ["Matchbox", 5, 1.2, 50, 1], ["Assam Tea 250 g", 1, 118, 6, 44],
];
const PAST_DAYS = 56;
const ESSENTIAL = ["Basmati Rice", "Sugar", "Toor Dal", "Iodised Salt 1 kg", "Milk 500 ml"];
const PAID = { by: "Ramesh (demo)", amount: 100 };
const SALES: Array<{ pay: PaymentMethod; to?: string; items: Array<[string, number]> }> = [
  { pay: "cash", items: [["Instant Noodles 70 g", 3], ["Sugar", 0.5]] }, { pay: "upi", items: [["Sunflower Oil 1 L", 1]] },
  { pay: "udhaar", to: "Ramesh (demo)", items: [["Basmati Rice", 2], ["Sunflower Oil 1 L", 1]] },
];

/** False when something is missing. What was filled in still works. */
export async function fillDemoShop(db: SupabaseClient, owner: string): Promise<boolean> {
  const now = Date.now();
  const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000);
  const [shop, stock, people] = await Promise.all([
    db.from("shops").insert({ owner_id: owner, name: SHOP, address: "Made-up shop for trying things out", upi_id: "demo@kiranagptdemo", city: "Indore", latitude: 22.718, longitude: 75.833 }),
    db.from("inventory").insert(ITEMS.map(([item_name, stock_level, price_per_unit, unit_type]) => ({ owner_id: owner, item_name, stock_level, price_per_unit, unit_type }))).select("id,item_name,price_per_unit"),
    db.from("khatabook").insert(CUSTOMERS.map(([customer_name, total_debt, credit_limit, days]) => ({ owner_id: owner, customer_name, total_debt, credit_limit, last_transaction_at: daysAgo(days).toISOString() }))).select("id,customer_name"),
  ]);
  if (shop.error || !stock.data || !people.data) {
    console.error("Demo shop not filled", shop.error?.code, stock.error?.code, people.error?.code);
    return false;
  }
  const item = (name: string) => stock.data.find((row) => row.item_name === name)!;
  const customer = (name?: string) => people.data.find((row) => row.customer_name === name)?.id ?? null;

  // The same numbers for every visitor. Weekends sell more.
  const past = Array.from({ length: PAST_DAYS }, (_, i) => PAST_DAYS - i).map((ago, i) => {
    const day = daysAgo(ago), weekend = [0, 6].includes(new Date(istDay(day)).getUTCDay()) ? 1.4 : 1;
    const items = PAST.flatMap(([name, usual, cost, , last], n) => {
      const { id, price_per_unit } = item(name), price = Number(price_per_unit);
      const quantity = ago < last ? 0 : Math.max(0, Math.round(usual * weekend * (0.7 + (((i * 7 + n * 13) % 11) / 10) * 0.6)));
      return quantity ? [{ inventory_id: id, item_name: name, unit_type: ITEMS.find((row) => row[0] === name)![3], quantity, price_per_unit: price, amount: Math.round(quantity * price * 100) / 100, cost: Math.round(quantity * cost * 100) / 100 }] : [];
    });
    return { owner_id: owner, bill_no: i + 1, created_at: day.toISOString(), payment_status: "paid", payment_method: i % 3 ? "cash" : "upi", items, total_amount: Math.round(items.reduce((sum, line) => sum + line.amount * 100, 0)) / 100 };
  });
  const [history, plans] = await Promise.all([
    db.from("transactions").insert(past),
    db.from("item_plans").insert(PAST.map(([name, , cost, pack]) => ({ owner_id: owner, inventory_id: item(name).id, buy_price: cost, pack, essential: ESSENTIAL.includes(name) }))),
    ...PAST.filter(([name]) => ITEMS.find((row) => row[0] === name)![1] > 0).map(([name, , cost]) => db.rpc("set_stock_cost", { p_item: item(name).id, p_unit_cost: cost })),
  ]);

  const delivery = await saveDelivery({
    requestId: crypto.randomUUID(), fromPhoto: false, supplier: SUPPLIER, billNo: "SD-1031", billDate: istDay(daysAgo(1)), total: DELIVERY.reduce((sum, line) => sum + line[5], 0), share: false, returned: 0, again: false,
    lines: DELIVERY.map(([text, name, paid, free, counted, amount]) => ({ itemId: item(name).id, fresh: null, text, perCase: null, paid, free, counted, damaged: 0, amount, read: null })),
  });
  const payment = await recordPayment({ customerId: customer(PAID.by) ?? "", amount: PAID.amount, method: "upi", requestId: crypto.randomUUID() });
  const sales = [];
  for (const { pay, to, items } of SALES) {
    sales.push(await checkoutPos({
      requestId: crypto.randomUUID(), payment: pay, customerId: customer(to),
      items: items.map(([name, quantity]) => ({ id: item(name).id, quantity, price: Number(item(name).price_per_unit) })),
    }));
  }
  const complete = !history.error && !plans.error && delivery.ok && payment.ok && sales.every((sale) => sale.ok);
  if (!complete) console.error("Demo shop only partly filled");
  return complete;
}
