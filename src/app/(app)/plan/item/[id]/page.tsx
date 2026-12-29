import { notFound, redirect } from "next/navigation";

import { ItemPlanForm } from "@/components/features/PlanForms";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { PageHead } from "@/components/ui/page-head";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { readItemPlans } from "@/lib/plan-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("title.item");

export default async function ItemPlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isId(id)) notFound();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const [t, item, plans] = await Promise.all([getTranslate(), db.from("inventory").select("item_name").eq("owner_id", user.id).eq("id", id).maybeSingle(), readItemPlans(db, user.id)]);
  if (item.error || !plans) throw new Error("Item not read");
  if (!item.data) notFound();
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4">
      <PageHead title={t("plan.item.title", { name: String(item.data.item_name) })} back={{ href: "/plan", label: t("plan.title") }}>
        <div className="mt-2 flex items-center gap-4">
          <GoodsPicture name={String(item.data.item_name)} className="h-20 w-20 bg-transparent" />
          <p className="min-w-0 text-sm text-on-deep">{t("plan.item.hint")}</p>
        </div>
      </PageHead>
      <ItemPlanForm id={id} plan={plans.get(id) ?? null} />
    </div>
  );
}
