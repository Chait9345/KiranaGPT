import Link from "next/link";
import { redirect } from "next/navigation";

import { InventoryClient } from "@/components/features/InventoryClient";
import { InventoryQuickAdd } from "@/components/features/InventoryQuickAdd";
import { getTranslate } from "@/lib/i18n/server";
import { readStock } from "@/lib/shop-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function StockPage() {
  const db = await createSupabaseServerClient();
  const t = await getTranslate();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const items = await readStock(db, user.id);
  if (!items) throw new Error("Could not load stock"); // the error page offers Try again
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight">{t("inventory.title")}</h1>
        <div className="flex gap-2">
          <Link href="/receive/new" className="inline-flex h-11 items-center rounded-xl border border-border bg-card px-4 text-sm font-semibold">{t("receive.title")}</Link>
          <InventoryQuickAdd />
        </div>
      </div>
      <InventoryClient items={items} />
    </div>
  );
}
