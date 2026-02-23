"use client";

import * as React from "react";
import { X } from "lucide-react";

import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDetected: (code: string) => void;
};

type Html5QrcodeType = any;

type StartOptions = {
  fps: number;
  qrbox: { width: number; height: number };
  aspectRatio: number;
};

function beepSuccess() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    osc.onended = () => ctx.close();
  } catch {
    // ignore
  }
}

export function BarcodeScannerModal({ open, onOpenChange, onDetected }: Props) {
  const scannerRef = React.useRef<Html5QrcodeType | null>(null);
  const [ready, setReady] = React.useState(false);

  React.useEffect(() => {
    let mounted = true;
    async function setup() {
      if (!open) return;
      setReady(false);

      const mod = await import("html5-qrcode");
      if (!mounted) return;

      const Html5Qrcode = (mod as any).Html5Qrcode;
      scannerRef.current = new Html5Qrcode("barcode-reader");

      const config: StartOptions = {
        fps: 10,
        qrbox: { width: 240, height: 140 },
        aspectRatio: 1.777,
      };

      try {
        await scannerRef.current.start(
          { facingMode: "environment" },
          config,
          (decodedText: string) => {
            const code = String(decodedText ?? "").trim();
            if (!code) return;

            beepSuccess();
            onDetected(code);
            onOpenChange(false);
          },
          () => {
            // ignore scan errors
          },
        );

        setReady(true);
      } catch {
        setReady(true);
      }
    }

    setup();

    return () => {
      mounted = false;
      const s = scannerRef.current;
      scannerRef.current = null;
      if (s) {
        s.stop?.().catch?.(() => null).finally?.(() => {
          s.clear?.();
        });
      }
    };
  }, [open, onDetected, onOpenChange]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70]">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px]" onClick={() => onOpenChange(false)} />

      <div className="absolute left-1/2 top-1/2 w-[min(92vw,28rem)] -translate-x-1/2 -translate-y-1/2">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-slate-950/85 p-4 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm font-semibold">Scan Barcode</div>
            <button
              type="button"
              onClick={() => onOpenChange(false)}
              className={cn(
                "inline-flex h-9 w-9 items-center justify-center rounded-xl",
                "border border-white/10 bg-white/10 text-white",
              )}
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-4">
            <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-black/40">
              <div id="barcode-reader" className="h-[320px] w-full" />

              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="relative h-[180px] w-[260px] rounded-2xl border border-emerald-400/50 bg-emerald-400/5">
                  <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent" />
                  <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-emerald-400/80 to-transparent" />

                  <div className="absolute inset-x-2 top-1/2 h-0.5 -translate-y-1/2 bg-gradient-to-r from-transparent via-emerald-400 to-transparent opacity-90" />
                  <div className="barcode-laser absolute inset-x-2 top-4 h-0.5 bg-gradient-to-r from-transparent via-emerald-400 to-transparent opacity-80" />
                </div>
              </div>

              {!ready ? (
                <div className="absolute inset-0 grid place-items-center text-sm text-white/80">Starting camera…</div>
              ) : null}
            </div>
          </div>

          <style jsx>{`
            .barcode-laser {
              animation: laser 1.3s ease-in-out infinite;
            }
            @keyframes laser {
              0% {
                transform: translateY(0);
                opacity: 0.2;
              }
              50% {
                transform: translateY(140px);
                opacity: 1;
              }
              100% {
                transform: translateY(0);
                opacity: 0.2;
              }
            }
          `}</style>

          <div className="mt-3 text-xs text-white/70">Align the barcode inside the box.</div>
        </div>
      </div>
    </div>
  );
}
