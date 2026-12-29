import { redirect } from "next/navigation";

import { SetupClient } from "@/components/features/SetupClient";
import { FormError } from "@/components/ui/field";
import { PageHead } from "@/components/ui/page-head";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { readPlanData } from "@/lib/plan-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("setup.title");

export default async function SetupPage() {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const [t, data] = await Promise.all([getTranslate(), readPlanData(db, user.id, new Date())]);
  const text = (n: number | null | undefined) => (n == null ? "" : String(n));
  const rows = data?.items.map((item) => {
    const own = data.plans.get(item.id);
    return {
      id: item.id, name: item.name, unit: item.unit, price: item.price,
      cost: text(item.cost), daily: text(own?.typical_daily), low: text(own?.reorder_level),
      sales: item.forecast.from === "sales" ? Math.round((item.forecast.expected! / item.forecast.days) * 10) / 10 : null,
    };
  // What is still missing comes first.
  }).sort((a, b) => Number(Boolean(a.cost && (a.daily || a.sales !== null))) - Number(Boolean(b.cost && (b.daily || b.sales !== null))) || a.name.localeCompare(b.name));
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-4">
      <PageHead title={t("setup.title")} hint={t("setup.hint")} back={{ href: "/inventory", label: t("nav.stock") }} />
      {rows ? <SetupClient rows={rows} /> : <FormError>{t("error.shopData")}</FormError>}
    </div>
  );
}
