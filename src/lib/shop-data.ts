import type { SupabaseClient } from "@supabase/supabase-js";

import { stockFields } from "@/lib/catalog";
import { toBill, toCustomer, toPayment, toStockItem, type Bill, type Customer, type Payment, type StockItem } from "@/lib/shop-facts";

/** `null` means the read failed. Callers must say so instead of showing zero. */
type Read<T> = Promise<T[] | null>;
type Answer = PromiseLike<{ data: unknown; error: { code?: string } | null }>;

// Supabase returns at most 1000 rows per request. Totals need every row, so
// this keeps asking until a page comes back short.
const PAGE = 1000;
const MAX_PAGES = 20;

async function readAll<T>(label: string, page: (from: number, to: number) => Answer, map: (row: Record<string, unknown>) => T): Read<T> {
  const rows: T[] = [];
  try {
    for (let n = 0; n < MAX_PAGES; n++) {
      const { data, error } = await page(n * PAGE, (n + 1) * PAGE - 1);
      if (error || !Array.isArray(data)) {
        console.error("Shop read failed", label, error?.code);
        return null;
      }
      rows.push(...(data as Array<Record<string, unknown>>).map(map));
      if (data.length < PAGE) return rows;
    }
    console.error("Shop read stopped early", label);
    return null;
  } catch {
    console.error("Shop read failed", label);
    return null;
  }
}

export function readStock(db: SupabaseClient, owner: string): Read<StockItem> {
  return readAll("inventory", (from, to) => db.from("inventory")
    .select(`${stockFields},expiry_date,item_plans(reorder_level,buy_price)`).eq("owner_id", owner).order("id").range(from, to), toStockItem);
}

export function readCustomers(db: SupabaseClient, owner: string): Read<Customer> {
  return readAll("khatabook", (from, to) => db.from("khatabook")
    .select("id,customer_name,phone_number,total_debt,credit_limit,last_transaction_at").eq("owner_id", owner).order("id").range(from, to), toCustomer);
}

export function readBillsSince(db: SupabaseClient, owner: string, since: Date): Read<Bill> {
  return readAll("transactions", (from, to) => db.from("transactions")
    .select("id,bill_no,created_at,payment_status,payment_method,total_amount,customer_id,customer_name,items,bill_cancellations(bill_id)").eq("owner_id", owner)
    .gte("created_at", since.toISOString()).order("created_at", { ascending: false }).order("id").range(from, to), toBill);
}

export function readPaymentsSince(db: SupabaseClient, owner: string, since: Date): Read<Payment> {
  return readAll("khata_payments", (from, to) => db.from("khata_payments")
    .select("id,customer_name,created_at,amount,method,undoes").eq("owner_id", owner)
    .gte("created_at", since.toISOString()).order("created_at", { ascending: false }).order("id").range(from, to), toPayment);
}
