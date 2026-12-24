import { redirect } from "next/navigation";

import { AddCustomerDialog } from "@/components/features/AddCustomerDialog";
import { LedgerClient } from "@/components/features/LedgerClient";
import { FormError } from "@/components/ui/field";
import { getTranslate } from "@/lib/i18n/server";
import { rupees } from "@/lib/money";
import { maskedPhone } from "@/lib/phone";
import { readCustomers } from "@/lib/shop-data";
import { creditFacts } from "@/lib/shop-facts";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function LedgerPage() {
  const db = await createSupabaseServerClient();
  const t = await getTranslate();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const customers = await readCustomers(db, user.id);
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lg font-semibold tracking-tight">{t("ledger.title")}</h1>
        <AddCustomerDialog />
      </div>
      {customers ? (
        <>
          <p className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
            {t("ledger.total")}
            <span className="block text-2xl font-semibold tabular-nums text-foreground">{rupees(creditFacts(customers).outstanding)}</span>
          </p>
          {/* Full phone numbers stay on the server: this list is often seen across the counter. */}
          <LedgerClient customers={customers.map((c) => ({ id: c.id, name: c.customer_name, phone: maskedPhone(c.phone), balance: c.total_debt, limit: c.credit_limit }))} />
        </>
      ) : <FormError>{t("error.shopData")}</FormError>}
    </div>
  );
}
