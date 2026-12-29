import { redirect } from "next/navigation";

import { OffersClient } from "@/components/features/OffersClient";
import { FormError } from "@/components/ui/field";
import { PageHead } from "@/components/ui/page-head";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { maskedPhone, whatsappNumber } from "@/lib/phone";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("offers.title");

export default async function OffersPage() {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const [t, shop, { data, error }] = await Promise.all([
    getTranslate(), readShop(db, user.id),
    db.from("khatabook").select("id,customer_name,phone_number").eq("owner_id", user.id).not("offers_since", "is", null).order("customer_name").limit(500),
  ]);
  const people = (data ?? []).filter((row) => whatsappNumber(String(row.phone_number ?? ""))).map((row) => ({ id: String(row.id), name: String(row.customer_name), phone: String(row.phone_number), shown: maskedPhone(String(row.phone_number)) }));
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <PageHead title={t("offers.title")} hint={t("offers.hint")} back={{ href: "/ledger", label: t("khata.back") }} />
      {error ? <FormError>{t("error.shopData")}</FormError> : <OffersClient people={people} start={t("offers.start", { shop: shop?.name || "KiranaGPT" })} />}
    </div>
  );
}
