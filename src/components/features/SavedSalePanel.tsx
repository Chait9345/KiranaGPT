"use client";

import { CircleCheck } from "lucide-react";
import Link from "next/link";

import { ReceiptActions } from "@/components/features/ReceiptActions";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { saveButton } from "@/components/ui/button-styles";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { SavedBill } from "@/lib/bills";
import { rupees } from "@/lib/money";
import { billName, paymentText } from "@/lib/receipt";
import type { Shop } from "@/lib/shop";

const link = "inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4";

export function SavedSalePanel({ bill, shop, earlier, change = 0, onNewSale }: {
  bill: SavedBill;
  shop: Shop | null;
  /** This bill was saved by a sale that seemed to fail. */
  earlier: boolean;
  /** Cash to hand back. */
  change?: number;
  onNewSale: () => void;
}) {
  const { t } = useLocale();
  return (
    <div className="mt-1 overflow-hidden rounded-2xl border border-save bg-card text-foreground">
      <div role="status" className="bg-save p-4 text-white">
        {earlier ? <p className="mb-2 text-sm">{t("sale.earlier")}</p> : null}
        <p className="flex items-center gap-2 text-lg font-semibold">
          <CircleCheck className="h-6 w-6 shrink-0" aria-hidden="true" />
          {t("sale.saved")} · {billName(bill, t)} · {rupees(bill.total)}
        </p>
        <p className="mt-1 text-sm">{paymentText(bill, t).join(" · ")}</p>
        {change > 0 ? <p className="mt-1 text-2xl font-semibold">{t("pos.change", { amount: rupees(change) })}</p> : null}
        <div aria-hidden="true" className="-mb-1 mt-3 flex gap-2">
          {bill.lines.slice(0, 5).map((line, i) => <GoodsPicture key={i} name={line.name} className="h-14 w-14 bg-transparent" />)}
        </div>
      </div>
      <div className="grid gap-2 p-4 pb-2">
        <ReceiptActions bill={bill} shop={shop} />
        <button type="button" onClick={onNewSale} className={saveButton}>
          {t("sale.newSale")}
        </button>
      </div>
      <p className="flex flex-wrap items-center gap-x-4 px-4 pb-2 text-sm">
        <Link href={`/bills/${bill.id}`} prefetch={false} className={link}>{t("bill.open")}</Link>
        {bill.payment === "upi" && !shop?.upiId ? <Link href="/settings" className={link}>{t("upi.none")}</Link> : null}
        {shop ? null : <Link href="/settings" className={link}>{t("bill.addShopName")}</Link>}
      </p>
    </div>
  );
}
