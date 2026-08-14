"use client";

import * as React from "react";
import Webcam from "react-webcam";
import { motion } from "framer-motion";

import { cn } from "@/lib/utils";
import { confirmInventoryItems, processImage } from "@/lib/actions/process-image";

type ExtractedItem = {
  item_name: string;
  stock_level: number;
  price_per_unit: number;
  unit_type: string;
};

type MagicScannerProps = {
  className?: string;
  onCapture?: (base64: string) => void;
};

export function MagicScanner({ className, onCapture }: MagicScannerProps) {
  const webcamRef = React.useRef<Webcam>(null);
  const [isScanning, setIsScanning] = React.useState(false);
  const [isConfirming, setIsConfirming] = React.useState(false);
  const [lastCapture, setLastCapture] = React.useState<string | null>(null);
  const [items, setItems] = React.useState<ExtractedItem[] | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const [isSecureContext, setIsSecureContext] = React.useState(true);

  React.useEffect(() => {
    const secure =
      typeof window !== "undefined" &&
      (window.isSecureContext ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1");
    setIsSecureContext(secure);
  }, []);

  const updateItem = (index: number, patch: Partial<ExtractedItem>) => {
    setItems((prev) => {
      if (!prev) return prev;
      return prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item));
    });
  };

  const captureAndAnalyze = async () => {
    if (!isSecureContext) {
      setError(
        "Camera requires HTTPS (secure context). For mobile testing use a Vercel preview or a tunnel (ngrok).",
      );
      return;
    }

    const imageSrc = webcamRef.current?.getScreenshot();
    if (!imageSrc) return;

    setLastCapture(imageSrc);
    onCapture?.(imageSrc);

    setError(null);
    setItems(null);

    setIsScanning(true);
    try {
      const result = await processImage(imageSrc);
      if (result.ok) {
        setItems(result.items);
      } else {
        setError(result.error);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to analyze image";
      setError(message);
    } finally {
      setIsScanning(false);
    }
  };

  const confirm = async () => {
    if (!items?.length) return;
    setError(null);
    setIsConfirming(true);
    try {
      const result = await confirmInventoryItems(items);
      if (result.ok) {
        setItems(null);
      } else {
        setError(result.error);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : "Failed to confirm items";
      setError(message);
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div className={cn("grid gap-3", className)}>
      <div className="relative overflow-hidden rounded-2xl border border-border bg-card">
        <div className="aspect-[3/4] w-full sm:aspect-video">
          {isSecureContext ? (
            <Webcam
              ref={webcamRef}
              audio={false}
              screenshotFormat="image/jpeg"
              screenshotQuality={0.9}
              videoConstraints={{ facingMode: { ideal: "environment" } }}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="grid h-full w-full place-items-center bg-muted/20 p-6 text-center text-sm text-muted-foreground">
              <div>
                <div className="text-sm font-semibold text-foreground">Camera blocked</div>
                <div className="mt-2">
                  This page is not running in a secure context. Mobile browsers block camera access on
                  non-HTTPS pages.
                </div>
                <div className="mt-2">
                  Use a Vercel preview or a tunnel like ngrok. (Chrome flag workaround is also
                  possible for local testing.)
                </div>
              </div>
            </div>
          )}
        </div>

        {isScanning ? (
          <div className="pointer-events-none absolute inset-0">
            <div className="absolute inset-0 bg-black/35" />
            <motion.div
              className="absolute left-0 right-0 top-0 h-16 bg-gradient-to-b from-primary/40 to-transparent"
              animate={{ y: [0, 260, 0] }}
              transition={{ duration: 1.4, ease: "easeInOut", repeat: Infinity }}
            />
            <div className="absolute inset-x-0 bottom-4 grid place-items-center">
              <div className="rounded-full border border-border bg-card/70 px-4 py-2 text-sm font-medium backdrop-blur">
                <span className="mr-2 text-primary">Scanning</span>
                <motion.span
                  className="inline-block text-muted-foreground"
                  animate={{ opacity: [0.2, 1, 0.2] }}
                  transition={{ duration: 1, repeat: Infinity }}
                >
                  ...
                </motion.span>
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          onClick={captureAndAnalyze}
          disabled={isScanning}
          className={cn(
            "inline-flex h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold",
            "bg-primary text-primary-foreground transition-opacity",
            "disabled:opacity-60",
          )}
        >
          Capture & Analyze
        </button>

        {lastCapture ? (
          <div className="text-xs text-muted-foreground">
            Captured: <span className="font-mono">base64</span>
          </div>
        ) : (
          <div className="text-xs text-muted-foreground">Tip: aim at barcode / label</div>
        )}
      </div>

      {error ? (
        <div className="rounded-xl border border-border bg-muted/20 p-3 text-sm text-muted-foreground">
          {error}
        </div>
      ) : null}

      {items ? (
        <div className="rounded-2xl border border-border bg-card">
          <div className="border-b border-border px-5 py-4">
            <div className="text-sm font-semibold">Review & Confirm</div>
            <div className="mt-1 text-xs text-muted-foreground">
              Detected items from the note. Edit/confirm next.
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px]">
              <thead>
                <tr className="text-left text-xs text-muted-foreground">
                  <th className="px-5 py-3 font-medium">Item</th>
                  <th className="px-5 py-3 font-medium">Qty</th>
                  <th className="px-5 py-3 font-medium">Unit</th>
                  <th className="px-5 py-3 font-medium">Price</th>
                  <th className="px-5 py-3 font-medium">Line Total</th>
                </tr>
              </thead>
              <tbody>
                {items.length ? (
                  items.map((it, idx) => (
                    <tr key={`${it.item_name}-${idx}`} className="border-t border-border/60">
                      <td className="px-5 py-3 text-sm">{it.item_name || "(unknown)"}</td>
                      <td className="px-5 py-3 text-sm">{it.stock_level}</td>
                      <td className="px-5 py-3 text-sm">
                        <input
                          value={it.unit_type ?? ""}
                          onChange={(e) => updateItem(idx, { unit_type: e.target.value })}
                          className="h-9 w-16 rounded-lg border border-border bg-background px-2 text-sm"
                        />
                      </td>
                      <td className="px-5 py-3 text-sm">{it.price_per_unit}</td>
                      <td className="px-5 py-3 text-sm">
                        {Number(it.stock_level || 0) * Number(it.price_per_unit || 0)}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr className="border-t border-border/60">
                    <td className="px-5 py-4 text-sm text-muted-foreground" colSpan={5}>
                      No items found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-4">
            <button
              type="button"
              onClick={confirm}
              disabled={isConfirming}
              className={cn(
                "inline-flex h-10 items-center justify-center rounded-xl px-4 text-sm font-semibold",
                "bg-primary text-primary-foreground",
                "disabled:opacity-60",
              )}
            >
              {isConfirming ? "Saving..." : "Confirm"}
            </button>
          </div>
        </div>
      ) : null}

      {lastCapture ? (
        <details className="rounded-xl border border-border bg-muted/20 p-3">
          <summary className="cursor-pointer text-sm font-medium">Preview last capture</summary>
          <div className="mt-3 overflow-hidden rounded-xl border border-border">
            <img src={lastCapture} alt="Captured" className="h-auto w-full" />
          </div>
        </details>
      ) : null}
    </div>
  );
}
