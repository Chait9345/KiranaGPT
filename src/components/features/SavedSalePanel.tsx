"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";

import { ReceiptActions } from "@/components/features/ReceiptActions";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { SavedBill } from "@/lib/bills";
import { rupees } from "@/lib/money";
import { billName, paymentText } from "@/lib/receipt";
import type { Shop } from "@/lib/shop";

const link = "font-semibold underline underline-offset-2";

export function SavedSalePanel({ bill, shop, earlier, onNewSale }: {
  bill: SavedBill;
  shop: Shop | null;
  /** This bill was saved by a sale that seemed to fail. */
  earlier: boolean;
  onNewSale: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="mt-3 rounded-2xl border border-emerald-600/30 bg-emerald-50 p-4 text-emerald-950">
      <div role="status">
        {earlier ? <p className="mb-2 text-sm">{t("sale.earlier")}</p> : null}
        <p className="flex items-center gap-2 font-semibold">
          <CircleCheck className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          {t("sale.saved")} · {billName(bill, t)} · {rupees(bill.total)}
        </p>
        <p className="mt-1 text-sm">{paymentText(bill, t).join(" · ")}</p>
      </div>
      <div className="mt-3 grid gap-2">
        <ReceiptActions bill={bill} shop={shop} />
        <button type="button" onClick={onNewSale} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground">
          {t("sale.newSale")}
        </button>
      </div>
      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        <Link href={`/bills/${bill.id}`} prefetch={false} className={link}>{t("bill.open")}</Link>
        {shop ? null : <Link href="/settings" className={link}>{t("bill.addShopName")}</Link>}
      </p>
    </div>
  );
}
