"use client";

import * as React from "react";
import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { useLocale } from "@/components/providers/LocaleProvider";
import { PAGE_SIZE, PaginationBar } from "@/components/ui/pagination-bar";
import { rupees } from "@/lib/money";

type Row = { id: string; name: string; phone: string; balance: number; limit: number };

export function LedgerClient({ customers }: { customers: Row[] }) {
  const { t } = useLocale();
  const [query, setQuery] = React.useState("");
  const [highestFirst, setHighestFirst] = React.useState(true);
  const [page, setPage] = React.useState(1);

  const q = query.trim().toLowerCase();
  const found = customers.filter((c) => !q || c.name.toLowerCase().includes(q) || (/^\d+$/.test(q) && c.phone.replace(/\D/g, "").endsWith(q.slice(-4))));
  found.sort(highestFirst ? (a, b) => b.balance - a.balance || a.name.localeCompare(b.name) : (a, b) => a.name.localeCompare(b.name));

  return (
    <div className="grid gap-3">
      <input
        type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }}
        placeholder={t("ledger.search")} aria-label={t("ledger.search")}
        className="h-12 w-full rounded-xl border border-border bg-card px-3 text-base"
      />
      <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={highestFirst} onChange={(e) => { setHighestFirst(e.target.checked); setPage(1); }} className="h-5 w-5 rounded border-border accent-primary" />
        {t("ledger.highestDebt")}
      </label>

      {found.length ? (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
          {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((c) => (
            <li key={c.id}>
              <Link href={`/ledger/${c.id}`} prefetch={false} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted/50">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c.phone || t("khata.noPhone")}
                    {c.balance > 0 && c.balance >= c.limit ? <span className="font-semibold text-red-700"> · {t("khata.limitReached")}</span> : null}
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-sm font-semibold tabular-nums">{rupees(c.balance)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">{t(customers.length ? "ledger.noMatching" : "ledger.empty")}</p>}
      <PaginationBar page={page} totalPages={Math.max(1, Math.ceil(found.length / PAGE_SIZE))} total={found.length} onChange={setPage} />
    </div>
  );
}
