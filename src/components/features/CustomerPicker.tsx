"use client";

import * as React from "react";

import { useCatalog } from "@/components/features/useCatalog";
import { useLocale } from "@/components/providers/LocaleProvider";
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

/** Search box for the customer an udhaar bill goes to. */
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
        className="h-12 w-full rounded-xl border border-border bg-card px-3 text-base"
      />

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
        </div>
      ) : null}
    </div>
  );
}
