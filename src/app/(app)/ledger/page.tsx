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

  try {
    await supabase.rpc("decay_khatabook_trust_scores");
  } catch {
    // ignore
  }

  const { data: customers } = await supabase
    .from("khatabook")
    .select("*")
    .eq("owner_id", user.id);
  const rows = (customers ?? []) as Array<Record<string, unknown>>;

  const customerIds = rows
    .map((r) => String((r as { id?: unknown }).id ?? "").trim())
    .filter((id) => id.length > 0);

  const { data: txData } = customerIds.length
    ? await supabase
        .from("transactions")
        .select("customer_id,item_name,amount,created_at")
        .eq("owner_id", user.id)
        .in("customer_id", customerIds)
        .order("created_at", { ascending: false })
        .limit(200)
    : await supabase.from("transactions").select("customer_id").limit(0);

  const transactionsByCustomer: Record<string, Array<Record<string, unknown>>> = {};
  for (const tx of (txData ?? []) as Array<Record<string, unknown>>) {
    const cid = String(tx.customer_id ?? "").trim();
    if (!cid) continue;
    const arr = (transactionsByCustomer[cid] ??= []);
    if (arr.length >= 3) continue;
    arr.push(tx);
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
