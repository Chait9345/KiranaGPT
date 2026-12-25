"use client";

import * as React from "react";
import { Check, Trash2 } from "lucide-react";

import { ProductButton } from "@/components/features/ProductPicker";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { Product } from "@/lib/catalog";
import { checkLine, countsCases, lineNumbers, lineUnit, type Box, type DraftLine, type FreshProduct } from "@/lib/delivery-form";
import { rupees } from "@/lib/money";
import { quantityText } from "@/lib/quantity";
import { cn } from "@/lib/utils";

const link = "min-h-11 text-left text-sm font-semibold text-primary underline underline-offset-2";
const needs = "border-voice bg-voice/15";

/**
 * One line of the bill. What the bill says sits right next to what was counted,
 * and the difference shows as soon as the count is typed.
 */
export function DeliveryLineCard({ line, cost, strict, onChange, onPick, onSearch, onNew, onRemove }: {
  line: DraftLine;
  /** What the whole line cost, with its share of tax or discount. */
  cost: number | null;
  /** Mark everything that is still missing, not only what was unclear in the photo. */
  strict: boolean;
  onChange: (change: Partial<DraftLine>) => void;
  onPick: (product: Product) => void;
  onSearch: () => void;
  onNew: () => void;
  onRemove: () => void;
}) {
  const { t } = useLocale();
  const [editing, setEditing] = React.useState(false);
  const [damage, setDamage] = React.useState(false);
  const [cases, setCases] = React.useState(false);

  const unit = lineUnit(line);
  const printed = line.read?.printed;
  const numbers = lineNumbers(line);
  const { problems, paid, free, damaged } = numbers;
  const check = checkLine(numbers, cost);
  const amount = (n: number) => quantityText(n, unit);
  const name = line.product?.name || line.fresh?.name || line.text || t("receive.typed");
  const billOk = !(["packs", "cases", "perCase", "freePacks", "freeCases"] as const).some((box) => problems[box]);
  const countOk = line.counted.trim() !== "" && !problems.counted && !problems.damaged;
  const showCases = cases || countsCases(line);
  const open = editing || !line.text || !billOk || Boolean(line.read?.odd) || problems.amount === "bad";
  const price = line.product?.price ?? (Number(line.fresh?.price) || 0);

  const marked = (box: Box) => problems[box] === "bad" || (problems[box] === "empty" && (strict || line.unclear.includes(box)));
  const box = (id: Box, label: string) => (
    <label className="grid content-end gap-1 text-xs font-medium text-muted-foreground">
      {label}
      <input
        inputMode="decimal" autoComplete="off" value={line[id]} aria-label={`${label}, ${name}`} aria-invalid={marked(id) || undefined}
        onChange={(e) => onChange({ [id]: e.target.value })}
        className={cn("h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base text-foreground tabular-nums", marked(id) && needs)}
      />
    </label>
  );
  const freshBox = (id: keyof FreshProduct, label: string, className?: string) => {
    const missing = id !== "unit" && strict && (id === "price" ? !(Number(line.fresh?.price) > 0) : !line.fresh?.name.trim());
    return (
      <label className={cn("grid content-end gap-1 text-xs font-medium text-muted-foreground", className)}>
        {label}
        <input
          inputMode={id === "price" ? "decimal" : undefined} autoComplete="off" value={line.fresh?.[id] ?? ""} aria-label={`${label}, ${line.text || t("receive.typed")}`} aria-invalid={missing || undefined}
          onChange={(e) => onChange({ fresh: { ...line.fresh!, [id]: e.target.value } })}
          className={cn("h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base text-foreground", missing && needs)}
        />
      </label>
    );
  };

  return (
    <li className="grid gap-3 rounded-2xl border-2 border-dashed border-voice bg-background p-4">
      <div className="flex items-start justify-between gap-2">
        {/* The bill's own words, so every number below can be checked against them. */}
        <p className="min-w-0 break-words font-mono text-xs leading-5 text-muted-foreground">
          {line.text || t("receive.typed")}
          {printed ? <span className="block">{[printed.quantity, printed.free && t("receive.printedFree", { n: printed.free }), printed.one_case, printed.amount && `₹ ${printed.amount.replace(/^₹\s*/, "")}`].filter(Boolean).join(" · ")}</span> : null}
        </p>
        <button type="button" onClick={onRemove} aria-label={t("receive.removeItem", { name })} className="-mr-2 -mt-2 inline-flex min-h-12 w-11 shrink-0 items-center justify-center rounded-xl text-muted-foreground"><Trash2 className="h-4 w-4" /></button>
      </div>

      {line.product ? (
        <div className="flex items-start gap-3">
          <GoodsPicture name={line.product.name} />
          <div className="min-w-0 flex-1">
            <p className="break-words text-base font-semibold">{line.product.name}</p>
            {line.remembered ? <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-primary"><Check className="h-3.5 w-3.5" aria-hidden="true" />{t("receive.remembered")}</p> : null}
          </div>
          <button type="button" onClick={onSearch} aria-label={t("receive.changeProduct", { name: line.product.name })} className={`${link} -my-2.5 shrink-0`}>{t("receive.change")}</button>
        </div>
      ) : line.fresh ? (
        <fieldset className="grid gap-2 rounded-xl bg-muted p-3">
          <legend className="sr-only">{t("receive.isNew")}</legend>
          <p className="text-sm"><span className="font-semibold">{t("receive.isNew")}:</span> {t("receive.newHint")}</p>
          {freshBox("name", t("item.name"))}
          <div className="grid grid-cols-2 gap-2">
            {freshBox("price", `${t("receive.sellPrice")} (₹)`)}
            {freshBox("unit", t("item.unit"))}
          </div>
          <button type="button" onClick={onSearch} className={link}>{t("receive.search")}</button>
        </fieldset>
      ) : (
        <div data-needs={strict || undefined} className={cn("grid gap-2 rounded-xl bg-muted p-3", strict && `border ${needs}`)}>
          <p className="text-sm font-semibold">{t("receive.which")}</p>
          {line.suggestions.map((item) => <ProductButton key={item.id} item={item} onPick={onPick} />)}
          <div className="flex flex-wrap gap-x-5">
            <button type="button" onClick={onSearch} className={link}>{t("receive.search")}</button>
            <button type="button" onClick={onNew} className={link}>{t("receive.isNew")}</button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 items-start gap-2 rounded-2xl bg-card p-3">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{t("receive.onBill")}</p>
          <p className="flex h-14 flex-wrap content-center items-baseline gap-x-1"><Big text={billOk ? amount(check.expected) : "?"} /></p>
          {billOk && free > 0 ? <p className="text-xs text-muted-foreground">{t("receive.paidFree", { paid, free })}</p> : null}
        </div>
        <label className="text-xs font-medium text-muted-foreground">
          {t("receive.counted")}
          <input
            inputMode="decimal" autoComplete="off" value={line.counted} aria-label={`${t("receive.counted")}, ${name}`} aria-invalid={marked("counted") || undefined}
            onChange={(e) => onChange({ counted: e.target.value })}
            className={cn("mt-0 block h-14 w-full min-w-0 rounded-xl border-2 border-primary bg-card px-2 text-2xl font-semibold text-foreground tabular-nums", marked("counted") && needs)}
          />
        </label>
        {/* The sentence below says the same out loud. */}
        <div aria-hidden="true" className={countOk && billOk && check.short > 0 ? "text-missing" : "text-muted-foreground"}>
          <p className="text-xs font-medium">{t("receive.missing")}</p>
          <p className="flex h-14 flex-wrap content-center items-baseline gap-x-1">{countOk && billOk ? <Big text={amount(Math.max(0, check.short))} /> : <Big text="–" />}</p>
        </div>
      </div>
      {billOk && check.expected > 0 && !line.counted.trim() ? (
        <button type="button" onClick={() => onChange({ counted: String(check.expected) })} className="inline-flex min-h-12 items-center justify-center rounded-xl border border-primary bg-card px-4 text-sm font-semibold text-primary">
          {t("receive.allCame", { n: amount(check.expected) })}
        </button>
      ) : null}

      <div role="status" className="grid gap-1 text-sm empty:hidden">
        {countOk && billOk ? (
          <>
            {check.short > 0 ? <p className="font-semibold text-missing">{t("receive.short", { n: amount(check.short) })}</p>
              : check.extra > 0 ? <p className="font-semibold text-check">{t("receive.extra", { n: amount(check.extra) })}</p>
                : <p className="font-semibold text-save">{t("receive.matches")}</p>}
            {damaged > 0 ? <p className="font-semibold text-missing">{t("receive.badOnes", { n: amount(damaged) })}</p> : null}
            {check.unitCost !== null && check.unitCost > 0 ? (
              <p>
                {check.billCost !== null && check.billCost < check.unitCost
                  ? t("receive.costShort", { cost: rupees(check.unitCost), n: amount(check.expected), full: rupees(check.billCost) })
                  : t("receive.cost", { cost: rupees(check.unitCost) })}{" "}
                {price > 0 && check.unitCost > price ? <span className="font-semibold text-missing">{t("receive.costHigh", { price: rupees(price) })}</span>
                  : line.product ? <span className="text-muted-foreground">{t("receive.costAbove", { price: rupees(price) })}</span> : null}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      {open ? (
        <div className="grid gap-2 border-t border-border pt-3">
          {line.unclear.some((id) => line[id] === "") ? <p className="text-sm text-check">{t("receive.unclear")}</p>
            : line.read?.odd ? <p className="text-sm text-check">{t("receive.odd")}</p> : null}
          <div className="grid grid-cols-3 gap-2">
            {box("packs", t("receive.paid"))}
            {box("freePacks", t("receive.free"))}
            {box("amount", t("receive.amount"))}
            {showCases ? (
              <>
                {box("cases", t("receive.casesPaid", { unit: line.caseUnit || t("receive.case") }))}
                {box("freeCases", t("receive.casesFree", { unit: line.caseUnit || t("receive.case") }))}
                {box("perCase", t("receive.perCase", { unit: line.caseUnit || t("receive.case") }))}
              </>
            ) : null}
          </div>
          {showCases ? null : <button type="button" onClick={() => setCases(true)} className={link}>{t("receive.inCases")}</button>}
        </div>
      ) : null}
      {damage || line.damaged ? <div className="grid grid-cols-2 gap-3">{box("damaged", t("receive.damaged"))}</div> : null}
      {line.expiry === undefined ? null : (
        <label className="grid gap-1 text-xs font-medium text-muted-foreground">{t("receive.expiry")}
          <input type="date" value={line.expiry} aria-label={`${t("receive.expiry")}, ${name}`} onChange={(e) => onChange({ expiry: e.target.value })} className="h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base text-foreground" />
        </label>
      )}
      <div className="flex flex-wrap gap-x-5 empty:hidden">
        {line.expiry === undefined ? <button type="button" onClick={() => onChange({ expiry: "" })} className={link}>{t("receive.addExpiry")}</button> : null}
        {damage || line.damaged ? null : <button type="button" onClick={() => setDamage(true)} className={link}>{t("receive.someDamaged")}</button>}
        {open ? null : <button type="button" onClick={() => setEditing(true)} className={link}>{t("receive.editNumbers")}</button>}
      </div>
    </li>
  );
}

/** "12 pcs" with the number large and the unit small. */
function Big({ text }: { text: string }) {
  const [n, ...unit] = text.split(" ");
  return <><span className="text-2xl font-semibold tabular-nums">{n}</span>{unit.length ? <span className="break-all text-sm"> {unit.join(" ")}</span> : null}</>;
}
