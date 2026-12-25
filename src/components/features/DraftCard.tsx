"use client";

import * as React from "react";
import Link from "next/link";

import { useLocale } from "@/components/providers/LocaleProvider";
import { saveButton, secondaryButton, textButton } from "@/components/ui/button-styles";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { FormError, inputClass } from "@/components/ui/field";
import { changeDraft, confirmDraft, dropDraft, type Choice, type ConfirmResult, type OpenDraft } from "@/lib/actions/agent";
import type { SavedPlan } from "@/lib/actions/plan";
import type { DraftItem, DraftPerson, Option } from "@/lib/drafts";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { rupees } from "@/lib/money";
import { paise } from "@/lib/plan-words";
import { quantityText } from "@/lib/quantity";
import { cn } from "@/lib/utils";

export type DraftEnd = Extract<ConfirmResult, { ok: true }> | "dropped" | "over";
const PAY = { cash: "pos.cash", upi: "pos.upi", udhaar: "pos.udhaar" } as const;
const box = "grid w-full gap-3 rounded-2xl border border-border bg-background p-3 text-sm";
/** Not saved yet: always this border, and always the words that say so. */
const draftBox = "grid w-full gap-3 rounded-2xl border-2 border-dashed border-voice bg-background p-3 text-sm";
const chip = "min-h-12 rounded-xl border border-border bg-card px-4 text-sm font-semibold text-foreground disabled:opacity-60 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground";

/** A number that is sent when it is finished, not while it is typed. */
function Amount({ label, value, suffix, disabled, onDone }: { label: string; value: number | null; suffix: string; disabled: boolean; onDone: (n: number) => void }) {
  const [text, setText] = React.useState(value === null ? "" : String(value));
  const send = () => { const n = Number(text); if (/^\d+(\.\d+)?$/.test(text.trim()) && n > 0 && n !== value) onDone(n); };
  return (
    <span className="flex items-center gap-2">
      <input value={text} onChange={(e) => setText(e.target.value)} onBlur={send} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); send(); } }} disabled={disabled} inputMode="decimal" autoComplete="off" aria-label={label} className={cn(inputClass, "w-24")} />
      <span className="text-muted-foreground">{suffix}</span>
    </span>
  );
}

function Options({ options, disabled, onChoose }: { options: Option[]; disabled: boolean; onChoose: (id: string) => void }) {
  return <span className="flex flex-wrap gap-2">{options.map((o) => <button key={o.id} type="button" disabled={disabled} onClick={() => onChoose(o.id)} className={chip}>{o.name} ({rupees(o.detail)})</button>)}</span>;
}

const said = "rounded-lg bg-voice/15 px-2 py-1 text-check";

export function DraftCard({ open, end, onChange, onEnd }: { open: OpenDraft; end?: DraftEnd; onChange: (next: OpenDraft) => void; onEnd: (end: DraftEnd) => void }) {
  const { t } = useLocale();
  const { draft } = open;
  const [busy, work] = React.useTransition();
  const [note, setNote] = React.useState<TranslationKey | null>(null);
  const name = React.useId();

  if (end) {
    return (
      <p role="status" className={cn(box, "block", end !== "dropped" && end !== "over" && "border-save bg-save font-semibold text-white")}>
        {end === "dropped" ? t("draft.dropped") : end === "over" ? t("draft.over") : end.kind === "sale" ? <>{end.billNo ? t("draft.sold", { no: end.billNo, amount: rupees(end.total) }) : t("draft.soldNoNumber", { amount: rupees(end.total) })} <Link href={`/bills/${end.billId}`} className="font-semibold underline underline-offset-2">{t("draft.seeBill")}</Link></>
          : t("pay.saved", { amount: rupees(end.amount), balance: rupees(end.balance) })}
      </p>
    );
  }

  const change = (choice: Choice) => work(async () => {
    setNote(null);
    const result = await changeDraft(open.id, open.version, choice).catch(() => null);
    if (result?.ok) return onChange(result.open);
    if (result?.open) { onChange(result.open); return setNote("draft.changed"); }
    if (result?.error === "gone") return onEnd("over");
    setNote(result?.error === "signin" ? "error.signin" : "error.shopData");
  });
  const confirm = () => work(async () => {
    setNote(null);
    const result = await confirmDraft(open.id, open.version).catch(() => null);
    if (!result) return setNote("draft.noAnswer");
    if (result.ok) return onEnd(result);
    if (result.open) onChange(result.open);
    if (result.error === "gone" || result.error === "expired") return onEnd("over");
    setNote(({ changed: "draft.changed", notReady: "draft.unclear", notSaved: "error.notSaved", signin: "error.signin", shopData: "error.shopData" } as const)[result.error]);
  });

  const problem = (line: DraftItem) => (line.problem === "stock" ? t("draft.stock", { left: quantityText(line.left, line.unit) }) : line.problem === "unit" ? t("draft.unit", { unit: line.unit }) : line.problem === "quantity" ? t("draft.quantity") : line.problem === "which" ? t("draft.which", { name: line.said }) : t("draft.noItem", { name: line.said }));
  const person = (who: DraftPerson) => (
    <div className="grid gap-2">
      <span>{t("draft.customer")}: <strong className="font-semibold">{who.name}</strong>{who.id ? ` · ${t("pay.owes", { amount: rupees(who.balance) })}` : ""}</span>
      {who.problem ? <span className={said}>{who.problem === "which" ? t("draft.whichPerson", { name: who.said }) : who.problem === "notFound" ? t("draft.noPerson", { name: who.said }) : who.problem === "limit" ? t("draft.limit", { limit: rupees(who.limit) }) : t("pay.error.tooMuch")}</span> : null}
      {who.options.length ? <Options options={who.options} disabled={busy} onChoose={(id) => change({ customer: id })} /> : null}
    </div>
  );
  const money = draft.kind === "sale" ? draft.total : draft.amount ?? 0;
  return (
    <section aria-labelledby={name} aria-busy={busy} className={draftBox}>
      <h2 id={name} className="flex flex-wrap items-center justify-between gap-2 text-base font-semibold">{t(draft.kind === "sale" ? "draft.sale" : "draft.payment")} <span className="rounded-lg bg-voice/20 px-2 py-1 text-xs font-medium text-check">{t("draft.notSaved")}</span></h2>
      {draft.kind === "sale" ? (
        <ul className="grid gap-3">
          {draft.items.map((line, i) => (
            <li key={`${line.id ?? line.said}-${i}-${line.quantity}-${open.version}`} className="grid gap-2 border-b border-border pb-3">
              <span className="flex items-center gap-3"><GoodsPicture name={line.name} /><span className="min-w-0 flex-1 break-words font-semibold">{line.name}</span><span className="shrink-0 text-base font-semibold tabular-nums">{line.quantity === null ? "" : rupees(line.amount)}</span></span>
              {line.problem ? <span className={said}>{problem(line)}</span> : null}
              {line.options.length ? <Options options={line.options} disabled={busy} onChoose={(id) => change({ item: { place: i, id } })} /> : null}
              <span className="flex flex-wrap items-center justify-between gap-2">
                {line.id ? <Amount label={t("draft.howMuch", { name: line.name })} value={line.quantity} suffix={`${line.unit} × ${rupees(line.price)}`} disabled={busy} onDone={(quantity) => change({ item: { place: i, quantity } })} /> : <span />}
                <button type="button" disabled={busy} aria-label={t("draft.removeName", { name: line.name })} onClick={() => change({ item: { place: i, remove: true } })} className={textButton}>{t("draft.remove")}</button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <>
          {person(draft.customer)}
          <Amount key={draft.amount} label={t("pay.amount")} value={draft.amount} suffix="₹" disabled={busy} onDone={(amount) => change({ amount })} />
        </>
      )}
      <div role="group" aria-label={t("pos.payment")} className="flex flex-wrap gap-2">
        {(draft.kind === "sale" ? ["cash", "upi", "udhaar"] as const : ["cash", "upi"] as const).map((pay) => <button key={pay} type="button" aria-pressed={draft.pay === pay} disabled={busy} onClick={() => change({ pay })} className={chip}>{t(PAY[pay])}</button>)}
      </div>
      {draft.kind === "sale" && draft.customer && (draft.pay === "udhaar" || draft.pay === null) ? person(draft.customer) : null}
      {draft.kind === "sale" && !draft.pay && draft.items.length ? <span className={said}>{t("draft.howPaid")}</span> : null}
      {draft.kind === "sale" && draft.pay === "udhaar" && !draft.customer ? <span className={said}>{t("draft.sayCustomer")}</span> : null}
      {draft.after !== null && !draft.customer?.problem ? <span>{t("draft.after", { amount: rupees(draft.after) })}</span> : null}
      <FormError>{note ? t(note) : null}</FormError>
      <button type="button" onClick={confirm} disabled={busy || !draft.ready} className={saveButton}>{busy ? t("common.saving") : t(draft.kind === "sale" ? "draft.confirmSale" : "draft.confirmPayment", { amount: rupees(money) })}</button>
      <button type="button" disabled={busy} onClick={() => work(async () => { const done = await dropDraft(open.id).catch(() => null); if (done?.ok) onEnd("dropped"); else setNote("error.notSaved"); })} className={secondaryButton}>{t("draft.drop")}</button>
    </section>
  );
}

/** The first lines of a buying plan. It is changed and approved on its own screen. */
export function PlanCard({ saved }: { saved: SavedPlan }) {
  const { t } = useLocale();
  const { lines, spent } = saved.plan;
  return (
    <section aria-label={t("plan.title")} className={box}>
      {lines.length ? (
        <ul className="grid gap-1">
          {lines.slice(0, 6).map((l) => <li key={l.id} className="flex justify-between gap-3"><span className="min-w-0 break-words">{l.name}, {quantityText(l.quantity, l.unit)}</span><span className="shrink-0 tabular-nums">{paise(l.paise)}</span></li>)}
          {lines.length > 6 ? <li className="text-muted-foreground">{t("draft.more", { n: lines.length - 6 })}</li> : null}
          <li className="mt-1 flex justify-between gap-3 border-t border-border pt-2 font-semibold"><span>{t("plan.spend")}</span><span className="tabular-nums">{paise(spent)}</span></li>
        </ul>
      ) : null}
      <Link href="/plan" className={secondaryButton}>{t("draft.openPlan")}</Link>
    </section>
  );
}
