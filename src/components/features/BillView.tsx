"use client";

import * as React from "react";
import { useRouter } from "next/navigation";

import { ReceiptActions } from "@/components/features/ReceiptActions";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";
import { cancelBill, type CancelResult } from "@/lib/actions/pos";
import type { SavedBill } from "@/lib/bills";
import { rupees } from "@/lib/money";
import { billName, lineText, paymentText } from "@/lib/receipt";
import type { Shop } from "@/lib/shop";
import { formatIst } from "@/lib/time";

export function BillView({ bill, shop }: { bill: SavedBill; shop: Shop | null }) {
  const { t } = useLocale();
  return (
    <>
      <article className="rounded-2xl border border-border bg-card p-5">
        {shop?.name ? <p className="text-center text-lg font-semibold">{shop.name}</p> : null}
        <header className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
          <h1 className="font-semibold">{billName(bill, t)}</h1>
          <p className="text-sm text-muted-foreground">{formatIst(bill.savedAt, t("lang"))}</p>
        </header>
        {bill.cancelled ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{t("bill.cancelled")}</p> : null}
        <ul className="divide-y divide-border">
          {bill.lines.map((line, i) => (
            <li key={i} className="flex items-start justify-between gap-3 py-3 text-sm">
              <span className="min-w-0">
                <span className="block font-medium">{line.name}</span>
                <span className="text-muted-foreground">{lineText(line).replace(" x ", " × ")}</span>
              </span>
              <span className="shrink-0 font-medium tabular-nums">{rupees(line.amount)}</span>
            </li>
          ))}
        </ul>
        <p className="flex items-baseline justify-between border-t border-border pt-3 text-xl font-semibold">
          <span>{t("pos.total")}</span><span className="tabular-nums">{rupees(bill.total)}</span>
        </p>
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
      <button type="button" onClick={() => setOpen(true)} className="min-h-12 text-sm font-semibold text-red-700 underline underline-offset-2">{t("bill.cancel")}</button>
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
            <button type="button" disabled={busy} onClick={cancel} className="min-h-12 rounded-xl bg-red-700 px-4 text-sm font-semibold text-white disabled:opacity-60">{busy ? t("common.saving") : t("bill.cancelYes")}</button>
            <button type="button" disabled={busy} onClick={() => setOpen(false)} className="min-h-12 rounded-xl border border-border bg-muted px-4 text-sm font-semibold">{t("bill.cancelNo")}</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
