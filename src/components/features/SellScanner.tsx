"use client";

import * as React from "react";
import { useActionState } from "react";
import { CircleCheck } from "lucide-react";

import { BarcodeScannerModal, useScanSound } from "@/components/features/BarcodeScannerModal";
import { UnitField } from "@/components/features/ItemFields";
import { useCatalog } from "@/components/features/useCatalog";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Field, FormError, inputClass } from "@/components/ui/field";
import { lookupBarcode } from "@/lib/actions/barcode-lookup";
import { lookup } from "@/lib/actions/catalog";
import { linkBarcode, quickAddInventoryItem, type ItemState } from "@/lib/actions/inventory";
import { toProduct, type Page, type Product } from "@/lib/catalog";
import { rupees } from "@/lib/money";
import { quantityText, smallUnit } from "@/lib/quantity";

/** What a scan led to. `null` means the camera is looking for a barcode. */
type Step =
  | { at: "checking" | "failed" | "link"; code: string }
  | { at: "unknown" | "new"; code: string; name: string }
  | { at: "added" | "noMore" | "noPrice"; item: Product }
  | { at: "choose"; items: Product[] }
  | null;

const button = "inline-flex min-h-12 items-center justify-center rounded-xl px-4 py-2 text-sm font-semibold disabled:opacity-60";
const primary = `${button} bg-primary text-primary-foreground`;
const secondary = `${button} border border-primary bg-card text-primary`;

export function SellScanner({ open, onOpenChange, ...rest }: { open: boolean; onOpenChange: (open: boolean) => void } & Rest) {
  useScanSound();
  // Mounted only while open, so every scan session starts clean.
  return open ? <Session onOpenChange={onOpenChange} {...rest} /> : null;
}

type Rest = {
  stock: Page;
  inCart: (id: string) => number;
  onAdd: (item: Product) => void;
  /** Loose goods: closes the scanner and asks how much. */
  onWeigh: (item: Product) => void;
  /** A product was linked or created, so the screen behind should reload its stock. */
  onStockChange: () => void;
};

function Session({ onOpenChange, stock, inCart, onAdd, onWeigh, onStockChange }: Rest & { onOpenChange: (open: boolean) => void }) {
  const { t } = useLocale();
  const [step, setStep] = React.useState<Step>(null);
  // An answer that arrives after the window is closed, or after the next scan, is ignored.
  const turn = React.useRef(0);
  React.useEffect(() => () => { turn.current = -1; }, []);

  function add(item: Product) {
    if (item.price <= 0) return setStep({ at: "noPrice", item });
    if (item.stock <= inCart(item.id)) return setStep({ at: "noMore", item });
    if (smallUnit(item.unit)) return onWeigh(item);
    onAdd(item);
    setStep({ at: "added", item });
  }

  async function check(code: string) {
    const mine = ++turn.current;
    setStep({ at: "checking", code });
    const page = await lookup("inventory", code, null, "barcode").catch(() => null);
    if (turn.current !== mine) return;
    if (!page?.ok) return setStep({ at: "failed", code });
    const items = page.rows.map(toProduct);
    if (items.length === 1) return add(items[0]);
    if (items.length) return setStep({ at: "choose", items });

    setStep({ at: "unknown", code, name: "" });
    const found = await lookupBarcode(code).catch(() => null); // only ever a suggestion
    if (turn.current !== mine || !found?.ok || !found.found) return;
    const name = [found.brand, found.name].filter(Boolean).join(" ");
    setStep((now) => (now?.at === "unknown" ? { ...now, name } : now));
  }

  function scanNext() {
    turn.current += 1;
    setStep(null);
  }

  function saved(row: ItemState) {
    if (!row.ok || !row.item) return;
    onStockChange();
    add(toProduct(row.item));
  }

  const next = (label = t("sellScan.next"), look = secondary) => <button type="button" onClick={scanNext} className={look}>{label}</button>;

  return (
    <BarcodeScannerModal open onOpenChange={onOpenChange} onDetected={check} paused={step !== null}>
      <div className="grid gap-3">
        <div role="status" className="empty:hidden">
          {step?.at === "checking" ? <p className="py-6 text-center text-sm text-muted-foreground">{t("sellScan.checking", { code: step.code })}</p> : null}
          {step?.at === "added" ? (
            <div className="flex items-center gap-3">
              <GoodsPicture name={step.item.name} className="h-16 w-16" />
              <div className="min-w-0">
              <p className="flex items-center gap-2 text-lg font-semibold text-save"><CircleCheck className="h-5 w-5 shrink-0" aria-hidden="true" />{t("pos.scan.added", { name: step.item.name })}</p>
              <p className="mt-1 text-sm">{perUnit(step.item)} · {t("sellScan.inCart", { n: inCart(step.item.id) })}</p>
              </div>
            </div>
          ) : null}
          {step?.at === "noMore" ? <Notice>{t("pos.scan.noMore", { name: step.item.name })}</Notice> : null}
          {step?.at === "noPrice" ? <Notice>{t("sellScan.noPrice", { name: step.item.name })}</Notice> : null}
          {step?.at === "failed" ? <Notice>{t("pos.scan.failed")}</Notice> : null}
          {step?.at === "unknown" ? (
            <Notice>
              <span className="font-semibold">{t("sellScan.unknown", { code: step.code })}</span><br />
              {t("sellScan.unknownHint")}{step.name ? <><br />{t("sellScan.looksLike", { name: step.name })}</> : null}
            </Notice>
          ) : null}
          {step?.at === "choose" ? <p className="text-sm font-medium">{t("sellScan.choose")}</p> : null}
        </div>

        {step?.at === "added" ? (
          <div className="grid grid-cols-2 gap-2">
            <button type="button" autoFocus onClick={scanNext} className={`${primary} col-span-2`}>{t("sellScan.next")}</button>
            <button type="button" onClick={() => add(step.item)} disabled={step.item.stock <= inCart(step.item.id)} className={secondary}>{t("sellScan.oneMore")}</button>
            <button type="button" onClick={() => onOpenChange(false)} className={secondary}>{t("sellScan.done")}</button>
          </div>
        ) : null}
        {step?.at === "noMore" || step?.at === "noPrice" ? next(undefined, primary) : null}
        {step?.at === "failed" ? <><button type="button" onClick={() => check(step.code)} className={primary}>{t("scanner.tryAgain")}</button>{next()}</> : null}
        {step?.at === "choose" ? <><ProductList items={step.items} onPick={add} />{next()}</> : null}
        {step?.at === "unknown" ? (
          <>
            <button type="button" onClick={() => setStep({ at: "link", code: step.code })} className={primary}>{t("sellScan.link")}</button>
            <button type="button" onClick={() => setStep({ ...step, at: "new" })} className={secondary}>{t("sellScan.addNew")}</button>
            {next(t("sellScan.again"))}
          </>
        ) : null}
        {step?.at === "link" || step?.at === "new" ? <p className="text-sm text-muted-foreground">{t("sellScan.unknown", { code: step.code })}</p> : null}
        {step?.at === "link" ? <LinkForm code={step.code} stock={stock} onSaved={saved}>{next(t("sellScan.again"))}</LinkForm> : null}
        {step?.at === "new" ? <NewForm code={step.code} name={step.name} onSaved={saved}>{next(t("sellScan.again"))}</NewForm> : null}
      </div>
    </BarcodeScannerModal>
  );
}

const perUnit = (item: Product) => `${rupees(item.price)}${item.unit ? ` / ${item.unit}` : ""}`;

function Notice({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-voice bg-voice/15 p-4 text-sm text-check">{children}</p>;
}

function ProductList({ items, onPick, busy = false }: { items: Product[]; onPick: (item: Product) => void; busy?: boolean }) {
  const { t } = useLocale();
  return (
    <ul className="grid max-h-64 gap-2 overflow-y-auto">
      {items.map((item) => (
        <li key={item.id}>
          <button type="button" disabled={busy} onClick={() => onPick(item)} className="flex min-h-12 w-full items-center justify-between gap-3 rounded-xl border border-border bg-card px-3 py-2 text-left text-sm disabled:opacity-60">
            <span className="min-w-0"><span className="font-semibold">{item.name}</span><br /><span className="text-xs text-muted-foreground">{t("pos.stockLeft", { n: quantityText(item.stock, item.unit) })}</span></span>
            <span className="shrink-0 tabular-nums">{perUnit(item)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** The owner says which product this pack is. Nothing is matched by name for them. */
function LinkForm({ code, stock, onSaved, children }: { code: string; stock: Page; onSaved: (row: ItemState) => void; children: React.ReactNode }) {
  const { t } = useLocale();
  const [query, setQuery] = React.useState("");
  const [replacing, setReplacing] = React.useState<Product | null>(null);
  const [error, setError] = React.useState<ItemState["error"]>();
  const [busy, start] = React.useTransition();
  const found = useCatalog("inventory", query, stock);
  const items = found.rows.map(toProduct);

  function link(item: Product) {
    setError(undefined);
    start(async () => {
      const row = await linkBarcode(item.id, code).catch((): ItemState => ({ ok: false, error: "notSaved" }));
      if (row.ok) onSaved(row);
      else setError(row.error);
    });
  }

  if (replacing) {
    return (
      <>
        <Notice>{t("sellScan.replace", { name: replacing.name, code: replacing.barcode })}</Notice>
        <FormError>{error ? t(`error.${error}`) : null}</FormError>
        <button type="button" autoFocus disabled={busy} onClick={() => link(replacing)} className={primary}>{busy ? t("common.saving") : t("sellScan.replaceYes")}</button>
        <button type="button" disabled={busy} onClick={() => setReplacing(null)} className={secondary}>{t("sellScan.back")}</button>
      </>
    );
  }
  return (
    <>
      <label className="grid gap-2 text-sm font-medium">
        {t("sellScan.linkTitle")}
        <input type="search" autoFocus value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("pos.searchProducts")} className={`${inputClass} font-normal`} />
      </label>
      <FormError>{error ? t(`error.${error}`) : null}</FormError>
      <ProductList items={items} busy={busy} onPick={(item) => (item.barcode ? setReplacing(item) : link(item))} />
      {found.loading ? <p role="status" className="text-sm text-muted-foreground">{t("pos.loadingProducts")}</p> : null}
      {found.failed ? <button type="button" onClick={found.retry} className={secondary}>{t("pos.retryStock")}</button> : null}
      {!found.loading && !found.failed && !items.length ? <p className="text-sm text-muted-foreground">{t("pos.noMatches")}</p> : null}
      {found.next ? <button type="button" onClick={found.more} className={secondary}>{t("pos.moreProducts")}</button> : null}
      {children}
    </>
  );
}

function NewForm({ code, name, onSaved, children }: { code: string; name: string; onSaved: (row: ItemState) => void; children: React.ReactNode }) {
  const { t } = useLocale();
  const [state, formAction, pending] = useActionState(async (previous: ItemState, form: FormData) => {
    const row = await quickAddInventoryItem(previous, form).catch((): ItemState => ({ ok: false, error: "notSaved" }));
    if (row.ok) onSaved(row);
    return row;
  }, { ok: false });

  return (
    <form noValidate onReset={(event) => event.preventDefault()} action={formAction} className="grid gap-3">
      <input type="hidden" name="barcode" value={code} />
      <Field id="scan_name" name="item_name" label={t("item.name")} defaultValue={name} autoComplete="off" autoFocus />
      <div className="grid grid-cols-3 gap-3">
        <Field id="scan_price" name="price_per_unit" type="number" inputMode="decimal" step="0.01" min="0" label={t("sellScan.price")} />
        <Field id="scan_stock" name="stock_level" inputMode="decimal" autoComplete="off" label={t("item.stock")} />
        <UnitField id="scan_unit" initial="pcs" />
      </div>
      <FormError>{!pending && state.error ? t(`error.${state.error}`) : null}</FormError>
      <button type="submit" disabled={pending} className={primary}>{pending ? t("common.saving") : t("sellScan.save")}</button>
      {children}
    </form>
  );
}
