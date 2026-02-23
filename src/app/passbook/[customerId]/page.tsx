import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { createClient } from "@supabase/supabase-js";

import { getSupabaseEnv } from "@/lib/supabase/env";

function toNumber(v: unknown) {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatMoney(n: number) {
  return `₹ ${Math.round(n).toLocaleString("en-IN")}`;
}

export const runtime = "nodejs";

export default async function PassbookPage({ params }: { params: { customerId: string } }) {
  const { customerId } = params;

  const { url, anonKey } = getSupabaseEnv();
  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const cid = String(customerId ?? "").trim();

  const { data: customer } = cid
    ? await supabase
        .from("khatabook")
        .select("id,customer_name,total_debt,phone_number")
        .eq("id", cid)
        .maybeSingle()
    : await supabase.from("khatabook").select("id").limit(0).maybeSingle();

  const { data: tx } = cid
    ? await supabase
        .from("transactions")
        .select("item_name,amount,created_at")
        .eq("customer_id", cid)
        .order("created_at", { ascending: false })
        .limit(5)
    : await supabase.from("transactions").select("item_name").limit(0);

  const name = String((customer as any)?.customer_name ?? "Customer");
  const debt = toNumber((customer as any)?.total_debt);

  const vpa = process.env.NEXT_PUBLIC_UPI_VPA ?? "";
  const payee = process.env.NEXT_PUBLIC_UPI_NAME ?? "KiranaGPT";

  const upiLink = vpa
    ? `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(payee)}&am=${encodeURIComponent(String(
        Math.max(0, debt),
      ))}&cu=INR`
    : "";

  return (
    <div className="mx-auto grid max-w-lg gap-4 px-4 py-6">
      <Card>
        <CardHeader>
          <CardTitle>Passbook</CardTitle>
          <CardDescription>View-only customer ledger</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4 backdrop-blur-md">
            <div className="text-xs font-medium text-muted-foreground">Customer</div>
            <div className="mt-1 text-base font-semibold tracking-tight">{name}</div>
            <div className="mt-3 flex items-center justify-between">
              <div className="text-sm text-muted-foreground">Outstanding</div>
              <div className="text-lg font-semibold text-foreground">{formatMoney(debt)}</div>
            </div>
          </div>

          <div className="mt-4 rounded-2xl border border-border">
            <div className="border-b border-border bg-muted/20 px-4 py-3 text-sm font-semibold">Recent transactions</div>
            <div className="divide-y divide-border">
              {(tx ?? []).map((t: any, idx: number) => {
                const item = String(t.item_name ?? "Purchase");
                const amount = toNumber(t.amount);
                const when = t.created_at ? new Date(String(t.created_at)).toLocaleString("en-IN") : "";
                return (
                  <div key={`${idx}-${item}`} className="flex items-start justify-between gap-3 px-4 py-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{item}</div>
                      <div className="mt-1 text-xs text-muted-foreground">{when}</div>
                    </div>
                    <div className="shrink-0 text-sm font-semibold">{formatMoney(amount)}</div>
                  </div>
                );
              })}

              {!tx?.length ? (
                <div className="px-4 py-6 text-center text-sm text-muted-foreground">No transactions found.</div>
              ) : null}
            </div>
          </div>

          <div className="mt-4">
            {upiLink ? (
              <a
                href={upiLink}
                className="inline-flex h-12 w-full items-center justify-center rounded-2xl bg-emerald-500 text-base font-semibold text-emerald-950"
              >
                Pay via UPI
              </a>
            ) : (
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
                UPI not configured. Set NEXT_PUBLIC_UPI_VPA.
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
