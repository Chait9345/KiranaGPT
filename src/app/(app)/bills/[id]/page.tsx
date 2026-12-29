import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { BillView } from "@/components/features/BillView";
import { FormError } from "@/components/ui/field";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { getBill } from "@/lib/read-bill";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("bill.title");

export default async function BillPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const [bill, shop] = await Promise.all([getBill(db, user.id, "id", id).catch(() => undefined), readShop(db, user.id)]);
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4">
      <Link href="/bills" className="inline-flex min-h-11 items-center gap-2 justify-self-start text-sm font-semibold text-primary"><ArrowLeft className="h-5 w-5" aria-hidden="true" />{t("bill.backToList")}</Link>
      {bill === undefined ? <FormError>{t("error.shopData")}</FormError>
        : bill === null ? <p className="rounded-2xl bg-card p-6 text-center text-sm">{t("bill.notFound")}</p>
          : <BillView bill={bill} shop={shop} />}
    </div>
  );
}
