"use client";

import * as React from "react";
import { ScanBarcode } from "lucide-react";

import { BarcodeScannerModal } from "@/components/features/BarcodeScannerModal";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Field, inputClass } from "@/components/ui/field";
import { lookupBarcode } from "@/lib/actions/barcode-lookup";
import { lookup } from "@/lib/actions/catalog";
import { readTypedCode } from "@/lib/barcode";
import { toProduct } from "@/lib/catalog";

/** Barcode box with a scan button. Says so when the shop already sells this barcode. */
export function BarcodeField({ id, label, initial = "", itemId, onName }: {
  id: string;
  label: string;
  initial?: string;
  /** The product being edited, which may of course keep its own barcode. */
  itemId?: string;
  /** Offers a product name found for a new barcode. */
  onName?: (name: string) => void;
}) {
  const { t } = useLocale();
  const [value, setValue] = React.useState(initial);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [notice, setNotice] = React.useState("");
  const checked = React.useRef(initial);

  async function check(raw: string) {
    const code = readTypedCode(raw)?.code ?? "";
    if (code === checked.current) return;
    checked.current = code;
    setNotice("");
    if (!code) return;
    const say = (message: string) => { if (checked.current === code) setNotice(message); };

    const page = await lookup("inventory", code, null, "barcode").catch(() => null);
    const same = (page?.ok ? page.rows : []).map(toProduct).filter((item) => item.id !== itemId);
    if (same.length) return say(t("item.barcodeTaken", { name: same[0].name, n: same[0].stock }));
    if (!onName) return;
    say(t("item.lookingUp"));
    const found = await lookupBarcode(code).catch(() => null);
    if (checked.current !== code) return;
    if (!found?.ok || !found.found) return say(t(found?.ok ? "item.lookupMissing" : "item.lookupFailed"));
    const name = [found.brand, found.name].filter(Boolean).join(" ");
    onName(name);
    say(t("item.lookupFound", { name }));
  }

  return (
    <>
      <Field id={id} label={label}>
        <div className="flex items-center gap-2">
          <input
            id={id} name="barcode" inputMode="numeric" autoComplete="off" placeholder={t("item.barcodeHint")} className={inputClass}
            value={value} onChange={(e) => setValue(e.target.value)} onBlur={() => check(value)}
          />
          <button type="button" onClick={() => setScannerOpen(true)} className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-background/40 px-3 text-sm font-medium text-foreground">
            <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            {t("item.scan")}
          </button>
        </div>
      </Field>
      <div role="status" className="text-xs text-muted-foreground empty:hidden">{notice}</div>
      <BarcodeScannerModal open={scannerOpen} onOpenChange={setScannerOpen} onDetected={(code) => { setValue(code); void check(code); }} />
    </>
  );
}
