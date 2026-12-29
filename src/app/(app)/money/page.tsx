import Link from "next/link";
import { redirect } from "next/navigation";

import { BatchForm, CashCount, KeepSeasonal, MonthlyCostsForm, StockCostForm, ThrowAway } from "@/components/features/MoneyActions";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { ShopPicture } from "@/components/shop/ShopPicture";
import { panel, textButton } from "@/components/ui/button-styles";
import { FormError } from "@/components/ui/field";
import { How } from "@/components/ui/how";
import { PageHead } from "@/components/ui/page-head";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { rupees, sumRupees } from "@/lib/money";
import { readMoneyData, readProfit } from "@/lib/money-data";
import { quantityText, toThousandths } from "@/lib/quantity";
import { datedStock, margins, slowStock, stockWorth, type Dated } from "@/lib/shop-money";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDay, istDayStart } from "@/lib/time";
import { cn } from "@/lib/utils";

export const generateMetadata = pageTitle("money.title");

const RANGES = { today: 0, week: 6, month: 29 } as const;
const number = "rounded-2xl bg-card p-4";

export default async function MoneyPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const asked = String((await searchParams).days ?? "");
  const range = asked in RANGES ? (asked as keyof typeof RANGES) : "today";
  const now = new Date();
  const [t, profit, data, other, last] = await Promise.all([
    getTranslate(), readProfit(db, istDayStart(now, RANGES[range]), new Date(now.getTime() + 60_000)), readMoneyData(db, user.id),
    range === "today" ? null : readProfit(db, istDayStart(now), new Date(now.getTime() + 60_000)),
    db.from("cash_counts").select("day,opening,taken_out,counted").eq("owner_id", user.id).order("day", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const today = range === "today" ? profit : other;
  // The drawer starts the day with what was counted last.
  const count = last.data;
  const drawer = count?.day === istDay(now) ? { opening: Number(count.opening), out: Number(count.taken_out), counted: Number(count.counted) } : { opening: Number(count?.counted ?? 0), out: 0, counted: null };
  const days = RANGES[range] + 1;
  const monthly = data?.settings.monthly_costs ?? null;
  const share = monthly === null ? 0 : Math.round((monthly / 30) * days * 100) / 100;

  const worth = data && stockWorth(data.items);
  const slow = data ? slowStock(data.items, now, data.settings.slow_days) : [];
  const dated = data ? datedStock(data.batches, data.items, istDay(now), data.settings.expiry_days) : [];
  const all = data ? margins(data.items) : [];
  const look = all.filter((m) => m.kind === "loss" || m.kind === "low").sort((a, b) => a.percent! - b.percent!);
  const mrps = new Map(data?.batches.flatMap((b) => (b.mrp ? [[b.itemId, b.mrp] as const] : [])));
  const above = data ? data.items.filter((i) => mrps.has(i.id) && i.price > mrps.get(i.id)!) : [];
  const costless = data ? data.items.filter((i) => i.stock > 0 && toThousandths(i.stock) > toThousandths(i.facts.costed)) : [];
  const slowWorth = slow.reduce((sum, s) => sum + (s.worth ?? 0), 0);
  // What the sales were made of, for the picture only. Without a known profit there is nothing to show.
  const cost = profit && profit.gross !== null ? profit.costedSales - profit.gross : -1;
  const parts = profit && profit.gross !== null && profit.gross >= 0 && cost >= 0 && profit.sales > 0
    ? ([["cost", cost, "bg-primary/25"], ["gross", profit.gross, "bg-save"], ["unknown", profit.uncostedSales, "bg-voice"]] as const).filter(([, part]) => part > 0) : null;
  const dateText = (d: Dated) => (d.state === "bestBefore" ? t(d.days < 0 ? "money.bestPast" : "money.bestSoon", { days: Math.abs(d.days) })
    : d.days < 0 ? t("money.expired", { days: -d.days }) : d.days === 0 ? t("money.expiresToday") : t("money.expires", { days: d.days }));

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <PageHead title={t("money.title")} />
      <nav aria-label={t("money.title")} className="flex gap-1 rounded-xl bg-muted">
        {(Object.keys(RANGES) as Array<keyof typeof RANGES>).map((key) => (
          <Link key={key} href={`/money?days=${key}`} prefetch={false} aria-current={key === range ? "page" : undefined}
            className={cn("inline-flex min-h-12 flex-1 items-center justify-center rounded-xl px-3 text-center text-sm font-semibold", key === range && "bg-primary text-primary-foreground")}>{t(`money.${key}`)}</Link>
        ))}
      </nav>

      {profit ? (
        <>
          <section className={panel}>
            <div>
              <h2 className="text-sm text-muted-foreground">{t("money.gross")}</h2>
              <p className="mt-1 break-words text-3xl font-semibold tabular-nums">{profit.gross === null ? t("money.unknown") : rupees(profit.gross)}</p>
              {profit.uncostedSales > 0 ? <p className="mt-1 text-xs font-medium text-check">{profit.gross === null ? t("money.noneKnown") : t("money.partly", { known: rupees(profit.costedSales), all: rupees(profit.sales) })}</p> : null}
              {profit.supplierCredit > 0 ? <p className="mt-1 text-xs text-muted-foreground">{t("money.credit", { amount: rupees(profit.supplierCredit) })}</p> : null}
            </div>
            {parts ? (
              <div aria-hidden="true">
                <div className="flex h-10 gap-0.5 overflow-hidden rounded-xl">
                  {parts.map(([key, part, look]) => <span key={key} className={look} style={{ flexGrow: part, flexBasis: 0 }} />)}
                </div>
                <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  {parts.map(([key, , look]) => <span key={key} className="inline-flex items-center gap-1.5"><span className={cn("h-3 w-3 rounded-sm", look)} />{t(`money.bar.${key}`)}</span>)}
                </p>
              </div>
            ) : null}
            {costless.length ? <Link href="/inventory/setup" className="rounded-2xl border border-voice bg-voice/15 p-4 text-sm font-semibold text-check">{t("setup.missingCost", { n: costless.length })} <span className="underline underline-offset-4">{t("setup.title")}</span></Link> : null}
            {data ? (
              <>
                <div className="border-t border-border pt-3">
                  <h2 className="text-lg font-semibold">{t("money.real")}</h2>
                  {monthly !== null && profit.gross !== null
                    ? <p className={cn("mt-1 text-2xl font-semibold tabular-nums", profit.gross - share - profit.writtenOff < 0 && "text-missing")}>{rupees(sumRupees([profit.gross, -share, -profit.writtenOff]))}</p>
                    : <p className="mt-1 text-sm text-muted-foreground">{t("money.realNeeds")}</p>}
                </div>
                <MonthlyCostsForm key={monthly} value={monthly} />
              </>
            ) : null}
            <How t={t} of={t("money.gross")}>
              <p>{t("money.hint")}</p>
              <p><span className="font-semibold">{t("money.gross")}:</span> {t("money.grossHint")}</p>
              {data && monthly !== null && profit.gross !== null ? <p><span className="font-semibold">{t("money.real")}:</span> {t("money.realHint", { costs: rupees(share), days, lost: rupees(profit.writtenOff) })}</p> : null}
            </How>
          </section>

          <section className="grid items-start gap-3 sm:grid-cols-2">
            <div className={number}>
              <h2 className="text-sm text-muted-foreground">{t("money.sales")}</h2>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{rupees(profit.sales)}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("money.onUdhaar")}: {rupees(profit.udhaar)}</p>
              {profit.writtenOff > 0 ? <p className="mt-1 text-xs text-muted-foreground">{t("money.lost")}: {rupees(profit.writtenOff)}</p> : null}
            </div>
            <div className={number}>
              <h2 className="text-sm text-muted-foreground">{t("money.received")}</h2>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{rupees(profit.received)}</p>
              <p className="mt-1 text-xs text-muted-foreground">{t("dashboard.collectedSplit", { cash: rupees(profit.cash + profit.paidBack.cash), upi: rupees(profit.upi + profit.paidBack.upi) })}</p>
              <How t={t} of={t("money.received")}><p>{t("money.receivedHint", { cash: rupees(profit.cash + profit.paidBack.cash), upi: rupees(profit.upi + profit.paidBack.upi), back: rupees(profit.paidBack.cash + profit.paidBack.upi) })}</p></How>
            </div>
          </section>
        </>
      ) : <FormError>{t("money.notRead")}</FormError>}

      {today ? (
        <section className={panel}>
          <h2 className="text-lg font-semibold">{t("cash.title")}</h2>
          <CashCount key={count?.day} cashIn={sumRupees([today.cash, today.paidBack.cash])} saved={drawer} />
        </section>
      ) : null}

      {data && worth ? (
        <>
          <section className={panel}>
            <div className="flex items-center gap-3"><ShopPicture of="cash" className="h-12 w-14" /><h2 className="text-lg font-semibold">{t("money.blocked")}</h2></div>
            <dl className="grid gap-2 text-sm">
              <div className="flex justify-between gap-3"><dt>{t("money.inStock")}</dt><dd className="text-base font-semibold tabular-nums">{rupees(worth.worth)}</dd></div>
              <div className="flex justify-between gap-3 text-muted-foreground"><dt>{t("money.slowPart")}</dt><dd className="tabular-nums">{rupees(slowWorth)}</dd></div>
              <div className="flex justify-between gap-3"><dt>{t("money.inUdhaar")}</dt><dd className="text-base font-semibold tabular-nums">{rupees(data.outstanding)}</dd></div>
            </dl>
            {worth.unknown ? <p className="text-xs font-medium text-check">{t("money.inStockUnknown", { n: worth.unknown })}</p> : null}
            <p className="text-xs text-muted-foreground">{t("money.notAll")}</p>
            {/* Not money the shop has, so it stands apart from the sums above. */}
            <div className="border-t border-border pt-3 text-sm">
              <p className="flex justify-between gap-3"><span>{t("money.atSellingPrices")}</span><span className="tabular-nums">{rupees(data.sellingValue)}</span></p>
              <p className="mt-1 text-xs text-muted-foreground">{t("money.sellingNote")}</p>
            </div>
          </section>

          <section className={panel}>
            <h2 className="text-lg font-semibold">{t("money.slow")}</h2>
            {slow.length ? (
              <ul className="grid gap-2">
                {slow.slice(0, 30).map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-3 border-t border-border pt-2 text-sm">
                    <GoodsPicture name={s.name} />
                    <span className="min-w-0 flex-1 basis-48"><Link href={`/plan/item/${s.id}`} prefetch={false} className="flex min-h-11 items-center break-words font-semibold">{s.name}</Link>
                      <span className="text-xs text-muted-foreground">{t(s.why === "slow" ? "money.slowLine" : "money.neverLine", { n: quantityText(s.stock, s.unit), days: s.days })} · {s.worth === null ? t("money.worthUnknown") : t("money.worth", { amount: rupees(s.worth) })}</span></span>
                    <KeepSeasonal id={s.id} name={s.name} />
                  </li>
                ))}
              </ul>
            ) : <p className="text-sm">{t("money.slowNone")}</p>}
            <How t={t} of={t("money.slow")}><p>{t("money.slowHint", { n: data.settings.slow_days })}</p></How>
          </section>

          <section className={panel}>
            <h2 className="text-lg font-semibold">{t("money.dates")}</h2>
            {dated.length ? (
              <>
                <ul className="grid gap-2">
                  {dated.slice(0, 40).map((d) => (
                    <li key={d.id} className="flex items-center gap-3 border-t border-border pt-2 text-sm">
                      <GoodsPicture name={d.name} />
                      <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{d.name}{d.label ? ` · ${d.label}` : ""}</span>
                        <span className={cn("text-xs", d.state === "expired" ? "font-semibold text-missing" : "text-muted-foreground")}>{quantityText(d.remaining, d.unit)} · {dateText(d)} {d.state === "expired" ? t("money.cannotSell") : ""}</span></span>
                      {d.state === "soon" ? null : <ThrowAway row={d} />}
                    </li>
                  ))}
                </ul>
                <p className="text-xs text-muted-foreground">{t("money.atRisk", { amount: rupees(dated.reduce((sum, d) => sum + (d.worth ?? 0), 0)) })}</p>
              </>
            ) : <p className="text-sm">{t("money.datesNone")}</p>}
            {data.items.length ? <BatchForm items={data.items.filter((i) => i.stock > 0).map(({ id, name }) => ({ id, name }))} /> : null}
          </section>

          <section className={panel}>
            <h2 className="text-lg font-semibold">{t("money.margins")}</h2>
            {look.length || above.length ? (
              <ul className="grid gap-2 text-sm">
                {look.slice(0, 30).map((m) => (
                  <li key={m.id} className="border-t border-border pt-2"><Link href={`/inventory?edit=${m.id}`} prefetch={false} className="flex min-h-11 items-center break-words font-semibold">{m.name}</Link>
                    <span className={cn("text-xs", m.kind === "loss" ? "font-semibold text-missing" : "text-muted-foreground")}>{m.kind === "loss" ? t("money.loss", { each: rupees(-m.each!), cost: rupees(m.cost), price: rupees(m.price) }) : t("money.low", { percent: m.percent!, cost: rupees(m.cost), price: rupees(m.price) })}</span></li>
                ))}
                {above.map((i) => <li key={`mrp-${i.id}`} className="border-t border-border pt-2"><Link href={`/inventory?edit=${i.id}`} prefetch={false} className="flex min-h-11 items-center break-words font-semibold">{i.name}</Link><span className="text-xs font-semibold text-missing">{t("money.aboveMrp", { price: rupees(i.price), mrp: rupees(mrps.get(i.id)) })}</span></li>)}
              </ul>
            ) : <p className="text-sm">{t("money.marginsNone")}</p>}
            {costless.length ? (
              <details>
                <summary className={cn(textButton, "cursor-pointer content-center")}>{t("money.noCost", { n: costless.length })}</summary>
                <ul className="grid gap-3">
                  {costless.slice(0, 50).map((i) => (
                    <li key={i.id} className="border-t border-border pt-2"><details><summary className="min-h-11 cursor-pointer content-center break-words text-sm font-medium">{i.name}</summary><StockCostForm id={i.id} n={(toThousandths(i.stock) - toThousandths(i.facts.costed)) / 1000} unit={i.unit} /></details></li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        </>
      ) : <FormError>{t("money.notRead")}</FormError>}
    </div>
  );
}
