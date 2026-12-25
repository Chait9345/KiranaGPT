import Link from "next/link";
import { redirect } from "next/navigation";

import { FormError } from "@/components/ui/field";
import { openLines, readDeliveries, type Delivery } from "@/lib/deliveries";
import type { Translate } from "@/lib/i18n/dictionary";
import { getTranslate } from "@/lib/i18n/server";
import { quantityText } from "@/lib/quantity";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatIst } from "@/lib/time";
import { cn } from "@/lib/utils";

const SIZE = 30;
const button = "inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold";

function DeliveryRow({ delivery, t }: { delivery: Delivery; t: Translate }) {
  const open = openLines(delivery);
  const first = open[0];
  const state = delivery.cancelled ? t("delivery.cancelledShort")
    : first ? `${t("delivery.owedOf", { n: quantityText(first.check.open, first.unit), name: first.name })}${open.length > 1 ? ` +${open.length - 1}` : ""}`
      : t("delivery.settled");
  return (
    <li>
      <Link href={`/receive/${delivery.id}`} prefetch={false} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold">{delivery.supplier || t("delivery.noSupplier")}</span>
          <span className="block text-xs text-muted-foreground">{[delivery.billNo && t("delivery.bill", { no: delivery.billNo }), formatIst(delivery.savedAt, t("lang"))].filter(Boolean).join(" · ")}</span>
        </span>
        <span className={cn("max-w-[45%] shrink-0 text-right text-xs", delivery.cancelled ? "font-semibold text-red-700" : first ? "font-semibold text-amber-800" : "text-muted-foreground")}>{state}</span>
      </Link>
    </li>
  );
}

export default async function DeliveriesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const page = Math.max(1, Math.min(1000, Number.parseInt(String(params.page ?? ""), 10) || 1));
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const [open, all] = await Promise.all([
    page === 1 ? readDeliveries(db, user.id, { size: 200, onlyOpen: true }) : [],
    readDeliveries(db, user.id, { from: (page - 1) * SIZE, size: SIZE + 1 }),
  ]);
  const list = (title: string, deliveries: Delivery[]) => (
    <section className="grid gap-2">
      <h2 className="text-sm font-semibold">{title}</h2>
      <ul className="divide-y divide-border rounded-2xl border border-border bg-card">{deliveries.map((delivery) => <DeliveryRow key={delivery.id} delivery={delivery} t={t} />)}</ul>
    </section>
  );

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">{t("receive.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("receive.intro")}</p>
      </div>
      <Link href="/receive/new" className="inline-flex min-h-14 items-center justify-center rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground">{t("receive.new")}</Link>
      {!open || !all ? <FormError>{t("error.shopData")}</FormError> : null}
      {open?.length ? list(t("delivery.waiting"), open) : null}
      {all?.length ? list(t("delivery.list"), all.slice(0, SIZE)) : all ? <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">{t("delivery.none")}</p> : null}
      {page > 1 || (all?.length ?? 0) > SIZE ? (
        <nav className="flex justify-between gap-2" aria-label={t("delivery.more")}>
          {page > 1 ? <Link href={`/receive?page=${page - 1}`} className={button}>{t("pagination.prev")}</Link> : <span />}
          {(all?.length ?? 0) > SIZE ? <Link href={`/receive?page=${page + 1}`} className={button}>{t("pagination.next")}</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
