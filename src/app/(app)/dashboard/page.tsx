import { DashboardEliteGrid } from "@/components/features/DashboardEliteGrid";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: itemsData } = user
    ? await supabase.from("inventory").select("*").eq("owner_id", user.id)
    : await supabase.from("inventory").select("*").limit(0);
  const items = (itemsData ?? []) as Array<Record<string, unknown>>;

  const { data: khatabookRowsData } = user
    ? await supabase.from("khatabook").select("*").eq("owner_id", user.id)
    : await supabase.from("khatabook").select("*").limit(0);

  const totalStockValue = items.reduce((sum, it) => {
    const stock = Number((it as { stock_level?: unknown }).stock_level ?? 0) || 0;
    const price = Number((it as { price_per_unit?: unknown }).price_per_unit ?? 0) || 0;
    return sum + stock * price;
  }, 0);

  const totalCredit = (khatabookRowsData ?? []).reduce((sum: number, row: Record<string, unknown>) => {
    const value = typeof row?.total_debt === "number" ? (row.total_debt as number) : Number(row?.total_debt ?? 0);
    return sum + (Number.isFinite(value) ? value : 0);
  }, 0);

  const lowStockCount = items.filter((it) => (Number((it as { stock_level?: unknown }).stock_level ?? 0) || 0) < 5).length;
  const activeDebtorsCount = (khatabookRowsData ?? []).filter((r: Record<string, unknown>) => (Number(r.total_debt ?? 0) || 0) > 0).length;

  const topDebtors = (khatabookRowsData ?? [])
    .map((r: Record<string, unknown>) => ({
      id: String((r as { id?: unknown }).id ?? ""),
      name: String((r as { customer_name?: unknown }).customer_name ?? ""),
      debt: Number((r as { total_debt?: unknown }).total_debt ?? 0) || 0,
    }))
    .filter((r) => r.debt > 0)
    .sort((a, b) => b.debt - a.debt)
    .slice(0, 5);

  function toMs(value: unknown) {
    const d = value ? new Date(String(value)) : null;
    const ms = d ? d.getTime() : NaN;
    return Number.isFinite(ms) ? ms : 0;
  }

  function formatTimeMs(ms: number) {
    if (!ms) return "";
    const d = new Date(ms);
    return d.toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  const activityInventory = items
    .map((it) => it as Record<string, unknown>)
    .slice()
    .sort((a, b) => {
      const aDate = new Date(String(a.created_at ?? "")).getTime();
      const bDate = new Date(String(b.created_at ?? "")).getTime();
      if (Number.isFinite(aDate) && Number.isFinite(bDate) && aDate !== bDate) return bDate - aDate;
      const aId = String(a.id ?? "");
      const bId = String(b.id ?? "");
      return bId.localeCompare(aId);
    })
    .slice(0, 5)
    .map((it) => {
      const ts = toMs(it.created_at ?? it.updated_at);
      return {
        id: `inv-${String(it.id ?? "")}`,
        type: "inventory" as const,
        title: String(it.item_name ?? "New item"),
        subtitle: `Qty: ${Number(it.stock_level ?? 0) || 0}`,
        amountText: `₹ ${Number(it.price_per_unit ?? 0) || 0}`,
        timestampText: formatTimeMs(ts),
        timestampMs: ts,
      };
    });

  const activityCustomers = (khatabookRowsData ?? [])
    .map((c) => c as Record<string, unknown>)
    .slice()
    .sort((a, b) => {
      const aDate = new Date(String(a.created_at ?? "")).getTime();
      const bDate = new Date(String(b.created_at ?? "")).getTime();
      if (Number.isFinite(aDate) && Number.isFinite(bDate) && aDate !== bDate) return bDate - aDate;
      const aId = String(a.id ?? "");
      const bId = String(b.id ?? "");
      return bId.localeCompare(aId);
    })
    .slice(0, 5)
    .map((c) => {
      const ts = toMs(c.created_at ?? c.updated_at);
      return {
        id: `cust-${String(c.id ?? "")}`,
        type: "customer" as const,
        title: String(c.customer_name ?? "New customer"),
        subtitle: "Customer added",
        amountText: `₹ ${Number(c.total_debt ?? 0) || 0}`,
        timestampText: formatTimeMs(ts),
        timestampMs: ts,
      };
    });

  const activity = [...activityInventory, ...activityCustomers]
    .sort((a, b) => {
      const aDate = Number((a as { timestampMs?: unknown }).timestampMs ?? 0) || 0;
      const bDate = Number((b as { timestampMs?: unknown }).timestampMs ?? 0) || 0;
      if (aDate !== bDate) return bDate - aDate;
      return b.id.localeCompare(a.id);
    })
    .slice(0, 8);

  const isNewShop = items.length === 0 && (khatabookRowsData ?? []).length === 0;

  return (
    <DashboardEliteGrid
      isNewShop={isNewShop}
      totalStockValue={totalStockValue}
      totalCredit={totalCredit}
      lowStockCount={lowStockCount}
      activeDebtorsCount={activeDebtorsCount}
      topDebtors={topDebtors}
      activity={activity}
    />
  );
}
