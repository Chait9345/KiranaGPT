import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MagicScanner } from "@/components/features/MagicScanner";
import { InventoryClient } from "@/components/features/InventoryClient";
import { InventoryQuickAdd } from "@/components/features/InventoryQuickAdd";
import Link from "next/link";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function InventoryPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data } = user
    ? await supabase.from("inventory").select("*").eq("owner_id", user.id)
    : await supabase.from("inventory").select("*").limit(0);
  const rows = (data ?? []) as Array<Record<string, unknown>>;

  return (
    <Card>
      <CardContent>
        <div className="grid gap-4">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-md">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <div className="text-xs font-medium tracking-tight text-muted-foreground">Action Center</div>
                <div className="truncate text-base font-semibold tracking-tight">Inventory</div>
              </div>

              <div className="flex items-center gap-2">
                <InventoryQuickAdd />
                <Link
                  href="#smart-scan"
                  className="inline-flex h-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 px-3 text-sm font-medium text-foreground transition hover:bg-white/10 active:bg-white/15"
                >
                  Smart Scan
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
