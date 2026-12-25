"use client";

import { X } from "lucide-react";
import Link from "next/link";
import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { bigInput, panel, primaryButton, saveButton, secondaryButton, textButton } from "@/components/ui/button-styles";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { approvePlan, planPurchase, type SavedPlan } from "@/lib/actions/plan";
import type { LeftOut, PlanLine } from "@/lib/buying-plan";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { whatsappLink } from "@/lib/phone";
import { paise, planReason, planText } from "@/lib/plan-words";
import { quantityText, readQuantity } from "@/lib/quantity";
import { formatIst } from "@/lib/time";
import { cn } from "@/lib/utils";

const money = (text: string) => (/^\d{1,8}(\.\d{1,2})?$/.test(text.trim()) ? Number(text) : null);

export function PlanClient({ last, reserve, cover }: { last: SavedPlan | null; reserve: number; cover: number }) {
  const { t } = useLocale();
  const [saved, setSaved] = React.useState(last);
  const [boxes, setBoxes] = React.useState({ budget: last ? String(last.plan.budget / 100) : "", reserve: String(last ? last.plan.reserve / 100 : reserve || ""), cover: String(last?.cover ?? cover) });
  /** What the owner typed for one item. Empty text while typing, "0" when left out. */
  const [own, setOwn] = React.useState<Record<string, string>>(() => Object.fromEntries(Object.entries(last?.fixed ?? {}).map(([id, n]) => [id, String(n)])));
  const [changed, setChanged] = React.useState(false);
  const [busy, setBusy] = React.useState<"plan" | "approve" | null>(null);
  const [error, setError] = React.useState<TranslationKey | null>(null);
  const [copied, setCopied] = React.useState(false);

  async function make(from: SavedPlan | null) {
    const [budget, keep] = [money(boxes.budget), boxes.reserve.trim() ? money(boxes.reserve) : 0];
    if (budget === null || keep === null) return setError("plan.badMoney");
    const units = new Map(from?.plan.lines.map((line) => [line.id, line.unit]));
    const fixed: Record<string, number> = {};
    for (const [id, text] of Object.entries(own)) {
      const n = Number(text) === 0 && text.trim() !== "" ? 0 : readQuantity(text, units.get(id) ?? "kg");
      if (n !== null) fixed[id] = n;
    }
    setBusy("plan");
    setError(null);
    const result = await planPurchase({ budget, reserve: keep, cover: Number(boxes.cover) || undefined, fixed: from ? fixed : {}, series: from?.series }).catch(() => null);
    setBusy(null);
    if (!result) return setError("plan.noAnswer");
    if (!result.ok) return setError(result.error === "signin" ? "error.signin" : `plan.${result.error}`);
    setSaved(result.saved);
    setOwn(Object.fromEntries(Object.entries(result.saved.fixed).map(([id, n]) => [id, String(n)])));
    setChanged(false);
    setCopied(false);
  }

  async function approve() {
    setBusy("approve");
    setError(null);
    const result = await approvePlan(saved!.id).catch(() => null);
    setBusy(null);
    if (!result) return setError("plan.noAnswer");
    if (result.ok) return setSaved({ ...saved!, approvedAt: result.at });
    if (result.error === "stale") {
      await make(saved);
      return setError("plan.stale");
    }
    setError(result.error === "signin" ? "error.signin" : `plan.${result.error}`);
  }

  const box = (id: keyof typeof boxes, label: string) => (
    <Field id={`plan-${id}`} label={label} inputMode={id === "cover" ? "numeric" : "decimal"} autoComplete="off" className={bigInput} value={boxes[id]}
      onChange={(e) => { setBoxes((all) => ({ ...all, [id]: e.target.value })); if (saved) setChanged(true); }} />
  );
  const plan = saved?.plan;
  const change = (line: PlanLine, text: string) => { setOwn((all) => ({ ...all, [line.id]: text })); setChanged(true); };
  const why: LeftOut[] = ["noCost", "budget", "noDemand", "inbound", "noRoom", "minimum", "paused", "enough"];

  return (
    <>
      <form className={panel} onSubmit={(e) => { e.preventDefault(); void make(saved); }}>
        <div className="grid grid-cols-2 items-end gap-3">
          {box("budget", t("plan.budget"))}
          {box("reserve", t("plan.reserve"))}
        </div>
        {box("cover", t("plan.cover"))}
        <button type="submit" disabled={busy !== null} className={primaryButton}>{busy === "plan" ? t("plan.making") : t(plan ? "plan.again" : "plan.make")}</button>
        <FormError>{error ? t(error) : null}</FormError>
      </form>

      {saved && plan ? (
        <section aria-label={t("plan.title")} className={panel}>
          <p className="text-xs text-muted-foreground">{t("plan.version", { n: saved.version, when: formatIst(saved.at, t("lang")) })}</p>
          <dl className="grid gap-1 text-sm">
            {([["plan.spend", plan.spent], ["plan.limit", plan.limit], ["plan.left", plan.budget - plan.spent]] as const).map(([key, n], i) => (
              <div key={key} className={cn("flex justify-between gap-3", i === 0 && "items-baseline text-lg font-semibold [&>dd]:text-2xl")}><dt>{t(key)}</dt><dd className="tabular-nums">{paise(n)}</dd></div>
            ))}
          </dl>
          {plan.lines.length ? <Shelf lines={plan.lines} /> : null}
          {plan.lines.length ? (
            <ul className="grid gap-3">
              {plan.lines.map((line) => (
                <li key={line.id} className={cn("grid gap-2 border-t border-border pt-3", own[line.id] === "0" && "opacity-50")}>
                  <div className="flex items-center gap-3">
                    <GoodsPicture name={line.name} />
                    <Link href={`/plan/item/${line.id}`} prefetch={false} className="inline-flex min-h-11 min-w-0 flex-1 items-center break-words font-semibold">{line.name}</Link>
                    <span className="shrink-0 font-semibold tabular-nums">{paise(line.paise)}</span>
                  </div>
                  <p className="text-xs leading-5 text-muted-foreground">{planReason(line, t)}</p>
                  <div className="flex items-center gap-2">
                    <input inputMode="decimal" autoComplete="off" aria-label={t("plan.quantity", { name: line.name })} disabled={saved.approvedAt !== null}
                      value={own[line.id] ?? String(line.quantity)} onChange={(e) => change(line, e.target.value)} className={cn(inputClass, "max-w-24 tabular-nums")} />
                    <span className="flex-1 text-sm text-muted-foreground">{line.unit}</span>
                    {saved.approvedAt ? null : (
                      <button type="button" onClick={() => change(line, "0")} aria-label={t("plan.remove", { name: line.name })} className="grid h-11 w-11 place-items-center rounded-xl text-muted-foreground"><X className="h-4 w-4" aria-hidden="true" /></button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm">{t("plan.empty")}</p>}

          {saved.approvedAt ? <p role="status" className="text-sm font-semibold text-save">{t("plan.approved", { when: formatIst(saved.approvedAt, t("lang")) })}</p>
            : changed ? <p role="status" className="text-sm text-check">{t("plan.changed")}</p>
              : plan.lines.length ? <button type="button" disabled={busy !== null} onClick={() => void approve()} className={saveButton}>{t("plan.approve")}</button> : null}
          {plan.lines.length && !changed ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <a href={whatsappLink(planText(plan, t))} target="_blank" rel="noopener noreferrer" className={secondaryButton}>{t("plan.share")}</a>
              <button type="button" onClick={() => void navigator.clipboard?.writeText(planText(plan, t)).then(() => setCopied(true), () => {})} className={secondaryButton}>{t(copied ? "plan.copied" : "plan.copy")}</button>
            </div>
          ) : null}

          {plan.leftOut.length ? (
            <details className="border-t border-border pt-2">
              <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-primary">{t("plan.out.title")} ({plan.leftOut.length})</summary>
              <div className="grid gap-3">
                {why.map((reason) => {
                  const items = plan.leftOut.filter((item) => item.why === reason);
                  return items.length ? (
                    <div key={reason}>
                      <h3 className="text-sm font-semibold">{t(`plan.out.${reason}`)}</h3>
                      <ul className="flex flex-wrap gap-x-4">
                        {items.slice(0, 60).map((item) => <li key={item.id}><Link href={`/plan/item/${item.id}`} prefetch={false} className={cn(textButton, "inline-flex items-center font-normal")}>{item.name}</Link></li>)}
                      </ul>
                    </div>
                  ) : null;
                })}
              </div>
            </details>
          ) : null}
        </section>
      ) : null}
    </>
  );
}

/** Each part is as wide as its share of the money. Only a picture: the list below has the amounts. */
function Shelf({ lines }: { lines: PlanLine[] }) {
  return (
    <div aria-hidden="true" className="flex h-20 overflow-hidden rounded-2xl border-b-8 border-deep bg-primary px-1">
      {lines.map((line) => (
        <span key={line.id} className="grid min-w-0 basis-0 place-items-end justify-items-center border-r border-deep last:border-r-0" style={{ flexGrow: Math.max(1, line.paise) }}>
          <GoodsPicture name={line.name} className="h-14 w-full max-w-16 rounded-none bg-transparent bg-bottom p-0" />
        </span>
      ))}
    </div>
  );
}

export type Lasting = { id: string; name: string; left: number; unit: string; state: "now" | "risk"; from: number | null; to: number | null };

/** Two different things, side by side: low now is a fact, "may run out" is a guess. */
export function LastingList({ rows, unknown, lowBelow }: { rows: Lasting[]; unknown: number; lowBelow: number }) {
  const { t } = useLocale();
  return (
    <section className={panel}>
      <div>
        <h2 className="text-lg font-semibold">{t("plan.lasts.title")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{t("plan.lasts.hint", { n: lowBelow })}</p>
      </div>
      {rows.length ? (
        <ul className="grid gap-2">
          {rows.map((row) => (
            <li key={row.id} className="flex items-center gap-3 border-t border-border pt-2 text-sm">
              <GoodsPicture name={row.name} />
              <Link href={`/plan/item/${row.id}`} prefetch={false} className="min-h-11 min-w-0 flex-1">
                <span className="block break-words font-semibold">{row.name}</span>
                <span className="text-xs text-muted-foreground">
                  {[quantityText(row.left, row.unit), row.from !== null && (row.to === null ? t("plan.lasts.more", { from: row.from }) : row.from === row.to ? t("plan.lasts.one", { from: row.from }) : t("plan.lasts.range", { from: row.from, to: row.to }))].filter(Boolean).join(" · ")}
                </span>
              </Link>
              <span className={cn("shrink-0 rounded-full px-2 py-1 text-xs font-medium", row.state === "now" ? "bg-missing/10 text-missing" : "bg-voice/15 text-check")}>{t(`plan.lasts.${row.state}`)}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm">{t("plan.lasts.none")}</p>}
      {unknown > 0 ? <p className="text-xs text-muted-foreground">{t("plan.lasts.unknown", { n: unknown })}</p> : null}
    </section>
  );
}
