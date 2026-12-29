import { redirect } from "next/navigation";

import { CustomerActions } from "@/components/features/CustomerActions";
import { KhataList } from "@/components/features/KhataList";
import { FormError } from "@/components/ui/field";
import { PageHead } from "@/components/ui/page-head";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { readKhata } from "@/lib/khata";
import { rupees } from "@/lib/money";
import { maskedPhone } from "@/lib/phone";
import { isId } from "@/lib/ids";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("title.customer");

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const { data, error } = isId(id)
    ? await db.from("khatabook").select("id,customer_name,phone_number,total_debt,credit_limit,offers_since").eq("owner_id", user.id).eq("id", id).maybeSingle()
    : { data: null, error: null };
  const back = { href: "/ledger", label: t("khata.back") };
  if (error || !data) {
    return (
      <div className="mx-auto grid w-full max-w-2xl gap-4">
        <PageHead title={t("ledger.title")} back={back} />
        {error ? <FormError>{t("error.shopData")}</FormError> : <p className="rounded-2xl bg-card p-6 text-center text-sm">{t("khata.notFound")}</p>}
      </div>
    );
  }

  const customer = {
    id: String(data.id), name: String(data.customer_name ?? ""), phone: String(data.phone_number ?? ""),
    balance: Number(data.total_debt ?? 0), limit: Number(data.credit_limit ?? 2000), offers: Boolean(data.offers_since),
  };
  const [khata, shop] = await Promise.all([readKhata(db, user.id, customer.id, customer.balance), readShop(db, user.id)]);

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <PageHead title={customer.name} hint={maskedPhone(customer.phone) || t("khata.noPhone")} back={back}>
        <p className="mt-3 text-sm text-on-deep">{t("khata.owes")}</p>
        <p className="text-3xl font-semibold tabular-nums">{rupees(customer.balance)}</p>
        <p className="mt-1 text-sm text-on-deep">
          {t("khata.limit", { amount: rupees(customer.limit) })}
          {customer.balance >= customer.limit ? <span className="ml-2 rounded-full bg-voice px-2 py-0.5 font-semibold text-primary">{t("khata.limitReached")}</span> : null}
        </p>
        <div aria-hidden="true" className="mt-3 h-2 overflow-hidden rounded-full bg-white/20">
          <div className={customer.balance >= customer.limit ? "h-full bg-voice" : "h-full bg-leaf"} style={{ width: `${customer.limit > 0 ? Math.max(0, Math.min(100, (customer.balance / customer.limit) * 100)) : customer.balance > 0 ? 100 : 0}%` }} />
        </div>
      </PageHead>
      <section><CustomerActions customer={customer} shop={shop} /></section>
      {khata ? <KhataList khata={khata} customerId={customer.id} /> : <FormError>{t("error.shopData")}</FormError>}
    </div>
  );
}
