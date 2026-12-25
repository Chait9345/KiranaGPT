"use client";

import * as React from "react";
import { ChevronRight, Search } from "lucide-react";
import Link from "next/link";

import { useLocale } from "@/components/providers/LocaleProvider";
import { inputClass } from "@/components/ui/field";
import { PAGE_SIZE, PaginationBar } from "@/components/ui/pagination-bar";
import { rupees } from "@/lib/money";

/** The first letter as a picture. It comes from CSS, so nothing reads it out before the name. */
function Initial({ name }: { name: string }) {
  return <span aria-hidden="true" data-letter={Array.from(name.trim())[0]?.toUpperCase() ?? ""} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-leaf/25 text-lg font-semibold text-primary before:content-[attr(data-letter)]" />;
}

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
    <div className="grid grid-cols-1 gap-3">
      <span className="relative block">
      <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground" aria-hidden="true" />
      <input
        type="search" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }}
        placeholder={t("ledger.search")} aria-label={t("ledger.search")}
        className={`${inputClass} pl-11`}
      />
      </span>
      <label className="flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" checked={highestFirst} onChange={(e) => { setHighestFirst(e.target.checked); setPage(1); }} className="h-5 w-5 rounded border-border accent-primary" />
        {t("ledger.highestDebt")}
      </label>

      {found.length ? (
        <ul className="-mx-4 divide-y divide-border border-y border-border md:mx-0">
          {found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((c) => (
            <li key={c.id}>
              <Link href={`/ledger/${c.id}`} prefetch={false} className="flex min-h-16 items-center gap-3 px-4 py-2.5 hover:bg-muted/50 md:px-2">
                <Initial name={c.name} />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words text-sm font-semibold">{c.name}</span>
                  <span className="block text-xs text-muted-foreground">
                    {c.phone || t("khata.noPhone")}
                    {c.balance > 0 && c.balance >= c.limit ? <span className="font-semibold text-missing"> · {t("khata.limitReached")}</span> : null}
                  </span>
                </span>
                <span className="shrink-0 whitespace-nowrap text-base font-semibold tabular-nums">{rupees(c.balance)}</span>
                <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground">{t(customers.length ? "ledger.noMatching" : "ledger.empty")}</p>}
      <PaginationBar page={page} totalPages={Math.max(1, Math.ceil(found.length / PAGE_SIZE))} total={found.length} onChange={setPage} />
    </div>
  );
}
