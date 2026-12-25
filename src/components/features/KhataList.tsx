"use client";

import * as React from "react";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useLocale } from "@/components/providers/LocaleProvider";
import { FormError } from "@/components/ui/field";
import { undoPayment, type PaymentError } from "@/lib/actions/payments";
import type { Khata, KhataEntry } from "@/lib/khata";
import { rupees } from "@/lib/money";
import { formatIst } from "@/lib/time";
import { cn } from "@/lib/utils";

export function KhataList({ khata, customerId }: { khata: Khata; customerId: string }) {
  const { t } = useLocale();
  return (
    <section aria-label={t("khata.history")} className="border-t border-border pt-4">
      <h2 className="text-lg font-semibold">{t("khata.history")}</h2>
      {khata.entries.length ? (
        <ul className="divide-y divide-border">
          {khata.entries.map((entry) => <Entry key={entry.id} entry={entry} customerId={customerId} />)}
        </ul>
      ) : <p className="pb-1 pt-3 text-sm text-muted-foreground">{t("khata.noHistory")}</p>}
      {khata.before !== 0 ? (
        <p className="flex justify-between gap-3 border-t border-border py-3 text-sm text-muted-foreground">
          <span>{t(khata.more ? "khata.older" : "khata.before")}</span><span className="tabular-nums">{rupees(khata.before)}</span>
        </p>
      ) : <div className="h-3" />}
    </section>
  );
}

function Entry({ entry, customerId }: { entry: KhataEntry; customerId: string }) {
  const router = useRouter();
  const { t } = useLocale();
  const [asking, setAsking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<PaymentError | null>(null);
  const bill = entry.billNo ? t("bill.number", { n: entry.billNo }) : t("bill.title");
  const label = entry.kind === "bill" ? bill
    : entry.kind === "cancelled" ? t("khata.cancelled", { bill })
      : t(entry.kind === "payment" ? "khata.paid" : "khata.undone", { method: t(`pos.${entry.method ?? "cash"}`) });

  async function undo() {
    setBusy(true);
    setError(null);
    const result = await undoPayment(entry.id, customerId).catch(() => ({ ok: false as const, error: "notSaved" as const }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setAsking(false);
    router.refresh();
  }

  return (
    <li className="py-3">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl", entry.amount < 0 ? "bg-leaf/25 text-save" : "bg-muted text-primary")}>{entry.amount < 0 ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}</span>
        <div className="min-w-0 flex-1">
          {entry.billId ? <Link href={`/bills/${entry.billId}`} prefetch={false} className="text-sm font-semibold underline decoration-border underline-offset-4">{label}</Link> : <p className="text-sm font-semibold">{label}</p>}
          <p className="text-xs text-muted-foreground">{formatIst(entry.at, t("lang"))}</p>
        </div>
        <p className={cn("shrink-0 text-base font-semibold tabular-nums", entry.amount < 0 && "text-save")}>{entry.amount > 0 ? "+" : ""}{rupees(entry.amount)}</p>
      </div>
      {entry.canUndo && !asking ? <button type="button" onClick={() => setAsking(true)} className="ml-14 min-h-11 text-sm font-semibold text-primary underline decoration-border underline-offset-4">{t("khata.undo")}</button> : null}
      {asking ? (
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span>{t("khata.undoAsk")}</span>
          <button type="button" disabled={busy} onClick={undo} className="min-h-12 rounded-xl bg-missing px-4 font-semibold text-white disabled:opacity-60">{busy ? t("common.saving") : t("khata.undoYes")}</button>
          <button type="button" disabled={busy} onClick={() => setAsking(false)} className="min-h-12 rounded-xl border border-primary bg-card px-4 font-semibold text-primary">{t("bill.cancelNo")}</button>
        </div>
      ) : null}
      <FormError>{error ? t(`pay.error.${error}`) : null}</FormError>
    </li>
  );
}
