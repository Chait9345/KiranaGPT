import type { SupabaseClient } from "@supabase/supabase-js";

import { readCosts, readDeliveries } from "@/lib/deliveries";
import { readCustomers, readStock } from "@/lib/shop-data";
import { toDoList } from "@/lib/todo";

/**
 * Stock, customers and everything that needs the owner. The dashboard, Dimaag AI and
 * the assistant all start here, so they can never disagree. Null parts could not be read.
 */
export async function readShopNow(db: SupabaseClient, owner: string, now: Date) {
  const [items, customers, deliveries, costs] = await Promise.all([
    readStock(db, owner), readCustomers(db, owner), readDeliveries(db, owner, { size: 200, onlyOpen: true }), readCosts(db, owner),
  ]);
  const todos = toDoList({ deliveries: deliveries ?? [], items: items ?? [], costs: costs ?? new Map(), customers: customers ?? [], now });
  return { items, customers, deliveries, costs, todos, complete: Boolean(items && customers && deliveries && costs) };
}
