import { BookOpen, Boxes, PackageCheck, ShoppingCart, Store } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";

import { ToDoList } from "@/components/features/ToDoList";
import { FormError } from "@/components/ui/field";
import { getLocale, getTranslate } from "@/lib/i18n/server";
import { rupees } from "@/lib/money";
import { readShopNow } from "@/lib/read-todo";
import { billName } from "@/lib/receipt";
import { readShop } from "@/lib/shop";
import { readBillsSince, readPaymentsSince } from "@/lib/shop-data";
import { collectedSince, creditFacts, salesBetween, stockFacts } from "@/lib/shop-facts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatIst, istDayStart } from "@/lib/time";
import { firstOnes } from "@/lib/todo";
import { cn } from "@/lib/utils";

const big = "flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl text-base font-semibold";
const more = "min-h-11 content-center text-sm font-semibold text-primary underline underline-offset-2";

function Tile({ label, value, children, href }: { label: string; value: string; children?: ReactNode; href?: string }) {
  // Half width on phones when there is only one number to show.
  const inside = <><span className="block text-xs text-muted-foreground">{label}</span><span className="mt-1 block text-2xl font-semibold tabular-nums">{value}</span>{children}</>;
  const look = cn("block rounded-2xl border border-border bg-card p-4", children !== undefined && "col-span-2 sm:col-span-1");
  return href ? <Link href={href} className={`${look} hover:bg-muted/50`}>{inside}</Link> : <div className={look}>{inside}</div>;
}

export default async function TodayPage() {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const now = new Date();
  const dayStart = istDayStart(now);
  const [t, locale, shop, shopNow, bills, payments] = await Promise.all([
    getTranslate(), getLocale(), readShop(db, user.id), readShopNow(db, user.id, now), readBillsSince(db, user.id, istDayStart(now, 6)), readPaymentsSince(db, user.id, dayStart),
  ]);
  const { items, customers, todos, complete } = shopNow;
  const sales = bills && salesBetween(bills, dayStart);
  const collected = payments && collectedSince(payments, dayStart);
  const isNew = items?.length === 0 && customers?.length === 0;
  const today = now.toLocaleDateString(locale === "hi" ? "hi-IN" : "en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" });
  const missing = "–"; // could not be read, which is not the same as zero

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{shop?.name ?? t("nav.today")}</h1>
        <p className="text-sm text-muted-foreground">{today}</p>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Link href="/pos" className={`${big} bg-primary text-primary-foreground`}><ShoppingCart className="h-7 w-7" aria-hidden="true" />{t("nav.sell")}</Link>
        <Link href="/receive/new" className={`${big} border-2 border-primary bg-card text-primary`}><PackageCheck className="h-7 w-7" aria-hidden="true" />{t("receive.title")}</Link>
      </div>

      {!complete || !bills || !payments ? <FormError>{t("today.failed")}</FormError> : null}

      {isNew ? (
        <section className="grid gap-2">
          <h2 className="text-sm font-semibold">{t("today.start")}</h2>
          <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
            {([
              ["/receive/new", PackageCheck, "today.startReceive", "today.startReceiveHint"], ["/inventory?addItem=1", Boxes, "today.startItem", "today.startItemHint"],
              ["/ledger?addCustomer=1", BookOpen, "today.startCustomer", "today.startCustomerHint"], ["/settings", Store, "today.startShop", "today.startShopHint"],
            ] as const).map(([href, Icon, title, hint]) => (
              <li key={href}>
                <Link href={href} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted/50">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <span className="min-w-0"><span className="block text-sm font-semibold">{t(title)}</span><span className="block text-xs text-muted-foreground">{t(hint)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <section className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{t("today.needs")}</h2>
              {todos.length > 3 ? <Link href="/insights" className={more}>{t("today.allNeeds", { n: todos.length })}</Link> : null}
            </div>
            {todos.length ? <ToDoList rows={firstOnes(todos).map((todo) => ({ ...todo, title: t(todo.title.key, todo.title.values), reason: t(todo.reason.key, todo.reason.values) }))} />
              : complete ? <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">{t("today.nothing")}</p> : null}
          </section>

          <section className="grid grid-cols-2 gap-3">
            <Tile label={t("today.sales")} value={sales ? rupees(sales.total) : missing}>
              {sales ? <span className="mt-1 block text-xs text-muted-foreground">{t("sales.split", { cash: rupees(sales.cash), upi: rupees(sales.upi), udhaar: rupees(sales.udhaar) })}</span> : null}
            </Tile>
            <Tile label={t("today.collected")} value={collected ? rupees(collected.total) : missing}>
              {collected ? <span className="mt-1 block text-xs text-muted-foreground">{t("today.collectedSplit", { cash: rupees(collected.cash), upi: rupees(collected.upi) })}</span> : null}
            </Tile>
            <Tile href="/ledger" label={t("ledger.total")} value={customers ? rupees(creditFacts(customers).outstanding) : missing} />
            <Tile href="/inventory" label={t("today.stockValue")} value={items ? rupees(stockFacts(items).value) : missing} />
          </section>

          <section className="grid gap-2">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm font-semibold">{t("today.latestBills")}</h2>
              <Link href="/bills" className={more}>{t("bill.backToList")}</Link>
            </div>
            {bills?.length ? (
              <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
                {bills.slice(0, 3).map((bill) => (
                  <li key={bill.id}>
                    <Link href={`/bills/${bill.id}`} prefetch={false} className="flex min-h-14 items-center justify-between gap-3 px-4 py-2 hover:bg-muted/50">
                      <span><span className="block text-sm font-semibold">{billName(bill, t)}</span><span className="block text-xs text-muted-foreground">{formatIst(bill.created_at)}</span></span>
                      <span className="text-right">
                        <span className={cn("block text-sm font-semibold tabular-nums", bill.cancelled && "text-muted-foreground line-through")}>{rupees(bill.total_amount)}</span>
                        <span className={cn("block text-xs text-muted-foreground", bill.cancelled && "font-semibold text-red-700")}>{bill.cancelled ? t("bill.cancelled") : t(`pos.${bill.payment}`)}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : bills ? <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">{t("today.noBills")}</p> : null}
          </section>
        </>
      )}
    </div>
  );
}
