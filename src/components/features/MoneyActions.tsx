"use client";

import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { bigInput, dangerButton, saveButton, secondaryButton, textButton } from "@/components/ui/button-styles";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { saveBatch, saveCashCount, saveMonthlyCosts, saveStockCost, writeOff, type MoneyState } from "@/lib/actions/money";
import { keepSeasonal } from "@/lib/actions/plan";
import { rupees, sumRupees } from "@/lib/money";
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
            <button type="button" disabled={busy} className={dangerButton} onClick={() => startSaving(async () => {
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
      <button type="submit" disabled={pending} className={saveButton}>{t("common.saveChanges")}</button>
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
          <p role="status" className="text-sm font-medium text-save empty:hidden">{!pending && state.ok ? t("money.costSaved") : null}</p>
          <button type="submit" disabled={pending} className={saveButton}>{t("common.saveChanges")}</button>
        </div>
      </form>
    </details>
  );
}

export function MonthlyCostsForm({ value }: { value: number | null }) {
  const { t } = useLocale();
  const [state, action, pending] = React.useActionState(saveMonthlyCosts, start);
  return (
    <form action={action} noValidate onReset={(e) => e.preventDefault()} className="grid gap-2">
      <Field id="monthly" name="monthly" label={t("money.monthly")} inputMode="decimal" autoComplete="off" defaultValue={value ?? ""} />
      <FormError>{!pending && state.error ? t("money.failed") : null}</FormError>
      <p role="status" className="text-sm font-medium text-save empty:hidden">{!pending && state.ok ? t("cash.saved") : null}</p>
      <button type="submit" disabled={pending} className={secondaryButton}>{pending ? t("common.saving") : t("common.saveChanges")}</button>
    </form>
  );
}

/** At the end of the day: what should be in the drawer, and what is. */
export function CashCount({ cashIn, saved }: { cashIn: number; saved: { opening: number; out: number; counted: number | null } }) {
  const { t } = useLocale();
  const [state, action, pending] = React.useActionState(saveCashCount, start);
  const [boxes, setBoxes] = React.useState({ opening: String(saved.opening || ""), out: String(saved.out || ""), counted: saved.counted === null ? "" : String(saved.counted) });
  const n = (text: string) => (/^\d{1,8}(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : 0);
  const expected = sumRupees([n(boxes.opening), cashIn, -n(boxes.out)]);
  const off = sumRupees([n(boxes.counted), -expected]);
  const box = (id: keyof typeof boxes, label: string) => <Field id={`cash-${id}`} name={id} label={`${label} (₹)`} inputMode="decimal" autoComplete="off" value={boxes[id]} onChange={(e) => setBoxes((all) => ({ ...all, [id]: e.target.value }))} />;
  return (
    <form action={action} noValidate onReset={(e) => e.preventDefault()} className="grid gap-3">
      <div className="grid grid-cols-2 items-end gap-3">{box("opening", t("cash.opening"))}{box("out", t("cash.out"))}</div>
      <p className="text-sm text-muted-foreground">{t("cash.in", { amount: rupees(cashIn) })}</p>
      <p className="text-lg font-semibold">{t("cash.expected", { amount: rupees(expected) })}</p>
      {box("counted", t("cash.counted"))}
      <p role="status" className="text-base font-semibold empty:hidden">{!boxes.counted.trim() ? null : off === 0 ? <span className="text-save">{t("cash.matches")}</span> : <span className="text-missing">{t(off < 0 ? "cash.less" : "cash.more", { amount: rupees(Math.abs(off)) })}</span>}</p>
      <FormError>{!pending && state.error ? t("money.failed") : null}</FormError>
      <button type="submit" disabled={pending} className={secondaryButton}>{pending ? t("common.saving") : !pending && state.ok ? t("cash.saved") : t("common.saveChanges")}</button>
    </form>
  );
}
