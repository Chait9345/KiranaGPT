import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";

import { DeliveryView } from "@/components/features/DeliveryView";
import { FormError } from "@/components/ui/field";
import { readCosts, readDelivery } from "@/lib/deliveries";
import { getTranslate } from "@/lib/i18n/server";
import { readShop } from "@/lib/shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function DeliveryPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ id }, { saved }] = await Promise.all([params, searchParams]);
  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const [delivery, shop] = await Promise.all([readDelivery(db, user.id, id).catch(() => undefined), readShop(db, user.id)]);
  const items = [...new Set(delivery?.lines.flatMap((line) => line.itemId ?? []) ?? [])];
  // Only extra information. The delivery itself still shows when these fail.
  const [prices, before] = await Promise.all([
    items.length ? db.from("inventory").select("id,price_per_unit").eq("owner_id", user.id).in("id", items) : null,
    items.length ? readCosts(db, user.id, { before: delivery!.savedAt, items }) : null,
  ]);

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <Link href="/receive" className="inline-flex min-h-11 items-center gap-2 justify-self-start text-sm font-semibold text-primary"><ArrowLeft className="h-5 w-5" aria-hidden="true" />{t("delivery.back")}</Link>
      {delivery === undefined ? <FormError>{t("error.shopData")}</FormError>
        : delivery === null ? <p className="rounded-2xl bg-card p-6 text-center text-sm">{t("delivery.notFound")}</p>
          : (
            <DeliveryView
              delivery={delivery} shop={shop} saved={saved === "now" || saved === "earlier" ? saved : null}
              prices={Object.fromEntries((prices?.data ?? []).map((row) => [String(row.id), Number(row.price_per_unit ?? 0)]))}
              lastCosts={Object.fromEntries(before ?? [])}
            />
          )}
    </div>
  );
}
