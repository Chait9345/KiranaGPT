import { CalendarDays, Sparkles, TrendingDown } from "lucide-react";
import Link from "next/link";

import { SkyLine } from "@/components/features/OutlookPanel";
import { secondaryButton } from "@/components/ui/button-styles";
import { daysLeft } from "@/lib/forecast";
import { getLocale, getTranslate } from "@/lib/i18n/server";
import { outlookView } from "@/lib/outlook-view";
import { readPlanData } from "@/lib/plan-data";
import { readPlace } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatDay, istDay } from "@/lib/time";

/** The forecast in three lines: what runs out, the weather, the next festival. */
export async function OutlookCard({ owner }: { owner: string }) {
  const db = await createSupabaseServerClient();
  const now = new Date();
  const [t, locale, data, place] = await Promise.all([getTranslate(), getLocale(), readPlanData(db, owner, now), readPlace(db, owner)]);
  if (!data || !data.items.length) return null;
  const known = data.items.filter((item) => item.forecast.from !== null);
  const soon = known.flatMap((item) => { const left = daysLeft(item.stock, item.forecast); return left && item.stock > 0 && left.from < item.forecast.days ? [{ name: item.name, days: left.from }] : []; }).sort((a, b) => a.days - b.days).slice(0, 3);
  const view = outlookView({ stock: data.stock, weather: data.weather, ideas: data.ideas, today: istDay(now), locale });
  const next = [...view.own, ...view.festivals].sort((a, b) => a.days - b.days)[0];
  return (
    <section aria-labelledby="outlook-home" className="grid gap-3 rounded-2xl bg-card p-5">
      <h2 id="outlook-home" className="flex items-center gap-2 text-lg font-semibold"><Sparkles className="h-5 w-5 text-primary" aria-hidden="true" />{t("outlook.home")}</h2>
      {known.length ? (
        <ul className="grid gap-1">
          {soon.length ? soon.map((row) => <li key={row.name} className="flex items-start gap-2 text-sm"><TrendingDown className="mt-0.5 h-5 w-5 shrink-0 text-check" aria-hidden="true" /><span className="min-w-0 break-words">{t(row.days > 0 ? "outlook.runsOut" : "outlook.runsOutNow", { name: row.name, n: row.days })}</span></li>) : <li className="text-sm">{t("outlook.nothing")}</li>}
        </ul>
      ) : <p className="text-sm">{t("outlook.noHistory")}</p>}
      <SkyLine view={{ sky: view.sky }} hasCity={place !== null} />
      {next ? (
        <div className="flex items-start gap-2 text-sm"><CalendarDays className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          <span className="min-w-0"><span className="font-semibold">{t(next.days > 0 ? "outlook.in" : "outlook.now", { name: next.name, day: formatDay(next.from, t("lang")), days: next.days })}</span><span className="block text-muted-foreground">{next.goods.slice(0, 4).map((g) => g.name).join(", ")}</span></span></div>
      ) : null}
      <Link href={known.length ? "/plan" : "/inventory/setup"} className={secondaryButton}>{t(known.length ? "outlook.toPlan" : "setup.title")}</Link>
    </section>
  );
}
