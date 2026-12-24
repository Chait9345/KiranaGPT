"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Minus, Plus, Receipt, ScanBarcode, Send, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { checkoutPos } from "@/lib/actions/pos";
import { uploadReceiptPdf } from "@/lib/actions/receipts";
import { BarcodeScannerModal } from "@/components/features/BarcodeScannerModal";

import { useCatalog } from "./useCatalog";
import { lookup } from "@/lib/actions/catalog";
import type { Page, Row } from "@/lib/catalog";

function product(r: Row) {
  return {
    id: r.id, name: String(r.item_name ?? "Item"), unit: String(r.unit_type ?? ""),
    price: toNumber(r.price_per_unit), stock: toNumber(r.stock_level),
    barcode: String(r.barcode ?? ""),
  };
}

function customerOption(r: Row) {
  return {
    id: r.id, name: String(r.customer_name ?? "Customer"), phone: String(r.phone_number ?? ""),
    total_debt: toNumber(r.total_debt), credit_limit: toNumber(r.credit_limit ?? 2000),
  };
}

function pickerLabel(c: ReturnType<typeof customerOption>) {
  return c.name + (c.phone ? " (" + c.phone + ")" : "");
}

type CartLine = {
  inventory_id: string;
  item_name: string;
  unit_type: string;
  price_per_unit: number;
  quantity: number;
  available: number;
};

function toNumber(v: unknown) {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function formatMoney(n: number) {
  return `₹ ${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
}

async function generateReceiptPdfBase64(input: {
  shopName: string;
  lines: Array<{ name: string; qty: number; price: number; subtotal: number }>;
  total: number;
}) {
  const { jsPDF } = await import("jspdf");
  const autoTable = (await import("jspdf-autotable")).default;

  const doc = new jsPDF({ unit: "mm", format: [80, 180] });
  doc.setFontSize(12);
  doc.text(input.shopName, 40, 10, { align: "center" });
  doc.setFontSize(9);
  doc.text(new Date().toLocaleString("en-IN"), 40, 16, { align: "center" });

  autoTable(doc, {
    startY: 20,
    theme: "plain",
    styles: { fontSize: 8, cellPadding: 0.8 },
    headStyles: { fontStyle: "bold" },
    margin: { left: 4, right: 4 },
    head: [["Item", "Qty", "Amt"]],
    body: input.lines.map((l) => [l.name.slice(0, 18), String(l.qty), l.subtotal.toFixed(2)]),
  });

  const finalY = (doc as typeof doc & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 40;
  doc.setFontSize(10);
  doc.text(`TOTAL: ${input.total.toFixed(2)}`, 4, finalY + 8);
  doc.setFontSize(8);
  doc.text("Thank you!", 40, finalY + 14, { align: "center" });

  const dataUri = doc.output("datauristring");
  return dataUri.split(",")[1] ?? "";
}

export function PosClient({ items, customers, initialCustomer, initialQuery, missingCustomer }: {
  items: Page;
  customers: Page;
  initialCustomer?: Row;
  initialQuery: string;
  missingCustomer: boolean;
}) {
  const router = useRouter();
  const [selectedCustomer, selectCustomer] = React.useState(
    initialCustomer ? customerOption(initialCustomer) : null,
  );
  const customerId = selectedCustomer?.id;
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [lastReceiptUrl, setLastReceiptUrl] = React.useState<string>("");
  const [itemQuery, setItemQuery] = React.useState(initialQuery);
  const [customerQuery, setCustomerQuery] = React.useState(selectedCustomer ? pickerLabel(selectedCustomer) : "");
  const [customerPickerOpen, setCustomerPickerOpen] = React.useState<boolean>(false);
  const [scannerOpen, setScannerOpen] = React.useState<boolean>(false);
  const [scanNotice, setScanNotice] = React.useState<string>("");
  const [checkoutError, setCheckoutError] = React.useState<string>("");

  const stock = useCatalog("inventory", itemQuery, items);
  const people = useCatalog("khatabook", selectedCustomer ? "" : customerQuery, customers);
  const products = stock.rows.map(product);
  const filteredCustomers = people.rows.map(customerOption);

  async function handleBarcodeDetected(code: string) {
    const page = await lookup("inventory", code, null, "barcode").catch(() => null);
    if (!page?.ok) return setScanNotice("Could not look up barcode. Try again.");
    if (page.rows.length !== 1) {
      setItemQuery(code);
      return setScanNotice(page.rows.length ? "Multiple items share this barcode. Choose the pack." : "Unknown barcode. Check inventory.");
    }
    const match = product(page.rows[0]);
    if (match.stock <= (cart.find(line => line.inventory_id === match.id)?.quantity ?? 0)) return setScanNotice("No more stock available");
    addToCart(match);
    setScanNotice("Added " + match.name + " to cart");
  }

  const total = React.useMemo(() => {
    return cart.reduce((sum, l) => sum + l.price_per_unit * l.quantity, 0);
  }, [cart]);

  const limitReached = React.useMemo(() => {
    if (!selectedCustomer) return false;
    const nextDebt = (selectedCustomer.total_debt || 0) + total;
    return nextDebt > (selectedCustomer.credit_limit ?? 2000);
  }, [selectedCustomer, total]);

  function addToCart(item: ReturnType<typeof product>) {
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.inventory_id === item.id);
      if (idx >= 0) {
        if (prev[idx].quantity >= item.stock) return prev;
        const next = prev.slice();
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          inventory_id: item.id,
          item_name: item.name,
          unit_type: item.unit,
          price_per_unit: item.price,
          quantity: 1,
          available: item.stock,
        },
      ];
    });
  }

  function setQty(inventoryId: string, nextQty: number) {
    setCart((prev) => {
      const next = prev
        .map((l) => (l.inventory_id === inventoryId ? { ...l, quantity: nextQty } : l))
        .filter((l) => l.quantity > 0);
      return next;
    });
  }

  async function doCheckout(payment: "paid" | "pending") {
    if (!cart.length) return;
    if (payment === "pending" && !customerId) return;

    setBusy(payment);
    setLastReceiptUrl("");
    setCheckoutError("");
    try {
      const res = await checkoutPos({
        items: cart.map(({ inventory_id, item_name, unit_type, price_per_unit, quantity }) => ({ inventory_id, item_name, unit_type, price_per_unit, quantity })),
        payment_status: payment,
        customer_id: payment === "pending" ? customerId ?? null : null,
      });
      if (!res.ok) {
        setCheckoutError(res.error);
        return;
      }

      const pdfBase64 = await generateReceiptPdfBase64({
        shopName: "KiranaGPT",
        lines: cart.map((l) => ({
          name: l.item_name,
          qty: l.quantity,
          price: l.price_per_unit,
          subtotal: l.price_per_unit * l.quantity,
        })),
        total,
      });

      if (pdfBase64) {
        const urlRes = await uploadReceiptPdf({
          base64: pdfBase64,
          contentType: "application/pdf",
        });
        if (urlRes.ok) {
          setLastReceiptUrl(urlRes.publicUrl);
        }
      }

      setCart([]);
      setCustomerQuery("");
      selectCustomer(null);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  function sendWhatsApp() {
    if (!lastReceiptUrl) return;
    const text = `Namaste! Here is your bill: ${lastReceiptUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noreferrer");
  }

  return (
    <div className="grid gap-4">
      <div className="rounded-2xl border border-border bg-card p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <div className="text-xs font-medium tracking-tight text-muted-foreground">Quick Sell</div>
            <div className="truncate text-base font-semibold tracking-tight">Point of Sale</div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground transition hover:bg-muted/70 active:bg-muted"
            >
              <ScanBarcode className="h-4 w-4" />
              Scan Barcode
            </button>
            <button
              type="button"
              onClick={() => router.push("/inventory#smart-scan")}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-border bg-muted px-3 text-sm font-medium text-foreground transition hover:bg-muted/70 active:bg-muted"
            >
              <Camera className="h-4 w-4" />
              Scan Bill
            </button>
          </div>
        </div>

        {scanNotice ? (
          <div className="mt-3 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs text-primary">
            {scanNotice}
          </div>
        ) : null}
      </div>

      <BarcodeScannerModal open={scannerOpen} onOpenChange={setScannerOpen} onDetected={handleBarcodeDetected} />

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-background/40 p-4 backdrop-blur">
          <div className="mb-3 text-sm font-semibold">Products</div>

          <div className="mb-3 grid gap-2">
            <input
              value={itemQuery}
              onChange={(e) => { setScanNotice(""); setItemQuery(e.target.value); }}
              placeholder="Search product or exact barcode…"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />

          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {products.map((it) => (
              <motion.button
                key={it.id}
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className={cn(
                  "rounded-2xl border border-border bg-card p-3 text-left transition hover:bg-muted",
                  it.stock === 0 && "opacity-60",
                )}
                disabled={it.stock <= (cart.find(line => line.inventory_id === it.id)?.quantity ?? 0)}
                onClick={() => addToCart(it)}
              >
                <div className="truncate text-sm font-semibold">{it.name}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {formatMoney(it.price)} {it.unit ? `· ${it.unit}` : ""}
                </div>
                <div className="mt-2 text-[11px] text-muted-foreground">Stock: {it.stock}</div>
              </motion.button>
            ))}

          </div>
          {stock.loading && <p role="status">Loading products…</p>}
          {stock.failed && <p role="alert">Could not load stock. <button type="button" onClick={stock.retry}>Retry stock</button></p>}
          {stock.next && <button type="button" onClick={stock.more}>More products</button>}
          {!stock.loading && !stock.failed && !products.length && (
            itemQuery.trim()
              ? <p>No matches. <button type="button" onClick={() => setItemQuery("")}>Clear search</button></p>
              : <a href="/inventory?addItem=1">Add your first item</a>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-background/40 p-4 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-semibold">Cart</div>
            <button
              type="button"
              onClick={() => setCart([])}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-border bg-muted px-3 text-sm text-muted-foreground transition hover:bg-muted/70"
            >
              <Trash2 className="h-4 w-4" />
              Clear
            </button>
          </div>

          <div className="mt-3 grid gap-2">
            <AnimatePresence initial={false}>
              {cart.map((l) => (
                <motion.div
                  key={l.inventory_id}
                  layout
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card p-3"
                >
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold">{l.item_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {formatMoney(l.price_per_unit)} {l.unit_type ? `· ${l.unit_type}` : ""}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQty(l.inventory_id, l.quantity - 1)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-muted text-foreground"
                      aria-label="Decrease"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <div className="w-8 text-center text-sm font-semibold">{l.quantity}</div>
                    <button
                      type="button"
                      disabled={l.quantity >= l.available}
                      onClick={() => setQty(l.inventory_id, l.quantity + 1)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-muted text-foreground"
                      aria-label="Increase"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>

            {!cart.length ? (
              <div className="rounded-2xl border border-border bg-muted/40 p-6 text-center text-sm text-muted-foreground">
                Tap items to add to cart.
              </div>
            ) : null}
          </div>

          <div className="mt-4 rounded-2xl border border-border bg-muted/40 p-4">
            <div className="flex items-center justify-between">
              <div className="text-sm text-muted-foreground">Total</div>
              <div className="text-lg font-semibold">{formatMoney(total)}</div>
            </div>

            <div className="mt-3 grid gap-2">
              <div className="relative">
                <input
                  value={customerQuery}
                  onChange={(e) => {
                    setCustomerQuery(e.target.value);
                    setCustomerPickerOpen(true);
                    selectCustomer(null);
                  }}
                  onFocus={() => setCustomerPickerOpen(true)}
                  onBlur={() => {
                    window.setTimeout(() => setCustomerPickerOpen(false), 120);
                  }}
                  placeholder="Search customer for Udhaar…"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />

                {missingCustomer && !selectedCustomer && !customerQuery && <p role="alert">Customer unavailable. Search again.</p>}
                {people.failed && <p role="alert">Customer lookup unavailable. <button type="button" onMouseDown={e => e.preventDefault()} onClick={people.retry}>Retry customers</button></p>}
                {customerPickerOpen && !people.failed ? (
                  <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 overflow-hidden rounded-2xl border border-border bg-background shadow-xl">
                    <div className="max-h-64 overflow-auto p-2">
                      {filteredCustomers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            selectCustomer(c);
                            setCustomerQuery(pickerLabel(c));
                            setCustomerPickerOpen(false);
                          }}
                          className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted/40"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-medium">{c.name}</div>
                            <div className="text-xs text-muted-foreground">
                              {c.phone ? c.phone + " · " : ""}Debt: ₹ {Math.round(c.total_debt || 0).toLocaleString("en-IN")}
                            </div>
                          </div>
                          <div className="shrink-0 text-xs text-muted-foreground">Limit: ₹ {Math.round(c.credit_limit ?? 2000).toLocaleString("en-IN")}</div>
                        </button>
                      ))}

                      {people.loading && <p role="status">Loading customers…</p>}
                      {people.next && <button type="button" onMouseDown={e => e.preventDefault()} onClick={people.more}>More customers</button>}
                      {!people.loading && !filteredCustomers.length ? (
                        <div className="px-3 py-2 text-sm text-muted-foreground">No customers found.</div>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!cart.length || busy != null}
                  onClick={() => doCheckout("paid")}
                  className={cn(
                    "inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-emerald-950",
                    (!cart.length || busy != null) && "opacity-60",
                  )}
                >
                  <Receipt className="h-4 w-4" />
                  Cash Paid
                </button>

                <button
                  type="button"
                  disabled={!cart.length || busy != null || !customerId || limitReached}
                  onClick={() => doCheckout("pending")}
                  className={cn(
                    "inline-flex h-11 items-center justify-center gap-2 rounded-xl border-2 border-emerald-600 bg-white px-4 text-sm font-semibold text-emerald-700",
                    (!cart.length || busy != null || !customerId || limitReached) && "opacity-60",
                  )}
                >
                  <Receipt className="h-4 w-4" />
                  Add to Udhaar
                </button>
              </div>

              {customerId && limitReached ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700">
                  Limit Reached for this customer.
                </div>
              ) : null}

              {checkoutError ? (
                <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700">
                  {checkoutError}
                </div>
              ) : null}

              <button
                type="button"
                disabled={!lastReceiptUrl}
                onClick={sendWhatsApp}
                className={cn(
                  "inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-muted px-4 text-sm font-semibold text-foreground transition hover:bg-muted/70",
                  !lastReceiptUrl && "opacity-60",
                )}
              >
                <Send className="h-4 w-4" />
                Send Bill
              </button>

              {lastReceiptUrl ? (
                <div className="break-all text-xs text-muted-foreground">{lastReceiptUrl}</div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
