import type { SavedSale } from "@/lib/actions/pos";
import type { Translate } from "@/lib/i18n/dictionary";
import { rupees } from "@/lib/money";
import { formatIst } from "@/lib/time";

/** The bill as a WhatsApp message, always built from the saved sale. */
export function receiptText(sale: SavedSale, t: Translate): string {
  const lines = sale.lines.map((l) => `${l.name}: ${l.quantity} x ${rupees(l.price)} = ${rupees(l.amount)}`);
  const payment = sale.payment === "paid"
    ? [t("sale.paidCash")]
    : [t("sale.onUdhaar", { name: sale.customer?.name ?? "" }), ...(sale.customer ? [t("sale.balance", { amount: rupees(sale.customer.balance) })] : [])];
  return [`${t("sale.billTitle")} · ${formatIst(sale.savedAt)}`, "", ...lines, "", `${t("pos.total")}: ${rupees(sale.total)}`, ...payment].join("\n");
}
