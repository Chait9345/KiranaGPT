"use client";

import * as React from "react";
import { useActionState } from "react";
import { ChevronRight } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { BarcodeField } from "@/components/features/BarcodeField";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FormError } from "@/components/ui/field";
import { PAGE_SIZE, PaginationBar } from "@/components/ui/pagination-bar";
import { updateInventoryItem, type ItemState } from "@/lib/actions/inventory";
import { rupees } from "@/lib/money";
import { quantityText } from "@/lib/quantity";
import { isLowStock, LOW_STOCK_BELOW, type StockItem } from "@/lib/shop-facts";
import { cn } from "@/lib/utils";

export function InventoryClient({ items }: { items: StockItem[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const { t } = useLocale();
  const [query, setQuery] = React.useState("");
  const [onlyLow, setOnlyLow] = React.useState(params.get("lowStock") === "1");
  const [page, setPage] = React.useState(1);
  // Another screen can open one product here, for example to change its price.
  const [editing, setEditing] = React.useState<string | null>(params.get("edit"));

  const q = query.trim().toLowerCase();
  const low = items.filter((item) => isLowStock(item.stock_level));
  const found = (onlyLow ? low : items).filter((item) => !q || item.item_name.toLowerCase().includes(q) || item.barcode.startsWith(q));
  found.sort((a, b) => (onlyLow ? a.stock_level - b.stock_level : 0) || a.item_name.localeCompare(b.item_name));
  const edited = items.find((item) => item.id === editing);

  const show = (lowOnly: boolean) => { setOnlyLow(lowOnly); setPage(1); };
  const chip = (active: boolean) => cn("min-h-11 rounded-full border px-4 text-sm font-semibold", active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card");
  function close() {
    setEditing(null);
    if (params.get("edit")) router.replace("/inventory");
  }

  return (
    <div className="grid gap-3">
      <input
        type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }}
        placeholder={t("inventory.search")} aria-label={t("inventory.search")} className="h-12 w-full rounded-xl border border-border bg-card px-3 text-base"
      />
      <div role="group" aria-label={t("inventory.show")} className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={!onlyLow} onClick={() => show(false)} className={chip(!onlyLow)}>{t("inventory.all", { n: items.length })}</button>
        <button type="button" aria-pressed={onlyLow} onClick={() => show(true)} className={chip(onlyLow)}>{t("inventory.low", { n: low.length, limit: LOW_STOCK_BELOW })}</button>
      </div>

      {found.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((item) => (
            <li key={item.id}>
              <button type="button" onClick={() => setEditing(item.id)} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/50">
                <span className="min-w-0 flex-1">
                  <span className="sr-only">{t("item.edit")}: </span>
                  <span className="block break-words text-sm font-semibold">{item.item_name}</span>
                  <span className="block text-xs text-muted-foreground">{rupees(item.price_per_unit)}{item.unit_type ? ` / ${item.unit_type}` : ""}</span>
                </span>
                <span className={cn("shrink-0 text-right text-sm font-semibold tabular-nums", item.stock_level <= 0 ? "text-red-700" : isLowStock(item.stock_level) && "text-amber-800")}>
                  {item.stock_level <= 0 ? t("pos.outOfStock") : quantityText(item.stock_level, item.unit_type)}
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">{t(!items.length ? "inventory.empty" : onlyLow && !q ? "inventory.noneLow" : "inventory.noMatching")}</p>}
      <PaginationBar page={page} totalPages={Math.max(1, Math.ceil(found.length / PAGE_SIZE))} total={found.length} onChange={setPage} />

      {edited ? <EditDialog key={edited.id} item={edited} onClose={close} /> : null}
    </div>
  );
}

function EditDialog({ item, onClose }: { item: StockItem; onClose: () => void }) {
  const { t } = useLocale();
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
          <input type="hidden" name="id" value={item.id} />
          <Field id="edit_item_name" name="item_name" label={t("item.name")} defaultValue={item.item_name} />
          <div className="grid grid-cols-2 gap-3">
            <Field id="edit_stock_level" name="stock_level" inputMode="decimal" autoComplete="off" label={t("item.stock")} defaultValue={String(item.stock_level)} />
            <Field id="edit_unit_type" name="unit_type" label={t("item.unit")} defaultValue={item.unit_type} />
          </div>
          <Field id="edit_price_per_unit" name="price_per_unit" type="number" inputMode="decimal" step="0.01" min="0" label={t("item.price")} defaultValue={String(item.price_per_unit)} />
          <BarcodeField id="edit_barcode" label={t("item.barcode")} initial={item.barcode} itemId={item.id} />
          <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
          <DialogFooter>
            <button type="submit" disabled={pending} className="inline-flex h-12 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">
              {pending ? t("common.saving") : t("common.saveChanges")}
            </button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
