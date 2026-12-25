"use client";

import * as React from "react";
import { useActionState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Pencil, Search } from "lucide-react";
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
import { PriceFields, UnitField } from "@/components/features/ItemFields";
import { BarcodeField } from "@/components/features/BarcodeField";
import { updateInventoryItem, type ItemState } from "@/lib/actions/inventory";
import { otherNames } from "@/lib/kirana-words";
import { rupees } from "@/lib/money";
import { quantityText, toThousandths } from "@/lib/quantity";
import { isLowStock, LOW_STOCK_BELOW } from "@/lib/shop-facts";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { saveButton } from "@/components/ui/button-styles";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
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
  low_at?: number | null;
  buy_price?: number | null;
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
        <GoodsPicture name={String(row.item_name ?? "")} className="my-2 h-20 w-20" />

        {/* React clears a form after every submit. Keeping it means a mistake never costs the typing. */}
        <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-3">
          <input type="hidden" name="id" value={String(row.id ?? "")} />
          <Field id="edit_item_name" name="item_name" label={t("item.name")} defaultValue={String(row.item_name ?? "")} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="edit_stock_level" name="stock_level" inputMode="decimal" autoComplete="off" label={t("item.stock")} defaultValue={String(more ?? stock)} />
            <UnitField id="edit_unit_type" initial={String(row.unit_type ?? "")} />
          </div>
          {more !== null ? <p role="status" className="text-sm text-primary">{t("item.added", { was: quantityText(stock, String(row.unit_type ?? "")), n: quantityText(add, String(row.unit_type ?? "")) })}</p> : null}
          <PriceFields prefix="edit_" price={String(row.price_per_unit ?? 0)} cost={row.buy_price == null ? "" : String(row.buy_price)} />
          <Field id="edit_low_at" name="low_at" inputMode="decimal" autoComplete="off" label={t("item.lowAt")} placeholder={String(LOW_STOCK_BELOW)} defaultValue={row.low_at == null ? "" : String(row.low_at)} />
          <BarcodeField id="edit_barcode" label={t("item.barcode")} initial={String(row.barcode ?? "")} itemId={String(row.id ?? "")} />

          <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
          <DialogFooter>
            <button type="submit" disabled={pending} className={saveButton}>
              {pending ? t("common.saving") : t("common.saveChanges")}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** What to look at, in words: a colour alone would not say it. */
function Look({ stock, lowAt, expirySoon }: { stock: number; lowAt?: number | null; expirySoon: boolean }) {
  const { t } = useLocale();
  return (
    <>
      {stock === 0 ? <span className="block text-xs font-medium text-missing">{t("pos.outOfStock")}</span> : isLowStock(stock, lowAt) ? <span className="block text-xs font-medium text-check">{t("inventory.low")}</span> : null}
      {expirySoon ? <span className="block text-xs font-medium text-check">{t("inventory.nearDate")}</span> : null}
    </>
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

      if (lowStockOnly && !isLowStock(stock, r.low_at)) return false;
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

        const aPriority = (isLowStock(aStock, a.low_at) ? 2 : 0) + (aPrice >= highPriceThreshold ? 1 : 0);
        const bPriority = (isLowStock(bStock, b.low_at) ? 2 : 0) + (bPrice >= highPriceThreshold ? 1 : 0);
        if (bPriority !== aPriority) return bPriority - aPriority;

        if (aStock !== bStock) return aStock - bStock;
        return bPrice - aPrice;
      });
  }, [rows, query, lowStockOnly, prioritySort]);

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
      <div className="grid gap-1 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <span className="relative block w-full sm:max-w-sm">
          <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <input
            value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }}
            placeholder={t("inventory.search")}
            aria-label={t("inventory.search")}
            className={cn(inputClass, "pl-11")}
          />
        </span>

        <div className="flex flex-wrap items-center gap-x-5">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={lowStockOnly}
              onChange={(e) => { setFilter({ param: lowParam, active: e.target.checked }); setPage(1); }}
              className="h-5 w-5 rounded border-border accent-primary"
            />
            {t("inventory.lowStockFilter")}
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={prioritySort}
              onChange={(e) => { setPrioritySort(e.target.checked); setPage(1); }}
              className="h-5 w-5 rounded border-border accent-primary"
            />
            {t("inventory.priority")}
          </label>
        </div>
      </div>

      <div className="-mx-4 border-t border-border sm:hidden">
        <AnimatePresence initial={false}>
          {paginated.map((r, idx) => {
            const name = String(r.item_name ?? "");
            const stock = Number(r.stock_level ?? 0) || 0;
            const unit = String(r.unit_type ?? "");
            const price = Number(r.price_per_unit ?? 0) || 0;
            const expirySoon = isExpirySoon(r.expiry_date);

            return (
              <motion.div
                key={String(r.id ?? `${name}-${idx}`)}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="flex min-h-16 items-center gap-3 border-b border-border py-2 pl-4 pr-1"
              >
                <GoodsPicture name={name} />
                <div className="min-w-0 flex-1">
                  <div className="break-words text-sm font-semibold">{name}</div>
                  <div className="text-xs text-muted-foreground">{unit || "-"} · {rupees(price)}</div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-base font-semibold tabular-nums"><span className="sr-only">{t("inventory.colStock")} </span>{quantityText(stock, unit)}</div>
                  <Look stock={stock} lowAt={r.low_at} expirySoon={expirySoon} />
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(r)}
                  className="grid h-12 w-12 shrink-0 place-items-center rounded-xl text-primary"
                  aria-label={`${t("item.edit")}: ${name}`}
                >
                  <Pencil className="h-5 w-5" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>

        {filtered.length === 0 ? (
          <div className="p-6 text-center text-sm text-muted-foreground">
            {t(rows.length ? "inventory.noMatching" : "inventory.empty")}
          </div>
        ) : null}

        <PaginationBar page={page} totalPages={totalPages} total={filtered.length} onChange={goToPage} />
      </div>

      <div className="hidden overflow-x-auto rounded-2xl border border-border bg-card sm:block">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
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
                    className="border-b border-border last:border-b-0"
                  >
                    <td className="px-4 py-2 font-semibold">
                      <div className="flex items-center gap-3">
                        <GoodsPicture name={name} />
                        <span>{name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <span className="block text-base font-semibold tabular-nums">{quantityText(stock, "")}</span>
                      <Look stock={stock} lowAt={r.low_at} expirySoon={expirySoon} />
                    </td>
                    <td className="px-4 py-2 text-muted-foreground">{unit || "-"}</td>
                    <td className="px-4 py-2 tabular-nums">{rupees(price)}</td>
                    <td className="px-4 py-2 tabular-nums">
                      <button
                        type="button"
                        onClick={() => setEditing(r)}
                        className="grid h-11 w-11 place-items-center rounded-xl text-primary hover:bg-muted"
                        aria-label={`${t("item.edit")}: ${name}`}
                      >
                        <Pencil className="h-5 w-5" />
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
