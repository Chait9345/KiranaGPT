"use client";

import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { Field, inputClass } from "@/components/ui/field";
import { rupees } from "@/lib/money";
import { cleanUnit, UNITS } from "@/lib/units";

/** The usual units in a list, and a box for any other. */
export function UnitField({ id, name = "unit_type", initial }: { id: string; name?: string; initial: string }) {
  const { t } = useLocale();
  const unit = cleanUnit(initial) || "pcs";
  const known = (UNITS as readonly string[]).includes(unit);
  const [chosen, setChosen] = React.useState(known ? unit : "other");
  return (
    <div className="grid content-start gap-2">
      <Field id={id} label={t("item.unit")}>
        <select id={id} name={chosen === "other" ? undefined : name} value={chosen} onChange={(e) => setChosen(e.target.value)} className={inputClass}>
          {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
          <option value="other">{t("item.unitOther")}</option>
        </select>
      </Field>
      {chosen === "other" ? <input name={name} defaultValue={known ? "" : unit} maxLength={20} autoComplete="off" aria-label={t("item.unitType")} placeholder={t("item.unitType")} className={inputClass} /> : null}
    </div>
  );
}

/** What one costs, what it sells for, and at once what is left over. */
export function PriceFields({ prefix, price, cost }: { prefix: string; price: string; cost: string }) {
  const { t } = useLocale();
  const [buy, setBuy] = React.useState(cost);
  const [sell, setSell] = React.useState(price);
  const [b, s] = [Number(buy), Number(sell)];
  const known = buy.trim() !== "" && sell.trim() !== "" && b > 0 && s > 0;
  const left = Math.round((s - b) * 100) / 100;
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-3">
        <Field id={`${prefix}cost`} name="cost" type="number" inputMode="decimal" step="0.01" min="0" autoComplete="off" label={t("item.cost")} value={buy} onChange={(e) => setBuy(e.target.value)} />
        <Field id={`${prefix}price_per_unit`} name="price_per_unit" type="number" inputMode="decimal" step="0.01" min="0" autoComplete="off" label={t("item.price")} value={sell} onChange={(e) => setSell(e.target.value)} />
      </div>
      <p role="status" className={left >= 0 && known ? "text-sm font-medium text-save" : known ? "text-sm font-medium text-missing" : "text-xs text-muted-foreground"}>
        {!known ? t("item.costHint") : left >= 0 ? t("item.earn", { each: rupees(left), percent: Math.round((left / s) * 100) }) : t("item.lose", { each: rupees(-left) })}
      </p>
    </div>
  );
}
