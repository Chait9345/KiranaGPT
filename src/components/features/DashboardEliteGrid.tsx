"use client";

import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Minus } from "lucide-react";

type TopDebtor = {
  id: string;
  name: string;
  debt: number;
};

type ActivityItem = {
  id: string;
  type: "inventory" | "customer";
  title: string;
  subtitle?: string;
  amountText?: string;
  timestampText?: string;
  timestampMs?: number;
};

export function DashboardEliteGrid(props: {
  totalStockValue: number;
  totalCredit: number;
  lowStockCount: number;
  activeDebtorsCount: number;
  topDebtors: TopDebtor[];
  activity: ActivityItem[];
}) {
  const maxDebt = React.useMemo(() => Math.max(1, ...props.topDebtors.map((d) => d.debt)), [props.topDebtors]);

  const container = {
    hidden: { opacity: 0 },
    show: {
      opacity: 1,
      transition: { staggerChildren: 0.1, delayChildren: 0.08 },
    },
  } as const;

  const item = {
    hidden: { opacity: 0, y: 14 },
    show: { opacity: 1, y: 0, transition: { duration: 0.35, ease: "easeOut" } },
  } as const;

  const gradientBorder =
    "before:pointer-events-none before:absolute before:inset-0 before:rounded-2xl " +
    "before:p-px before:bg-[linear-gradient(135deg,rgba(34,211,238,0.55),rgba(34,211,238,0.00),rgba(255,255,255,0.06))] " +
    "before:[mask:linear-gradient(#000_0_0)_content-box,linear-gradient(#000_0_0)] before:[mask-composite:xor] before:[-webkit-mask-composite:xor]";

  const CardShell = (p: {
    children: React.ReactNode;
    className?: string;
  }) => (
    <motion.div
      variants={item}
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.99 }}
      className={
        "relative overflow-hidden rounded-2xl bg-slate-900/40 p-5 backdrop-blur-xl " +
        "transition-shadow " +
        gradientBorder +
        " hover:shadow-[0_0_34px_rgba(34,211,238,0.22)] " +
        (p.className ?? "")
      }
    >
      <motion.div
        aria-hidden="true"
        initial={{ x: "-140%" }}
        animate={{ x: "140%" }}
        transition={{ duration: 1.1, ease: "easeInOut", repeat: Infinity, repeatDelay: 3.9 }}
        className="pointer-events-none absolute -top-24 left-0 h-64 w-24 rotate-12 bg-gradient-to-b from-transparent via-white/18 to-transparent blur-sm"
      />
      {p.children}
    </motion.div>
  );

  return (
    <div className="grid gap-4">
      <motion.div variants={container} initial="hidden" animate="show" className="grid gap-4">
        <div className="grid gap-4 lg:grid-cols-12">
          <CardShell className="lg:col-span-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-muted-foreground">Welcome</div>
                <div className="mt-1 text-lg font-semibold tracking-tight">KiranaGPT Dashboard</div>
                <div className="mt-1 text-sm text-muted-foreground">Elite Retail OS snapshot</div>
              </div>
              <div className="hidden h-10 w-10 rounded-xl bg-primary/10 ring-1 ring-primary/25 lg:block" />
            </div>
          </CardShell>

          <CardShell className="lg:col-span-5">
            <div className="text-xs text-muted-foreground">Low Stock</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight">{props.lowStockCount}</div>
            <div className="mt-3">
              <Link
                href="/inventory?lowStock=1"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                Open Stock manager
              </Link>
            </div>
          </CardShell>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-12">
          <CardShell className="sm:col-span-1 lg:col-span-3">
            <div className="text-xs text-muted-foreground">Total Stock Value</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight">₹ {props.totalStockValue.toLocaleString("en-IN")}</div>
            <div className="mt-2 text-xs text-muted-foreground">Inventory valuation</div>
          </CardShell>

          <CardShell className="sm:col-span-1 lg:col-span-3">
            <div className="text-xs text-muted-foreground">Total Credit (Udhaar)</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-white/90">₹ {props.totalCredit.toLocaleString("en-IN")}</div>
            <div className="mt-2 text-xs text-muted-foreground">Outstanding across customers</div>
          </CardShell>

          <CardShell className="sm:col-span-2 lg:col-span-6">
            <div className="text-xs text-muted-foreground">Active Debtors</div>
            <div className="mt-2 text-3xl font-semibold tracking-tight">{props.activeDebtorsCount}</div>
            <div className="mt-3">
              <Link
                href="/ledger"
                className="inline-flex h-10 w-full items-center justify-center rounded-xl border border-white/10 bg-white/5 px-4 text-sm font-semibold text-foreground"
              >
                Open Udhaar Book
              </Link>
            </div>
          </CardShell>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          <CardShell className="lg:col-span-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-semibold tracking-tight">Top Debtors</div>
                <div className="mt-1 text-xs text-muted-foreground">Highest outstanding udhaar</div>
              </div>
              <Link href="/ledger" className="text-xs font-semibold text-primary">
                View all
              </Link>
            </div>

            <div className="mt-4 grid gap-3">
              {props.topDebtors.length ? (
                props.topDebtors.map((d) => {
                  const pct = Math.max(2, Math.round((d.debt / maxDebt) * 100));
                  return (
                    <div key={d.id || d.name} className="grid gap-1">
                      <div className="flex items-center justify-between text-sm">
                        <div className="truncate font-medium">{d.name || "Customer"}</div>
                        <div className="font-semibold text-primary">₹ {d.debt.toLocaleString("en-IN")}</div>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-white/5">
                        <div className="h-full rounded-full bg-gradient-to-r from-primary/30 to-primary" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-sm text-muted-foreground">No debtors yet.</div>
              )}
            </div>
          </CardShell>

          <CardShell className="lg:col-span-7">
            <div className="text-sm font-semibold tracking-tight">Live Feed</div>
            <div className="mt-1 text-xs text-muted-foreground">Recent activity with timestamps</div>

            <div className="mt-4">
              <AnimatePresence initial={false}>
                {props.activity.length ? (
                  <div className="grid gap-2">
                    {props.activity.map((a) => {
                      const Icon = a.type === "inventory" ? Plus : Minus;
                      const iconBg = a.type === "inventory" ? "bg-primary/15 text-primary" : "bg-red-500/15 text-red-300";

                      return (
                        <motion.div
                          key={a.id}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.18 }}
                          className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/5 px-3 py-3"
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
                  <div className="text-sm text-muted-foreground">No recent activity yet.</div>
                )}
              </AnimatePresence>
            </div>
          </CardShell>
        </div>
      </motion.div>
    </div>
  );
}
