"use client";

import * as React from "react";
import { useActionState } from "react";
import { ScanBarcode } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { BarcodeScannerModal } from "@/components/features/BarcodeScannerModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { lookupBarcode } from "@/lib/actions/barcode-lookup";
import { quickAddInventoryItem, type ItemState } from "@/lib/actions/inventory";

const PREFILL = ["addItem", "prefillItem", "prefillQty", "prefillUnit", "prefillBarcode"];

export function InventoryQuickAdd() {
  const params = useSearchParams();
  return <QuickAdd key={params.toString()} />;
}

function QuickAdd() {
  const router = useRouter();
  const params = useSearchParams();
  const { t } = useLocale();
  const prefilled = PREFILL.some((key) => params.get(key));
  const [open, setOpen] = React.useState(prefilled);

  function close() {
    setOpen(false);
    if (!prefilled) return;
    const rest = new URLSearchParams(params.toString());
    PREFILL.forEach((key) => rest.delete(key));
    router.replace(rest.size ? `/inventory?${rest}` : "/inventory");
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
      <DialogTrigger asChild>
        <button type="button" className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground">
          {t("inventory.quickAdd")}
        </button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("item.addTitle")}</DialogTitle>
          <DialogDescription>{t("item.addHint")}</DialogDescription>
        </DialogHeader>
        <QuickAddForm
          initial={{
            name: params.get("prefillItem") ?? "", stock: params.get("prefillQty") ?? "",
            unit: params.get("prefillUnit") ?? "", barcode: params.get("prefillBarcode") ?? "",
          }}
          onSaved={close}
        />
      </DialogContent>
    </Dialog>
  );
}

function QuickAddForm({ initial, onSaved }: { initial: { name: string; stock: string; unit: string; barcode: string }; onSaved: () => void }) {
  const { t } = useLocale();
  const [name, setName] = React.useState(initial.name);
  const [barcode, setBarcode] = React.useState(initial.barcode);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [notice, setNotice] = React.useState("");
  const [state, formAction, pending] = useActionState(async (previous: ItemState, form: FormData) => {
    const result = await quickAddInventoryItem(previous, form);
    if (result.ok) onSaved();
    return result;
  }, { ok: false });

  async function applyBarcode(code: string) {
    setBarcode(code);
    setNotice(t("item.lookingUp"));
    const found = await lookupBarcode(code).catch(() => null);
    if (found?.ok && found.found) {
      const label = [found.brand, found.name].filter(Boolean).join(" ");
      setName((typed) => typed || label); // never overwrite what the owner typed
      setNotice(t("item.lookupFound", { name: label }));
    } else {
      setNotice(t(found?.ok ? "item.lookupMissing" : "item.lookupFailed"));
    }
  }

  return (
    <>
      <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-3">
        <Field id="item_name" name="item_name" label={t("item.name")} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
        <div className="grid grid-cols-2 gap-3">
          <Field id="stock_level" name="stock_level" type="number" inputMode="numeric" step="1" min="0" label={t("item.stock")} defaultValue={initial.stock} />
          <Field id="unit_type" name="unit_type" label={t("item.unit")} placeholder={t("item.unitHint")} defaultValue={initial.unit} />
        </div>
        <Field id="price_per_unit" name="price_per_unit" type="number" inputMode="decimal" step="0.01" min="0" label={t("item.price")} />
        <Field id="barcode" label={t("item.barcodeOptional")}>
          <div className="flex items-center gap-2">
            <input id="barcode" name="barcode" inputMode="numeric" autoComplete="off" value={barcode} onChange={(e) => setBarcode(e.target.value)} placeholder={t("item.barcodeHint")} className={inputClass} />
            <button type="button" onClick={() => setScannerOpen(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background/40 px-3 text-sm font-medium text-foreground">
              <ScanBarcode className="h-4 w-4" aria-hidden="true" />
              {t("item.scan")}
            </button>
          </div>
        </Field>
        <div role="status" className="text-xs text-muted-foreground">{notice}</div>

        <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
        <DialogFooter>
          <button type="submit" disabled={pending} className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">
            {pending ? t("common.saving") : t("item.save")}
          </button>
        </DialogFooter>
      </form>
      <BarcodeScannerModal open={scannerOpen} onOpenChange={setScannerOpen} onDetected={applyBarcode} />
    </>
  );
}
