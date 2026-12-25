"use server";

import { aiErrorCode, type AiErrorCode } from "@/lib/ai";
import { logAi, requireAiAccess } from "@/lib/ai-access";
import { answerFromFacts, HISTORY_DAYS } from "@/lib/assistant-ai";
import { readDeliveries } from "@/lib/deliveries";
import { readBillsSince, readPaymentsSince } from "@/lib/shop-data";
import { rupees } from "@/lib/money";
import { closest, mentioned } from "@/lib/match";
import { readShopNow } from "@/lib/read-todo";
import { quantityText } from "@/lib/quantity";
import { bestSellers, collectedSince, creditFacts, LOW_STOCK_BELOW, salesBetween, salesInWords, standingPayments, stockFacts, udhaarTaken } from "@/lib/shop-facts";
import { formatDay, formatIst, istDay, istDayStart, istWeekday } from "@/lib/time";

export type ChatMessage = { role: "user" | "assistant"; content: string };
export type ChatResult = { ok: true; reply: string } | { ok: false; error: AiErrorCode | "signin" | "tooLong" | "shopData" };

export async function askShopAssistant(history: ChatMessage[], message: string): Promise<ChatResult> {
  const question = String(message ?? "").trim();
  if (question.length > 500) return { ok: false, error: "tooLong" };

  const access = await requireAiAccess();
  if (!access.ok) return access;
  const { db, user } = access;

  const now = new Date();
  const since = istDayStart(now, HISTORY_DAYS - 1);
  const [{ items, customers, costs, deliveries: open }, bills, payments, deliveries] = await Promise.all([
    readShopNow(db, user.id, now), readBillsSince(db, user.id, since), readPaymentsSince(db, user.id, since), readDeliveries(db, user.id, { size: 5 }),
  ]);
  // A failed read must never turn into "you have no sales".
  if (!items || !customers || !costs || !open || !bills || !payments || !deliveries) return { ok: false, error: "shopData" };

  // Totals are worked out here, not by the model. Phone numbers and account ids
  // stay on our side.
  const stock = stockFacts(items);
  const credit = creditFacts(customers);
  const collected = (from: Date) => rupees(collectedSince(payments, from).total);
  // A shop can have thousands of items. The ones in the question go first, then
  // as many others as fit, because the AI only takes a few thousand words.
  const named = items.map((i) => ({ ...i, name: i.item_name }));
  const asked = [...mentioned(question, named), ...closest(question, named, 30)];
  const listed = [...new Set([...asked.map((i) => i.id), ...items.map((i) => i.id)])].slice(0, 60);
  const sellers = (from: Date) => bestSellers(bills, from).map((l) => `${l.item_name}: ${quantityText(l.quantity, l.unit)} for ${rupees(l.amount)}`);
  const shown = new Set(listed);
  const facts = {
    now: formatIst(now),
    sales: {
      today: salesInWords(salesBetween(bills, istDayStart(now))),
      yesterday: salesInWords(salesBetween(bills, istDayStart(now, 1), istDayStart(now))),
      earlier_days: [2, 3, 4, 5, 6].map((ago) => {
        const day = istDayStart(now, ago);
        const { bills: n, total } = salesBetween(bills, day, istDayStart(now, ago - 1));
        return { day: `${istWeekday(day)}, ${formatDay(istDay(day))}`, bills: n, total: rupees(total) };
      }),
      last_7_days: salesInWords(salesBetween(bills, istDayStart(now, 6))),
      last_30_days: salesInWords(salesBetween(bills, istDayStart(now, HISTORY_DAYS - 1))),
    },
    stock: {
      products: stock.products,
      total_value: rupees(stock.value),
      low_stock_rule: `fewer than ${LOW_STOCK_BELOW} left, or below the limit the owner set for that item`,
      low_stock_count: stock.low.length,
      low_stock_items: stock.low.slice(0, 25).map((i) => ({ name: i.item_name, left: quantityText(i.stock_level, i.unit_type) })),
      items_listed_here: `${shown.size} of ${items.length}`,
      items: items.filter((i) => shown.has(i.id)).map((i) => {
        const cost = costs.get(i.id);
        return {
          name: i.item_name, left: quantityText(i.stock_level, i.unit_type), sells_at: `${rupees(i.price_per_unit)}${i.unit_type ? ` per ${i.unit_type}` : ""}`,
          ...(cost ? { last_cost: rupees(cost), earns_on_each: rupees(i.price_per_unit - cost) } : {}),
        };
      }),
    },
    udhaar: {
      total_outstanding: rupees(credit.outstanding),
      paid_back: { today: collected(istDayStart(now)), last_7_days: collected(istDayStart(now, 6)), last_30_days: collected(since) },
      taken_today: udhaarTaken(bills, istDayStart(now)).map((c) => ({ customer: c.customer, amount: rupees(c.amount) })),
      customers_who_owe: credit.debtors.length,
      customers: credit.debtors.slice(0, 30).map((c) => ({ name: c.customer_name, owes: rupees(c.total_debt), limit: rupees(c.credit_limit) })),
      recent_payments: standingPayments(payments).slice(0, 10).map((p) => ({ from: p.customer, paid: rupees(p.amount), by: p.method, when: formatIst(p.created_at) })),
    },
    suppliers: {
      still_due: open.flatMap((d) => d.lines.filter((l) => l.check.open > 0).map((l) => ({
        supplier: d.supplier || "not named", bill: d.billNo || "no number", received: formatIst(d.savedAt), item: l.name,
        due: quantityText(l.check.open, l.unit), on_bill: quantityText(l.check.expected, l.unit), counted: quantityText(l.counted, l.unit), damaged: quantityText(l.damaged, l.unit),
      }))).slice(0, 20),
      recent_deliveries: deliveries.map((d) => ({
        supplier: d.supplier || "not named", bill: d.billNo || "no number", received: formatIst(d.savedAt), ...(d.total === null ? {} : { bill_total: rupees(d.total) }), ...(d.cancelled ? { cancelled: true } : {}),
        items: d.lines.slice(0, 15).map((l) => `${quantityText(l.check.good, l.unit)} ${l.name}`),
      })),
    },
    best_sellers: { last_7_days: sellers(istDayStart(now, 6)), last_30_days: sellers(since) },
    recent_bills: bills.slice(0, 12).map((b) => ({
      bill: b.no, when: formatIst(b.created_at), total: rupees(b.total_amount), paid_by: b.payment, ...(b.customer ? { customer: b.customer } : {}), ...(b.cancelled ? { cancelled: true } : {}),
      items: b.items.map((l) => `${quantityText(l.quantity, l.unit)} ${l.item_name}`),
    })),
  };

  try {
    return { ok: true, reply: await answerFromFacts(facts, question, Array.isArray(history) ? history : [], logAi(access, "assistant")) };
  } catch (error) {
    return { ok: false, error: aiErrorCode(error) };
  }
}
