import Link from "next/link";
import { redirect } from "next/navigation";

import { InventoryClient } from "@/components/features/InventoryClient";
import { InventoryQuickAdd } from "@/components/features/InventoryQuickAdd";
import { MagicScanner } from "@/components/features/MagicScanner";
import { Card, CardContent } from "@/components/ui/card";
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
    <Card>
      <CardContent>
        <div className="grid gap-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-xs font-medium tracking-tight text-muted-foreground">{t("inventory.actionCenter")}</div>
                <h1 className="truncate text-base font-semibold tracking-tight">{t("inventory.title")}</h1>
              </div>

              <div className="flex items-center gap-2">
                <InventoryQuickAdd />
                <Link
                  href="#smart-scan"
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground transition hover:bg-muted/70"
                >
                  {t("inventory.smartScan")}
                </Link>
              </div>
            </div>
          </div>

          {/* A voice command can come while this screen is open, so it starts fresh. */}
          <InventoryClient key={String((await searchParams).at ?? "")} rows={rows} />
          <div id="smart-scan" className="scroll-mt-20">
            <MagicScanner owner={user.id} />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
