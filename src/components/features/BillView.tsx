"use client";

import * as React from "react";
import { CircleCheck } from "lucide-react";
import { useRouter } from "next/navigation";

import { ReceiptActions } from "@/components/features/ReceiptActions";
import { useLocale } from "@/components/providers/LocaleProvider";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { secondaryButton } from "@/components/ui/button-styles";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";
import { cancelBill, type CancelResult } from "@/lib/actions/pos";
import type { SavedBill } from "@/lib/bills";
import { cn } from "@/lib/utils";
import { rupees } from "@/lib/money";
import { billName, lineText, paymentText } from "@/lib/receipt";
import type { Shop } from "@/lib/shop";
import { formatIst } from "@/lib/time";

export function BillView({ bill, shop }: { bill: SavedBill; shop: Shop | null }) {
  const { t } = useLocale();
  return (
    <>
      <article className="overflow-hidden rounded-3xl bg-card px-5 pb-5">
        <header className={cn("-mx-5 px-5 pb-3 pt-4", bill.cancelled ? "bg-muted" : "bg-save text-white")}>
          {shop?.name ? <p className="text-sm">{shop.name}</p> : null}
          <h1 className="flex items-center gap-2 text-xl font-semibold">{bill.cancelled ? null : <CircleCheck className="h-6 w-6 shrink-0" aria-hidden="true" />}{billName(bill, t)}</h1>
          <p className="text-sm">{formatIst(bill.savedAt, t("lang"))}</p>
        </header>
        {bill.cancelled ? <p className="mt-3 rounded-xl bg-missing/10 px-3 py-2 text-sm font-semibold text-missing">{t("bill.cancelled")}</p> : null}
        <ul className="divide-y divide-border">
          {bill.lines.map((line, i) => (
            <li key={i} className="flex items-center gap-3 py-2.5 text-sm">
              <GoodsPicture name={line.name} />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{line.name}</span>
                <span className="text-muted-foreground">{lineText(line).replace(" x ", " × ")}</span>
              </span>
              <span className="shrink-0 text-base font-semibold tabular-nums">{rupees(line.amount)}</span>
            </li>
          ))}
        </ul>
        <p className="flex items-baseline justify-between border-t border-border pt-3">
          <span className="text-base font-semibold">{t("pos.total")}</span><span className="text-3xl font-semibold tabular-nums">{rupees(bill.total)}</span>
        </p>
        {bill.customer && bill.payment !== "udhaar" ? <p className="mt-1 text-sm font-semibold">{bill.customer.name}</p> : null}
        {paymentText(bill, t).map((text) => <p key={text} className="mt-1 text-sm">{text}</p>)}
      </article>

      <ReceiptActions bill={bill} shop={shop} />
      {bill.cancelled ? null : <CancelBill bill={bill} />}
    </>
  );
}

function CancelBill({ bill }: { bill: SavedBill }) {
  const router = useRouter();
  const { t } = useLocale();
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<Extract<CancelResult, { ok: false }>["error"] | null>(null);

  async function cancel() {
    setBusy(true);
    setError(null);
    const result = await cancelBill(bill.id).catch((): CancelResult => ({ ok: false, error: "notSaved" }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setOpen(false);
    router.refresh();
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="min-h-12 text-sm font-semibold text-missing underline underline-offset-2">{t("bill.cancel")}</button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("bill.cancelTitle", { bill: billName(bill, t) })}</DialogTitle>
            <DialogDescription>
              {bill.payment === "udhaar" ? t("bill.cancelUdhaar", { amount: rupees(bill.total), name: bill.customer?.name ?? "" }) : t("bill.cancelPaid", { amount: rupees(bill.total) })}
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4 grid gap-2">
            <FormError>{error ? t(error === "paidBack" ? "bill.cancelPaidBack" : `error.${error}`) : null}</FormError>
            <button type="button" disabled={busy} onClick={cancel} className="min-h-12 rounded-xl bg-missing px-4 text-sm font-semibold text-white disabled:opacity-60">{busy ? t("common.saving") : t("bill.cancelYes")}</button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className={secondaryButton}>{t("bill.cancelNo")}</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
