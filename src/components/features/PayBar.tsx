"use client";

import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { saveButton } from "@/components/ui/button-styles";
import { rupees } from "@/lib/money";
import type { CartLine } from "@/lib/sale-draft";
import { cn } from "@/lib/utils";

const QUICK = ["cash", "upi"] as const;
type Quick = (typeof QUICK)[number];

/** Two taps closer together than this are one double tap. */
const PAUSE = 500;

/**
 * On phones and small tablets the total, the cart and the two quickest ways to pay stay in reach.
 * The first tap on Cash or UPI only asks. It goes back by itself, or when the cart changes.
 */
export function PayBar({ cart, total, busy, blocked, qrFirst, onPay, onQr, onView }: {
  cart: CartLine[];
  total: number;
  busy: boolean;
  blocked: boolean;
  /** The shop has a UPI ID. UPI opens the QR, and that window asks whether the money came. */
  qrFirst: boolean;
  onPay: (payment: Quick) => void;
  onQr: () => void;
  onView: () => void;
}) {
  const { t } = useLocale();
  const [asked, setAsked] = React.useState<{ payment: Quick; cart: CartLine[] } | null>(null);
  const asking = asked?.cart === cart ? asked.payment : null;
  const question = t("pos.saveAsk", { amount: rupees(total) });

  React.useEffect(() => {
    if (!asked || busy) return;
    const timer = window.setTimeout(() => setAsked(null), 5000);
    return () => window.clearTimeout(timer);
  }, [asked, busy]);

  // The bar comes up over the goods, so a tap at that moment was meant for them.
  const lastTap = React.useRef(0);
  React.useEffect(() => { lastTap.current = performance.now(); }, []);

  function tap(payment: Quick, at: number) {
    const tooSoon = at - lastTap.current < PAUSE;
    lastTap.current = at;
    if (tooSoon) return;
    if (payment === "upi" && qrFirst) {
      setAsked(null); // changed over from Cash
      onQr();
    } else if (asking === payment) onPay(payment);
    else setAsked({ payment, cart });
  }

  return (
    <div role="group" aria-label={t("pos.payment")} data-floating className="sticky bottom-[calc(var(--menu-height)+0.25rem)] z-40 flex gap-1.5 rounded-2xl bg-primary p-1.5 text-primary-foreground lg:hidden">
      <button type="button" onClick={onView} className={cn("rounded-xl px-2 text-left text-xs text-on-deep", asking ? "w-16 shrink-0" : "min-w-0 flex-1")}>
        {asking ? null : (
          <>
            <span className="block break-words text-lg font-semibold leading-tight tabular-nums text-white min-[360px]:text-xl">{rupees(total)}</span>{" "}
            <span className="sr-only min-[360px]:not-sr-only">{t("bill.lines", { n: cart.length })} · </span>
          </>
        )}
        <span className="underline underline-offset-2">{t("pos.review")}</span>
      </button>
      {QUICK.map((payment) => (
        <button
          key={payment} type="button" disabled={!cart.length || busy || blocked} onClick={(e) => tap(payment, e.timeStamp)}
          className={cn(saveButton, "flex-col gap-0 px-1 leading-tight", asking === payment ? "min-w-0 flex-1" : "w-15 shrink-0 sm:w-28")}
        >
          {asking !== payment ? t(`pos.${payment}`) : busy ? t("common.saving") : <><span className="text-xs font-medium">{t(`pos.${payment}`)}</span> {question}</>}
        </button>
      ))}
      <p role="status" className="sr-only">{asking && !busy ? `${question} ${t("pos.tapAgain")}` : null}</p>
    </div>
  );
}
