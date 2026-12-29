import Link from "next/link";
import { redirect } from "next/navigation";

import { InventoryClient } from "@/components/features/InventoryClient";
import { InventoryQuickAdd } from "@/components/features/InventoryQuickAdd";
import { headButton, PageHead } from "@/components/ui/page-head";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { readStock } from "@/lib/shop-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { cn } from "@/lib/utils";

export const generateMetadata = pageTitle("nav.stock");

export default async function InventoryPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createSupabaseServerClient();
  const t = await getTranslate();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const rows = await readStock(supabase, user.id);
  if (!rows) throw new Error("Could not load inventory"); // the error page offers Try again
  rows.sort((a, b) => a.item_name.localeCompare(b.item_name));

  return (
    <div className="grid gap-4">
      <PageHead title={t("nav.stock")} side={
        <div className="flex items-center gap-2">
          <Link href="/inventory/setup" className={cn(headButton, "border border-on-deep bg-transparent text-white")}>{t("setup.open")}</Link>
          <InventoryQuickAdd />
        </div>
      } />

      {/* A voice command can come while this screen is open, so it starts fresh. */}
      <InventoryClient key={String((await searchParams).at ?? "")} rows={rows} />
    </div>
  );
}
