import Link from "next/link";
import { redirect } from "next/navigation";

import { InventoryClient } from "@/components/features/InventoryClient";
import { InventoryQuickAdd } from "@/components/features/InventoryQuickAdd";
import { MagicScanner } from "@/components/features/MagicScanner";
import { secondaryButton } from "@/components/ui/button-styles";
import { getTranslate } from "@/lib/i18n/server";
import { readStock } from "@/lib/shop-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";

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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">{t("inventory.actionCenter")}</p>
          <h1 className="text-xl font-semibold tracking-tight">{t("inventory.title")}</h1>
        </div>
        <div className="flex items-center gap-2">
          <Link href="#smart-scan" className={secondaryButton}>{t("inventory.smartScan")}</Link>
          <InventoryQuickAdd />
        </div>
      </div>

      {/* A voice command can come while this screen is open, so it starts fresh. */}
      <InventoryClient key={String((await searchParams).at ?? "")} rows={rows} />
      <div id="smart-scan" className="scroll-mt-20">
        <MagicScanner owner={user.id} />
      </div>
    </div>
  );
}
