"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Minus, Package, Plus, UserPlus } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { FormError } from "@/components/ui/field";
import { rupees } from "@/lib/money";

type TopDebtor = {
  id: string;
  name: string;
  debt: number;
};

export type ActivityItem = {
  id: string;
  type: "inventory" | "customer";
  title: string;
  subtitle?: string;
  amountText?: string;
  timestampText?: string;
};

const container = {
  hidden: { opacity: 0 },
  show: { opacity: 1, transition: { staggerChildren: 0.05 } },
} as const;

const item = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0, transition: { duration: 0.2, ease: "easeOut" } },
} as const;

function CardShell({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <motion.div variants={item} className={`relative overflow-hidden rounded-2xl border border-border bg-card p-5 shadow-sm ${className}`}>
      {children}
    </motion.div>
  );
}

export function DashboardEliteGrid(props: {
  isNewShop: boolean;
  /** null when the read failed. */
  stock: { value: number; low: number } | null;
  credit: { outstanding: number; debtors: number; top: TopDebtor[] } | null;
  activity: ActivityItem[];
}) {
  const { t } = useLocale();
  const { stock, credit } = props;
  const maxDebt = Math.max(1, ...(credit?.top ?? []).map((d) => d.debt));

  return (
    <div className="grid gap-4">
      <motion.div variants={container} initial="hidden" animate="show" className="grid gap-4">
        <FormError>{stock ? null : t("dashboard.stockFailed")}</FormError>
        <FormError>{credit ? null : t("dashboard.customersFailed")}</FormError>
        {props.isNewShop ? (
          <CardShell className="border-primary/30 bg-primary/5">
            <div className="text-sm font-semibold tracking-tight">{t("dashboard.welcomeToKiranaGpt")}</div>
            <div className="mt-1 text-sm text-muted-foreground">{t("dashboard.emptyShopMessage")}</div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href="/inventory"
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                <Package className="h-4 w-4" />
                {t("dashboard.addFirstItem")}
              </Link>
              <Link
                href="/inventory#smart-scan"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground"
              >
                <Camera className="h-4 w-4" />
                {t("dashboard.scanSupplierNote")}
              </Link>
              <Link
                href="/ledger?addCustomer=1"
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground"
              >
                <UserPlus className="h-4 w-4" />
                {t("dashboard.addFirstCustomer")}
              </Link>
            </div>
          </CardShell>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-12">
          <CardShell className="lg:col-span-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-muted-foreground">{t("dashboard.welcome")}</div>
                <div className="mt-1 text-lg font-semibold tracking-tight">{t("dashboard.title")}</div>
                <div className="mt-1 text-sm text-muted-foreground">{t("dashboard.snapshot")}</div>
              </div>
              <div className="hidden h-10 w-10 rounded-xl bg-primary/10 ring-1 ring-primary/25 lg:block" />
            </div>
          </CardShell>

          <CardShell className="lg:col-span-5">
            <div className="text-xs text-muted-foreground">{t("dashboard.lowStock")}</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight">{stock ? stock.low : "–"}</div>
            <div className="mt-3">
              <Link
                href="/inventory?lowStock=1"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                {t("dashboard.openStockManager")}
              </Link>
            </div>
          </CardShell>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <CardShell className="sm:col-span-1 lg:col-span-3">
            <div className="text-xs text-muted-foreground">{t("dashboard.totalStockValue")}</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight">{stock ? rupees(stock.value) : "–"}</div>
            <div className="mt-2 text-xs text-muted-foreground">{t("dashboard.inventoryValuation")}</div>
          </CardShell>

          <CardShell className="sm:col-span-1 lg:col-span-3">
            <div className="text-xs text-muted-foreground">{t("dashboard.totalCredit")}</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-foreground">{credit ? rupees(credit.outstanding) : "–"}</div>
            <div className="mt-2 text-xs text-muted-foreground">{t("dashboard.outstandingAcrossCustomers")}</div>
          </CardShell>

          <CardShell className="sm:col-span-2 lg:col-span-6">
            <div className="text-xs text-muted-foreground">{t("dashboard.activeDebtors")}</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight">{credit ? credit.debtors : "–"}</div>
            <div className="mt-3">
              <Link
                href="/ledger"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-border bg-muted px-4 text-sm font-semibold text-foreground"
              >
                {t("dashboard.openUdhaarBook")}
              </Link>
            </div>
          </CardShell>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <CardShell className="lg:col-span-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold tracking-tight">{t("dashboard.topDebtors")}</div>
                <div className="mt-1 text-xs text-muted-foreground">{t("dashboard.highestOutstanding")}</div>
              </div>
              <Link href="/ledger" className="text-xs font-semibold text-primary">
                {t("dashboard.viewAll")}
              </Link>
            </div>

            <div className="mt-4 grid gap-3">
              {credit?.top.length ? (
                credit.top.map((d) => {
                  const pct = Math.max(2, Math.round((d.debt / maxDebt) * 100));
                  return (
                    <div key={d.id || d.name} className="grid gap-1">
                      <div className="flex items-center justify-between text-sm">
                        <div className="truncate font-medium">{d.name || t("dashboard.customerFallback")}</div>
                        <div className="font-semibold text-primary">{rupees(d.debt)}</div>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-gradient-to-r from-primary/30 to-primary" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              ) : credit ? (
                <div className="text-sm text-muted-foreground">{t("dashboard.noDebtorsYet")}</div>
              ) : null}
            </div>
          </CardShell>

          <CardShell className="lg:col-span-7">
            <div className="text-sm font-semibold tracking-tight">{t("dashboard.liveFeed")}</div>
            <div className="mt-1 text-xs text-muted-foreground">{t("dashboard.recentActivity")}</div>

            <div className="mt-4">
              <AnimatePresence initial={false}>
                {props.activity.length ? (
                  <div className="grid gap-2">
                    {props.activity.map((a) => {
                      const Icon = a.type === "inventory" ? Plus : Minus;
                      const iconBg = a.type === "inventory" ? "bg-primary/10 text-primary" : "bg-red-50 text-red-600";

                      return (
                        <motion.div
                          key={a.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                          className="flex items-center justify-between gap-3 rounded-xl border border-border bg-muted/50 px-3 py-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className={`grid h-9 w-9 place-items-center rounded-xl ${iconBg}`}
                              aria-hidden="true"
                            >
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium">{a.title}</div>
                              <div className="mt-0.5 truncate text-xs text-muted-foreground">{a.subtitle ?? ""}</div>
                            </div>
                          </div>

                          <div className="text-right">
                            {a.amountText ? <div className="text-sm font-semibold">{a.amountText}</div> : null}
                            <div className="text-xs text-muted-foreground">{a.timestampText ?? ""}</div>
                          </div>
                        </motion.div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground">{t("dashboard.noActivityYet")}</div>
                )}
              </AnimatePresence>
            </div>
          </CardShell>
        </div>
      </motion.div>
    </div>
  );
}
