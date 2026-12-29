import { redirect } from "next/navigation";
import { Suspense } from "react";

import { BillList } from "@/components/features/BillList";
import { DashboardEliteGrid } from "@/components/features/DashboardEliteGrid";
import { OutlookCard } from "@/components/features/OutlookCard";
import { FormError } from "@/components/ui/field";
import { billFields, toSavedBill } from "@/lib/bills";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { readShopNow } from "@/lib/read-todo";
import { readShop } from "@/lib/shop";
import { readBillsSince, readPaymentsSince } from "@/lib/shop-data";
import { collectedSince, creditFacts, salesBetween, stockFacts } from "@/lib/shop-facts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDayStart } from "@/lib/time";
import { firstOnes, todoRow } from "@/lib/todo";

export const generateMetadata = pageTitle("nav.home");

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const now = new Date();
  const dayStart = istDayStart(now);
  const [t, { items, customers, deliveries, todos, complete }, shop, bills, payments, recent] = await Promise.all([
    getTranslate(),
    readShopNow(supabase, user.id, now),
    readShop(supabase, user.id),
    readBillsSince(supabase, user.id, dayStart),
    readPaymentsSince(supabase, user.id, dayStart),
    supabase.from("transactions").select(billFields).eq("owner_id", user.id).order("created_at", { ascending: false }).order("id").limit(5),
  ]);

  // null means "could not load". The grid says so instead of showing zero.
  const stock = items && stockFacts(items);
  const credit = customers && creditFacts(customers);

  if (recent.error) console.error("Recent bills not read", recent.error.code);
  const latest = ((recent.data ?? []) as unknown as Array<Record<string, unknown>>).map((row) => toSavedBill(row));

  return (
    <DashboardEliteGrid
      shopName={shop?.name || "KiranaGPT"}
      goodsDue={deliveries && deliveries.length}
      isDemo={user.is_anonymous === true}
      isNewShop={items?.length === 0 && customers?.length === 0}
      lowStock={stock && stock.low.length}
      outstanding={credit && credit.outstanding}
      sales={bills && salesBetween(bills, dayStart)}
      collected={payments && collectedSince(payments, dayStart)}
      todos={{ first: firstOnes(todos).map((todo) => todoRow(todo, t)), all: todos.length, complete }}
      // Everything else shows at once. The forecast reads three months of sales, so it follows.
      outlook={items?.length ? <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-muted" />}><OutlookCard owner={user.id} /></Suspense> : null}
      recentBills={recent.error ? <FormError>{t("error.shopData")}</FormError>
        : latest.length ? <BillList bills={latest} t={t} /> : <p className="text-sm text-muted-foreground">{t("bill.noneYet")}</p>}
    />
  );
}
