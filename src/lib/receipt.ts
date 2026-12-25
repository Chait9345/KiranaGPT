import type { SavedBill } from "@/lib/bills";
import type { Translate } from "@/lib/i18n/dictionary";
import { rupees } from "@/lib/money";
import { quantityText } from "@/lib/quantity";
import type { Shop } from "@/lib/shop";
import { formatIst } from "@/lib/time";

export const billName = (bill: Pick<SavedBill, "no">, t: Translate) => (bill.no ? t("bill.number", { n: bill.no }) : t("bill.title"));

/** "Paid in cash", or whose udhaar it went to and what they owe now. */
export function paymentText(bill: SavedBill, t: Translate): string[] {
  if (bill.payment !== "udhaar") return [t(bill.payment === "upi" ? "sale.paidUpi" : "sale.paidCash")];
  const balance = bill.customer?.balance;
  return [
    t("sale.onUdhaar", { name: bill.customer?.name ?? "" }),
    ...(balance == null ? [] : [t("sale.balance", { amount: rupees(balance) })]),
  ];
}

export const lineText = (l: SavedBill["lines"][number]) => `${quantityText(l.quantity, l.unit)} x ${rupees(l.price)}`;

/** The bill as a WhatsApp message, always built from the saved bill. */
export function receiptText(bill: SavedBill, shop: Shop | null, t: Translate): string {
  return [
    ...(shop?.name ? [`*${shop.name}*`] : []),
    `${billName(bill, t)} · ${formatIst(bill.savedAt, t("lang"))}`,
    ...(bill.cancelled ? [t("bill.cancelled")] : []),
    "",
    ...bill.lines.map((l) => `${l.name}: ${lineText(l)} = ${rupees(l.amount)}`),
    "",
    `*${t("pos.total")}: ${rupees(bill.total)}*`,
    ...paymentText(bill, t),
  ].join("\n");
}
