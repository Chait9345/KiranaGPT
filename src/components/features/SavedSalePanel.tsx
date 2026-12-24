"use client";

import { CheckCircle2, Send } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import type { SavedSale } from "@/lib/actions/pos";
import { rupees } from "@/lib/money";
import { whatsappLink } from "@/lib/phone";
import { receiptText } from "@/lib/receipt";

export function SavedSalePanel({ sale, onNewSale }: { sale: SavedSale; onNewSale: () => void }) {
  const { t } = useLocale();
  return (
    <div className="mt-3 rounded-2xl border border-emerald-600/30 bg-emerald-50 p-4 text-emerald-950">
      <div role="status">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <CheckCircle2 className="h-5 w-5 text-emerald-700" aria-hidden="true" />
          {t("sale.saved")} · {rupees(sale.total)}
        </div>
        <div className="mt-1 text-sm">
          {sale.payment === "paid" ? t("sale.paidCash") : t("sale.onUdhaar", { name: sale.customer?.name ?? "" })}
          {sale.customer ? <> · {t("sale.balance", { amount: rupees(sale.customer.balance) })}</> : null}
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <a
          href={whatsappLink(receiptText(sale, t), sale.customer?.phone)}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
          {t("sale.whatsapp")}
        </a>
        <button type="button" onClick={onNewSale} className="inline-flex h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground">
          {t("sale.newSale")}
        </button>
      </div>
    </div>
  );
}
