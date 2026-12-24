import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ToDoList } from "@/components/features/ToDoList";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/field";
import type { AiCall } from "@/lib/ai";
import { logAi } from "@/lib/ai-access";
import { pickWithAi } from "@/lib/dimaag-ai";
import type { Translate } from "@/lib/i18n/dictionary";
import { getLocale, getTranslate } from "@/lib/i18n/server";
import { rupees } from "@/lib/money";
import { whatsappLink, whatsappNumber } from "@/lib/phone";
import { readShopNow } from "@/lib/read-todo";
import { readBillsSince } from "@/lib/shop-data";
import { creditFacts, LOW_STOCK_BELOW, overdue, salesBetween, stockFacts, type Bill, type SalesTotals } from "@/lib/shop-facts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDayStart } from "@/lib/time";
import { firstOnes, todoRow, type ToDo, type ToDoRow } from "@/lib/todo";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

async function FirstJobs({ todos, bills, now, log }: { todos: ToDo[]; bills: Bill[]; now: Date; log: (call: AiCall) => void }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslate()]);
  const picks = await pickWithAi(todos, bills, locale, now, log).catch(() => []);
  const rows = picks.length ? picks.map(({ todo, reason }) => ({ ...todoRow(todo, t), ...(reason ? { reason } : {}) })) : firstOnes(todos).map((todo) => todoRow(todo, t));
  return (
    <>
      <p className="mt-1 text-xs text-muted-foreground">{t(picks.length ? "insights.byAi" : "insights.noAi")}</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => <Suggestion key={row.id} row={row} t={t} />)}
      </div>
    </>
  );
}

const urgencyLook: Record<ToDo["urgency"], { card: string; badge: string }> = {
  high: { card: "border-red-300", badge: "bg-red-100 text-red-700" },
  medium: { card: "border-amber-300", badge: "bg-amber-100 text-amber-800" },
  low: { card: "border-emerald-200", badge: "bg-emerald-100 text-emerald-800" },
};

function Suggestion({ row, t }: { row: ToDoRow; t: Translate }) {
  const look = urgencyLook[row.urgency];
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border bg-white p-4 shadow-sm", look.card)}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold tracking-tight text-foreground">{row.title}</h3>
          <p className="mt-1 break-words text-xs text-muted-foreground">{row.reason}</p>
        </div>
        <span className={cn("shrink-0 rounded-full px-2 py-1 text-[11px] font-medium", look.badge)}>{t(`insights.${row.urgency}`)}</span>
      </div>
      <div className="mt-3">
        <Link href={row.href} prefetch={false} className="inline-flex h-9 items-center justify-center rounded-xl bg-emerald-100 px-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
          {t(`todo.go.${row.kind}`)}
        </Link>
      </div>
    </div>
  );
}

const number = "rounded-2xl border border-border bg-card p-4";

function DayCard({ label, sales, t }: { label: string; sales: SalesTotals; t: Translate }) {
  return (
    <div className={number}>
      <div className="text-xs text-muted-foreground">{label} · {t("insights.bills", { n: sales.bills })}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{rupees(sales.total)}</div>
      <div className="mt-1 text-xs text-muted-foreground">{t("insights.split", { cash: rupees(sales.cash), upi: rupees(sales.upi), udhaar: rupees(sales.udhaar) })}</div>
    </div>
  );
}

export default async function InsightsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const t = await getTranslate();
  const now = new Date();
  const [{ items, customers, todos, complete }, bills] = await Promise.all([
    readShopNow(supabase, user.id, now),
    readBillsSince(supabase, user.id, istDayStart(now, 6)),
  ]);

  if (!items || !customers || !bills) {
    return (
      <Card>
        <CardHeader><CardTitle as="h1">{t("insights.title")}</CardTitle></CardHeader>
        <CardContent><FormError>{t("error.shopData")}</FormError></CardContent>
      </Card>
    );
  }

  const low = stockFacts(items).low.length;
  const quiet = overdue(customers, now).slice(0, 5);

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle as="h1">{t("insights.title")}</CardTitle>
          <CardDescription>{t("insights.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <DayCard label={t("insights.today")} sales={salesBetween(bills, istDayStart(now))} t={t} />
            <DayCard label={t("insights.yesterday")} sales={salesBetween(bills, istDayStart(now, 1), istDayStart(now))} t={t} />
            <DayCard label={t("insights.week")} sales={salesBetween(bills, istDayStart(now, 6))} t={t} />
            <div className={number}>
              <div className="text-xs text-muted-foreground">{t("insights.lowStock")}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{low}</div>
              <Link href="/inventory?lowStock=1" className="mt-1 inline-block text-xs font-semibold text-primary underline underline-offset-2">
                {t("insights.lowStockCount", { n: low, limit: LOW_STOCK_BELOW })}
              </Link>
            </div>
            <div className={cn(number, "sm:max-lg:col-span-2")}>
              <div className="text-xs text-muted-foreground">{t("insights.outstanding")}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{rupees(creditFacts(customers).outstanding)}</div>
            </div>
          </div>

          <section className="mt-4 rounded-2xl border border-primary/35 bg-primary/5 p-5">
            <h2 className="text-sm font-semibold text-primary">{t("insights.priorityAlert")}</h2>
            <div className="mt-2 grid gap-2">
              {quiet.length ? quiet.map((c) => {
                const message = t("ledger.reminderMessage", { name: c.customer_name, amount: rupees(c.total_debt) });
                return (
                  <div key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/50 px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{c.customer_name}</div>
                      <div className="text-xs text-muted-foreground">{t("insights.owes", { amount: rupees(c.total_debt) })}</div>
                    </div>
                    {whatsappNumber(c.phone) ? (
                      <a href={whatsappLink(message, c.phone)} target="_blank" rel="noreferrer" className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground">
                        {t("insights.nudge")}
                      </a>
                    ) : (
                      <span className="text-sm text-muted-foreground">{t(c.phone.trim() ? "ledger.checkPhone" : "insights.missingPhone")}</span>
                    )}
                  </div>
                );
              }) : <div className="text-sm text-muted-foreground">{t("insights.noAlerts")}</div>}
            </div>
          </section>

          <section className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <h2 className="text-sm font-semibold text-emerald-700">{t("insights.dimaagAi")}</h2>
            {complete ? null : <div className="mt-3"><FormError>{t("error.shopData")}</FormError></div>}
            {todos.length ? (
              // The numbers above show at once. Only this part waits for the AI.
              <Suspense fallback={<p role="status" className="mt-3 text-sm text-muted-foreground">{t("insights.thinking")}</p>}>
                <FirstJobs log={logAi({ db: supabase, user }, "dimaag")} todos={todos} bills={bills} now={now} />
              </Suspense>
            ) : complete ? <p className="mt-3 text-sm text-foreground">{t("dashboard.nothingWaiting")}</p> : null}
          </section>

          {todos.length > 3 ? (
            <section className="mt-4 rounded-2xl border border-border bg-card p-5">
              <h2 className="mb-3 text-sm font-semibold">{t("insights.all", { n: todos.length })}</h2>
              <ToDoList rows={todos.slice(0, 100).map((todo) => todoRow(todo, t))} />
            </section>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
