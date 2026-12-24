import { customerFields } from "@/lib/catalog";
import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { LedgerClient } from "@/components/features/LedgerClient";
import { AddCustomerDialog } from "@/components/features/AddCustomerDialog";
import { getLocale } from "@/lib/i18n/server";
import { translate } from "@/lib/i18n/dictionary";

export default async function LedgerPage() {
  const supabase = await createSupabaseServerClient();
  const locale = await getLocale();
  const t = (key: string) => translate(locale, key);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in");
  }

  const { data: customers, error } = await supabase
    .from("khatabook")
    .select(`${customerFields},trust_score` as const)
    .eq("owner_id", user.id);
  if (error) throw new Error("Could not load customers");
  const rows = (customers ?? []) as Array<Record<string, unknown>>;

  const { data: txData } = await supabase.from("transactions")
    .select("customer_id,items,created_at")
    .eq("owner_id", user.id)
    .not("customer_id", "is", null)
    .order("created_at", { ascending: false })
    .limit(200);

  const transactionsByCustomer: Record<string, Array<Record<string, unknown>>> = {};
  for (const tx of (txData ?? []) as Array<Record<string, unknown>>) {
    const cid = String(tx.customer_id ?? "").trim();
    if (!cid) continue;
    const arr = (transactionsByCustomer[cid] ??= []);
    if (arr.length >= 3) continue;
    for (const line of Array.isArray(tx.items) ? tx.items : []) {
      if (arr.length >= 3) break;
      if (typeof line?.item_name === "string") arr.push({ item_name: line.item_name });
    }
  }

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
        <div>
          <CardTitle>{t("ledger.title")}</CardTitle>
          <CardDescription>{t("ledger.description")}</CardDescription>
        </div>
        <AddCustomerDialog />
      </CardHeader>
      <CardContent>
        <LedgerClient rows={rows} transactionsByCustomer={transactionsByCustomer} />
      </CardContent>
    </Card>
  );
}
