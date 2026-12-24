"use client";

import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { bigInput, primaryButton, secondaryButton, textButton } from "@/components/ui/button-styles";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { saveBatch, saveStockCost, writeOff, type MoneyState } from "@/lib/actions/money";
import { keepSeasonal } from "@/lib/actions/plan";
import type { Dated } from "@/lib/shop-money";
import { quantityText } from "@/lib/quantity";

const start: MoneyState = { ok: false };

/** Expired goods leave the stock only after this question. */
export function ThrowAway({ row }: { row: Pick<Dated, "id" | "itemId" | "name" | "unit" | "remaining"> }) {
  const { t } = useLocale();
  const [asking, setAsking] = React.useState(false);
  const [request, setRequest] = React.useState("");
  const [failed, setFailed] = React.useState(false);
  const [busy, startSaving] = React.useTransition();
  return (
    <>
      <button type="button" onClick={() => { setRequest(crypto.randomUUID()); setFailed(false); setAsking(true); }} className={textButton}>{t("money.throw")}</button>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("money.throw")}</DialogTitle>
            <DialogDescription>{t("money.throwAsk", { n: quantityText(row.remaining, row.unit), name: row.name, why: t("money.why.expired") })}</DialogDescription>
          </DialogHeader>
          <div className="mt-4 grid gap-2">
            <FormError>{failed ? t("money.failed") : null}</FormError>
            <button type="button" disabled={busy} className={primaryButton} onClick={() => startSaving(async () => {
              const result = await writeOff({ itemId: row.itemId, batchId: row.id, quantity: row.remaining, reason: "expired", requestId: request }).catch(() => null);
              if (result?.ok) setAsking(false); else setFailed(true);
            })}>{busy ? t("common.saving") : t("money.throwYes")}</button>
            <button type="button" onClick={() => setAsking(false)} className={secondaryButton}>{t("common.close")}</button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function KeepSeasonal({ id, name }: { id: string; name: string }) {
  const { t } = useLocale();
  const [busy, startSaving] = React.useTransition();
  return <button type="button" disabled={busy} aria-label={`${t("money.keep")}: ${name}`} onClick={() => startSaving(async () => { await keepSeasonal(id); })} className={textButton}>{t("money.keep")}</button>;
}

export function StockCostForm({ id, n, unit }: { id: string; n: number; unit: string }) {
  const { t } = useLocale();
  const [state, action, pending] = React.useActionState(saveStockCost, start);
  return (
    <form action={action} noValidate className="grid gap-2">
      <input type="hidden" name="item" value={id} />
      <Field id={`cost-${id}`} name="cost" label={`${t("money.setCost")} (₹)`} inputMode="decimal" autoComplete="off" className={bigInput} />
      <p className="text-xs text-muted-foreground">{t("money.setCostHint", { n, unit })}</p>
      <FormError>{!pending && state.error ? t("money.failed") : null}</FormError>
      <button type="submit" disabled={pending} className={primaryButton}>{t("common.saveChanges")}</button>
    </form>
  );
}

export function BatchForm({ items }: { items: Array<{ id: string; name: string }> }) {
  const { t } = useLocale();
  const [state, action, pending] = React.useActionState(saveBatch, start);
  return (
    <details>
      <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-primary">{t("money.addDate")}</summary>
      <form action={action} noValidate className="grid grid-cols-2 items-end gap-3">
        <p className="col-span-2 text-xs text-muted-foreground">{t("money.dateHint")}</p>
        <Field id="batch-item" label={t("item.name")} className="col-span-2">
          <select id="batch-item" name="item" className={`${inputClass} ${bigInput}`}>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
        </Field>
        <Field id="batch-quantity" name="quantity" label={t("money.howMany")} inputMode="decimal" autoComplete="off" className={bigInput} />
        <Field id="batch-expiry" name="expiry" type="date" label={t("money.date")} className={bigInput} />
        <fieldset className="col-span-2 flex flex-wrap gap-x-5">
          {(["expiry", "best_before"] as const).map((kind) => <label key={kind} className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" name="kind" value={kind} defaultChecked={kind === "expiry"} className="h-5 w-5 accent-primary" />{t(`money.kind.${kind}`)}</label>)}
        </fieldset>
        <div className="col-span-2 grid gap-2">
          <FormError>{!pending && state.error ? t("money.failed") : null}</FormError>
          <p role="status" className="text-sm font-medium text-emerald-700 empty:hidden">{!pending && state.ok ? t("money.costSaved") : null}</p>
          <button type="submit" disabled={pending} className={primaryButton}>{t("common.saveChanges")}</button>
        </div>
      </form>
    </details>
  );
}
