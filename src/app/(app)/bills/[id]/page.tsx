import Link from "next/link";
import { redirect } from "next/navigation";

import { BillView } from "@/components/features/BillView";
import { FormError } from "@/components/ui/field";
import { getTranslate } from "@/lib/i18n/server";
import { getBill } from "@/lib/read-bill";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const [bill, shop] = await Promise.all([getBill(db, user.id, "id", id).catch(() => undefined), readShop(db, user.id)]);
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4">
      <Link href="/bills" className="text-sm font-semibold text-primary underline underline-offset-2">{t("bill.backToList")}</Link>
      {bill === undefined ? <FormError>{t("error.shopData")}</FormError>
        : bill === null ? <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm">{t("bill.notFound")}</p>
          : <BillView bill={bill} shop={shop} />}
    </div>
  );
}
