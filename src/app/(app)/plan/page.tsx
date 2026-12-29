import Link from "next/link";
import { redirect } from "next/navigation";

import { OutlookPanel } from "@/components/features/OutlookPanel";
import { LastingList, PlanClient, type Lasting } from "@/components/features/PlanClient";
import { PlanSettingsForms } from "@/components/features/PlanForms";
import { PageHead } from "@/components/ui/page-head";
import { FormError } from "@/components/ui/field";
import type { SavedPlan } from "@/lib/actions/plan";
import type { Plan } from "@/lib/buying-plan";
import { daysLeft } from "@/lib/forecast";
import { getLocale, getTranslate, pageTitle } from "@/lib/i18n/server";
import { readPlanData, type PlanSettings } from "@/lib/plan-data";
import { isLowStock, LOW_STOCK_BELOW } from "@/lib/shop-facts";
import { outlookView } from "@/lib/outlook-view";
import { readPlace } from "@/lib/shop";
import { istDay } from "@/lib/time";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("plan.title");

export default async function PlanPage() {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const [t, locale, place, data, last] = await Promise.all([
    getTranslate(), getLocale(), readPlace(db, user.id), readPlanData(db, user.id, new Date()),
    db.from("purchase_plans").select("id,series,version,created_at,approved_at,plan,fixed,facts").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const saved: SavedPlan | null = last.data ? {
    id: String(last.data.id), series: String(last.data.series), version: Number(last.data.version), at: String(last.data.created_at), approvedAt: last.data.approved_at ? String(last.data.approved_at) : null,
    plan: last.data.plan as Plan, fixed: last.data.fixed as Record<string, number>, cover: (last.data.facts as { settings: PlanSettings }).settings.cover_days,
  } : null;

  const noCost = data?.items.filter((item) => item.cost === null).length ?? 0;
  const noDaily = data?.items.filter((item) => item.forecast.from === null).length ?? 0;
  const rows: Lasting[] = [];
  let unknown = 0;
  for (const item of data?.items ?? []) {
    const left = daysLeft(item.stock, item.forecast);
    const low = isLowStock(item.stock, item.reorderLevel);
    if (!left) unknown++;
    const risk = left !== null && left.from < item.forecast.days;
    if (low || risk) rows.push({ id: item.id, name: item.name, unit: item.unit, left: item.stock, state: low ? "now" : "risk", from: left?.from ?? null, to: left?.to ?? null });
  }
  rows.sort((a, b) => (a.from ?? 999) - (b.from ?? 999) || a.left - b.left || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <PageHead title={t("plan.title")} hint={t("plan.hint")} />
      {data ? (
        <>
          {noCost || noDaily ? <Link href="/inventory/setup" className="rounded-2xl border border-voice bg-voice/15 p-4 text-sm font-semibold text-check">{t("plan.needSetup", { cost: noCost, daily: noDaily })} <span className="underline underline-offset-4">{t("setup.title")}</span></Link> : null}
          <PlanClient last={saved} reserve={data.settings.reserve} cover={data.settings.cover_days} />
          <OutlookPanel view={outlookView({ stock: data.stock, weather: data.weather, ideas: data.ideas, today: istDay(new Date()), locale })} hasCity={place !== null} />
          <LastingList rows={rows.slice(0, 20)} unknown={unknown} lowBelow={LOW_STOCK_BELOW} />
          <PlanSettingsForms settings={data.settings} events={data.events} />
        </>
      ) : <FormError>{t("plan.notRead")}</FormError>}
    </div>
  );
}
