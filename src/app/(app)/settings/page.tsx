import { redirect } from "next/navigation";

import { ShopForm } from "@/components/features/ShopForm";
import { getTranslate } from "@/lib/i18n/server";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function SettingsPage() {
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");
  const shop = await readShop(db, user.id);
  return (
    <div className="mx-auto grid w-full max-w-lg gap-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{t("shop.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("shop.hint")}</p>
      </div>
      <ShopForm shop={shop} />
    </div>
  );
}
