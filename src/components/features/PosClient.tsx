"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Minus, Plus, Receipt, ScanBarcode, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { BarcodeScannerModal } from "@/components/features/BarcodeScannerModal";
import { SavedSalePanel } from "@/components/features/SavedSalePanel";
import { useCatalog } from "@/components/features/useCatalog";
import { useLocale } from "@/components/providers/LocaleProvider";
import { FormError } from "@/components/ui/field";
import { lookup } from "@/lib/actions/catalog";
import { checkoutPos, type CheckoutError, type SavedSale } from "@/lib/actions/pos";
import type { Page, Row } from "@/lib/catalog";
import { lineAmount, rupees, sumRupees } from "@/lib/money";
import { cn } from "@/lib/utils";

function toNumber(v: unknown) {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function product(r: Row) {
  return {
    id: r.id, name: String(r.item_name ?? "Item"), unit: String(r.unit_type ?? ""),
    price: toNumber(r.price_per_unit), stock: toNumber(r.stock_level),
  };
}

function customerOption(r: Row) {
  return {
    id: r.id, name: String(r.customer_name ?? "Customer"), phone: String(r.phone_number ?? ""),
    debt: toNumber(r.total_debt), limit: toNumber(r.credit_limit ?? 2000),
  };
}

type Product = ReturnType<typeof product>;
type Buyer = ReturnType<typeof customerOption>;
type CartLine = Product & { quantity: number };

const pickerLabel = (c: Buyer) => c.name + (c.phone ? ` (${c.phone})` : "");
const textButton = "font-semibold text-primary underline underline-offset-2";

export function PosClient({ items, customers, initialCustomer, initialQuery, missingCustomer }: {
  items: Page;
  customers: Page;
  initialCustomer?: Row;
  initialQuery: string;
  missingCustomer: boolean;
}) {
  const router = useRouter();
  const { t } = useLocale();
  const [buyer, setBuyer] = React.useState<Buyer | null>(initialCustomer ? customerOption(initialCustomer) : null);
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [busy, setBusy] = React.useState(false);
  const [sale, setSale] = React.useState<SavedSale | null>(null);
  const [error, setError] = React.useState<CheckoutError | null>(null);
  const [itemQuery, setItemQuery] = React.useState(initialQuery);
  const [buyerQuery, setBuyerQuery] = React.useState(buyer ? pickerLabel(buyer) : "");
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [scannerOpen, setScannerOpen] = React.useState(false);
  const [notice, setNotice] = React.useState("");

  const stock = useCatalog("inventory", itemQuery, items);
  const people = useCatalog("khatabook", buyer ? "" : buyerQuery, customers);
  const products = stock.rows.map(product);
  const buyers = people.rows.map(customerOption);

  const total = sumRupees(cart.map((l) => lineAmount(l.price, l.quantity)));
  const overLimit = buyer != null && buyer.debt + total > buyer.limit;
  const inCart = (id: string) => cart.find((l) => l.id === id)?.quantity ?? 0;

  function addToCart(item: Product) {
    setSale(null);
    setError(null);
    setCart((lines) => {
      const at = lines.findIndex((l) => l.id === item.id);
      if (at < 0) return [...lines, { ...item, quantity: 1 }];
      if (lines[at].quantity >= item.stock) return lines;
      return lines.map((l, i) => (i === at ? { ...l, quantity: l.quantity + 1 } : l));
    });
  }

  function setQuantity(id: string, quantity: number) {
    setError(null);
    setCart((lines) => lines.map((l) => (l.id === id ? { ...l, quantity } : l)).filter((l) => l.quantity > 0));
  }

  async function handleBarcode(code: string) {
    const page = await lookup("inventory", code, null, "barcode").catch(() => null);
    if (!page?.ok) return setNotice(t("pos.scan.failed"));
    if (page.rows.length !== 1) {
      setItemQuery(code);
      return setNotice(page.rows.length ? t("pos.scan.many") : t("pos.scan.unknown"));
    }
    const match = product(page.rows[0]);
    if (match.stock <= inCart(match.id)) return setNotice(t("pos.scan.noMore", { name: match.name }));
    addToCart(match);
    setNotice(t("pos.scan.added", { name: match.name }));
  }

  async function checkout(payment: "paid" | "pending") {
    if (busy || !cart.length || (payment === "pending" && !buyer)) return;
    setBusy(true);
    setError(null);
    setSale(null);
    const result = await checkoutPos({
      items: cart.map((l) => ({ inventory_id: l.id, quantity: l.quantity, price_per_unit: l.price })),
      payment_status: payment,
      customer_id: payment === "pending" ? buyer!.id : null,
    }).catch(() => ({ ok: false as const, error: "unknown" as const }));
    setBusy(false);

    if (result.ok) {
      setSale(result.sale);
      setCart([]);
      setBuyer(null);
      setBuyerQuery("");
      setNotice("");
    } else {
      setError(result.error);
    }
    // Show the new stock, prices and balances either way. Without a connection a
    // refresh would leave this page and lose the cart.
    if (navigator.onLine) router.refresh();
  }

  return (
    <div className="grid gap-4">
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="truncate text-base font-semibold tracking-tight">{t("pos.title")}</h1>
          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground transition hover:bg-muted/70"
          >
            <ScanBarcode className="h-4 w-4" aria-hidden="true" />
            {t("pos.scanBarcode")}
          </button>
        </div>
        <div role="status">
          {notice ? <div className="mt-3 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-primary">{notice}</div> : null}
        </div>
      </div>

      <BarcodeScannerModal open={scannerOpen} onOpenChange={setScannerOpen} onDetected={handleBarcode} />

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label={t("pos.products")} className="rounded-2xl border border-border bg-background/40 p-4">
          <h2 className="mb-3 text-sm font-semibold">{t("pos.products")}</h2>
          <input
            type="search"
            value={itemQuery}
            onChange={(e) => { setNotice(""); setItemQuery(e.target.value); }}
            placeholder={t("pos.searchProducts")}
            aria-label={t("pos.searchProducts")}
            className="mb-3 h-11 w-full rounded-xl border border-border bg-background px-3 text-base sm:text-sm"
          />

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {products.map((item) => {
              const soldOut = item.stock <= 0;
              const noPrice = item.price <= 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy || noPrice || item.stock <= inCart(item.id)}
                  onClick={() => addToCart(item)}
                  className="rounded-2xl border border-border bg-card p-3 text-left transition hover:bg-muted disabled:opacity-60"
                >
                  <div className="line-clamp-2 text-sm font-semibold">{item.name}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {rupees(item.price)}{item.unit ? ` / ${item.unit}` : ""}
                  </div>
                  <div className={cn("mt-2 text-xs text-muted-foreground", (soldOut || noPrice) && "font-semibold text-red-700")}>
                    {soldOut ? t("pos.outOfStock") : noPrice ? t("pos.noPrice") : t("pos.stockLeft", { n: item.stock })}
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-3 text-sm text-muted-foreground">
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

        <section aria-label={t("pos.cart")} className="rounded-2xl border border-border bg-background/40 p-4">
          <div className="flex h-9 items-center justify-between gap-3">
            <h2 className="text-sm font-semibold">{t("pos.cart")}</h2>
            {cart.length ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => { setCart([]); setError(null); }}
                className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-border bg-muted px-3 text-sm text-muted-foreground transition hover:bg-muted/70"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                {t("pos.clearCart")}
              </button>
            ) : null}
          </div>

          {sale ? <SavedSalePanel sale={sale} onNewSale={() => setSale(null)} /> : null}

          <div className="mt-3 grid gap-2">
            <AnimatePresence initial={false}>
              {cart.map((l) => (
                <motion.div
                  key={l.id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.14 }}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <div className="min-w-0">
                    <div className="line-clamp-2 text-sm font-semibold">{l.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {rupees(l.price)}{l.unit ? ` / ${l.unit}` : ""} · {rupees(lineAmount(l.price, l.quantity))}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setQuantity(l.id, l.quantity - 1)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-muted text-foreground"
                      aria-label={t("pos.decrease", { name: l.name })}
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <div className="w-8 text-center text-sm font-semibold tabular-nums">{l.quantity}</div>
                    <button
                      type="button"
                      disabled={busy || l.quantity >= l.stock}
                      onClick={() => setQuantity(l.id, l.quantity + 1)}
                      className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-muted text-foreground disabled:opacity-50"
                      aria-label={t("pos.increase", { name: l.name })}
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>

            {!cart.length ? (
              <div className="rounded-2xl border border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">{t("pos.emptyCart")}</div>
            ) : null}
          </div>

          <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm text-muted-foreground">{t("pos.total")}</div>
              <div className="text-xl font-semibold tabular-nums">{rupees(total)}</div>
            </div>

            <div className="mt-3 grid gap-2">
              <div className="relative">
                <input
                  value={buyerQuery}
                  onChange={(e) => { setBuyerQuery(e.target.value); setPickerOpen(true); setBuyer(null); }}
                  onFocus={() => setPickerOpen(true)}
                  onBlur={() => window.setTimeout(() => setPickerOpen(false), 120)}
                  placeholder={t("pos.searchCustomer")}
                  aria-label={t("pos.searchCustomer")}
                  className="h-11 w-full rounded-xl border border-border bg-background px-3 text-base sm:text-sm"
                />

                {missingCustomer && !buyer && !buyerQuery ? <p role="alert" className="mt-2 text-sm text-red-700">{t("pos.customerMissing")}</p> : null}
                {people.failed ? (
                  <p role="alert" className="mt-2 text-sm">
                    {t("pos.customersFailed")}{" "}
                    <button type="button" className={textButton} onMouseDown={(e) => e.preventDefault()} onClick={people.retry}>{t("pos.retryCustomers")}</button>
                  </p>
                ) : null}
                {pickerOpen && !people.failed ? (
                  <div className="absolute inset-x-0 top-[calc(100%+6px)] z-20 max-h-64 overflow-auto rounded-2xl border border-border bg-background p-2 shadow-xl">
                    {buyers.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { setBuyer(c); setBuyerQuery(pickerLabel(c)); setPickerOpen(false); setError(null); }}
                        className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted/40"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">{c.name}</div>
                          <div className="text-xs text-muted-foreground">{c.phone ? `${c.phone} · ` : ""}{t("pos.owes", { amount: rupees(c.debt) })}</div>
                        </div>
                        <div className="shrink-0 text-xs text-muted-foreground">{t("pos.limit", { amount: rupees(c.limit) })}</div>
                      </button>
                    ))}
                    {people.loading ? <p role="status" className="px-3 py-2 text-sm text-muted-foreground">{t("pos.loadingCustomers")}</p> : null}
                    {people.next ? <button type="button" className={cn(textButton, "px-3 py-2 text-sm")} onMouseDown={(e) => e.preventDefault()} onClick={people.more}>{t("pos.moreCustomers")}</button> : null}
                    {!people.loading && !buyers.length ? <p className="px-3 py-2 text-sm text-muted-foreground">{t("pos.noCustomers")}</p> : null}
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!cart.length || busy}
                  onClick={() => checkout("paid")}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                >
                  <Receipt className="h-4 w-4" aria-hidden="true" />
                  {busy ? t("common.saving") : t("pos.cashPaid")}
                </button>
                <button
                  type="button"
                  disabled={!cart.length || busy || !buyer || overLimit}
                  onClick={() => checkout("pending")}
                  className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-primary bg-card px-4 text-sm font-semibold text-primary disabled:opacity-60"
                >
                  {t("pos.addToUdhaar")}
                </button>
              </div>

              <FormError>{error ? t(`pos.error.${error}`) : overLimit ? t("pos.limitReached") : null}</FormError>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
