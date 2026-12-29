import type { SupabaseClient } from "@supabase/supabase-js";

import { readCosts } from "@/lib/deliveries";
import { readItemPlans, readPlanSettings, type PlanSettings } from "@/lib/plan-data";
import { readCustomers, readStock } from "@/lib/shop-data";
import { creditFacts, stockFacts, type Customer } from "@/lib/shop-facts";
import { toProfit, type Batch, type ItemFacts, type MoneyItem, type Profit } from "@/lib/shop-money";

export async function readProfit(db: SupabaseClient, from: Date, to: Date): Promise<Profit | null> {
  const { data, error } = await db.rpc("money_facts", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error || !data) {
    console.error("Profit not read", error?.code);
    return null;
  }
  return toProfit(data as Record<string, unknown>);
}

export async function readBatches(db: SupabaseClient, owner: string): Promise<Batch[] | null> {
  const { data, error } = await db.from("batches").select("id,inventory_id,label,expiry,date_kind,mrp,remaining,unit_cost").eq("owner_id", owner).gt("remaining", 0)
    .order("expiry", { nullsFirst: false }).order("id").limit(1000);
  if (error) {
    console.error("Batches not read", error.code);
    return null;
  }
  return data.map((row) => ({
    id: String(row.id), itemId: String(row.inventory_id), label: String(row.label ?? ""), expiry: row.expiry ? String(row.expiry) : null,
    kind: row.date_kind === "best_before" ? "best_before" : "expiry", mrp: row.mrp == null ? null : Number(row.mrp), remaining: Number(row.remaining), unitCost: row.unit_cost == null ? null : Number(row.unit_cost),
  }));
}

export type MoneyData = { items: MoneyItem[]; batches: Batch[]; settings: PlanSettings; customers: Customer[]; outstanding: number; /** All stock at its selling prices. */ sellingValue: number };

/** Null when any part could not be read, so nothing is shown as zero by mistake. */
export async function readMoneyData(db: SupabaseClient, owner: string): Promise<MoneyData | null> {
  const [stock, facts, plans, settings, costs, batches, customers] = await Promise.all([
    readStock(db, owner), db.rpc("stock_facts"), readItemPlans(db, owner), readPlanSettings(db, owner), readCosts(db, owner), readBatches(db, owner), readCustomers(db, owner),
  ]);
  if (!stock || facts.error || !plans || !settings || !costs || !batches || !customers) return null;
  const known = facts.data as Record<string, ItemFacts>;
  return {
    settings, batches, customers, outstanding: creditFacts(customers).outstanding, sellingValue: stockFacts(stock).value,
    items: stock.map((i) => {
      const own = plans.get(i.id), f = known[i.id];
      return {
        id: i.id, name: i.item_name, unit: i.unit_type, stock: i.stock_level, price: i.price_per_unit,
        facts: { ...f, costed: Number(f?.costed ?? 0), worth: Number(f?.worth ?? 0) },
        lastCost: own?.buy_price ?? costs.get(i.id) ?? null, typical: own?.typical_daily ?? null, slowDays: own?.slow_days ?? null, paused: own?.paused ?? false,
      };
    }),
  };
}
