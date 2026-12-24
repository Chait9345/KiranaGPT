import { stockFields } from "@/lib/catalog";
import { Card, CardContent } from "@/components/ui/card";
import { MagicScanner } from "@/components/features/MagicScanner";
import { InventoryClient } from "@/components/features/InventoryClient";
import { InventoryQuickAdd } from "@/components/features/InventoryQuickAdd";
import Link from "next/link";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getLocale } from "@/lib/i18n/server";
import { translate } from "@/lib/i18n/dictionary";

export default async function InventoryPage() {
  const supabase = await createSupabaseServerClient();
  const locale = await getLocale();
  const t = (key: string) => translate(locale, key);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("Sign in to load inventory");
  const { data, error } = await supabase.from("inventory")
    .select(`${stockFields},expiry_date` as const).eq("owner_id", user.id);
  if (error) throw new Error("Could not load inventory");
  const rows = (data ?? []) as Array<Record<string, unknown>>;

  return (
    <Card>
      <CardContent>
        <div className="grid gap-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-xs font-medium tracking-tight text-muted-foreground">{t("inventory.actionCenter")}</div>
                <div className="truncate text-base font-semibold tracking-tight">{t("inventory.title")}</div>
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

          <InventoryClient rows={rows} />
          <div id="smart-scan">
            <MagicScanner />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
