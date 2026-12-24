"use client";

import * as React from "react";
import { useActionState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Pencil, TriangleAlert } from "lucide-react";
import { useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { updateInventoryItem, type UpdateInventoryState } from "@/lib/actions/inventory";
import { PAGE_SIZE, PaginationBar } from "@/components/ui/pagination-bar";
import { useLocale } from "@/components/providers/LocaleProvider";

type InventoryRow = {
  id?: string | number;
  item_name?: unknown;
  stock_level?: unknown;
  price_per_unit?: unknown;
  unit_type?: unknown;
  expiry_date?: unknown;
  barcode?: unknown;
};

const editInitialState: UpdateInventoryState = { ok: false };

function EditInventoryDialog({ row, onClose }: { row: InventoryRow | null; onClose: () => void }) {
  const [state, formAction, pending] = useActionState(updateInventoryItem, editInitialState);

  React.useEffect(() => {
    if (state.ok) onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.ok]);

  if (!row) return null;

  return (
    <Dialog open={Boolean(row)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Item</DialogTitle>
          <DialogDescription>Update stock, price, or unit for this item.</DialogDescription>
        </DialogHeader>

        <form onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-3">
          <input type="hidden" name="id" value={String(row.id ?? "")} />

          <div className="grid gap-2">
            <label htmlFor="edit_item_name" className="text-sm font-medium">
              Item Name
            </label>
            <input
              id="edit_item_name"
              name="item_name"
              required
              defaultValue={String(row.item_name ?? "")}
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <label htmlFor="edit_stock_level" className="text-sm font-medium">
                Stock Level
              </label>
              <input
                id="edit_stock_level"
                name="stock_level"
                type="number"
                step="1"
                defaultValue={Number(row.stock_level ?? 0) || 0}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="edit_unit_type" className="text-sm font-medium">
                Unit
              </label>
              <input
                id="edit_unit_type"
                name="unit_type"
                defaultValue={String(row.unit_type ?? "")}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
              />
            </div>
          </div>

          <div className="grid gap-2">
            <label htmlFor="edit_price_per_unit" className="text-sm font-medium">
              Price per Unit
            </label>
            <input
              id="edit_price_per_unit"
              name="price_per_unit"
              type="number"
              step="0.01"
              defaultValue={Number(row.price_per_unit ?? 0) || 0}
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="edit_barcode" className="text-sm font-medium">
              Barcode
            </label>
            <input
              id="edit_barcode"
              name="barcode"
              defaultValue={String(row.barcode ?? "")}
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
            />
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
  const { t } = useLocale();
  const [query, setQuery] = React.useState("");
  const lowParam = searchParams.get("lowStock");
  const [filter, setFilter] = React.useState<{ param: string | null; active: boolean } | null>(null);
  const lowStockOnly = filter?.param === lowParam ? filter.active : lowParam === "1" || lowParam === "true";
  const [prioritySort, setPrioritySort] = React.useState(false);
  const [editing, setEditing] = React.useState<InventoryRow | null>(null);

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

  const [page, setPage] = React.useState(1);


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
          onChange={(e) => { setQuery(e.target.value); setPage(1); }}
          placeholder={t("inventory.search")}
          className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2 sm:max-w-sm"
        />

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => { setFilter({ param: lowParam, active: e.target.checked }); setPage(1); }}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            {t("inventory.lowStockFilter")}
          </label>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={prioritySort}
              onChange={(e) => { setPrioritySort(e.target.checked); setPage(1); }}
              className="h-4 w-4 rounded border-border accent-primary"
            />
            {t("inventory.priority")}
          </label>
        </div>
      </div>

      <div className="grid gap-2 sm:hidden">
        <AnimatePresence initial={false}>
          {paginated.map((r, idx) => {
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
                  "rounded-2xl border border-border bg-muted/40 p-4",
                  stock === 0
                    ? "border-red-300 bg-red-50"
                    : stock < 5
                      ? "border-amber-300 bg-amber-50"
                      : null,
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <div className="truncate text-sm font-semibold tracking-tight">{name}</div>
                      {expirySoon ? <TriangleAlert className="h-4 w-4 text-orange-500" /> : null}
                    </div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {unit || "-"} · ₹ {price.toLocaleString("en-IN")}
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

                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>Stock</span>
                    <span
                      className={cn(
                        "text-foreground",
                        stock === 0 && "text-red-600",
                        stock > 0 && stock < 5 && "text-amber-600",
                      )}
                    >
                      {stock}
                    </span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-gradient-to-r from-red-400 via-amber-400 to-emerald-500">
                    <div
                      className="ml-auto h-full bg-muted"
                      style={{ width: `${100 - pct}%` }}
                    />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
            {t("inventory.noMatching")}
          </div>
        ) : null}

        <PaginationBar page={page} totalPages={totalPages} total={filtered.length} onChange={goToPage} />
      </div>

      <div className="hidden overflow-x-auto rounded-xl border border-border sm:block">
        <table className="w-full text-left text-sm">
          <thead className="bg-muted/30">
            <tr className="border-b border-border">
              <th className="px-4 py-3 font-medium">{t("inventory.colItem")}</th>
              <th className="px-4 py-3 font-medium">{t("inventory.colStock")}</th>
              <th className="px-4 py-3 font-medium">{t("inventory.colUnit")}</th>
              <th className="px-4 py-3 font-medium">{t("inventory.colPrice")}</th>
              <th className="px-4 py-3 font-medium">{t("inventory.colAction")}</th>
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={false}>
              {paginated.map((r, idx) => {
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
                    <td className={cn("px-4 py-3 font-medium", stock === 0 && "text-red-600")}>
                      <div className="flex items-center gap-2">
                        <span>{name}</span>
                        {expirySoon ? <TriangleAlert className="h-4 w-4 text-orange-500" /> : null}
                      </div>
                    </td>
                    <td
                      className={cn(
                        "px-4 py-3",
                        stock === 0 && "text-red-600",
                        stock > 0 && stock < 5 && "text-amber-600",
                      )}
                    >
                      {stock}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{unit || "-"}</td>
                    <td className="px-4 py-3">₹ {price.toLocaleString("en-IN")}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setEditing(r)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground"
                        aria-label="Quick Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </td>
                  </motion.tr>
                );
              })}
            </AnimatePresence>

            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  {t("inventory.noMatching")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>

        <div className="border-t border-border p-3">
          <PaginationBar page={page} totalPages={totalPages} total={filtered.length} onChange={goToPage} />
        </div>
      </div>

      <EditInventoryDialog key={String(editing?.id ?? "closed")} row={editing} onClose={() => setEditing(null)} />
    </div>
  );
}
