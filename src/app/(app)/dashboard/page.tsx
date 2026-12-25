import { redirect } from "next/navigation";
import { Suspense } from "react";

import { DashboardEliteGrid, type ActivityItem } from "@/components/features/DashboardEliteGrid";
import { OutlookCard } from "@/components/features/OutlookCard";
import { getTranslate } from "@/lib/i18n/server";
import { rupees } from "@/lib/money";
import { readShopNow } from "@/lib/read-todo";
import { readShop } from "@/lib/shop";
import { readBillsSince, readPaymentsSince } from "@/lib/shop-data";
import { collectedSince, creditFacts, salesBetween, stockFacts } from "@/lib/shop-facts";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatIst, istDayStart } from "@/lib/time";
import { firstOnes, todoRow } from "@/lib/todo";

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/sign-in");

  const now = new Date();
  const dayStart = istDayStart(now);
  const [t, { items, customers, deliveries, todos, complete }, shop, bills, payments, recentItems, recentCustomers] = await Promise.all([
    getTranslate(),
    readShopNow(supabase, user.id, now),
    readShop(supabase, user.id),
    readBillsSince(supabase, user.id, dayStart),
    readPaymentsSince(supabase, user.id, dayStart),
    supabase.from("inventory").select("id,item_name,stock_level,price_per_unit,last_updated").eq("owner_id", user.id)
      .order("last_updated", { ascending: false, nullsFirst: false }).limit(5),
    supabase.from("khatabook").select("id,customer_name,total_debt,last_transaction_at").eq("owner_id", user.id)
      .order("last_transaction_at", { ascending: false, nullsFirst: false }).limit(5),
  ]);

  // null means "could not load". The grid says so instead of showing zero.
  const stock = items && stockFacts(items);
  const credit = customers && creditFacts(customers);

  const time = (value: unknown) => (value ? new Date(String(value)).getTime() : 0);
  const activity: ActivityItem[] = [
    ...(recentItems.data ?? []).map((row) => ({
      id: `inv-${row.id}`, type: "inventory" as const, title: String(row.item_name),
      subtitle: t("dashboard.stockAdded", { n: Number(row.stock_level ?? 0) }), amountText: rupees(row.price_per_unit), at: time(row.last_updated),
    })),
    ...(recentCustomers.data ?? []).map((row) => ({
      id: `cust-${row.id}`, type: "customer" as const, title: String(row.customer_name),
      subtitle: t("ledger.colTotalDebt"), amountText: rupees(row.total_debt), at: time(row.last_transaction_at),
    })),
  ].sort((a, b) => b.at - a.at).slice(0, 8).map(({ at, ...row }) => ({ ...row, timestampText: at ? formatIst(at, t("lang")) : "" }));

  return (
    <DashboardEliteGrid
      shopName={shop?.name || "KiranaGPT"}
      goodsDue={deliveries && deliveries.length}
      isDemo={user.is_anonymous === true}
      isNewShop={items?.length === 0 && customers?.length === 0}
      stock={stock && { value: stock.value, low: stock.low.length }}
      credit={credit && {
        outstanding: credit.outstanding,
        debtors: credit.debtors.length,
        top: credit.debtors.slice(0, 5).map((c) => ({ id: c.id, name: c.customer_name, debt: c.total_debt })),
      }}
      sales={bills && salesBetween(bills, dayStart)}
      collected={payments && collectedSince(payments, dayStart)}
      todos={{ first: firstOnes(todos).map((todo) => todoRow(todo, t)), all: todos.length, complete }}
      activity={activity}
      // Everything else shows at once. The forecast reads three months of sales, so it follows.
      outlook={items?.length ? <Suspense fallback={<div className="h-48 animate-pulse rounded-2xl bg-muted" />}><OutlookCard owner={user.id} /></Suspense> : null}
    />
  );
}
