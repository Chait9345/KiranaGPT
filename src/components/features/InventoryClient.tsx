"use client";

import * as React from "react";
import { useActionState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Pencil, TriangleAlert } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { BarcodeField } from "@/components/features/BarcodeField";
import { updateInventoryItem, type ItemState } from "@/lib/actions/inventory";
import { otherNames } from "@/lib/kirana-words";
import { rupees } from "@/lib/money";
import { quantityText, toThousandths } from "@/lib/quantity";
import { isLowStock } from "@/lib/shop-facts";
import { Field, FormError } from "@/components/ui/field";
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

function EditInventoryDialog({ row, add, onClose }: { row: InventoryRow; add: number; onClose: () => void }) {
  const { t } = useLocale();
  const stock = Number(row.stock_level ?? 0) || 0;
  const more = add > 0 && add <= 100_000 ? toThousandths(stock + add) / 1000 : null;
  const [state, formAction, pending] = useActionState(async (previous: ItemState, form: FormData) => {
    const result = await updateInventoryItem(previous, form);
    if (result.ok) onClose();
    return result;
  }, { ok: false });

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("item.editTitle")}</DialogTitle>
          <DialogDescription>{t("item.editHint")}</DialogDescription>
        </DialogHeader>

        {/* React clears a form after every submit. Keeping it means a mistake never costs the typing. */}
        <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-3">
          <input type="hidden" name="id" value={String(row.id ?? "")} />
          <Field id="edit_item_name" name="item_name" label={t("item.name")} defaultValue={String(row.item_name ?? "")} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="edit_stock_level" name="stock_level" inputMode="decimal" autoComplete="off" label={t("item.stock")} defaultValue={String(more ?? stock)} />
            <Field id="edit_unit_type" name="unit_type" label={t("item.unit")} defaultValue={String(row.unit_type ?? "")} />
          </div>
          {more !== null ? <p role="status" className="text-sm text-primary">{t("item.added", { was: quantityText(stock, String(row.unit_type ?? "")), n: quantityText(add, String(row.unit_type ?? "")) })}</p> : null}
          <Field id="edit_price_per_unit" name="price_per_unit" type="number" inputMode="decimal" step="0.01" min="0" label={t("item.price")} defaultValue={String(row.price_per_unit ?? 0)} />
          <BarcodeField id="edit_barcode" label={t("item.barcode")} initial={String(row.barcode ?? "")} itemId={String(row.id ?? "")} />

          <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
          <DialogFooter>
            <button type="submit" disabled={pending} className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">
              {pending ? t("common.saving") : t("common.saveChanges")}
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
  const [query, setQuery] = React.useState(searchParams.get("find") ?? "");
  const lowParam = searchParams.get("lowStock");
  const [filter, setFilter] = React.useState<{ param: string | null; active: boolean } | null>(null);
  const lowStockOnly = filter?.param === lowParam ? filter.active : lowParam === "1" || lowParam === "true";
  const [prioritySort, setPrioritySort] = React.useState(false);
  // Another screen can open one item here, for example to change its price.
  const router = useRouter();
  const asked = searchParams.get("edit");
  const [editing, setEditing] = React.useState<InventoryRow | null>(() => rows.find((row) => asked && row.id === asked) ?? null);
  function closeEditor() {
    setEditing(null);
    if (asked) router.replace("/inventory");
  }

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const others = otherNames(q); // चावल finds Rice
    const base = rows.filter((r) => {
      const name = String(r.item_name ?? "").toLowerCase();
      const stock = Number(r.stock_level ?? 0) || 0;

      if (lowStockOnly && !isLowStock(stock)) return false;
      if (q && !name.includes(q) && !others.some((word) => ` ${name}`.includes(` ${word}`)) && !String(r.barcode ?? "").startsWith(q)) return false;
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

        const aPriority = (isLowStock(aStock) ? 2 : 0) + (aPrice >= highPriceThreshold ? 1 : 0);
        const bPriority = (isLowStock(bStock) ? 2 : 0) + (bPrice >= highPriceThreshold ? 1 : 0);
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
          aria-label={t("inventory.search")}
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
                    : isLowStock(stock)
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
                      {unit || "-"} · {rupees(price)}
                    </div>
                  </div>

                  <motion.button
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 0.98 }}
                    type="button"
                    onClick={() => setEditing(r)}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground"
                    aria-label={`${t("item.edit")}: ${name}`}
                  >
                    <Pencil className="h-4 w-4" />
                  </motion.button>
                </div>

                <div className="mt-3">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span>{t("inventory.colStock")}</span>
                    <span
                      className={cn(
                        "text-foreground",
                        stock === 0 && "text-red-600",
                        stock > 0 && isLowStock(stock) && "text-amber-600",
                      )}
                    >
                      {quantityText(stock, unit)}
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
            {t(rows.length ? "inventory.noMatching" : "inventory.empty")}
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
                      stock === 0 ? "bg-red-500/10" : isLowStock(stock) ? "bg-amber-50" : null,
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
                        stock > 0 && isLowStock(stock) && "text-amber-600",
                      )}
                    >
                      {quantityText(stock, "")}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{unit || "-"}</td>
                    <td className="px-4 py-3">{rupees(price)}</td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setEditing(r)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground"
                        aria-label={`${t("item.edit")}: ${name}`}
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
                  {t(rows.length ? "inventory.noMatching" : "inventory.empty")}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>

        <div className="border-t border-border p-3">
          <PaginationBar page={page} totalPages={totalPages} total={filtered.length} onChange={goToPage} />
        </div>
      </div>

      {editing ? <EditInventoryDialog key={String(editing.id)} row={editing} add={asked === editing.id ? Number(searchParams.get("add")) || 0 : 0} onClose={closeEditor} /> : null}
    </div>
  );
}
