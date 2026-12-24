import Link from "next/link";
import { redirect } from "next/navigation";

import { FormError } from "@/components/ui/field";
import { billFields, toSavedBill } from "@/lib/bills";
import { getTranslate } from "@/lib/i18n/server";
import { rupees } from "@/lib/money";
import { billName } from "@/lib/receipt";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { formatIst } from "@/lib/time";
import { cn } from "@/lib/utils";

const SIZE = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const button = "inline-flex min-h-11 items-center justify-center rounded-xl border border-border bg-card px-4 text-sm font-semibold";
const input = "h-11 w-full min-w-0 rounded-xl border border-border bg-background px-3 text-base";

export default async function BillsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const read = (key: string) => (typeof params[key] === "string" ? params[key] : "");
  const no = /^\d{1,12}$/.test(read("no")) ? Number(read("no")) : null;
  const start = /^\d{4}-\d{2}-\d{2}$/.test(read("day")) ? new Date(`${read("day")}T00:00:00+05:30`) : null;
  const day = start && !Number.isNaN(start.getTime()) ? start : null;
  const page = Math.max(1, Math.min(1000, Number.parseInt(read("page"), 10) || 1));

  const t = await getTranslate();
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  let query = db.from("transactions").select(billFields).eq("owner_id", user.id);
  if (no !== null) query = query.eq("bill_no", no);
  if (day) query = query.gte("created_at", day.toISOString()).lt("created_at", new Date(day.getTime() + DAY_MS).toISOString());
  // One more than a page, to know whether there is a next one.
  const { data, error } = await query.order("created_at", { ascending: false }).order("id").range((page - 1) * SIZE, page * SIZE);
  if (error) console.error("Bills not read", error.code);
  const bills = ((data ?? []) as unknown as Array<Record<string, unknown>>).map((row) => toSavedBill(row));
  const go = (to: number) => `/bills?${new URLSearchParams({ ...(day ? { day: read("day") } : {}), page: String(to) })}`;

  return (
    <div className="grid gap-4">
      <h1 className="text-lg font-semibold tracking-tight">{t("bill.list")}</h1>

      <form className="grid grid-cols-2 items-end gap-3 rounded-2xl border border-border bg-card p-4 sm:grid-cols-[1fr_1fr_auto]">
        <label className="grid gap-1 text-sm font-medium">{t("bill.findNumber")}<input name="no" inputMode="numeric" defaultValue={no ?? ""} className={input} /></label>
        <label className="grid gap-1 text-sm font-medium">{t("bill.findDay")}<input name="day" type="date" defaultValue={day ? read("day") : ""} className={input} /></label>
        <button type="submit" className={`${button} col-span-2 bg-primary text-primary-foreground sm:col-span-1`}>{t("bill.find")}</button>
        {no !== null || day ? <Link href="/bills" className="col-span-full text-sm font-semibold text-primary underline underline-offset-2">{t("bill.showAll")}</Link> : null}
      </form>

      {error ? <FormError>{t("error.shopData")}</FormError> : null}
      {!error && !bills.length ? <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">{t(no !== null || day ? "bill.noneFound" : "bill.noneYet")}</p> : null}
      {bills.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {bills.slice(0, SIZE).map((bill) => (
            <li key={bill.id}>
              <Link href={`/bills/${bill.id}`} prefetch={false} className="flex min-h-16 items-center justify-between gap-3 px-4 py-3 hover:bg-muted/50">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold">{billName(bill, t)}{bill.customer ? ` · ${bill.customer.name}` : ""}</span>
                  <span className="block text-xs text-muted-foreground">{formatIst(bill.savedAt, t("lang"))} · {t("bill.lines", { n: bill.lines.length })}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className={cn("block text-sm font-semibold tabular-nums", bill.cancelled && "text-muted-foreground line-through")}>{rupees(bill.total)}</span>
                  <span className={cn("block text-xs text-muted-foreground", bill.payment === "udhaar" && "text-amber-800", bill.cancelled && "font-semibold text-red-700")}>
                    {bill.cancelled ? t("bill.cancelled") : t(`pos.${bill.payment}`)}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {page > 1 || bills.length > SIZE ? (
        <nav className="flex justify-between gap-2" aria-label={t("bill.pages")}>
          {page > 1 ? <Link href={go(page - 1)} className={button}>{t("pagination.prev")}</Link> : <span />}
          {bills.length > SIZE ? <Link href={go(page + 1)} className={button}>{t("pagination.next")}</Link> : null}
        </nav>
      ) : null}
    </div>
  );
}
