import Link from "next/link";

import type { SavedBill } from "@/lib/bills";
import type { Translate } from "@/lib/i18n/dictionary";
import { rupees } from "@/lib/money";
import { billName } from "@/lib/receipt";
import { formatIst } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Saved bills, newest first. Each one opens. */
export function BillList({ bills, t }: { bills: SavedBill[]; t: Translate }) {
  return (
    <ul className="-mx-4 divide-y divide-border border-y border-border md:mx-0">
      {bills.map((bill) => (
        <li key={bill.id}>
          <Link href={`/bills/${bill.id}`} prefetch={false} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/50 md:px-2">
            <span className="min-w-0">
              <span className="block text-sm font-semibold">{billName(bill, t)}{bill.customer ? ` · ${bill.customer.name}` : ""}</span>
              <span className="block text-xs text-muted-foreground">{formatIst(bill.savedAt, t("lang"))} · {t("bill.lines", { n: bill.lines.length })}</span>
            </span>
            <span className="shrink-0 text-right">
              <span className={cn("block text-base font-semibold tabular-nums", bill.cancelled && "text-muted-foreground line-through")}>{rupees(bill.total)}</span>
              <span className={cn("block text-xs text-muted-foreground", bill.payment === "udhaar" && "text-check", bill.cancelled && "font-semibold text-missing")}>
                {bill.cancelled ? t("bill.cancelled") : t(`pos.${bill.payment}`)}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
