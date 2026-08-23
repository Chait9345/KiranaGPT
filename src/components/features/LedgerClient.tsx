"use client";

import * as React from "react";
import { useActionState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Pencil, Shield } from "lucide-react";
import Link from "next/link";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { updateKhatabookCustomer, type UpdateCustomerState } from "@/lib/actions/khatabook";
import { PaginationBar } from "@/components/ui/pagination-bar";
import { useLocale } from "@/components/providers/LocaleProvider";

type LedgerRow = {
  id?: string | number;
  customer_name?: unknown;
  phone_number?: unknown;
  total_debt?: unknown;
  trust_score?: unknown;
  credit_limit?: unknown;
};

const editCustomerInitialState: UpdateCustomerState = { ok: false };

function EditCustomerDialog({ row, onClose }: { row: LedgerRow | null; onClose: () => void }) {
  const [state, formAction, pending] = useActionState(updateKhatabookCustomer, editCustomerInitialState);

  React.useEffect(() => {
    if (state.ok) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.ok]);

  if (!row) return null;

  return (
    <Dialog open={Boolean(row)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Customer</DialogTitle>
          <DialogDescription>Update name, phone, or credit limit.</DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-3">
          <input type="hidden" name="id" value={String(row.id ?? "")} />

          <div className="grid gap-2">
            <label htmlFor="edit_customer_name" className="text-sm font-medium">
              Name
            </label>
            <input
              id="edit_customer_name"
              name="name"
              required
              defaultValue={String(row.customer_name ?? "")}
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <label htmlFor="edit_customer_phone" className="text-sm font-medium">
                Phone
              </label>
              <input
                id="edit_customer_phone"
                name="phone"
                inputMode="tel"
                defaultValue={String(row.phone_number ?? "")}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="edit_credit_limit" className="text-sm font-medium">
                Credit Limit
              </label>
              <input
                id="edit_credit_limit"
                name="credit_limit"
                type="number"
                step="0.01"
                defaultValue={Number(row.credit_limit ?? 2000) || 2000}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              />
            </div>
          </div>

          {state.error ? <div className="text-sm text-destructive">{state.error}</div> : null}

          <DialogFooter>
            <button
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
            >
              {pending ? "Saving..." : "Save Changes"}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

type TransactionRow = {
  customer_id?: unknown;
  item_name?: unknown;
  amount?: unknown;
  created_at?: unknown;
};

function toWhatsAppLink(input: { phone_number?: unknown; customer_name?: unknown; total_debt?: unknown }) {
  const phone = String(input.phone_number ?? "").replace(/\D/g, "");
  const name = String(input.customer_name ?? "");
  const amount = Number(input.total_debt ?? 0) || 0;

  const text = `Hello ${name}, this is a reminder regarding your balance of ₹${amount} at our shop.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

function toSettleAndRemindLink(input: {
  phone_number?: unknown;
  customer_name?: unknown;
  total_debt?: unknown;
  lastPurchases?: TransactionRow[];
}) {
  const phone = String(input.phone_number ?? "").replace(/\D/g, "");
  const name = String(input.customer_name ?? "");
  const amount = Number(input.total_debt ?? 0) || 0;

  const vpa = String(process.env.NEXT_PUBLIC_UPI_VPA ?? "").trim();
  const payee = String(process.env.NEXT_PUBLIC_UPI_NAME ?? "KiranaGPT").trim();
  const upiLink = vpa
    ? `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(payee)}&am=${encodeURIComponent(String(amount))}&cu=INR`
    : "";

  const items = (input.lastPurchases ?? [])
    .map((t) => String(t.item_name ?? "").trim())
    .filter((s) => s.length > 0)
    .slice(0, 3);
  const itemsText = items.length ? items.join(", ") : "your recent purchases";

  const text = upiLink
    ? `Hi ${name}, your current balance is ₹${amount}. ` +
      `Your last purchases were: ${itemsText}. ` +
      `Pay here: ${upiLink}`
    : `Hi ${name}, your current balance is ₹${amount}. ` +
      `Your last purchases were: ${itemsText}.`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function LedgerClient({
  rows,
  transactionsByCustomer,
}: {
  rows: LedgerRow[];
  transactionsByCustomer?: Record<string, TransactionRow[]>;
}) {
  const { t } = useLocale();
  const [query, setQuery] = React.useState("");
  const [highestDebtFirst, setHighestDebtFirst] = React.useState(true);
  const [editing, setEditing] = React.useState<LedgerRow | null>(null);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const result = rows.filter((r) => {
      const name = String(r.customer_name ?? "").toLowerCase();
      const phone = String(r.phone_number ?? "").toLowerCase();
      if (!q) return true;
      return name.includes(q) || phone.includes(q);
    });

    if (highestDebtFirst) {
      result.sort((a, b) => (Number(b.total_debt ?? 0) || 0) - (Number(a.total_debt ?? 0) || 0));
    }

    return result;
  }, [rows, query, highestDebtFirst]);

  const [page, setPage] = React.useState(1);

  React.useEffect(() => {
    setPage(1);
  }, [query, highestDebtFirst]);

  const PAGE_SIZE = 50;
  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = React.useMemo(
    () => filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE),
    [filtered, page],
  );

  function goToPage(next: number) {
    setPage(Math.max(1, Math.min(totalPages, next)));
  }

  return (
    <div className="grid gap-3">
      <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("ledger.search")}
          className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 sm:max-w-sm"
        />

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={highestDebtFirst}
            onChange={(e) => setHighestDebtFirst(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-primary"
          />
          {t("ledger.highestDebt")}
        </label>
      </div>

      <div className="grid gap-2 sm:hidden">
        <AnimatePresence initial={false}>
          {paginated.map((r, idx) => {
            const name = String(r.customer_name ?? "");
            const phone = String(r.phone_number ?? "");
            const amount = Number(r.total_debt ?? 0) || 0;
            const trust = Number(r.trust_score ?? 100);
            const limit = Number(r.credit_limit ?? 2000);
            const limitReached = amount > limit;
            const hasPhone = phone.trim().length > 0;
            const customerId = String((r as { id?: unknown }).id ?? "").trim();
            const lastPurchases = customerId ? transactionsByCustomer?.[customerId] : undefined;

            const shieldClass =
              trust >= 80
                ? "text-emerald-600"
                : trust >= 50
                  ? "text-amber-600"
                  : "text-red-600";

            return (
              <motion.div
                key={String(r.id ?? `${phone}-${name}-${idx}`)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="rounded-2xl border border-border bg-muted/40 p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="truncate text-sm font-semibold tracking-tight">{name}</div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-[11px] text-muted-foreground">
                        <Shield className={"h-3.5 w-3.5 " + shieldClass} />
                        {Number.isFinite(trust) ? Math.max(0, Math.min(100, Math.round(trust))) : 100}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{phone || "-"}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>{t("ledger.colLimit")}: ₹ {Number.isFinite(limit) ? Math.round(limit).toLocaleString("en-IN") : "2,000"}</span>
                      {limitReached ? (
                        <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-1 text-red-700">{t("ledger.limitReached")}</span>
                      ) : null}
                    </div>
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => setEditing(r)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground"
                    aria-label="Quick Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </motion.button>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <div className="text-xs text-muted-foreground">{t("ledger.colTotalDebt")}</div>
                  <div className="text-sm font-semibold text-foreground">₹ {amount.toLocaleString("en-IN")}</div>
                </div>

                <div className="mt-3">
                  {hasPhone ? (
                    <div className="grid gap-2">
                      <Link
                        href={`/pos?customer=${encodeURIComponent(customerId)}`}
                        aria-disabled={limitReached}
                        className={
                          "inline-flex h-10 w-full items-center justify-center rounded-xl border border-border bg-muted px-4 text-sm font-medium text-foreground" +
                          (limitReached ? " pointer-events-none opacity-60" : "")
                        }
                      >
                        {t("ledger.addCredit")}
                      </Link>
                      <motion.a
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        href={toWhatsAppLink(r)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
                      >
                        {t("ledger.sendReminder")}
                      </motion.a>
                      <motion.a
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        href={toSettleAndRemindLink({ ...r, lastPurchases })}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-border bg-muted px-4 text-sm font-medium text-foreground"
                      >
                        {t("ledger.settleRemind")}
                      </motion.a>
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground">{t("ledger.missingPhone")}</div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
            {t("ledger.noMatching")}
          </div>
        ) : null}

        <PaginationBar page={page} totalPages={totalPages} total={filtered.length} onChange={goToPage} />
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/30">
            <tr className="border-b border-border">
              <th className="px-4 py-3 font-medium">{t("ledger.colCustomer")}</th>
              <th className="px-4 py-3 font-medium">{t("ledger.colPhone")}</th>
              <th className="px-4 py-3 font-medium">{t("ledger.colTotalDebt")}</th>
              <th className="px-4 py-3 font-medium">{t("ledger.colTrust")}</th>
              <th className="px-4 py-3 font-medium">{t("ledger.colLimit")}</th>
              <th className="px-4 py-3 font-medium">{t("ledger.colAction")}</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {paginated.map((r, idx) => {
                const name = String(r.customer_name ?? "");
                const phone = String(r.phone_number ?? "");
                const amount = Number(r.total_debt ?? 0) || 0;
                const trust = Number(r.trust_score ?? 100);
                const limit = Number(r.credit_limit ?? 2000);
                const limitReached = amount > limit;
                const hasPhone = phone.trim().length > 0;
                const customerId = String((r as { id?: unknown }).id ?? "").trim();
                const lastPurchases = customerId ? transactionsByCustomer?.[customerId] : undefined;

                const shieldClass =
                  trust >= 80
                    ? "text-emerald-600"
                    : trust >= 50
                      ? "text-amber-600"
                      : "text-red-600";

                return (
                  <motion.tr
                    key={String(r.id ?? `${phone}-${name}-${idx}`)}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className="border-b border-border last:border-b-0"
                  >
                    <td className="px-4 py-3 font-medium">{name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{phone}</td>
                    <td className="px-4 py-3">₹ {amount.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-1 text-[11px] text-muted-foreground">
                        <Shield className={"h-3.5 w-3.5 " + shieldClass} />
                        {Number.isFinite(trust) ? Math.max(0, Math.min(100, Math.round(trust))) : 100}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">₹ {Number.isFinite(limit) ? Math.round(limit).toLocaleString("en-IN") : "2,000"}</span>
                        {limitReached ? (
                          <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-700">{t("ledger.limitReached")}</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {hasPhone ? (
                          <>
                            <Link
                              href={`/pos?customer=${encodeURIComponent(customerId)}`}
                              aria-disabled={limitReached}
                              className={
                                "inline-flex items-center rounded-xl border border-border bg-muted px-3 py-1.5 text-sm font-medium text-foreground" +
                                (limitReached ? " pointer-events-none opacity-60" : "")
                              }
                            >
                              {t("ledger.addCredit")}
                            </Link>
                            <motion.a
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              href={toWhatsAppLink(r)}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center rounded-xl bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                            >
                              {t("ledger.sendReminder")}
                            </motion.a>
                            <motion.a
                              whileHover={{ scale: 1.02 }}
                              whileTap={{ scale: 0.98 }}
                              href={toSettleAndRemindLink({ ...r, lastPurchases })}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center rounded-xl border border-border bg-muted px-3 py-1.5 text-sm font-medium text-foreground"
                            >
                              {t("ledger.settleRemind")}
                            </motion.a>
                          </>
                        ) : (
                          <span className="text-sm text-muted-foreground">{t("ledger.missingPhone")}</span>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditing(r)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground"
                          aria-label="Quick Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>

            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  {t("ledger.noMatching")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>

        <div className="border-t border-border p-3">
          <PaginationBar page={page} totalPages={totalPages} total={filtered.length} onChange={goToPage} />
        </div>
      </div>

      <EditCustomerDialog row={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
