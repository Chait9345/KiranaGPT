"use client";

import { X } from "lucide-react";
import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { bigInput, panel, primaryButton } from "@/components/ui/button-styles";
import { Field, FormError } from "@/components/ui/field";
import { addEvent, removeEvent, saveItemPlan, savePlanSettings, type FormState } from "@/lib/actions/plan";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import type { DemandEvent, ItemPlan, PlanSettings } from "@/lib/plan-data";
import { formatDay } from "@/lib/time";

const start: FormState = { ok: false };
const message = (state: FormState): TranslationKey | null => (!state.error ? null : state.error === "bad" ? "plan.item.bad" : state.error === "signin" ? "error.signin" : "money.failed");

function Done({ state, pending }: { state: FormState; pending: boolean }) {
  const { t } = useLocale();
  const error = message(state);
  return (
    <>
      <FormError>{!pending && error ? t(error) : null}</FormError>
      <p role="status" className="text-sm font-medium text-emerald-700 empty:hidden">{!pending && state.ok ? t("money.costSaved") : null}</p>
    </>
  );
}

export function ItemPlanForm({ id, plan }: { id: string; plan: ItemPlan | null }) {
  const { t } = useLocale();
  const [state, action, pending] = React.useActionState(saveItemPlan, start);
  const boxes: Array<[Exclude<keyof ItemPlan, "inventory_id" | "essential" | "paused">, TranslationKey]> = [
    ["typical_daily", "plan.item.typical"], ["buy_price", "plan.item.price"], ["pack", "plan.item.pack"], ["minimum", "plan.item.minimum"], ["reorder_level", "plan.item.level"],
    ["room", "plan.item.room"], ["shelf_days", "plan.item.shelf"], ["lead_days", "plan.item.lead"], ["slow_days", "plan.item.slow"],
  ];
  return (
    <form action={action} noValidate onReset={(e) => e.preventDefault()} className={panel}>
      <input type="hidden" name="inventory_id" value={id} />
      <div className="grid grid-cols-2 items-end gap-3">
        {boxes.map(([name, label]) => <Field key={name} id={name} name={name} label={t(label)} inputMode="decimal" autoComplete="off" className={bigInput} defaultValue={plan?.[name] ?? ""} />)}
      </div>
      {(["essential", "paused"] as const).map((name) => (
        <label key={name} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name={name} defaultChecked={plan?.[name]} className="h-5 w-5 shrink-0 accent-primary" />{t(`plan.item.${name}`)}</label>
      ))}
      <Done state={state} pending={pending} />
      <button type="submit" disabled={pending} className={primaryButton}>{pending ? t("common.saving") : t("common.saveChanges")}</button>
    </form>
  );
}

export function PlanSettingsForms({ settings, events }: { settings: PlanSettings; events: DemandEvent[] }) {
  const { t } = useLocale();
  const [usual, saveUsual, savingUsual] = React.useActionState(savePlanSettings, start);
  const [added, add, adding] = React.useActionState(addEvent, start);
  const [removing, startRemoving] = React.useTransition();
  return (
    <>
      <details className="rounded-2xl border border-border bg-card px-4 py-2">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">{t("plan.events")}</summary>
        <p className="text-xs text-muted-foreground">{t("plan.events.hint")}</p>
        <ul className="grid gap-1">
          {events.map((event) => (
            <li key={event.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="min-w-0 break-words"><span className="font-medium">{event.name}</span> · {t("plan.events.line", { from: formatDay(event.from, t("lang")), to: formatDay(event.to, t("lang")), percent: event.percent > 0 ? `+${event.percent}` : event.percent })}</span>
              <button type="button" disabled={removing} onClick={() => startRemoving(async () => { await removeEvent(event.id); })} aria-label={t("plan.events.remove", { name: event.name })} className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-muted-foreground"><X className="h-4 w-4" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
        <form action={add} noValidate className="grid grid-cols-2 items-end gap-3">
          <Field id="event-name" name="name" label={t("plan.events.name")} autoComplete="off" className={bigInput} />
          <Field id="event-percent" name="percent" label={t("plan.events.percent")} autoComplete="off" className={bigInput} />
          <Field id="event-starts" name="starts" type="date" label={t("plan.events.from")} className={bigInput} />
          <Field id="event-ends" name="ends" type="date" label={t("plan.events.to")} className={bigInput} />
          <div className="col-span-2 grid gap-2">
            <Done state={added} pending={adding} />
            <button type="submit" disabled={adding} className={primaryButton}>{t("plan.events.add")}</button>
          </div>
        </form>
      </details>
      <details className="rounded-2xl border border-border bg-card px-4 py-2">
        <summary className="min-h-11 cursor-pointer content-center font-semibold">{t("plan.settings")}</summary>
        <form action={saveUsual} noValidate onReset={(e) => e.preventDefault()} className="grid grid-cols-2 items-end gap-3">
          <Field id="lead_days" name="lead_days" label={t("plan.lead")} inputMode="numeric" className={bigInput} defaultValue={settings.lead_days} />
          <Field id="safety_days" name="safety_days" label={t("plan.safety")} inputMode="numeric" className={bigInput} defaultValue={settings.safety_days} />
          <Field id="slow_days" name="slow_days" label={t("plan.slow")} inputMode="numeric" className={bigInput} defaultValue={settings.slow_days} />
          <Field id="expiry_days" name="expiry_days" label={t("plan.expiry")} inputMode="numeric" className={bigInput} defaultValue={settings.expiry_days} />
          <div className="col-span-2 grid gap-2">
            <Done state={usual} pending={savingUsual} />
            <button type="submit" disabled={savingUsual} className={primaryButton}>{savingUsual ? t("common.saving") : t("common.saveChanges")}</button>
          </div>
        </form>
      </details>
    </>
  );
}
