import Link from "next/link";
import { redirect } from "next/navigation";

import { CustomerActions } from "@/components/features/CustomerActions";
import { KhataList } from "@/components/features/KhataList";
import { FormError } from "@/components/ui/field";
import { getTranslate } from "@/lib/i18n/server";
import { readKhata } from "@/lib/khata";
import { rupees } from "@/lib/money";
import { maskedPhone } from "@/lib/phone";
import { isId } from "@/lib/read-bill";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const { data, error } = isId(id)
    ? await db.from("khatabook").select("id,customer_name,phone_number,total_debt,credit_limit").eq("owner_id", user.id).eq("id", id).maybeSingle()
    : { data: null, error: null };
  const back = <Link href="/ledger" className="text-sm font-semibold text-primary underline underline-offset-2">{t("khata.back")}</Link>;
  if (error || !data) {
    return (
      <div className="mx-auto grid w-full max-w-2xl gap-4">
        {back}
        {error ? <FormError>{t("error.shopData")}</FormError> : <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm">{t("khata.notFound")}</p>}
      </div>
    );
  }

  const customer = {
    id: String(data.id), name: String(data.customer_name ?? ""), phone: String(data.phone_number ?? ""),
    balance: Number(data.total_debt ?? 0), limit: Number(data.credit_limit ?? 2000),
  };
  const [khata, shop] = await Promise.all([readKhata(db, user.id, customer.id, customer.balance), readShop(db, user.id)]);

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      {back}
      <section className="rounded-2xl border border-border bg-card p-5">
        <h1 className="text-lg font-semibold">{customer.name}</h1>
        <p className="text-sm text-muted-foreground">{maskedPhone(customer.phone) || t("khata.noPhone")}</p>
        <p className="mt-4 text-sm text-muted-foreground">{t("khata.owes")}</p>
        <p className="text-3xl font-semibold tabular-nums">{rupees(customer.balance)}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("khata.limit", { amount: rupees(customer.limit) })}
          {customer.balance >= customer.limit ? <span className="ml-2 font-semibold text-red-700">{t("khata.limitReached")}</span> : null}
        </p>
        <CustomerActions customer={customer} shop={shop} />
      </section>
      {khata ? <KhataList khata={khata} customerId={customer.id} /> : <FormError>{t("error.shopData")}</FormError>}
    </div>
  );
}
