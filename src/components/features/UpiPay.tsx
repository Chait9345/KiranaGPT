"use client";

import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { saveButton } from "@/components/ui/button-styles";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { rupees } from "@/lib/money";
import type { Shop } from "@/lib/shop";
import { qrPath, upiLink } from "@/lib/upi";

/** The amount as a QR. Nothing is saved until the owner has seen the money arrive and says so. */
export function UpiPay({ shop, amount, busy, onReceived, onClose }: { shop: Shop; amount: number; busy: boolean; onReceived: () => void; onClose: () => void }) {
  const { t } = useLocale();
  // The second tap of a double tap on "UPI" must not save the bill, and must not close this window.
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), 500);
    return () => window.clearTimeout(timer);
  }, []);
  const { size, path } = qrPath(upiLink({ id: shop.upiId, name: shop.name, amount, note: shop.name }));
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent onPointerDownOutside={(event) => { if (!ready) event.preventDefault(); }}>
        <DialogHeader>
          <DialogTitle>{t("upi.title")}</DialogTitle>
          <DialogDescription className="break-all">{t("upi.hint", { name: shop.name, id: shop.upiId })}</DialogDescription>
        </DialogHeader>
        <div className="mt-3 grid justify-items-center gap-3 text-center">
          <p className="text-3xl font-semibold tabular-nums">{rupees(amount)}</p>
          <svg role="img" aria-label={t("upi.title")} viewBox={`-4 -4 ${size + 8} ${size + 8}`} shapeRendering="crispEdges" className="w-full max-w-[min(16rem,45dvh)] rounded-2xl bg-white"><path d={path} fill="#000" /></svg>
          <p className="text-sm text-muted-foreground">{t("upi.check")}</p>
          <button type="button" disabled={busy || !ready} onClick={onReceived} className={`${saveButton} w-full`}>{busy ? t("common.saving") : t("upi.received", { amount: rupees(amount) })}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
