"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Pencil, Shield } from "lucide-react";
import Link from "next/link";

type LedgerRow = {
  id?: string | number;
  customer_name?: unknown;
  phone_number?: unknown;
  total_debt?: unknown;
  trust_score?: unknown;
  credit_limit?: unknown;
};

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

  const vpa = "your-vpa@upi";
  const upiLink = `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent("KiranaGPT")}&am=${encodeURIComponent(String(amount))}&cu=INR`;

  const items = (input.lastPurchases ?? [])
    .map((t) => String(t.item_name ?? "").trim())
    .filter((s) => s.length > 0)
    .slice(0, 3);
  const itemsText = items.length ? items.join(", ") : "your recent purchases";

  const text =
    `Hi ${name}, your current balance is ₹${amount}. ` +
    `Your last purchases were: ${itemsText}. ` +
    `Pay here: ${upiLink}. ` +
    `(Edit VPA: ${vpa})`;

  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function LedgerClient({
  rows,
  transactionsByCustomer,
}: {
  rows: LedgerRow[];
  transactionsByCustomer?: Record<string, TransactionRow[]>;
}) {
  const [query, setQuery] = React.useState("");
  const [highestDebtFirst, setHighestDebtFirst] = React.useState(true);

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

  return (
    <div className="grid gap-3">
      <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search customers or phone..."
          className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 sm:max-w-sm"
        />

        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={highestDebtFirst}
            onChange={(e) => setHighestDebtFirst(e.target.checked)}
            className="h-4 w-4 rounded border-border accent-primary"
          />
          Highest Debt
        </label>
      </div>

      <div className="grid gap-2 sm:hidden">
        <AnimatePresence initial={false}>
          {filtered.map((r, idx) => {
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
                ? "text-emerald-300"
                : trust >= 50
                  ? "text-yellow-300"
                  : "text-red-300";

            return (
              <motion.div
                key={String(r.id ?? `${phone}-${name}-${idx}`)}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="rounded-2xl border border-border bg-white/5 p-4 backdrop-blur-md"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="truncate text-sm font-semibold tracking-tight">{name}</div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/80">
                        <Shield className={"h-3.5 w-3.5 " + shieldClass} />
                        {Number.isFinite(trust) ? Math.max(0, Math.min(100, Math.round(trust))) : 100}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">{phone || "-"}</div>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                      <span>Limit: ₹ {Number.isFinite(limit) ? Math.round(limit).toLocaleString("en-IN") : "2,000"}</span>
                      {limitReached ? (
                        <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-1 text-red-200">Limit Reached</span>
                      ) : null}
                    </div>
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-white/5 text-muted-foreground"
                    aria-label="Quick Edit"
                  >
                    <Pencil className="h-4 w-4" />
                  </motion.button>
                </div>

                <div className="mt-3 flex items-center justify-between">
                  <div className="text-xs text-muted-foreground">Total Debt</div>
                  <div className="text-sm font-semibold text-foreground">₹ {amount.toLocaleString("en-IN")}</div>
                </div>

                <div className="mt-3">
                  {hasPhone ? (
                    <div className="grid gap-2">
                      <Link
                        href={`/pos?customer=${encodeURIComponent(customerId)}`}
                        aria-disabled={limitReached}
                        className={
                          "inline-flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-medium text-foreground" +
                          (limitReached ? " pointer-events-none opacity-60" : "")
                        }
                      >
                        Add Credit
                      </Link>
                      <motion.a
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        href={toWhatsAppLink(r)}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
                      >
                        Send Reminder
                      </motion.a>
                      <motion.a
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        href={toSettleAndRemindLink({ ...r, lastPurchases })}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-medium text-foreground"
                      >
                        Settle &amp; Remind
                      </motion.a>
                    </div>
                  ) : (
                    <div className="text-sm text-muted-foreground">Missing phone</div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-border bg-white/5 p-6 text-center text-sm text-muted-foreground backdrop-blur-md">
            No matching customers.
          </div>
        ) : null}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/30">
            <tr className="border-b border-border">
              <th className="px-4 py-3 font-medium">Customer</th>
              <th className="px-4 py-3 font-medium">Phone</th>
              <th className="px-4 py-3 font-medium">Total Debt</th>
              <th className="px-4 py-3 font-medium">Trust</th>
              <th className="px-4 py-3 font-medium">Limit</th>
              <th className="px-4 py-3 font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {filtered.map((r, idx) => {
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
                    ? "text-emerald-300"
                    : trust >= 50
                      ? "text-yellow-300"
                      : "text-red-300";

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
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-white/80">
                        <Shield className={"h-3.5 w-3.5 " + shieldClass} />
                        {Number.isFinite(trust) ? Math.max(0, Math.min(100, Math.round(trust))) : 100}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="text-muted-foreground">₹ {Number.isFinite(limit) ? Math.round(limit).toLocaleString("en-IN") : "2,000"}</span>
                        {limitReached ? (
                          <span className="rounded-full border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] text-red-200">Limit Reached</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {hasPhone ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/pos?customer=${encodeURIComponent(customerId)}`}
                            aria-disabled={limitReached}
                            className={
                              "inline-flex items-center rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm font-medium text-foreground" +
                              (limitReached ? " pointer-events-none opacity-60" : "")
                            }
                          >
                            Add Credit
                          </Link>
                          <motion.a
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            href={toWhatsAppLink(r)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center rounded-xl bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground"
                          >
                            Send Reminder
                          </motion.a>
                          <motion.a
                            whileHover={{ scale: 1.02 }}
                            whileTap={{ scale: 0.98 }}
                            href={toSettleAndRemindLink({ ...r, lastPurchases })}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-sm font-medium text-foreground"
                          >
                            Settle &amp; Remind
                          </motion.a>
                        </div>
                      ) : (
                        <span className="text-sm text-muted-foreground">Missing phone</span>
                      )}
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>

            {filtered.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  No matching customers.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
