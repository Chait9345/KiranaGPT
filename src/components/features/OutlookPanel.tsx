"use client";

import { CloudRain, CloudSun, Snowflake, Sparkles, Sun } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { panel, secondaryButton } from "@/components/ui/button-styles";
import { Field, FormError } from "@/components/ui/field";
import { askFestival } from "@/lib/actions/outlook";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import type { FestivalRow, GoodRow, OutlookView } from "@/lib/outlook-view";
import { formatDay } from "@/lib/time";

const skies = { hot: Sun, cold: Snowflake, rain: CloudRain, mild: CloudSun };

export function SkyLine({ view, hasCity }: { view: Pick<OutlookView, "sky">; hasCity: boolean }) {
  const { t } = useLocale();
  if (!hasCity) return <Link href="/settings" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary underline underline-offset-4"><CloudSun className="h-5 w-5" aria-hidden="true" />{t("outlook.weather.city")}</Link>;
  if (!view.sky) return <p className="text-sm text-muted-foreground">{t("outlook.weather.none")}</p>;
  const { sky, max, min, wet, days } = view.sky;
  const Icon = skies[sky];
  return <p className="flex items-center gap-2 text-sm font-semibold"><Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />{t(`outlook.weather.${sky}`, { max, min, n: wet, days })}</p>;
}

function Goods({ rows }: { rows: GoodRow[] }) {
  const { t } = useLocale();
  return (
    <ul className="divide-y divide-border">
      {rows.map((row) => (
        <li key={row.name} className="flex items-center gap-3 py-2 text-sm">
          <GoodsPicture name={row.name} />
          <span className="min-w-0 flex-1"><span className="block break-words font-semibold">{row.name}</span>{row.why ? <span className="block text-xs text-muted-foreground">{row.why}</span> : null}<span className="text-xs text-muted-foreground">{t("outlook.more", { percent: row.percent })}</span></span>
          <span className={row.left === null ? "max-w-[35%] shrink-0 text-right text-xs font-medium text-check" : "max-w-[35%] shrink-0 text-right text-xs"}>{row.left === null ? t("outlook.haveNot") : t("outlook.have", { n: row.left })}</span>
        </li>
      ))}
    </ul>
  );
}

function useAsk() {
  const router = useRouter();
  const [busy, work] = React.useTransition();
  const [error, setError] = React.useState<TranslationKey | null>(null);
  const ask = (input: { id?: string; name?: string; day?: string }) => work(async () => {
    setError(null);
    const result = await askFestival(input).catch(() => ({ ok: false as const, error: "aiFailed" as const }));
    if (!result.ok) return setError(result.error === "bad" ? "outlook.badDay" : `error.${result.error}`);
    router.refresh();
  });
  return { busy, error, ask };
}

function FestivalCard({ festival, first }: { festival: FestivalRow; first: boolean }) {
  const { t } = useLocale();
  const { busy, error, ask } = useAsk();
  const day = formatDay(festival.from, t("lang"));
  return (
    <details open={first} className="border-t border-border pt-1">
      <summary className="min-h-11 cursor-pointer content-center text-base font-semibold">{t(festival.days > 0 ? "outlook.in" : "outlook.now", { name: festival.name, day, days: festival.days })}</summary>
      <p className="text-xs text-muted-foreground">{t(festival.byAi ? "outlook.byAi" : "outlook.byList")}{festival.moon ? ` ${t("outlook.moon")}` : ""}</p>
      <Goods rows={festival.goods} />
      <FormError>{error ? t(error) : null}</FormError>
      {festival.byAi ? null : <button type="button" disabled={busy} onClick={() => ask({ id: festival.id })} className={`${secondaryButton} my-2 w-full`}><Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />{busy ? t("outlook.asking") : t("outlook.ask", { name: festival.name })}</button>}
    </details>
  );
}

/** Weather and festivals, and what they mean for this shop. */
export function OutlookPanel({ view, hasCity }: { view: OutlookView; hasCity: boolean }) {
  const { t } = useLocale();
  const { busy, error, ask } = useAsk();
  const [name, setName] = React.useState("");
  const [day, setDay] = React.useState("");
  return (
    <section aria-labelledby="outlook-title" className={panel}>
      <div>
        <h2 id="outlook-title" className="text-lg font-semibold">{t("outlook.title")}</h2>
        <p className="mt-1 text-xs text-muted-foreground">{t("outlook.hint")}</p>
      </div>
      <div>
        <SkyLine view={view} hasCity={hasCity} />
        {view.skyRows.length ? <Goods rows={view.skyRows} /> : null}
        {view.sky ? <a href="https://open-meteo.com/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-xs text-muted-foreground underline underline-offset-2">{t("outlook.source")}</a> : null}
      </div>
      {[...view.own, ...view.festivals].sort((a, b) => a.days - b.days).map((festival, i) => <FestivalCard key={festival.id} festival={festival} first={i === 0} />)}
      <details className="border-t border-border pt-1">
        <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-primary">{t("outlook.other")}</summary>
        <div className="grid grid-cols-2 items-end gap-3">
          <Field id="outlook-name" label={t("outlook.otherName")} maxLength={60} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          <Field id="outlook-day" type="date" label={t("outlook.otherDay")} value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        <div className="mt-2 grid gap-2">
          <FormError>{error ? t(error) : null}</FormError>
          <button type="button" disabled={busy} onClick={() => ask({ name, day })} className={secondaryButton}><Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />{busy ? t("outlook.asking") : t("outlook.otherAsk")}</button>
        </div>
      </details>
    </section>
  );
}
