"use client";

import * as React from "react";

import { useCatalog } from "@/components/features/useCatalog";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { inputClass } from "@/components/ui/field";
import { toProduct, type Page, type Product } from "@/lib/catalog";
import { rupees } from "@/lib/money";
import { quantityText } from "@/lib/quantity";

const button = "inline-flex min-h-12 items-center justify-center rounded-xl border border-primary bg-card px-4 text-sm font-semibold text-primary";

/** Finds one of the shop's own products by name or barcode. */
export function ProductPicker({ title, hint, products, onPick, onNew, onClose }: {
  title: string;
  hint: string;
  products: Page;
  onPick: (product: Product) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const [query, setQuery] = React.useState("");
  const found = useCatalog("inventory", query, products);
  const items = found.rows.map(toProduct);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="break-words">{hint}</DialogDescription>
        </DialogHeader>
        <div className="mt-4 grid gap-3">
          <input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("pos.searchProducts")} aria-label={t("pos.searchProducts")} className={inputClass} />
          <ul className="grid max-h-[40dvh] gap-2 overflow-y-auto">
            {items.map((item) => (
              <li key={item.id}>
                <ProductButton item={item} onPick={onPick} />
              </li>
            ))}
          </ul>
          {found.loading ? <p role="status" className="text-sm text-muted-foreground">{t("pos.loadingProducts")}</p> : null}
          {found.failed ? <button type="button" onClick={found.retry} className={button}>{t("pos.retryStock")}</button> : null}
          {!found.loading && !found.failed && !items.length ? <p className="text-sm text-muted-foreground">{t("pos.noMatches")}</p> : null}
          {found.next ? <button type="button" onClick={found.more} className={button}>{t("pos.moreProducts")}</button> : null}
          <button type="button" onClick={onNew} className={button}>{t("receive.isNew")}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ProductButton({ item, onPick }: { item: Product; onPick: (item: Product) => void }) {
  const { t } = useLocale();
  return (
    <button type="button" onClick={() => onPick(item)} className="flex min-h-12 w-full items-center gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm">
      <GoodsPicture name={item.name} />
      <span className="min-w-0 flex-1"><span className="font-semibold">{item.name}</span><br /><span className="text-xs text-muted-foreground">{t("pos.stockLeft", { n: quantityText(item.stock, item.unit) })}</span></span>
      <span className="shrink-0 tabular-nums">{rupees(item.price)}{item.unit ? ` / ${item.unit}` : ""}</span>
    </button>
  );
}
