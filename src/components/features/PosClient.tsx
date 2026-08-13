"use client";

import * as React from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Camera, Minus, Plus, Receipt, ScanBarcode, Send, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";

import { cn } from "@/lib/utils";
import { checkoutPos } from "@/lib/actions/pos";
import { uploadReceiptPdf } from "@/lib/actions/receipts";
import { BarcodeScannerModal } from "@/components/features/BarcodeScannerModal";

type InventoryItem = {
  id?: unknown;
  item_name?: unknown;
  stock_level?: unknown;
  price_per_unit?: unknown;
  unit_type?: unknown;
  barcode?: unknown;
};

type CustomerRow = {
  id?: unknown;
  customer_name?: unknown;
  phone_number?: unknown;
  total_debt?: unknown;
  credit_limit?: unknown;
};

type CartLine = {
  inventory_id: string;
  item_name: string;
  unit_type: string;
  price_per_unit: number;
  quantity: number;
};

function toNumber(v: unknown) {
  const n = typeof v === "number" ? v : Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function toId(v: unknown) {
  return String(v ?? "").trim();
}

function formatMoney(n: number) {
  return `₹ ${Math.round(n).toLocaleString("en-IN")}`;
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
    body: input.lines.map((l) => [l.name.slice(0, 18), String(l.qty), String(Math.round(l.subtotal))]),
  });

  const finalY = (doc as any).lastAutoTable?.finalY ?? 40;
  doc.setFontSize(10);
  doc.text(`TOTAL: ${Math.round(input.total)}`, 4, finalY + 8);
  doc.setFontSize(8);
  doc.text("Thank you!", 40, finalY + 14, { align: "center" });

  const dataUri = doc.output("datauristring");
  return dataUri.split(",")[1] ?? "";
}

export function PosClient({
  items,
  customers,
}: {
  items: Record<string, unknown>[];
  customers: Record<string, unknown>[];
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [cart, setCart] = React.useState<CartLine[]>([]);
  const [busy, setBusy] = React.useState<string | null>(null);
  const [customerId, setCustomerId] = React.useState<string>("");
  const [lastReceiptUrl, setLastReceiptUrl] = React.useState<string>("");
  const [itemQuery, setItemQuery] = React.useState<string>("");
  const [customerQuery, setCustomerQuery] = React.useState<string>("");
  const [customerPickerOpen, setCustomerPickerOpen] = React.useState<boolean>(false);
  const [scannerOpen, setScannerOpen] = React.useState<boolean>(false);
  const [scanNotice, setScanNotice] = React.useState<string>("");
  const [checkoutError, setCheckoutError] = React.useState<string>("");

  const topItems = React.useMemo(() => {
    const mapped = (items ?? []).map((r) => r as InventoryItem);
    return mapped
      .map((r) => ({
        id: toId(r.id),
        name: String(r.item_name ?? "").trim() || "Item",
        stock: toNumber(r.stock_level),
        price: toNumber(r.price_per_unit),
        unit: String(r.unit_type ?? "").trim(),
        barcode: String(r.barcode ?? "").trim(),
      }))
      .filter((r) => r.id && r.name);
  }, [items]);

  function handleBarcodeDetected(code: string) {
    const match = topItems.find((it) => it.barcode && it.barcode === code);
    if (match) {
      addToCart(match);
      setScanNotice(`Added ${match.name} to cart`);
    } else {
      setItemQuery(code);
      setScanNotice(`No item with barcode ${code} - add it from Inventory first`);
    }
    window.setTimeout(() => setScanNotice(""), 3000);
  }

  const filteredItems = React.useMemo(() => {
    const q = itemQuery.trim().toLowerCase();
    if (!q) return [] as Array<{ id: string; name: string; stock: number; price: number; unit: string }>;
    return topItems
      .filter((it) => it.name.toLowerCase().includes(q))
      .slice(0, 10);
  }, [itemQuery, topItems]);

  const customerOptions = React.useMemo(() => {
    return (customers ?? [])
      .map((r) => r as CustomerRow)
      .map((r) => ({
        id: toId(r.id),
        name: String(r.customer_name ?? "").trim() || "Customer",
        phone: String(r.phone_number ?? "").trim(),
        total_debt: toNumber(r.total_debt),
        credit_limit: toNumber(r.credit_limit) || 2000,
      }))
      .filter((r) => r.id);
  }, [customers]);

  const filteredCustomers = React.useMemo(() => {
    const q = customerQuery.trim().toLowerCase();
    if (!q) return customerOptions.slice(0, 10);
    return customerOptions
      .filter((c) => (c.name + " " + c.phone).toLowerCase().includes(q))
      .slice(0, 10);
  }, [customerOptions, customerQuery]);

  React.useEffect(() => {
    const cid = String(searchParams.get("customer") ?? "").trim();
    if (cid) {
      setCustomerId(cid);
    }

    // Arrived via a voice command ("sell rice") - prefill the search so
    // the item shows up ready to tap into the cart.
    const itemQ = String(searchParams.get("item") ?? "").trim();
    if (itemQ) {
      setItemQuery(itemQ);
    }
  }, [searchParams]);

  React.useEffect(() => {
    if (!customerId) return;
    const c = customerOptions.find((x) => x.id === customerId);
    if (!c) return;
    setCustomerQuery(c.name + (c.phone ? ` (${c.phone})` : ""));
  }, [customerId, customerOptions]);

  const total = React.useMemo(() => {
    return cart.reduce((sum, l) => sum + l.price_per_unit * l.quantity, 0);
  }, [cart]);

  const selectedCustomer = React.useMemo(() => {
    return customerOptions.find((c) => c.id === customerId) ?? null;
  }, [customerOptions, customerId]);

  const limitReached = React.useMemo(() => {
    if (!selectedCustomer) return false;
    const nextDebt = (selectedCustomer.total_debt || 0) + total;
    return nextDebt > (selectedCustomer.credit_limit || 2000);
  }, [selectedCustomer, total]);

  function addToCart(item: { id: string; name: string; price: number; unit: string }) {
    setCart((prev) => {
      const idx = prev.findIndex((p) => p.inventory_id === item.id);
      if (idx >= 0) {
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
        items: cart,
        payment_status: payment,
        customer_id: payment === "pending" ? customerId : null,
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
      setCustomerId("");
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
          <div className="mb-3 text-sm font-semibold">Top Items</div>

          <div className="mb-3 grid gap-2">
            <input
              value={itemQuery}
              onChange={(e) => setItemQuery(e.target.value)}
              placeholder="Search product (manual add)…"
              className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
            />

            {filteredItems.length ? (
              <div className="rounded-2xl border border-border bg-background/60 p-2">
                {filteredItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      addToCart(it);
                      setItemQuery("");
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium">{it.name}</div>
                      <div className="text-xs text-muted-foreground">{formatMoney(it.price)} {it.unit ? `· ${it.unit}` : ""}</div>
                    </div>
                    <div className="shrink-0 text-xs text-muted-foreground">Stock: {it.stock}</div>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {topItems.map((it) => (
              <motion.button
                key={it.id}
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.99 }}
                className={cn(
                  "rounded-2xl border border-border bg-card p-3 text-left transition hover:bg-muted",
                  it.stock === 0 && "opacity-60",
                )}
                onClick={() => addToCart(it)}
              >
                <div className="truncate text-sm font-semibold">{it.name}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {formatMoney(it.price)} {it.unit ? `· ${it.unit}` : ""}
                </div>
                <div className="mt-2 text-[11px] text-muted-foreground">Stock: {it.stock}</div>
              </motion.button>
            ))}

            {!topItems.length ? (
              <div className="col-span-full rounded-2xl border border-border bg-muted/40 p-4 text-sm text-muted-foreground">
                Add inventory items to use Quick Sell.
              </div>
            ) : null}
          </div>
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
                    setCustomerId("");
                  }}
                  onFocus={() => setCustomerPickerOpen(true)}
                  onBlur={() => {
                    window.setTimeout(() => setCustomerPickerOpen(false), 120);
                  }}
                  placeholder="Search customer for Udhaar…"
                  className="h-10 w-full rounded-xl border border-border bg-background px-3 text-sm"
                />

                {customerPickerOpen ? (
                  <div className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 overflow-hidden rounded-2xl border border-border bg-background shadow-xl">
                    <div className="max-h-64 overflow-auto p-2">
                      {filteredCustomers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setCustomerId(c.id);
                            setCustomerQuery(c.name + (c.phone ? ` (${c.phone})` : ""));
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
                          <div className="shrink-0 text-xs text-muted-foreground">Limit: ₹ {Math.round(c.credit_limit || 2000).toLocaleString("en-IN")}</div>
                        </button>
                      ))}

                      {!filteredCustomers.length ? (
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
