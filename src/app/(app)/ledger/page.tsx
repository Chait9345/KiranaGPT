import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { addKhatabookCustomer } from "@/lib/actions/khatabook";
import { LedgerClient } from "@/components/features/LedgerClient";

export default async function LedgerPage() {
  const supabase = await createSupabaseServerClient();

  try {
    await supabase.rpc("decay_khatabook_trust_scores");
  } catch {
    // ignore
  }

  const { data: customers } = await supabase.from("khatabook").select("*");
  const rows = (customers ?? []) as Array<Record<string, unknown>>;

  const customerIds = rows
    .map((r) => String((r as { id?: unknown }).id ?? "").trim())
    .filter((id) => id.length > 0);

  const { data: txData } = customerIds.length
    ? await supabase
        .from("transactions")
        .select("customer_id,item_name,amount,created_at")
        .in("customer_id", customerIds)
        .order("created_at", { ascending: false })
        .limit(200)
    : await supabase.from("transactions").select("customer_id").limit(0);

  const transactionsByCustomer: Record<string, Array<Record<string, unknown>>> = {};
  for (const tx of (txData ?? []) as Array<Record<string, unknown>>) {
    const cid = String(tx.customer_id ?? "").trim();
    if (!cid) continue;
    const arr = (transactionsByCustomer[cid] ??= []);
    if (arr.length >= 3) continue;
    arr.push(tx);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Khatabook Ledger</CardTitle>
        <CardDescription>Customer balances and WhatsApp reminders.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={addKhatabookCustomer} className="grid gap-3 rounded-xl border border-border bg-muted/10 p-4">
          <div className="text-sm font-medium">Add New Customer</div>
          <div className="grid gap-3 md:grid-cols-3">
            <div className="grid gap-2">
              <label htmlFor="name" className="text-sm font-medium">
                Name
              </label>
              <input
                id="name"
                name="name"
                required
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="phone" className="text-sm font-medium">
                Phone
              </label>
              <input
                id="phone"
                name="phone"
                inputMode="tel"
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid gap-2">
              <label htmlFor="initial_debt" className="text-sm font-medium">
                Initial Debt
              </label>
              <input
                id="initial_debt"
                name="initial_debt"
                type="number"
                step="0.01"
                defaultValue={0}
                className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <button
              type="submit"
              className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Save Customer
            </button>
          </div>
        </form>

        <LedgerClient rows={rows} transactionsByCustomer={transactionsByCustomer} />
      </CardContent>
    </Card>
  );
}
