import { redirect } from "next/navigation";

import { LastingList, PlanClient, type Lasting } from "@/components/features/PlanClient";
import { PlanSettingsForms } from "@/components/features/PlanForms";
import { FormError } from "@/components/ui/field";
import type { SavedPlan } from "@/lib/actions/plan";
import type { Plan } from "@/lib/buying-plan";
import { daysLeft } from "@/lib/forecast";
import { getTranslate } from "@/lib/i18n/server";
import { readPlanData, type PlanSettings } from "@/lib/plan-data";
import { isLowStock, LOW_STOCK_BELOW } from "@/lib/shop-facts";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function PlanPage() {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const [t, data, last] = await Promise.all([
    getTranslate(), readPlanData(db, user.id, new Date()),
    db.from("purchase_plans").select("id,series,version,created_at,approved_at,plan,fixed,facts").eq("owner_id", user.id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const saved: SavedPlan | null = last.data ? {
    id: String(last.data.id), series: String(last.data.series), version: Number(last.data.version), at: String(last.data.created_at), approvedAt: last.data.approved_at ? String(last.data.approved_at) : null,
    plan: last.data.plan as Plan, fixed: last.data.fixed as Record<string, number>, cover: (last.data.facts as { settings: PlanSettings }).settings.cover_days,
  } : null;

  const rows: Lasting[] = [];
  let unknown = 0;
  for (const item of data?.items ?? []) {
    const left = daysLeft(item.stock, item.forecast);
    const low = isLowStock(item.stock);
    if (!left) unknown++;
    const risk = left !== null && left.from < item.forecast.days;
    if (low || risk) rows.push({ id: item.id, name: item.name, unit: item.unit, left: item.stock, state: low ? "now" : "risk", from: left?.from ?? null, to: left?.to ?? null });
  }
  rows.sort((a, b) => (a.from ?? 999) - (b.from ?? 999) || a.left - b.left || a.name.localeCompare(b.name));

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{t("plan.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("plan.hint")}</p>
      </div>
      {data ? (
        <>
          <PlanClient last={saved} reserve={data.settings.reserve} cover={data.settings.cover_days} />
          <LastingList rows={rows.slice(0, 20)} unknown={unknown} lowBelow={LOW_STOCK_BELOW} />
          <PlanSettingsForms settings={data.settings} events={data.events} />
        </>
      ) : <FormError>{t("plan.notRead")}</FormError>}
    </div>
  );
}
