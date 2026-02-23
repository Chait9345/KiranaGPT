"use client";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Pencil, TriangleAlert } from "lucide-react";
import { useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";

type InventoryRow = {
  id?: string | number;
  item_name?: unknown;
  stock_level?: unknown;
  price_per_unit?: unknown;
  unit_type?: unknown;
  expiry_date?: unknown;
};

function asDate(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

function isExpirySoon(value: unknown): boolean {
  const d = asDate(value);
  if (!d) return false;
  const now = Date.now();
  const diff = d.getTime() - now;
  return diff >= 0 && diff <= 30 * 24 * 60 * 60 * 1000;
}

export function InventoryClient({ rows }: { rows: InventoryRow[] }) {
  const searchParams = useSearchParams();
  const [query, setQuery] = React.useState("");
  const [lowStockOnly, setLowStockOnly] = React.useState(false);
  const [prioritySort, setPrioritySort] = React.useState(false);

  React.useEffect(() => {
    const lowStock = searchParams.get("lowStock");
    if (lowStock === "1" || lowStock === "true") {
      setLowStockOnly(true);
    }
  }, [searchParams]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const base = rows.filter((r) => {
      const name = String(r.item_name ?? "").toLowerCase();
      const stock = Number(r.stock_level ?? 0) || 0;

      if (lowStockOnly && stock >= 5) return false;
      if (q && !name.includes(q)) return false;
      return true;
    });

    if (!prioritySort) return base;

    const prices = base
      .map((r) => Number(r.price_per_unit ?? 0) || 0)
      .filter((n) => Number.isFinite(n))
      .sort((a, b) => a - b);
    const highPriceThreshold = prices.length ? prices[Math.floor(prices.length * 0.7)] : 0;

    return base
      .slice()
      .sort((a, b) => {
        const aStock = Number(a.stock_level ?? 0) || 0;
        const bStock = Number(b.stock_level ?? 0) || 0;
        const aPrice = Number(a.price_per_unit ?? 0) || 0;
        const bPrice = Number(b.price_per_unit ?? 0) || 0;

        const aPriority = (aStock < 5 ? 2 : 0) + (aPrice >= highPriceThreshold ? 1 : 0);
        const bPriority = (bStock < 5 ? 2 : 0) + (bPrice >= highPriceThreshold ? 1 : 0);
        if (bPriority !== aPriority) return bPriority - aPriority;

        if (aStock !== bStock) return aStock - bStock;
        return bPrice - aPrice;
      });
  }, [rows, query, lowStockOnly, prioritySort]);

  const maxStock = React.useMemo(() => {
    const m = Math.max(0, ...filtered.map((r) => Number(r.stock_level ?? 0) || 0));
    return Math.max(m, 10);
  }, [filtered]);

  return (
    <div className="grid gap-3">
      <div className="grid gap-2 sm:flex sm:items-center sm:justify-between">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search inventory..."
          className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 sm:max-w-sm"
        />

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => setLowStockOnly(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            Low Stock (&lt; 5)
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={prioritySort}
              onChange={(e) => setPrioritySort(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            Priority
          </label>
        </div>
      </div>

      <div className="grid gap-2 sm:hidden">
        <AnimatePresence initial={false}>
          {filtered.map((r, idx) => {
            const name = String(r.item_name ?? "");
            const stock = Number(r.stock_level ?? 0) || 0;
            const unit = String(r.unit_type ?? "");
            const price = Number(r.price_per_unit ?? 0) || 0;
            const expirySoon = isExpirySoon(r.expiry_date);
            const pct = Math.max(0, Math.min(100, (stock / maxStock) * 100));

            return (
              <motion.div
                key={String(r.id ?? `${name}-${idx}`)}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ type: "spring", stiffness: 420, damping: 30 }}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className={cn(
                  "rounded-2xl border border-border bg-white/5 p-4 backdrop-blur-md",
                  stock === 0
                    ? "border-red-500/40 bg-red-500/10"
                    : stock < 5
                      ? "border-destructive/40 bg-destructive/5"
                      : null,
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="truncate text-sm font-semibold tracking-tight">{name}</div>
                      {expirySoon ? <TriangleAlert className="h-4 w-4 text-orange-300" /> : null}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {unit || "-"} · ₹ {price.toLocaleString("en-IN")}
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

                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Stock</span>
                    <span
                      className={cn(
                        "text-foreground",
                        stock === 0 && "text-red-200",
                        stock > 0 && stock < 5 && "text-yellow-400",
                      )}
                    >
                      {stock}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-gradient-to-r from-red-500 via-amber-400 to-emerald-500">
                    <div
                      className="ml-auto h-full bg-black/65"
                      style={{ width: `${100 - pct}%` }}
                    />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-border bg-white/5 p-6 text-center text-sm text-muted-foreground backdrop-blur-md">
            No matching inventory items.
          </div>
        ) : null}
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/30">
            <tr className="border-b border-border">
              <th className="px-4 py-3 font-medium">Item</th>
              <th className="px-4 py-3 font-medium">Stock</th>
              <th className="px-4 py-3 font-medium">Unit</th>
              <th className="px-4 py-3 font-medium">Price</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {filtered.map((r, idx) => {
                const name = String(r.item_name ?? "");
                const stock = Number(r.stock_level ?? 0) || 0;
                const unit = String(r.unit_type ?? "");
                const price = Number(r.price_per_unit ?? 0) || 0;
                const expirySoon = isExpirySoon(r.expiry_date);

                return (
                  <motion.tr
                    key={String(r.id ?? `${name}-${idx}`)}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.18 }}
                    className={cn(
                      "border-b border-border last:border-b-0",
                      stock === 0 ? "bg-red-500/10" : stock < 5 ? "bg-destructive/5" : null,
                    )}
                  >
                    <td className={cn("px-4 py-3 font-medium", stock === 0 && "text-red-200")}>
                      <div className="flex items-center gap-2">
                        <span>{name}</span>
                        {expirySoon ? <TriangleAlert className="h-4 w-4 text-orange-300" /> : null}
                      </div>
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3",
                        stock === 0 && "text-red-200",
                        stock > 0 && stock < 5 && "text-yellow-400",
                      )}
                    >
                      {stock}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{unit || "-"}</td>
                    <td className="px-4 py-3">₹ {price.toLocaleString("en-IN")}</td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>

            {filtered.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  No matching inventory items.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
