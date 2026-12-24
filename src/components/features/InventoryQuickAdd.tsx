"use client";

import * as React from "react";
import { useActionState } from "react";
import { motion } from "framer-motion";
import { useRouter, useSearchParams } from "next/navigation";

import { ScanBarcode } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { BarcodeScannerModal } from "@/components/features/BarcodeScannerModal";
import { quickAddInventoryItem } from "@/lib/actions/inventory";
import { lookupBarcode } from "@/lib/actions/barcode-lookup";
import { useLocale } from "@/components/providers/LocaleProvider";

const initialState: { ok: boolean; error?: string } = { ok: false };

export function InventoryQuickAdd() {
  const params = useSearchParams();
  return <QuickAddForm key={params.toString()} />;
}

function QuickAddForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useLocale();
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [barcode, setBarcode] = React.useState("");
  const [scannedName, setScannedName] = React.useState("");
  const [lookupNotice, setLookupNotice] = React.useState<string | null>(null);
  const [lookingUp, setLookingUp] = React.useState(false);

  const prefillItem = searchParams.get("prefillItem") ?? "";
  const prefillQty = searchParams.get("prefillQty") ?? "";
  const prefillUnit = searchParams.get("prefillUnit") ?? "";
  const hasPrefill = Boolean(searchParams.get("addItem") === "1" || prefillItem || prefillQty || prefillUnit);

  const [open, setOpen] = React.useState(hasPrefill);
  const [state, formAction, pending] = useActionState(async (previous: typeof initialState, form: FormData) => {
    const result = await quickAddInventoryItem(previous, form);
    if (result.ok) {
      setOpen(false);
      setBarcode("");
      setScannedName("");
      setLookupNotice(null);
      if (hasPrefill) {
        const params = new URLSearchParams(searchParams.toString());
        params.delete("addItem");
        params.delete("prefillItem");
        params.delete("prefillQty");
        params.delete("prefillUnit");
        router.replace(params.toString() ? `/inventory?${params.toString()}` : "/inventory");
      }
    }
    return result;
  }, initialState);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          type="button"
          className="inline-flex h-9 items-center justify-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground shadow-lg shadow-primary/20"
        >
          {t("inventory.quickAdd")}
        </motion.button>
      </DialogTrigger>

      <DialogContent>
        <DialogHeader>
          <DialogTitle>Quick Add Inventory</DialogTitle>
          <DialogDescription>Manually add an item instantly.</DialogDescription>
        </DialogHeader>

        <form action={formAction} className="grid gap-3">
          <div className="grid gap-2">
            <label htmlFor="item_name" className="text-sm font-medium">
              Item Name
            </label>
            <input
              id="item_name"
              name="item_name"
              required
              defaultValue={prefillItem || scannedName}
              key={`name-${prefillItem}-${scannedName}`}
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <label htmlFor="stock_level" className="text-sm font-medium">
                Stock Level
              </label>
              <input
                id="stock_level"
                name="stock_level"
                type="number"
                step="1"
                defaultValue={prefillQty || 0}
                key={`qty-${prefillQty}`}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="unit_type" className="text-sm font-medium">
                Unit
              </label>
              <input
                id="unit_type"
                name="unit_type"
                placeholder="kg / pcs / l"
                defaultValue={prefillUnit}
                key={`unit-${prefillUnit}`}
                className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
              />
            </div>
          </div>

          <div className="grid gap-2">
            <label htmlFor="price_per_unit" className="text-sm font-medium">
              Price per Unit
            </label>
            <input
              id="price_per_unit"
              name="price_per_unit"
              type="number"
              step="0.01"
              defaultValue={0}
              className="h-10 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="barcode" className="text-sm font-medium">
              Barcode (optional)
            </label>
            <div className="flex items-center gap-2">
              <input
                id="barcode"
                name="barcode"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Scan or type"
                className="h-10 flex-1 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none ring-offset-background transition focus-visible:ring-2 focus-visible:ring-primary/60 focus-visible:ring-offset-2"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background/40 px-3 text-sm font-medium text-foreground"
                aria-label="Scan barcode"
              >
                <ScanBarcode className="h-4 w-4" />
                Scan
              </button>
            </div>
            {lookingUp ? (
              <div className="text-xs text-muted-foreground">Looking up product...</div>
            ) : lookupNotice ? (
              <div className="text-xs text-muted-foreground">{lookupNotice}</div>
            ) : null}
          </div>

          {state.error ? <div className="text-sm text-destructive">{state.error}</div> : null}

          <DialogFooter>
            <motion.button
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              type="submit"
              disabled={pending}
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
            >
              {pending ? "Saving..." : "Save Item"}
            </motion.button>
          </DialogFooter>
        </form>
      </DialogContent>

      <BarcodeScannerModal
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onDetected={(code) => {
          setBarcode(code);
          setScannedName("");
          setLookupNotice(null);
          setLookingUp(true);

          lookupBarcode(code)
            .then((res) => {
              if (res.ok && res.found) {
                setScannedName(res.name);
                setLookupNotice(
                  `Found: ${res.name}${res.brand ? ` (${res.brand})` : ""} - check price & stock before saving.`,
                );
              } else if (res.ok) {
                setLookupNotice("Barcode captured. Not in the public product database - enter details manually.");
              } else {
                setLookupNotice(res.error);
              }
            })
            .finally(() => setLookingUp(false));
        }}
      />
    </Dialog>
  );
}
