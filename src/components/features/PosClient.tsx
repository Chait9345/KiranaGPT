"use client";

import * as React from "react";
import { Minus, Plus, ReceiptText, ScanBarcode, Search, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

import { CustomerPicker, toBuyer } from "@/components/features/CustomerPicker";
import { PayBar } from "@/components/features/PayBar";
import { QuantitySheet } from "@/components/features/QuantitySheet";
import { SavedSalePanel } from "@/components/features/SavedSalePanel";
import { SellScanner } from "@/components/features/SellScanner";
import { UpiPay } from "@/components/features/UpiPay";
import { useCatalog } from "@/components/features/useCatalog";
import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { useLocale } from "@/components/providers/LocaleProvider";
import { FormError, inputClass } from "@/components/ui/field";
import { PageHead } from "@/components/ui/page-head";
import { saveButton, secondaryButton } from "@/components/ui/button-styles";
import { checkoutPos, findSale, type CheckoutError } from "@/lib/actions/pos";
import type { PaymentMethod, SavedBill } from "@/lib/bills";
import { toProduct, type Page, type Product, type Row } from "@/lib/catalog";
import { lineAmount, rupees, sumRupees } from "@/lib/money";
import { quantityText, smallUnit } from "@/lib/quantity";
import { settleSale, startNextSale, updateSaleDraft, useSaleDraft, type CartLine } from "@/lib/sale-draft";
import type { Shop } from "@/lib/shop";
import { cn } from "@/lib/utils";

const textButton = "font-semibold text-primary underline underline-offset-2";
/** Scrolled to, it stays clear of the top bar and the bottom menu. */
const inSight = "scroll-mb-[calc(var(--menu-height)+1rem)] scroll-mt-[calc(4.25rem+var(--safe-top))] outline-none";
const step = "inline-flex h-12 w-12 items-center justify-center rounded-full disabled:opacity-50";

/** Puts the newest prices and stock on the cart, and marks what is different. */
function withFreshStock(lines: CartLine[], rows: Row[]): CartLine[] {
  const fresh = new Map(rows.map((row) => [row.id, toProduct(row)]));
  return lines.map((line) => {
    const now = fresh.get(line.id);
    if (!now) return { ...line, stock: 0, changed: "gone" };
    return { ...now, quantity: line.quantity, changed: now.price !== line.price ? "price" : now.stock < line.quantity ? "stock" : undefined };
  });
}

export function PosClient({ owner, shop, items, customers, initialCustomer, initialQuery, missingCustomer, spoken }: {
  owner: string;
  shop: Shop | null;
  items: Page;
  customers: Page;
  initialCustomer?: Row;
  initialQuery: string;
  missingCustomer: boolean;
  /** Asked for by voice. It waits in the "How much?" window until the owner adds it. */
  spoken?: { item: Product; quantity: number };
}) {
  const router = useRouter();
  const { t } = useLocale();
  const { lines: cart, buyer, requestId, unsure } = useSaleDraft(owner);
  const [busy, setBusy] = React.useState(false);
  const [saved, setSaved] = React.useState<{ bill: SavedBill; earlier: boolean; change?: number } | null>(null);
  const [error, setError] = React.useState<CheckoutError | null>(null);
  const [itemQuery, setItemQuery] = React.useState(initialQuery);
  const [udhaarOpen, setUdhaarOpen] = React.useState(Boolean(initialCustomer) || missingCustomer);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [showQr, setShowQr] = React.useState(false);
  /** What the customer handed over, as typed. Only for the change: it is never saved. */
  const [given, setGiven] = React.useState("");
  const [sizing, setSizing] = React.useState<Product | null>(spoken && spoken.item.price > 0 && spoken.item.stock > 0 ? spoken.item : null);

  const stock = useCatalog("inventory", itemQuery, items);
  const products = stock.rows.map(toProduct);
  const total = sumRupees(cart.map((l) => lineAmount(l.price, l.quantity)));
  const inCart = (id: string) => cart.find((l) => l.id === id)?.quantity ?? 0;
  const blocked = cart.some((l) => l.changed === "gone" || l.quantity > l.stock);
  const handed = /^\d{1,7}(\.\d{1,2})?$/.test(given.trim()) ? Number(given) : null;
  const back = handed === null ? 0 : sumRupees([handed, -total]);
  const overLimit = buyer !== null && buyer.debt + total > buyer.limit;

  // Opened from a customer's page: that customer is chosen once.
  const chosen = React.useRef(false);
  React.useEffect(() => {
    if (chosen.current || !initialCustomer) return;
    chosen.current = true;
    updateSaleDraft(owner, () => ({ buyer: toBuyer(initialCustomer) }));
  }, [owner, initialCustomer]);

  // A sale had no answer. Ask what happened, also after a refresh, and keep
  // asking until the connection is back.
  React.useEffect(() => {
    if (!unsure || busy) return;
    let active = true;
    async function ask() {
      const found = await findSale(requestId).catch(() => null);
      if (!active || !found?.ok) return;
      if (!found.bill) return updateSaleDraft(owner, () => ({ unsure: false }));
      setSaved({ bill: found.bill, earlier: true });
      setError(null);
      settleSale(owner, found.bill);
    }
    void ask();
    const timer = window.setInterval(ask, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [unsure, busy, requestId, owner]);

  function setQuantity(item: Product, quantity: number) {
    setError(null);
    setSaved(null);
    updateSaleDraft(owner, ({ lines }) => {
      const kept = lines.filter((l) => l.id !== item.id || quantity > 0);
      if (kept.some((l) => l.id === item.id)) return { lines: kept.map((l) => (l.id === item.id ? { ...l, quantity } : l)) };
      return { lines: quantity > 0 ? [...kept, { ...item, quantity }] : kept };
    });
  }

  function tap(item: Product) {
    if (smallUnit(item.unit)) setSizing(item);
    else if (inCart(item.id) < item.stock) setQuantity(item, inCart(item.id) + 1);
  }

  async function checkout(payment: PaymentMethod) {
    if (busy || !cart.length || blocked || (payment === "udhaar" && !buyer)) return;
    setBusy(true);
    setError(null);
    setSaved(null);
    const result = await checkoutPos({
      requestId, payment, customerId: buyer?.id ?? null,
      items: cart.map((l) => ({ id: l.id, quantity: l.quantity, price: l.price })),
    }).catch(() => null);
    setBusy(false);

    if (result?.ok) {
      setSaved({ bill: result.bill, earlier: false, change: payment === "cash" && back > 0 ? back : 0 });
      setUdhaarOpen(false);
      setShowQr(false);
      setGiven("");
      startNextSale(owner);
    } else if (result?.error === "used" && result.bill) {
      // An earlier tap did go through, and the cart was changed after it.
      setSaved({ bill: result.bill, earlier: true });
      settleSale(owner, result.bill);
    } else if (result?.error === "signin") {
      // Signed out meanwhile, for example from another phone. The cart waits for the same shop.
      return router.push("/sign-in?error=expired");
    } else {
      setShowQr(false);
      setError(result?.error ?? "unknown");
      const rows = result?.items;
      updateSaleDraft(owner, ({ lines }) => ({
        unsure: !result || result.error === "unknown",
        lines: rows ? withFreshStock(lines, rows) : lines,
      }));
    }
    // Show the new stock, prices and balances either way. Without a connection a
    // refresh would leave this page.
    if (navigator.onLine) router.refresh();
  }

  const payRef = React.useRef<HTMLDivElement>(null);
  const payInView = useInView(payRef);
  const goodsRef = React.useRef<HTMLElement>(null);

  // "Sale saved", or what went wrong. On a phone that is far from the goods, so it is brought
  // on screen. It gets the focus too, once a closing window has given it back: a screen reader reads it out.
  const newsRef = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    const news = newsRef.current;
    news?.scrollIntoView({ block: "nearest" });
    const timer = window.setTimeout(() => news?.focus({ preventScroll: true }));
    return () => window.clearTimeout(timer);
  }, [saved, error]);

  function viewCart() {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    payRef.current?.closest("section")?.focus({ preventScroll: true });
    payRef.current?.scrollIntoView({ block: "end", behavior: still ? "auto" : "smooth" });
  }

  function newSale() {
    setSaved(null);
    goodsRef.current?.focus({ preventScroll: true });
    // Beside the cart the goods are on screen already. On a phone they are above it.
    if (!window.matchMedia("(min-width: 64rem)").matches) window.scrollTo(0, 0);
  }

  return (
    <div className="flex flex-col gap-3">
      <PageHead className="pb-8 pt-1" title={t("nav.sell")} side={
        <Link href="/bills" className="inline-flex min-h-11 items-center gap-2 px-2 text-sm font-semibold">
          <ReceiptText className="h-5 w-5" aria-hidden="true" />{t("bill.list")}
        </Link>
      } />

      <SellScanner
        open={scannerOpen} onOpenChange={setScannerOpen} stock={items} inCart={inCart}
        onAdd={(item) => setQuantity(item, inCart(item.id) + 1)}
        onWeigh={(item) => { setScannerOpen(false); setSizing(item); }}
        onStockChange={() => router.refresh()}
      />
      {sizing ? (
        <QuantitySheet
          item={sizing} quantity={inCart(sizing.id)} suggested={sizing === spoken?.item ? spoken.quantity : undefined} onClose={() => setSizing(null)}
          onSave={(quantity) => { setQuantity(sizing, quantity); setSizing(null); }}
        />
      ) : null}

      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_24rem]">
        <section ref={goodsRef} tabIndex={-1} aria-label={t("pos.products")} className="outline-none">
          <div className="mb-3 flex gap-2">
            <span className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-muted-foreground" aria-hidden="true" />
            <input
            type="search"
            value={itemQuery}
            onChange={(e) => setItemQuery(e.target.value)}
            placeholder={t("pos.searchProducts")}
            aria-label={t("pos.searchProducts")}
            className={cn(inputClass, "pl-11")}
            />
            </span>
            <button type="button" onClick={() => setScannerOpen(true)} className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-xl border border-primary bg-card px-3 text-sm font-semibold text-primary">
              <ScanBarcode className="h-5 w-5" aria-hidden="true" /><span className="sr-only sm:not-sr-only">{t("pos.scanBarcode")}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 min-[360px]:grid-cols-3 sm:gap-3 md:grid-cols-4 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((item) => {
              const soldOut = item.stock <= 0;
              const noPrice = item.price <= 0;
              const taken = inCart(item.id);
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy || noPrice || soldOut || (!smallUnit(item.unit) && taken >= item.stock)}
                  onClick={() => tap(item)}
                  className={cn("flex flex-col items-center rounded-2xl border border-transparent bg-card px-2 py-3 text-center transition-colors hover:border-border disabled:bg-muted", taken > 0 && "border-save ring-1 ring-save hover:border-save")}
                >
                  <GoodsPicture name={item.name} className={cn("mb-1.5 h-16 w-16 bg-transparent sm:h-20 sm:w-20", (soldOut || noPrice) && "opacity-50")} />
                  <span className="max-w-full text-balance break-words text-sm font-semibold">{item.name}</span>
                  <span className="block text-sm tabular-nums">{rupees(item.price)}{item.unit ? ` / ${item.unit}` : ""}</span>
                  <span className={cn("block text-xs text-muted-foreground", (soldOut || noPrice) && "font-semibold text-missing", taken > 0 && "mt-1 rounded-full bg-save px-2 py-0.5 font-semibold text-white")}>
                    {taken > 0 ? t("sellScan.inCart", { n: quantityText(taken, item.unit) })
                      : soldOut ? t("pos.outOfStock") : noPrice ? t("pos.noPrice") : t("pos.stockLeft", { n: quantityText(item.stock, item.unit) })}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 text-sm text-muted-foreground empty:hidden">
            {stock.loading ? <p role="status">{t("pos.loadingProducts")}</p> : null}
            {stock.failed ? <p role="alert">{t("pos.stockFailed")} <button type="button" className={textButton} onClick={stock.retry}>{t("pos.retryStock")}</button></p> : null}
            {stock.next ? <button type="button" className={textButton} onClick={stock.more}>{t("pos.moreProducts")}</button> : null}
            {!stock.loading && !stock.failed && !products.length ? (
              itemQuery.trim()
                ? <p>{t("pos.noMatches")} <button type="button" className={textButton} onClick={() => setItemQuery("")}>{t("pos.clearSearch")}</button></p>
                : <a href="/inventory?addItem=1" className={textButton}>{t("pos.addFirstItem")}</a>
            ) : null}
          </div>
        </section>

        <section tabIndex={-1} aria-label={t("pos.cart")} className="-mx-4 scroll-mt-20 rounded-t-3xl outline-none border-t border-border bg-card px-4 pb-6 pt-4 md:mx-0 md:rounded-3xl md:border lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pb-4">
          <div className="flex min-h-12 items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">{t("pos.cart")}</h2>
            {cart.length ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => { updateSaleDraft(owner, () => ({ lines: [], cleared: true })); setError(null); }}
                className="inline-flex min-h-12 items-center gap-2 rounded-xl px-2 text-sm font-medium text-muted-foreground"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />{t("pos.clearCart")}
              </button>
            ) : null}
          </div>

          {saved ? (
            <div ref={newsRef} tabIndex={-1} className={inSight}>
              <SavedSalePanel bill={saved.bill} earlier={saved.earlier} change={saved.change} shop={shop} onNewSale={newSale} />
            </div>
          ) : null}
          {saved?.earlier && cart.length ? <p className="mt-3 text-sm font-medium">{t("sale.stillInCart")}</p> : null}

          <ul className="mt-2 divide-y divide-border">
            {cart.map((l) => (
              <li key={l.id} className="py-3">
                <div className="flex items-start justify-between gap-3">
                  <GoodsPicture name={l.name} />
                  <div className="min-w-0 flex-1">
                    <p className="text-balance break-words text-sm font-semibold">{l.name}</p>
                    <p className="text-xs text-muted-foreground">{rupees(l.price)}{l.unit ? ` / ${l.unit}` : ""}</p>
                  </div>
                  <p className="shrink-0 text-base font-semibold tabular-nums">{rupees(lineAmount(l.price, l.quantity))}</p>
                </div>
                <div className="mt-1 flex items-center gap-1 pl-14">
                  {smallUnit(l.unit) ? null : (
                    <button type="button" disabled={busy} onClick={() => setQuantity(l, l.quantity - 1)} aria-label={t("pos.decrease", { name: l.name })} className={step}><span className="grid h-8 w-8 place-items-center rounded-full border-2 border-primary text-primary"><Minus className="h-4 w-4" /></span></button>
                  )}
                  <button type="button" disabled={busy || l.changed === "gone"} onClick={() => setSizing(l)} aria-label={`${quantityText(l.quantity, smallUnit(l.unit) ? l.unit : "")}, ${t("pos.changeQuantity", { name: l.name })}`} className="h-12 min-w-12 rounded-xl px-2 text-base font-semibold tabular-nums text-primary underline decoration-border underline-offset-4">
                    {quantityText(l.quantity, smallUnit(l.unit) ? l.unit : "")}
                  </button>
                  {smallUnit(l.unit) ? null : (
                    <button type="button" disabled={busy || l.quantity >= l.stock} onClick={() => setQuantity(l, l.quantity + 1)} aria-label={t("pos.increase", { name: l.name })} className={step}><span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground"><Plus className="h-4 w-4" /></span></button>
                  )}
                  <button type="button" disabled={busy} onClick={() => setQuantity(l, 0)} aria-label={t("pos.remove", { name: l.name })} className={`${step} ml-auto text-muted-foreground`}><Trash2 className="h-5 w-5" /></button>
                </div>
                {l.changed === "gone" ? <Changed>{t("pos.gone")}</Changed>
                  : l.quantity > l.stock ? <Changed>{t("qty.onlyLeft", { n: quantityText(l.stock, l.unit) })}</Changed>
                    : l.changed === "price" ? <Changed>{t("pos.priceChanged", { amount: rupees(l.price) })}</Changed> : null}
              </li>
            ))}
          </ul>
          {!cart.length ? <p className="rounded-2xl bg-muted p-6 text-center text-sm text-muted-foreground">{t("pos.emptyCart")}</p> : null}

          <div ref={payRef} className="mt-2 scroll-mb-[calc(var(--menu-height)+1rem)] border-t border-border pt-4">
            <div className="flex items-baseline justify-between">
              <span className="text-base">{t("pos.total")}</span>
              <span className="text-3xl font-semibold tabular-nums">{rupees(total)}</span>
            </div>

            <div className="mt-3 grid gap-3">
              <CustomerPicker customers={customers} buyer={buyer} missing={missingCustomer} onChange={(next) => { setError(null); updateSaleDraft(owner, () => ({ buyer: next })); }} />
              {cart.length ? (
                <div className="grid gap-1">
                  <label className="flex items-center justify-between gap-3 text-sm">{t("pos.given")}
                    <input value={given} onChange={(e) => setGiven(e.target.value)} inputMode="decimal" autoComplete="off" className={cn(inputClass, "max-w-32 text-right tabular-nums")} />
                  </label>
                  <p role="status" className="text-right text-base font-semibold empty:hidden">
                    {handed === null ? null : back >= 0 ? <span className="text-save">{t("pos.change", { amount: rupees(back) })}</span> : <span className="text-missing">{t("pos.short", { amount: rupees(-back) })}</span>}
                  </p>
                </div>
              ) : null}
            </div>

            <div role="group" aria-label={t("pos.payment")} className="mt-3 grid grid-cols-3 gap-2">
              <button type="button" disabled={!cart.length || busy || blocked} onClick={() => checkout("cash")} className={saveButton}>
                {busy ? t("common.saving") : t("pos.cash")}
              </button>
              <button type="button" disabled={!cart.length || busy || blocked} onClick={() => (shop?.upiId ? setShowQr(true) : void checkout("upi"))} className={saveButton}>
                {busy ? t("common.saving") : t("pos.upi")}
              </button>
              <button type="button" disabled={busy} aria-expanded={udhaarOpen} onClick={() => setUdhaarOpen((open) => !open)} className={`${secondaryButton} min-h-13 text-base`}>
                {t("pos.udhaar")}
              </button>
            </div>

            {udhaarOpen ? (
              <div className="mt-3 grid gap-2">
                {buyer && cart.length ? (
                  <p className="text-sm text-muted-foreground">{t("pos.newBalance", { amount: rupees(sumRupees([buyer.debt, total])), limit: rupees(buyer.limit) })}</p>
                ) : null}
                <button type="button" disabled={!cart.length || busy || blocked || !buyer || overLimit} onClick={() => checkout("udhaar")} className={saveButton}>
                  {busy ? t("common.saving") : t("pos.addToUdhaar")}
                </button>
              </div>
            ) : null}

            <div ref={error ? newsRef : undefined} tabIndex={-1} className={cn("mt-2", inSight)}>
              <FormError>{error ? t(`pos.error.${error}`) : udhaarOpen && cart.length && overLimit ? t("pos.limitReached") : null}</FormError>
            </div>
          </div>
        </section>
      </div>

      {showQr && shop && cart.length ? <UpiPay shop={shop} amount={total} busy={busy} onReceived={() => checkout("upi")} onClose={() => setShowQr(false)} /> : null}
      {cart.length && !payInView ? (
        <PayBar cart={cart} total={total} busy={busy} blocked={blocked} qrFirst={Boolean(shop?.upiId)} onPay={checkout} onQr={() => setShowQr(true)} onView={viewCart} />
      ) : null}
    </div>
  );
}

function Changed({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="mt-2 text-sm font-medium text-check">{children}</p>;
}

function useInView(ref: React.RefObject<HTMLElement | null>) {
  const [inView, setInView] = React.useState(true);
  React.useEffect(() => {
    if (!ref.current) return;
    // Not in view while it is still behind the bottom menu.
    const watcher = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin: "0px 0px -200px 0px" });
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [ref]);
  return inView;
}
