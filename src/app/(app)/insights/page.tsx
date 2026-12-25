import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";

import { ToDoList, ToDoPicture } from "@/components/features/ToDoList";
import { secondaryButton } from "@/components/ui/button-styles";
import { PageHead } from "@/components/ui/page-head";
import { FormError } from "@/components/ui/field";
import type { SupabaseClient } from "@supabase/supabase-js";
import { factsKey, keepNote, readNote } from "@/lib/ai-notes";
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
import { istDay, istDayStart } from "@/lib/time";
import { firstOnes, todoRow, type ToDo, type ToDoRow } from "@/lib/todo";
import { cn } from "@/lib/utils";

export const runtime = "nodejs";

async function FirstJobs({ db, owner, todos, bills, now, log }: { db: SupabaseClient; owner: string; todos: ToDo[]; bills: Bill[]; now: Date; log: (call: AiCall) => void }) {
  const [locale, t] = await Promise.all([getLocale(), getTranslate()]);
  // The same jobs give the same answer, so opening this screen again costs no AI call.
  const key = factsKey([locale, istDay(now), todos]);
  const kept = await readNote<Array<{ id: string; reason: string }>>(db, owner, "dimaag", key);
  const keptPicks = (kept ?? []).flatMap(({ id, reason }) => { const todo = todos.find((other) => other.id === id); return todo ? [{ todo, reason }] : []; });
  const picks = keptPicks.length ? keptPicks : await pickWithAi(todos, bills, locale, now, log).catch(() => []);
  if (!keptPicks.length && picks.length) await keepNote(db, owner, "dimaag", key, picks.map(({ todo, reason }) => ({ id: todo.id, reason })));
  const rows = picks.length ? picks.map(({ todo, reason }) => ({ ...todoRow(todo, t), ...(reason ? { reason } : {}) })) : firstOnes(todos).map((todo) => todoRow(todo, t));
  return (
    <>
      <p className="mt-1 text-xs text-muted-foreground">{t(picks.length ? "insights.byAi" : "insights.noAi")}</p>
      <div className="mt-2 grid lg:grid-cols-3 lg:gap-6 lg:[&>*]:border-t-0">
        {rows.map((row) => <Suggestion key={row.id} row={row} t={t} />)}
      </div>
    </>
  );
}

const urgencyLook: Record<ToDo["urgency"], string> = { high: "bg-missing/10 text-missing", medium: "bg-voice/15 text-check", low: "bg-leaf/10 text-primary" };

function Suggestion({ row, t }: { row: ToDoRow; t: Translate }) {
  return (
    <div className="grid content-start gap-2 border-t border-border py-3 first:border-t-0">
      <div className="flex items-start gap-3">
        <ToDoPicture kind={row.kind} title={row.title} />
        <div className="min-w-0 flex-1">
          <h3 className="break-words text-base font-semibold">{row.title}</h3>
          <p className="break-words text-sm text-muted-foreground">{row.reason}</p>
          <span className={cn("mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-medium", urgencyLook[row.urgency])}>{t(`insights.${row.urgency}`)}</span>
        </div>
      </div>
      <Link href={row.href} prefetch={false} className={secondaryButton}>
        {t(`todo.go.${row.kind}`)}
      </Link>
    </div>
  );
}

const number = "rounded-2xl bg-card p-4";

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
      <div className="grid gap-4">
        <PageHead title={t("insights.title")} />
        <FormError>{t("error.shopData")}</FormError>
      </div>
    );
  }

  const low = stockFacts(items).low.length;
  const quiet = overdue(customers, now).slice(0, 5);

  return (
    <div className="grid gap-4">
      <PageHead title={t("insights.title")} hint={t("insights.description")} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <DayCard label={t("insights.today")} sales={salesBetween(bills, istDayStart(now))} t={t} />
            <DayCard label={t("insights.yesterday")} sales={salesBetween(bills, istDayStart(now, 1), istDayStart(now))} t={t} />
            <DayCard label={t("insights.week")} sales={salesBetween(bills, istDayStart(now, 6))} t={t} />
            <div className={number}>
              <div className="text-xs text-muted-foreground">{t("insights.lowStock")}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{low}</div>
              <Link href="/inventory?lowStock=1" className="inline-flex min-h-11 items-center text-xs font-semibold text-primary underline underline-offset-4">
                {t("insights.lowStockCount", { n: low, limit: LOW_STOCK_BELOW })}
              </Link>
            </div>
            <div className={cn(number, "sm:max-lg:col-span-2")}>
              <div className="text-xs text-muted-foreground">{t("insights.outstanding")}</div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{rupees(creditFacts(customers).outstanding)}</div>
            </div>
          </div>

          <section className="rounded-2xl bg-card p-4">
            <h2 className="text-lg font-semibold">{t("insights.priorityAlert")}</h2>
            <div className="mt-1 grid divide-y divide-border">
              {quiet.length ? quiet.map((c) => {
                const message = t("ledger.reminderMessage", { name: c.customer_name, amount: rupees(c.total_debt) });
                return (
                  <div key={c.id} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <div className="break-words font-semibold">{c.customer_name}</div>
                      <div className="text-xs text-muted-foreground">{t("insights.owes", { amount: rupees(c.total_debt) })}</div>
                    </div>
                    {whatsappNumber(c.phone) ? (
                      <a href={whatsappLink(message, c.phone)} target="_blank" rel="noreferrer" className="inline-flex min-h-12 shrink-0 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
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

          <section className="rounded-2xl bg-card p-4">
            <h2 className="text-lg font-semibold">{t("insights.dimaagAi")}</h2>
            {complete ? null : <div className="mt-3"><FormError>{t("error.shopData")}</FormError></div>}
            {todos.length ? (
              // The numbers above show at once. Only this part waits for the AI.
              <Suspense fallback={<p role="status" className="mt-3 text-sm text-muted-foreground">{t("insights.thinking")}</p>}>
                <FirstJobs db={supabase} owner={user.id} log={logAi({ db: supabase, user }, "dimaag")} todos={todos} bills={bills} now={now} />
              </Suspense>
            ) : complete ? <p className="mt-3 text-sm text-foreground">{t("dashboard.nothingWaiting")}</p> : null}
          </section>

          {todos.length > 3 ? (
            <section>
              <h2 className="mb-1 text-lg font-semibold">{t("insights.all", { n: todos.length })}</h2>
              <ToDoList rows={todos.slice(0, 100).map((todo) => todoRow(todo, t))} />
            </section>
          ) : null}
    </div>
  );
}
