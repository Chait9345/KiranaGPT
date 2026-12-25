"use client";

import { Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { saveButton, secondaryButton } from "@/components/ui/button-styles";
import { FormError, inputClass } from "@/components/ui/field";
import { PAGE_SIZE, PaginationBar } from "@/components/ui/pagination-bar";
import { guessSales, saveSetup } from "@/lib/actions/outlook";
import { rupees } from "@/lib/money";
import { LOW_STOCK_BELOW } from "@/lib/shop-facts";
import { cn } from "@/lib/utils";

type Row = { id: string; name: string; unit: string; price: number; cost: string; daily: string; low: string; /** From the bills, once there are enough. */ sales: number | null };
type Boxes = Pick<Row, "cost" | "daily" | "low"> & { guess: boolean };

/** Buying price, daily sale and warning level of every item, on one page. */
export function SetupClient({ rows }: { rows: Row[] }) {
  const { t } = useLocale();
  const router = useRouter();
  const [changed, setChanged] = React.useState<Record<string, Boxes>>({});
  const [page, setPage] = React.useState(1);
  const [busy, work] = React.useTransition();
  const [doing, setDoing] = React.useState<"guess" | "save" | null>(null);
  const [note, setNote] = React.useState("");
  const [error, setError] = React.useState("");
  if (!rows.length) return <p className="rounded-2xl bg-card p-6 text-center text-sm">{t("setup.empty")}</p>;

  const boxes = (row: Row): Boxes => changed[row.id] ?? { cost: row.cost, daily: row.daily, low: row.low, guess: false };
  const change = (row: Row, value: Partial<Boxes>) => { setNote(""); setChanged((all) => ({ ...all, [row.id]: { ...boxes(row), ...value } })); };

  const guess = () => { setDoing("guess"); work(async () => {
    setError(""); setNote("");
    const result = await guessSales().catch(() => ({ ok: false as const, error: "aiFailed" as const }));
    if (!result.ok) return setError(t(result.error === "bad" ? "error.aiFailed" : `error.${result.error}`));
    const empty = rows.filter((row) => row.id in result.guesses && !boxes(row).daily.trim());
    setChanged((all) => ({ ...all, ...Object.fromEntries(empty.map((row) => [row.id, { ...boxes(row), daily: String(result.guesses[row.id]), guess: true }])) }));
    setNote(empty.length ? t("setup.guessed", { n: empty.length }) : t("setup.guessNone"));
  }); };
  const save = () => { setDoing("save"); work(async () => {
    setError(""); setNote("");
    const result = await saveSetup(Object.entries(changed).map(([id, value]) => ({ id, ...value }))).catch(() => ({ ok: false as const, error: "notSaved" as const, bad: undefined, saved: 0 }));
    if (result.ok) { setChanged({}); setNote(t("setup.saved", { n: result.saved ?? 0 })); return router.refresh(); }
    setError(result.bad ? t("setup.bad", { item: rows.find((row) => row.id === result.bad)?.name ?? "" }) : t(`error.${result.error ?? "notSaved"}`));
  }); };

  const input = (row: Row, key: "cost" | "daily" | "low", label: string, hint?: string) => (
    <label className="grid content-end gap-1 text-xs text-muted-foreground">{label}
      <input inputMode="decimal" autoComplete="off" aria-label={`${label}, ${row.name}`} placeholder={hint} value={boxes(row)[key]} onChange={(e) => change(row, { [key]: e.target.value, ...(key === "daily" ? { guess: false } : {}) })}
        className={cn(inputClass, "px-2 text-foreground tabular-nums", key === "daily" && boxes(row).guess && "border-dashed border-voice")} />
    </label>
  );
  return (
    <>
      <button type="button" disabled={busy} onClick={guess} className={secondaryButton}><Sparkles className="h-4 w-4" aria-hidden="true" />{busy && doing === "guess" ? t("setup.guessing") : t("setup.guess")}</button>
      <FormError>{error || null}</FormError>
      <p role="status" className="text-sm font-medium text-save empty:hidden">{note}</p>
      <ul className="-mx-4 divide-y divide-border border-y border-border md:mx-0">
        {rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((row) => (
          <li key={row.id} className="grid gap-2 px-4 py-3 md:px-2">
            <div className="flex items-center gap-3">
              <GoodsPicture name={row.name} />
              <span className="min-w-0"><span className="block break-words text-sm font-semibold">{row.name}</span><span className="block text-xs text-muted-foreground">{t("setup.sellsAt", { price: `${rupees(row.price)}${row.unit ? ` / ${row.unit}` : ""}` })}{row.sales === null ? "" : ` · ${t("setup.fromSales", { n: `${row.sales} ${row.unit}` })}`}</span></span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {input(row, "cost", `${t("item.cost")} (₹)`)}
              {input(row, "daily", t("setup.daily"))}
              {input(row, "low", t("item.lowAt"), String(LOW_STOCK_BELOW))}
            </div>
          </li>
        ))}
      </ul>
      <PaginationBar page={page} totalPages={Math.max(1, Math.ceil(rows.length / PAGE_SIZE))} total={rows.length} onChange={setPage} />
      <button type="button" disabled={busy || !Object.keys(changed).length} onClick={save} className={saveButton}>{busy && doing === "save" ? t("common.saving") : t("setup.save")}</button>
    </>
  );
}
