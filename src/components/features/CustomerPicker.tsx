"use client";

import * as React from "react";
import { UserPlus, X } from "lucide-react";

import { useCatalog } from "@/components/features/useCatalog";
import { useLocale } from "@/components/providers/LocaleProvider";
import { secondaryButton, primaryButton } from "@/components/ui/button-styles";
import { Field, FormError } from "@/components/ui/field";
import { addBuyer, type NewBuyer } from "@/lib/actions/khatabook";
import type { Page, Row } from "@/lib/catalog";
import { rupees } from "@/lib/money";
import type { Buyer } from "@/lib/sale-draft";
import { cn } from "@/lib/utils";

const number = (v: unknown) => (Number.isFinite(Number(v ?? 0)) ? Number(v ?? 0) : 0);

export function toBuyer(r: Row): Buyer {
  return {
    id: r.id, name: String(r.customer_name ?? ""), phone: String(r.phone_number ?? ""),
    debt: number(r.total_debt), limit: number(r.credit_limit ?? 2000),
  };
}

const textButton = "font-semibold text-primary underline underline-offset-2";

/** Search box for who is buying. Needed for udhaar, useful on every bill. Someone new is added right here. */
export function CustomerPicker({ customers, buyer, missing, onChange }: {
  customers: Page;
  buyer: Buyer | null;
  /** The page was opened for a customer that no longer exists. */
  missing: boolean;
  onChange: (buyer: Buyer | null) => void;
}) {
  const { t } = useLocale();
  const [query, setQuery] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const people = useCatalog("khatabook", buyer ? "" : query, customers);
  const buyers = people.rows.map(toBuyer);
  const [adding, setAdding] = React.useState<string | null>(null);

  if (adding !== null) return <NewBuyerForm start={adding} onCancel={() => setAdding(null)} onAdded={(added) => { onChange(added); setAdding(null); setQuery(""); setOpen(false); }} />;

  return (
    <div className="relative">
      <input
        value={buyer?.name ?? query}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); onChange(null); }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        placeholder={t("pos.searchCustomer")}
        aria-label={t("pos.searchCustomer")}
        autoComplete="off"
        className="h-12 w-full rounded-xl border border-border bg-card px-3 pr-12 text-base"
      />
      {buyer ? <button type="button" onClick={() => { onChange(null); setQuery(""); setOpen(false); }} aria-label={t("pos.removeCustomer")} className="absolute right-0 top-0 grid h-12 w-12 place-items-center text-muted-foreground"><X className="h-5 w-5" aria-hidden="true" /></button> : null}

      {missing && !buyer && !query ? <p role="alert" className="mt-2 text-sm text-missing">{t("pos.customerMissing")}</p> : null}
      {people.failed ? (
        <p role="alert" className="mt-2 text-sm">
          {t("pos.customersFailed")}{" "}
          <button type="button" className={textButton} onMouseDown={(e) => e.preventDefault()} onClick={people.retry}>{t("pos.retryCustomers")}</button>
        </p>
      ) : null}
      {open && !people.failed ? (
        <div className="mt-2 max-h-64 overflow-auto rounded-xl border border-border bg-card p-1">
          {buyers.map((c) => (
            <button
              key={c.id}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => { onChange(c); setQuery(""); setOpen(false); }}
              className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left text-sm hover:bg-muted"
            >
              <span className="min-w-0 truncate font-medium">{c.name}</span>
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">{t("pos.owes", { amount: rupees(c.debt) })}</span>
            </button>
          ))}
          {people.loading ? <p role="status" className="px-3 py-2 text-sm text-muted-foreground">{t("pos.loadingCustomers")}</p> : null}
          {people.next ? <button type="button" className={cn(textButton, "px-3 py-2 text-sm")} onMouseDown={(e) => e.preventDefault()} onClick={people.more}>{t("pos.moreCustomers")}</button> : null}
          {!people.loading && !buyers.length ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("pos.noCustomers")}</p> : null}
          {people.loading ? null : (
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => setAdding(query.trim())} className="flex min-h-12 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm font-semibold text-primary hover:bg-muted">
              <UserPlus className="h-5 w-5 shrink-0" aria-hidden="true" /><span className="min-w-0 break-words">{query.trim() && !buyers.some((c) => c.name.trim().toLowerCase() === query.trim().toLowerCase()) ? t("pos.addCustomer", { name: query.trim() }) : t("pos.addCustomerNew")}</span>
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}

function NewBuyerForm({ start, onAdded, onCancel }: { start: string; onAdded: (buyer: Buyer) => void; onCancel: () => void }) {
  const { t } = useLocale();
  const [busy, work] = React.useTransition();
  const [error, setError] = React.useState<Extract<NewBuyer, { ok: false }>["error"] | null>(null);
  const isPhone = /^[\d\s+()-]{4,}$/.test(start);
  return (
    <form
      noValidate aria-label={t("pos.addCustomerNew")} className="grid gap-3 rounded-2xl bg-muted p-3"
      onSubmit={(event) => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        work(async () => {
          setError(null);
          const result = await addBuyer(form).catch((): NewBuyer => ({ ok: false, error: "notSaved" }));
          if (result.ok) onAdded(toBuyer(result.customer)); else setError(result.error);
        });
      }}
    >
      <Field id="buyer_name" name="name" label={t("customer.name")} autoComplete="off" autoFocus={isPhone || !start} defaultValue={isPhone ? "" : start} />
      <Field id="buyer_phone" name="phone" type="tel" inputMode="tel" label={t("customer.phone")} autoComplete="off" autoFocus={Boolean(start) && !isPhone} defaultValue={isPhone ? start : ""} />
      <OffersTick />
      <FormError>{error ? t(`error.${error}`) : null}</FormError>
      <div className="grid grid-cols-2 gap-2">
        <button type="submit" disabled={busy} className={primaryButton}>{busy ? t("common.saving") : t("pos.addCustomerSave")}</button>
        <button type="button" disabled={busy} onClick={onCancel} className={secondaryButton}>{t("common.close")}</button>
      </div>
    </form>
  );
}

/** Never ticked for them: a phone number for a bill is not a yes to offers. */
export function OffersTick({ on = false }: { on?: boolean }) {
  const { t } = useLocale();
  return <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="offers" defaultChecked={on} className="h-5 w-5 shrink-0 accent-primary" />{t("customer.offers")}</label>;
}
