import Link from "next/link";
import { redirect } from "next/navigation";

import { AddCustomerDialog } from "@/components/features/AddCustomerDialog";
import { LedgerClient } from "@/components/features/LedgerClient";
import { ShopPicture } from "@/components/shop/ShopPicture";
import { secondaryButton } from "@/components/ui/button-styles";
import { PageHead } from "@/components/ui/page-head";
import { FormError } from "@/components/ui/field";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { rupees } from "@/lib/money";
import { maskedPhone } from "@/lib/phone";
import { readCustomers } from "@/lib/shop-data";
import { creditFacts } from "@/lib/shop-facts";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("ledger.title");

export default async function LedgerPage() {
  const db = await createSupabaseServerClient();
  const t = await getTranslate();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const customers = await readCustomers(db, user.id);
  const credit = customers && creditFacts(customers);
  return (
    <div className="grid grid-cols-1 gap-4">
      <PageHead title={t("ledger.title")} side={<AddCustomerDialog />}>
        {credit ? (
          <div className="mt-3 flex items-center gap-4">
            <ShopPicture of="khata" />
            <p className="min-w-0 text-sm text-on-deep">
              {t("ledger.total")}
              <span className="block break-words text-2xl font-semibold tabular-nums text-white min-[400px]:text-3xl">{rupees(credit.outstanding)}</span>
              <span className="block">{t("ledger.owing", { n: credit.debtors.length })}</span>
            </p>
          </div>
        ) : null}
      </PageHead>
      {customers ? (
        <>
          <Link href="/ledger/offers" className={secondaryButton}>{t("offers.title")}</Link>
          {/* Full phone numbers stay on the server: this list is often seen across the counter. */}
          <LedgerClient customers={customers.map((c) => ({ id: c.id, name: c.customer_name, phone: maskedPhone(c.phone), balance: c.total_debt, limit: c.credit_limit }))} />
        </>
      ) : <FormError>{t("error.shopData")}</FormError>}
    </div>
  );
}
