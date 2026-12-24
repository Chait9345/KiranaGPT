"use client";

import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormError, inputClass } from "@/components/ui/field";
import type { Product } from "@/lib/catalog";
import { lineAmount, rupees } from "@/lib/money";
import { quantityText, readQuantity, smallUnit } from "@/lib/quantity";

const LOOSE = [0.1, 0.25, 0.5, 1, 2, 5];
const WHOLE = [1, 2, 3, 5, 10, 12];

/** "How much?" Quick weights for loose goods, counts for packs, or any typed amount. */
export function QuantitySheet({ item, quantity, suggested, onSave, onClose }: {
  item: Product;
  /** What is in the cart already, if anything. */
  quantity: number;
  /** An amount the owner said out loud. It is typed in, ready to check. */
  suggested?: number;
  onSave: (quantity: number) => void;
  onClose: () => void;
}) {
  const { t } = useLocale();
  const small = smallUnit(item.unit);
  const start = suggested ?? quantity;
  const inSmall = small !== null && start < 1;
  const [unit, setUnit] = React.useState<string>(inSmall ? small : item.unit);
  const [typed, setTyped] = React.useState(start ? String(inSmall ? Math.round(start * 1000) : start) : "");
  const [error, setError] = React.useState<string | null>(null);

  function read(): number | null {
    if (unit !== small) return readQuantity(typed, item.unit);
    const whole = readQuantity(typed, "");
    return whole === null ? null : whole / 1000;
  }

  function choose(amount: number | null) {
    if (amount === null) return setError(t(small ? "qty.invalidLoose" : "qty.invalidWhole"));
    if (amount > item.stock) return setError(t("qty.onlyLeft", { n: quantityText(item.stock, item.unit) }));
    onSave(amount);
  }

  const amount = read();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>
            {rupees(item.price)}{item.unit ? ` / ${item.unit}` : ""} · {t("pos.stockLeft", { n: quantityText(item.stock, item.unit) })}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {(small ? LOOSE : WHOLE).map((n) => (
            <button
              key={n} type="button" disabled={n > item.stock} onClick={() => choose(n)}
              className="min-h-14 rounded-xl border border-border bg-muted px-2 text-sm font-semibold disabled:opacity-40"
            >
              {quantityText(n, small ? item.unit : "")}
              <span className="block text-xs font-normal text-muted-foreground">{rupees(lineAmount(item.price, n))}</span>
            </button>
          ))}
        </div>

        <form noValidate className="mt-4 grid gap-2" onSubmit={(event) => { event.preventDefault(); choose(amount); }}>
          <label htmlFor="quantity" className="text-sm font-medium">{t("qty.type")}</label>
          <div className="flex gap-2">
            <input
              id="quantity" autoComplete="off" inputMode={small && unit !== small ? "decimal" : "numeric"} value={typed}
              onChange={(e) => { setTyped(e.target.value); setError(null); }} className={`${inputClass} h-12 text-base`}
            />
            {small ? (
              <div role="group" aria-label={t("item.unit")} className="flex shrink-0 rounded-xl border border-border bg-muted p-1">
                {[small, item.unit].map((u) => (
                  <button key={u} type="button" aria-pressed={u === unit} onClick={() => { setUnit(u); setError(null); }}
                    className="min-w-12 rounded-lg px-3 text-sm font-semibold text-muted-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground">{u}</button>
                ))}
              </div>
            ) : null}
          </div>
          <FormError>{error}</FormError>
          <button type="submit" className="inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
            {t(quantity ? "qty.update" : "qty.add")}{amount ? ` · ${quantityText(amount, item.unit)} · ${rupees(lineAmount(item.price, amount))}` : ""}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
