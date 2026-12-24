"use client";

import * as React from "react";
import { Download, MessageCircle, Share2 } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { FormError } from "@/components/ui/field";
import type { SavedBill } from "@/lib/bills";
import { whatsappLink } from "@/lib/phone";
import { billName, receiptText } from "@/lib/receipt";
import type { Shop } from "@/lib/shop";

const never = () => () => {};
function canShareFiles() {
  try {
    return Boolean(navigator.canShare?.({ files: [new File(["x"], "bill.pdf", { type: "application/pdf" })] }));
  } catch {
    return false;
  }
}

const button = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60";
const plain = `${button} border border-border bg-card text-foreground`;

/**
 * Send, share or keep a saved bill. The bill is already safe in the database, so
 * nothing here can change it, and a failure only means trying again.
 */
export function ReceiptActions({ bill, shop }: { bill: SavedBill; shop: Shop | null }) {
  const { t } = useLocale();
  const sharing = React.useSyncExternalStore(never, canShareFiles, () => false);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  async function makePdf(then: (file: File) => Promise<void> | void) {
    setBusy(true);
    setFailed(false);
    try {
      const { receiptFile } = await import("@/lib/receipt-file");
      await then(await receiptFile(bill, shop, t));
    } catch (error) {
      // Closing the phone's share menu is a choice, not a failure.
      if ((error as { name?: string })?.name !== "AbortError") setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  const share = () => makePdf((file) => navigator.share({ files: [file], title: billName(bill, t) }));
  const download = () => makePdf((file) => {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  });

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        {sharing ? (
          <button type="button" disabled={busy} onClick={share} className={`${button} col-span-2 bg-primary text-primary-foreground`}>
            <Share2 className="h-4 w-4" aria-hidden="true" />{t("sale.share")}
          </button>
        ) : null}
        <a
          href={whatsappLink(receiptText(bill, shop, t), bill.customer?.phone)} target="_blank" rel="noreferrer"
          className={sharing ? plain : `${button} bg-primary text-primary-foreground`}
        >
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />{t("sale.whatsapp")}
        </a>
        <button type="button" disabled={busy} onClick={download} className={plain}>
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />{t("sale.download")}
        </button>
      </div>
      <FormError>{failed ? t("sale.pdfFailed") : null}</FormError>
    </div>
  );
}
