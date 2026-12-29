import { Camera } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { ShopPicture } from "@/components/shop/ShopPicture";
import { primaryButton, secondaryButton } from "@/components/ui/button-styles";
import { PageHead } from "@/components/ui/page-head";
import { FormError } from "@/components/ui/field";
import { openLines, readDeliveries, type Delivery } from "@/lib/deliveries";
import type { Translate } from "@/lib/i18n/dictionary";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { quantityText } from "@/lib/quantity";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatIst } from "@/lib/time";
import { cn } from "@/lib/utils";

export const generateMetadata = pageTitle("receive.title");

const SIZE = 30;

function DeliveryRow({ delivery, t }: { delivery: Delivery; t: Translate }) {
  const open = openLines(delivery);
  const first = open[0];
  const state = delivery.cancelled ? t("delivery.cancelledShort")
    : first ? `${t("delivery.owedOf", { n: quantityText(first.check.open, first.unit), name: first.name })}${open.length > 1 ? ` +${open.length - 1}` : ""}`
      : t("delivery.settled");
  return (
    <li>
      <Link href={`/receive/${delivery.id}`} prefetch={false} className="flex min-h-16 items-center justify-between gap-3 px-4 py-2.5 hover:bg-muted/50 md:px-2">
        <span className="min-w-0">
          <span className="block break-words text-sm font-semibold">{delivery.supplier || t("delivery.noSupplier")}</span>
          <span className="block text-xs text-muted-foreground">{[delivery.billNo && t("delivery.bill", { no: delivery.billNo }), formatIst(delivery.savedAt, t("lang"))].filter(Boolean).join(" · ")}</span>
        </span>
        <span className={cn("max-w-[45%] shrink-0 text-right text-xs", delivery.cancelled ? "font-semibold text-missing" : first ? "font-semibold text-check" : "text-muted-foreground")}>{state}</span>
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
      <h2 className="text-lg font-semibold">{title}</h2>
      <ul className="-mx-4 divide-y divide-border border-y border-border md:mx-0">{deliveries.map((delivery) => <DeliveryRow key={delivery.id} delivery={delivery} t={t} />)}</ul>
    </section>
  );

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-5">
      <PageHead title={t("receive.title")}>
        <div className="mt-2 flex items-center gap-4">
          <ShopPicture of="cartons" />
          <p className="min-w-0 text-sm text-on-deep">{t("receive.intro")}</p>
        </div>
      </PageHead>
      <Link href="/receive/new" className={cn(primaryButton, "min-h-14 text-base")}><Camera className="h-5 w-5" aria-hidden="true" />{t("receive.new")}</Link>
      {!open || !all ? <FormError>{t("error.shopData")}</FormError> : null}
      {open?.length ? list(t("delivery.waiting"), open) : null}
      {all?.length ? list(t("delivery.list"), all.slice(0, SIZE)) : all ? <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground">{t("delivery.none")}</p> : null}
      {page > 1 || (all?.length ?? 0) > SIZE ? (
        <nav className="flex justify-between gap-2" aria-label={t("delivery.more")}>
          {page > 1 ? <Link href={`/receive?page=${page - 1}`} className={secondaryButton}>{t("pagination.prev")}</Link> : <span />}
          {(all?.length ?? 0) > SIZE ? <Link href={`/receive?page=${page + 1}`} className={secondaryButton}>{t("pagination.next")}</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
