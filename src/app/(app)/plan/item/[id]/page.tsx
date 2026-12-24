import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ItemPlanForm } from "@/components/features/PlanForms";
import { getTranslate } from "@/lib/i18n/server";
import { isId } from "@/lib/ids";
import { readItemPlans } from "@/lib/plan-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
      <div>
        <Link href="/plan" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary"><ArrowLeft className="h-4 w-4" aria-hidden="true" />{t("plan.title")}</Link>
        <h1 className="break-words text-lg font-semibold tracking-tight">{t("plan.item.title", { name: String(item.data.item_name) })}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("plan.item.hint")}</p>
      </div>
      <ItemPlanForm id={id} plan={plans.get(id) ?? null} />
    </div>
  );
}
