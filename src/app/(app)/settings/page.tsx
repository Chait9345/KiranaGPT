import { redirect } from "next/navigation";

import { ShopForm } from "@/components/features/ShopForm";
import { PageHead } from "@/components/ui/page-head";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("shop.title");

export default async function SettingsPage() {
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const shop = await readShop(db, user.id);
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4">
      <PageHead title={t("shop.title")} hint={t("shop.hint")} />
      <ShopForm shop={shop} />
    </div>
  );
}
