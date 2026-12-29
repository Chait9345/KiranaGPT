"use client";

import * as React from "react";
import Link from "next/link";
import { Camera, Package, Receipt, UserPlus } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { ShopImage } from "@/components/shop/ShopScene";
import { ToDoList } from "@/components/features/ToDoList";
import { panel } from "@/components/ui/button-styles";
import { FormError } from "@/components/ui/field";
import { PageHead } from "@/components/ui/page-head";
import { leaveDemoShop } from "@/lib/actions/demo";
import { forgetDrafts } from "@/lib/draft-store";
import { rupees } from "@/lib/money";
import type { SalesTotals } from "@/lib/shop-facts";
import type { ToDoRow } from "@/lib/todo";
import { cn } from "@/lib/utils";

const notice = "rounded-2xl border border-primary/30 bg-primary/5 p-4";
const more = "inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-sm font-semibold text-primary";

/** One of today's numbers. It opens the screen the number comes from. */
function Figure({ href, label, value, look, wide, children }: { href: string; label: string; value: string; /** Something here needs a look. */ look?: boolean; wide?: boolean; children?: React.ReactNode }) {
  return (
    <Link href={href} prefetch={false} className={cn("min-h-14 rounded-xl border-l-4 bg-background px-3 py-2 text-foreground", look ? "border-voice" : "border-leaf", wide && "col-span-2")}>
      <span className="block text-xs leading-snug text-muted-foreground">{label}</span>
      <span className={cn("block break-words font-semibold leading-tight tabular-nums", wide ? "text-2xl" : "text-lg")}>{value}</span>
      {children}
    </Link>
  );
}

export function DashboardEliteGrid(props: {
  /** Made-up goods and people, opened without signing up. */
  isDemo: boolean;
  shopName: string;
  /** Deliveries with something still due. null when the read failed, like the numbers below. */
  goodsDue: number | null;
  isNewShop: boolean;
  lowStock: number | null;
  outstanding: number | null;
  /** Today, in shop time. */
  sales: SalesTotals | null;
  collected: { total: number; cash: number; upi: number } | null;
  todos: { first: ToDoRow[]; all: number; complete: boolean };
  outlook: React.ReactNode;
  recentBills: React.ReactNode;
}) {
  const { t } = useLocale();
  const { lowStock, outstanding, goodsDue, sales, collected, todos } = props;

  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHead title={t("nav.home")} className="max-md:pb-0">
        <div className="mt-2 grid grid-cols-1 items-center md:grid-cols-2 md:gap-6">
          <div className="grid grid-cols-2 gap-2">
            <Link href="/pos" className="col-span-2 mb-1 inline-flex min-h-14 items-center justify-center gap-2 rounded-xl bg-background px-4 text-lg font-semibold text-primary">
              <Receipt className="h-5 w-5" aria-hidden="true" />
              {t("sale.newSale")}
            </Link>
            <Figure wide href="/bills" label={t("dashboard.salesToday")} value={sales ? rupees(sales.total) : "–"}>
              {sales ? <span className="mt-0.5 block text-xs text-muted-foreground">{t("insights.split", { cash: rupees(sales.cash), upi: rupees(sales.upi), udhaar: rupees(sales.udhaar) })}</span> : null}
            </Figure>
            <Figure wide href="/ledger" label={t("insights.outstanding")} value={outstanding === null ? "–" : rupees(outstanding)}>
              {collected ? (
                <span className="mt-0.5 block text-xs text-muted-foreground">
                  <span>{t("dashboard.collectedToday")}</span> <span className="font-semibold text-foreground">{rupees(collected.total)}</span>
                  {collected.total > 0 ? <span className="block">{t("dashboard.collectedSplit", { cash: rupees(collected.cash), upi: rupees(collected.upi) })}</span> : null}
                </span>
              ) : null}
            </Figure>
            <Figure href="/inventory?lowStock=1" label={t("dashboard.lowStock")} value={lowStock === null ? "–" : String(lowStock)} look={Boolean(lowStock)} />
            <Figure href="/receive" label={t("home.goodsDue")} value={goodsDue === null ? "–" : String(goodsDue)} look={Boolean(goodsDue)} />
          </div>
          {/* On a phone only the sign and the counter show, over the edge of the page, so the name stays large enough to read. */}
          <div className="max-md:-mx-4 max-md:mt-3 max-md:aspect-[9/4] max-md:max-h-48 max-md:overflow-hidden">
            <ShopImage name={props.shopName} sizes="(min-width: 48rem) 40vw, 115vw" className="max-md:-ml-[11%] max-md:w-[115%] max-[22.4rem]:-ml-[18%] max-[22.4rem]:w-[130%]" />
          </div>
        </div>
      </PageHead>

      <FormError>{lowStock === null ? t("dashboard.stockFailed") : null}</FormError>
      <FormError>{outstanding === null ? t("dashboard.customersFailed") : null}</FormError>
      <FormError>{sales && collected ? null : t("dashboard.salesFailed")}</FormError>
      {props.isDemo ? (
        <section className={notice}>
          <h2 className="text-sm font-semibold tracking-tight">{t("demo.notice")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("demo.noticeText")}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href="/receive/new" className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-primary-foreground">
              <Camera className="h-4 w-4" aria-hidden="true" />
              {t("demo.bill")}
            </Link>
            <Link href="/pos" className="inline-flex min-h-12 items-center rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground">{t("demo.sell")}</Link>
            <form action={leaveDemoShop} onSubmit={forgetDrafts}>
              <button type="submit" className="inline-flex min-h-12 items-center rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground">{t("demo.leave")}</button>
            </form>
          </div>
        </section>
      ) : null}
      {props.isNewShop ? (
        <section className={notice}>
          <div className="text-sm font-semibold tracking-tight">{t("dashboard.welcomeToKiranaGpt")}</div>
          <div className="mt-1 text-sm text-muted-foreground">{t("dashboard.emptyShopMessage")}</div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href="/inventory?addItem=1"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              <Package className="h-4 w-4" />
              {t("dashboard.addFirstItem")}
            </Link>
            <Link
              href="/receive/new"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground"
            >
              <Camera className="h-4 w-4" />
              {t("receive.new")}
            </Link>
            <Link
              href="/ledger?addCustomer=1"
              className="inline-flex min-h-12 items-center gap-2 rounded-xl border border-border bg-card px-4 text-sm font-medium text-foreground"
            >
              <UserPlus className="h-4 w-4" />
              {t("dashboard.addFirstCustomer")}
            </Link>
          </div>
        </section>
      ) : null}

      {props.isNewShop ? null : (
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <section className={panel}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{t("dashboard.needsYou")}</h2>
                <div className="text-xs text-muted-foreground">{t("dashboard.needsYouHint")}</div>
              </div>
              {todos.all > todos.first.length ? <Link href="/insights" className={more}>{t("dashboard.viewAll")} ({todos.all})</Link> : null}
            </div>
            {todos.first.length ? <ToDoList rows={todos.first} />
              : todos.complete ? <div className="text-sm text-muted-foreground">{t("dashboard.nothingWaiting")}</div> : null}
          </section>
          {props.outlook}
        </div>
      )}

      <section aria-labelledby="recent-bills" className="grid grid-cols-1 gap-2">
        <div className="flex items-center justify-between gap-3">
          <h2 id="recent-bills" className="text-lg font-semibold">{t("dashboard.recentBills")}</h2>
          <Link href="/bills" className={more}>{t("dashboard.viewAll")}</Link>
        </div>
        {props.recentBills}
      </section>
    </div>
  );
}
