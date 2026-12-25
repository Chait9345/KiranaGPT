"use client";

import * as React from "react";
import { useActionState } from "react";
import Link from "next/link";

import { OffersTick } from "@/components/features/CustomerPicker";
import { useLocale } from "@/components/providers/LocaleProvider";
import { saveButton } from "@/components/ui/button-styles";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { updateKhatabookCustomer, type CustomerState } from "@/lib/actions/khatabook";
import { recordPayment, type PaymentError } from "@/lib/actions/payments";
import { rupees } from "@/lib/money";
import { maskedPhone, whatsappLink, whatsappNumber } from "@/lib/phone";
import type { Shop } from "@/lib/shop";

type Customer = { id: string; name: string; phone: string; balance: number; limit: number; offers: boolean };

const button = "inline-flex min-h-12 items-center justify-center rounded-xl px-4 text-center text-sm font-semibold disabled:opacity-50";
const primary = `${button} bg-primary text-primary-foreground`;
const secondary = `${button} border border-primary bg-card text-primary`;

export function CustomerActions({ customer, shop }: { customer: Customer; shop: Shop | null }) {
  const { t } = useLocale();
  const [open, setOpen] = React.useState<"pay" | "remind" | "edit" | null>(null);
  const [thanks, setThanks] = React.useState<{ amount: number; balance: number } | null>(null);
  const close = () => setOpen(null);
  const reachable = whatsappNumber(customer.phone) !== "";

  return (
    <>
      {/* Gone as soon as the balance moves on, for example when the payment is taken back. */}
      {thanks && thanks.balance === customer.balance ? (
        <div className="mt-4 rounded-2xl bg-save p-4 text-sm text-white">
          <p role="status" className="text-base font-semibold">{t("pay.saved", { amount: rupees(thanks.amount), balance: rupees(thanks.balance) })}</p>
          {reachable ? (
            <a href={whatsappLink(t("pay.message", { name: customer.name, amount: rupees(thanks.amount), balance: rupees(thanks.balance), shop: shop?.name ? ` ${shop.name}` : "" }), customer.phone)}
              target="_blank" rel="noreferrer" className="mt-1 inline-flex min-h-11 items-center font-semibold underline underline-offset-2">{t("pay.tell")}</a>
          ) : null}
        </div>
      ) : null}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" disabled={customer.balance <= 0} onClick={() => { setThanks(null); setOpen("pay"); }} className={saveButton}>{t("pay.record")}</button>
        <Link href={`/pos?customer=${customer.id}`} prefetch={false} className={secondary}>{t("khata.giveUdhaar")}</Link>
        <button type="button" disabled={!reachable || customer.balance <= 0} onClick={() => setOpen("remind")} className={secondary}>{t("khata.remind")}</button>
        <button type="button" onClick={() => setOpen("edit")} className={secondary}>{t("customer.editTitle")}</button>
      </div>
      {!reachable && customer.balance > 0 ? <p className="mt-2 text-sm text-muted-foreground">{t(customer.phone ? "khata.badPhone" : "khata.addPhone")}</p> : null}

      {open === "pay" ? <PayDialog customer={customer} onClose={close} onSaved={(paid) => { setThanks(paid); close(); }} /> : null}
      {open === "remind" ? <RemindDialog customer={customer} shop={shop} onClose={close} /> : null}
      {open === "edit" ? <EditDialog customer={customer} onClose={close} /> : null}
    </>
  );
}

function PayDialog({ customer, onClose, onSaved }: { customer: Customer; onClose: () => void; onSaved: (paid: { amount: number; balance: number }) => void }) {
  const { t } = useLocale();
  // One id for this payment, however many times Save is pressed.
  const [requestId] = React.useState(() => crypto.randomUUID());
  const [typed, setTyped] = React.useState("");
  const [method, setMethod] = React.useState<"cash" | "upi">("cash");
  const [error, setError] = React.useState<PaymentError | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const amount = /^\d+(\.\d{1,2})?$/.test(typed.trim()) ? Number(typed) : 0;
    if (amount <= 0) return setError("amount");
    if (amount > customer.balance) return setError("tooMuch");
    setBusy(true);
    setError(null);
    const result = await recordPayment({ customerId: customer.id, amount, method, requestId }).catch(() => ({ ok: false as const, error: "notSaved" as const }));
    setBusy(false);
    if (result.ok) onSaved({ amount, balance: result.balance });
    else setError(result.error);
  }

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("pay.title", { name: customer.name })}</DialogTitle>
          <DialogDescription>{t("pay.owes", { amount: rupees(customer.balance) })}</DialogDescription>
        </DialogHeader>
        <form noValidate onSubmit={save} className="mt-4 grid gap-3">
          <Field id="pay_amount" label={t("pay.amount")}>
            <div className="flex gap-2">
              <input id="pay_amount" inputMode="decimal" autoComplete="off" autoFocus value={typed} onChange={(e) => { setTyped(e.target.value); setError(null); }} className={inputClass} />
              <button type="button" onClick={() => { setTyped(String(customer.balance)); setError(null); }} className={`${secondary} shrink-0`}>{t("pay.full")}</button>
            </div>
          </Field>
          <div role="radiogroup" aria-label={t("pos.payment")} className="grid grid-cols-2 gap-2">
            {(["cash", "upi"] as const).map((m) => (
              <button key={m} type="button" role="radio" aria-checked={method === m} onClick={() => setMethod(m)} className={`${secondary} aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground`}>{t(`pos.${m}`)}</button>
            ))}
          </div>
          <FormError>{error ? t(`pay.error.${error}`) : null}</FormError>
          <button type="submit" disabled={busy} className={saveButton}>{busy ? t("common.saving") : t("pay.save")}</button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The owner sees who it goes to, can change the words, and presses Send in WhatsApp. */
function RemindDialog({ customer, shop, onClose }: { customer: Customer; shop: Shop | null; onClose: () => void }) {
  const { t } = useLocale();
  const [text, setText] = React.useState(() => [
    t("khata.reminder", { name: customer.name, amount: rupees(customer.balance), shop: shop?.name ? ` ${shop.name}` : "" }),
    shop?.upiId ? t("khata.reminderUpi", { upi: shop.upiId }) : "",
  ].filter(Boolean).join("\n"));
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("khata.remind")}</DialogTitle>
          <DialogDescription>{t("khata.remindTo", { name: customer.name, phone: maskedPhone(customer.phone) })}</DialogDescription>
        </DialogHeader>
        <div className="mt-4 grid gap-3">
          <label className="grid gap-2 text-sm font-medium">{t("khata.message")}
            <textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-border bg-card p-3 text-base font-normal" />
          </label>
          <a href={whatsappLink(text, customer.phone)} target="_blank" rel="noreferrer" onClick={onClose} className={primary}>{t("khata.openWhatsapp")}</a>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ customer, onClose }: { customer: Customer; onClose: () => void }) {
  const { t } = useLocale();
  const [state, formAction, pending] = useActionState(async (previous: CustomerState, form: FormData) => {
    const result = await updateKhatabookCustomer(previous, form);
    if (result.ok) onClose();
    return result;
  }, { ok: false });
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("customer.editTitle")}</DialogTitle>
          <DialogDescription>{t("customer.editHint")}</DialogDescription>
        </DialogHeader>
        <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="mt-2 grid gap-3">
          <input type="hidden" name="id" value={customer.id} />
          <Field id="edit_customer_name" name="name" label={t("customer.name")} defaultValue={customer.name} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="edit_customer_phone" name="phone" type="tel" inputMode="tel" label={t("customer.phone")} defaultValue={customer.phone} />
            <Field id="edit_credit_limit" name="credit_limit" inputMode="decimal" label={t("customer.creditLimit")} defaultValue={String(customer.limit)} />
          </div>
          <OffersTick on={customer.offers} />
          <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
          <button type="submit" disabled={pending} className={saveButton}>{pending ? t("common.saving") : t("common.saveChanges")}</button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
