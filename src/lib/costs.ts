import type { SupabaseClient } from "@supabase/supabase-js";

type Extras = { buy_price?: number | null; reorder_level?: number | null; typical_daily?: number | null; typical_guess?: boolean };

/**
 * Keeps what the owner pays for one item. Stock that had no known cost gets this
 * one, so the next sale shows a profit. Stock with a known cost keeps what it
 * really cost.
 */
export async function saveCost(db: SupabaseClient, owner: string, item: string, extras: Extras): Promise<boolean> {
  if (!Object.keys(extras).length) return true;
  const { error } = await db.from("item_plans").upsert({ inventory_id: item, owner_id: owner, ...extras, updated_at: new Date().toISOString() });
  if (error) {
    console.error("Buying price not saved", error.code);
    return false;
  }
  if (!extras.buy_price) return true;
  const cost = await db.rpc("set_stock_cost", { p_item: item, p_unit_cost: extras.buy_price });
  if (cost.error && !/already known/i.test(cost.error.message)) {
    console.error("Stock cost not saved", cost.error.code);
    return false;
  }
  return true;
}
