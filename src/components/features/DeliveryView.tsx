"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormError } from "@/components/ui/field";
import { cancelDelivery, fixLine, undoFix, type FixResult } from "@/lib/actions/receive";
import type { Delivery, FixKind, SavedFix, SavedLine } from "@/lib/deliveries";
import type { Translate } from "@/lib/i18n/dictionary";
import { rupees } from "@/lib/money";
import { whatsappLink } from "@/lib/phone";
import { quantityText } from "@/lib/quantity";
import type { Shop } from "@/lib/shop";
import { formatDay, formatIst } from "@/lib/time";

const button = "inline-flex min-h-12 items-center justify-center rounded-xl px-4 text-center text-sm font-semibold disabled:opacity-60";
const primary = `${button} bg-primary text-primary-foreground`;
const secondary = `${button} border border-border bg-card text-foreground`;
const danger = `${button} bg-red-700 text-white`;
const input = "h-12 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base font-normal tabular-nums";

type Asking = { line: SavedLine; kind: FixKind } | { line: SavedLine; undo: SavedFix } | "cancel" | "message" | null;
type Failure = Extract<FixResult, { ok: false }>["error"];

/** The words for the supplier. Only what is still due, and never sent from here. */
function supplierMessage(delivery: Delivery, open: SavedLine[], shop: Shop | null, t: Translate): string {
  return [
    t(delivery.supplier ? "delivery.messageStart" : "delivery.messagePlain", {
      supplier: delivery.supplier, bill: t("delivery.bill", { no: delivery.billNo }).trim(), date: formatDay(delivery.billDate ?? delivery.savedAt, t("lang")),
    }),
    ...open.map((line) => {
      const n = (value: number) => quantityText(value, line.unit);
      const text = t("delivery.messageLine", { name: line.name, open: n(line.check.open), expected: n(line.check.expected), counted: n(line.counted) });
      return line.damaged > 0 ? `${text}, ${t("delivery.messageDamaged", { n: n(line.damaged) })}` : text;
    }),
    t("delivery.messageEnd"),
    shop?.name ?? "",
  ].filter(Boolean).join("\n");
}

export function DeliveryView({ delivery, shop, saved, prices, lastCosts }: {
  delivery: Delivery;
  shop: Shop | null;
  /** Just saved, or found again after an answer was lost. */
  saved: "now" | "earlier" | null;
  prices: Record<string, number>;
  lastCosts: Record<string, number>;
}) {
  const { t } = useLocale();
  const [asking, setAsking] = React.useState<Asking>(null);
  const close = () => setAsking(null);
  const [news] = React.useState(saved);
  // Said once. A refresh, or coming back later, shows only the delivery.
  React.useEffect(() => { if (saved) window.history.replaceState(null, "", window.location.pathname); }, [saved]);
  const open = delivery.cancelled ? [] : delivery.lines.filter((line) => line.check.open > 0);
  const worth = open.reduce((sum, line) => sum + line.check.open * (line.check.billCost ?? 0), 0);

  return (
    <>
      {news && !delivery.cancelled ? (
        <p role="status" className={`rounded-xl border p-4 text-sm font-semibold ${news === "now" ? "border-emerald-300 bg-emerald-50 text-emerald-950" : "border-amber-300 bg-amber-50 text-amber-950"}`}>
          {t(news === "now" ? "delivery.saved" : "delivery.savedEarlier")}
        </p>
      ) : null}

      <header className="rounded-2xl border border-border bg-card p-5">
        <h1 className="text-lg font-semibold">{delivery.supplier || t("delivery.noSupplier")}</h1>
        <p className="text-sm text-muted-foreground">
          {[delivery.billNo && t("delivery.bill", { no: delivery.billNo }), delivery.billDate && formatDay(delivery.billDate, t("lang")), delivery.total !== null && rupees(delivery.total)].filter(Boolean).join(" · ")}
        </p>
        <p className="text-sm text-muted-foreground">{t("delivery.savedOn", { when: formatIst(delivery.savedAt, t("lang")) })}</p>
        {delivery.cancelled ? <p className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">{t("delivery.cancelled")}</p> : null}
      </header>

      {open.length ? (
        <section aria-label={t("delivery.waiting")} className="grid gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950">
          <div>
            <h2 className="font-semibold">{t("delivery.waiting")}</h2>
            {worth > 0 ? <p className="text-sm">{t("delivery.worth", { amount: rupees(worth) })}</p> : null}
          </div>
          <ul className="grid gap-3">
            {open.map((line) => (
              <li key={line.id} className="grid gap-2 rounded-xl bg-card p-3 text-foreground">
                <p className="text-sm font-semibold">{t("delivery.owedOf", { n: quantityText(line.check.open, line.unit), name: line.name })}</p>
                <div className="grid grid-cols-3 gap-2">
                  {(["replaced", "credit", "closed"] as const).map((kind) => (
                    <button key={kind} type="button" disabled={kind === "replaced" && !line.itemId} onClick={() => setAsking({ line, kind })} aria-label={`${t(`delivery.${kind}`)}, ${line.name}`} className={`${secondary} px-2`}>{t(`delivery.${kind}`)}</button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setAsking("message")} className={primary}>{t("delivery.message")}</button>
        </section>
      ) : null}

      <ul aria-label={t("receive.items")} className="divide-y divide-border rounded-2xl border border-border bg-card">
        {delivery.lines.map((line) => (
          <LineRow key={line.id} line={line} cancelled={delivery.cancelled} price={prices[line.itemId ?? ""]} lastCost={lastCosts[line.itemId ?? ""]} onUndo={(undo) => setAsking({ line, undo })} />
        ))}
      </ul>
      {delivery.cancelled ? null : <button type="button" onClick={() => setAsking("cancel")} className="min-h-12 text-sm font-semibold text-red-700 underline underline-offset-2">{t("delivery.cancel")}</button>}

      {asking === "message" ? <MessageDialog text={supplierMessage(delivery, open, shop, t)} onClose={close} />
        : asking === "cancel" ? <ConfirmDialog title={t("delivery.cancelTitle")} hint={t("delivery.cancelHint")} yes={t("delivery.cancelYes")} run={() => cancelDelivery(delivery.id)} onClose={close} />
          : asking && "undo" in asking ? (
            <ConfirmDialog
              title={t("delivery.undoTitle")} yes={t("delivery.undoYes")} run={() => undoFix(asking.undo.id, delivery.id)} onClose={close}
              hint={t(asking.undo.kind === "replaced" ? "delivery.undoReplaced" : "delivery.undoOther", { n: quantityText(asking.undo.quantity, asking.line.unit) })}
            />
          ) : asking ? <FixDialog key={asking.kind} deliveryId={delivery.id} line={asking.line} kind={asking.kind} onClose={close} /> : null}
    </>
  );
}

function LineRow({ line, cancelled, price, lastCost, onUndo }: { line: SavedLine; cancelled: boolean; price?: number; lastCost?: number; onUndo: (fix: SavedFix) => void }) {
  const { t } = useLocale();
  const { check } = line;
  const n = (value: number) => quantityText(value, line.unit);
  const did = (fix: SavedFix) => fix.kind === "replaced" ? t("delivery.didReplace", { n: n(fix.quantity) })
    : fix.kind === "credit" ? t("delivery.didCredit", { n: n(fix.quantity), amount: rupees(fix.amount) }) : t("delivery.didClose", { n: n(fix.quantity) });
  return (
    <li className="grid gap-1 p-4 text-sm">
      {line.text ? <p className="break-words font-mono text-xs text-muted-foreground">{line.text}</p> : null}
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-words font-semibold">{line.name}</p>
        <p className="shrink-0 font-semibold tabular-nums">{check.good > 0 ? `+${n(check.good)}` : n(0)}</p>
      </div>
      <p className="text-muted-foreground">
        {t("delivery.lineBill", { expected: `${n(check.expected)}${line.free > 0 ? ` (${t("receive.paidFree", { paid: line.paid, free: line.free })})` : ""}`, counted: n(line.counted) })}
        {line.damaged > 0 ? `, ${t("delivery.messageDamaged", { n: n(line.damaged) })}` : ""}
      </p>
      {check.unitCost !== null && check.unitCost > 0 ? (
        <p>
          {t("delivery.unitCost", { cost: rupees(check.unitCost) })}
          {lastCost && lastCost !== check.unitCost ? <span className="text-muted-foreground"> · {t("delivery.lastCost", { cost: rupees(lastCost) })}</span> : null}
          {price !== undefined && price > 0 && check.unitCost > price && !cancelled ? (
            <span className="block font-semibold text-red-700">
              {t("receive.costHigh", { price: rupees(price) })} <Link href={`/inventory?edit=${line.itemId}`} className="underline underline-offset-2">{t("delivery.changePrice")}</Link>
            </span>
          ) : null}
        </p>
      ) : null}
      {line.fixes.map((fix) => (
        <p key={fix.id} className="flex min-h-11 items-center justify-between gap-3 border-t border-border/70 pt-1 text-muted-foreground">
          <span>{formatIst(fix.at, t("lang"))}: <span className={fix.undone ? "line-through" : "font-medium text-foreground"}>{did(fix)}</span>{fix.undone ? ` (${t("delivery.undone")})` : ""}</span>
          {fix.undone || cancelled ? null : <button type="button" onClick={() => onUndo(fix)} className="min-h-11 shrink-0 font-semibold text-primary underline underline-offset-2">{t("delivery.undo")}</button>}
        </p>
      ))}
    </li>
  );
}

function useSubmit(onDone: () => void) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<Failure | null>(null);
  async function submit(run: () => Promise<FixResult>) {
    setBusy(true);
    setError(null);
    const result = await run().catch((): FixResult => ({ ok: false, error: "notSaved" }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    onDone();
    router.refresh();
  }
  return { busy, error, setError, submit };
}

function FixDialog({ deliveryId, line, kind, onClose }: { deliveryId: string; line: SavedLine; kind: FixKind; onClose: () => void }) {
  const { t } = useLocale();
  // One id for this record, however many times Save is pressed.
  const [requestId] = React.useState(() => crypto.randomUUID());
  const [quantity, setQuantity] = React.useState(String(line.check.open));
  const [amount, setAmount] = React.useState("");
  const { busy, error, setError, submit } = useSubmit(onClose);

  function save(event: React.FormEvent) {
    event.preventDefault();
    const [count, money] = [Number(/^\d+(\.\d{1,3})?$/.test(quantity.trim()) ? quantity : 0), Number(/^\d+(\.\d{1,2})?$/.test(amount.trim()) ? amount : 0)];
    if (count <= 0) return setError("quantity");
    if (count > line.check.open) return setError("tooMany");
    if (kind === "credit" && money <= 0) return setError("amount");
    void submit(() => fixLine({ deliveryId, lineId: line.id, kind, quantity: count, amount: kind === "credit" ? money : null, requestId }));
  }
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t(`delivery.${kind}Title`, { name: line.name })}</DialogTitle>
          <DialogDescription>{t(`delivery.${kind}Hint`)}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={save} className="mt-4 grid gap-3">
          <label className="grid gap-1 text-sm font-medium">{t("delivery.howMany")}
            <input inputMode="decimal" autoComplete="off" autoFocus value={quantity} onChange={(e) => { setQuantity(e.target.value); setError(null); }} className={input} />
          </label>
          {kind === "credit" ? (
            <label className="grid gap-1 text-sm font-medium">{t("delivery.howMuch")}
              <input inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => { setAmount(e.target.value); setError(null); }} className={input} />
            </label>
          ) : null}
          <FormError>{error ? t(`delivery.error.${error}`, { n: quantityText(line.check.open, line.unit) }) : null}</FormError>
          <button type="submit" disabled={busy} className={primary}>{busy ? t("common.saving") : t("delivery.save")}</button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDialog({ title, hint, yes, run, onClose }: { title: string; hint: string; yes: string; run: () => Promise<FixResult>; onClose: () => void }) {
  const { t } = useLocale();
  const { busy, error, submit } = useSubmit(onClose);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{hint}</DialogDescription></DialogHeader>
        <div className="mt-4 grid gap-2">
          <FormError>{error ? t(`delivery.error.${error}`) : null}</FormError>
          <button type="button" disabled={busy} onClick={() => submit(run)} className={danger}>{busy ? t("common.saving") : yes}</button>
          <button type="button" disabled={busy} onClick={onClose} className={secondary}>{t("receive.keep")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function MessageDialog({ text: first, onClose }: { text: string; onClose: () => void }) {
  const { t } = useLocale();
  const [text, setText] = React.useState(first);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{t("delivery.message")}</DialogTitle><DialogDescription>{t("delivery.messageHint")}</DialogDescription></DialogHeader>
        <div className="mt-4 grid gap-3">
          <label className="grid gap-2 text-sm font-medium">{t("khata.message")}
            <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-border bg-background p-3 text-base font-normal" />
          </label>
          <a href={whatsappLink(text)} target="_blank" rel="noreferrer" onClick={onClose} className={primary}>{t("khata.openWhatsapp")}</a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
