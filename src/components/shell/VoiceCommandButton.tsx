"use client";

import * as React from "react";
import { Mic } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { parseVoiceIntent } from "@/lib/actions/voice-intent";
import { checkStockByName } from "@/lib/actions/inventory";
import { useLocale } from "@/components/providers/LocaleProvider";
import { speechLang } from "@/lib/i18n/dictionary";

declare global {
  interface Window {
    webkitSpeechRecognition?: any;
    SpeechRecognition?: any;
  }
}

type ToastState = { message: string } | null;

function getSpeechRecognitionCtor(): any {
  return window.SpeechRecognition ?? window.webkitSpeechRecognition ?? null;
}

type VoiceIntent = {
  action?: "add_stock" | "sell" | "check_stock" | "open_inventory" | "open_ledger" | "unknown";
  item?: string | null;
  quantity?: number | null;
  unit?: string | null;
};

export function VoiceCommandButton() {
  const router = useRouter();
  const { locale } = useLocale();
  const recRef = React.useRef<any>(null);
  const [listening, setListening] = React.useState(false);
  const [toast, setToast] = React.useState<ToastState>(null);

  const hideTimer = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
      if (recRef.current) {
        try {
          recRef.current.stop?.();
        } catch {
          // ignore
        }
      }
    };
  }, []);

  function showToast(message: string) {
    setToast({ message });
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    // Scale reading time with message length instead of a fixed 2.2s,
    // so longer results (e.g. stock-check replies) don't vanish before
    // they can be read. ~55ms/char, clamped to a sane range.
    const duration = Math.min(6000, Math.max(1800, message.length * 55));
    hideTimer.current = window.setTimeout(() => setToast(null), duration);
  }

  async function start() {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      showToast("Voice not supported on this device/browser");
      return;
    }

    const rec = new Ctor();
    recRef.current = rec;

    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = speechLang[locale];

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = (event: any) => {
      setListening(false);
      const code = String(event?.error ?? "unknown");
      const messages: Record<string, string> = {
        "not-allowed": "Mic permission denied - allow microphone access for this site.",
        "no-speech": "Didn't hear anything - hold the button and speak.",
        "audio-capture": "No microphone found on this device.",
        network: "Speech recognition needs an internet connection.",
        aborted: "Voice input cancelled.",
      };
      showToast(messages[code] ?? `Voice input error: ${code}`);
    };

    rec.onresult = async (event: any) => {
      const t = String(event?.results?.[0]?.[0]?.transcript ?? "").trim();
      if (!t) return;

      showToast(t);

      const res = await parseVoiceIntent(t);
      if (!res.ok) {
        showToast(`Couldn't understand: ${res.error}`);
        return;
      }

      await act(res.intent as VoiceIntent);
    };

    try {
      rec.start();
    } catch {
      // ignore
    }
  }

  function stop() {
    try {
      recRef.current?.stop?.();
    } catch {
      // ignore
    }
  }

  async function act(intent: VoiceIntent) {
    const action = intent?.action ?? "unknown";
    const item = String(intent?.item ?? "").trim();

    switch (action) {
      case "open_inventory": {
        router.push("/inventory");
        return;
      }
      case "open_ledger": {
        router.push("/ledger");
        return;
      }
      case "add_stock": {
        const qty = intent?.quantity != null ? String(intent.quantity) : "";
        const unit = intent?.unit ? String(intent.unit) : "";
        const params = new URLSearchParams();
        if (item) params.set("prefillItem", item);
        if (qty) params.set("prefillQty", qty);
        if (unit) params.set("prefillUnit", unit);
        router.push(`/inventory?${params.toString()}`);
        return;
      }
      case "sell": {
        const params = new URLSearchParams();
        if (item) params.set("item", item);
        router.push(`/pos?${params.toString()}`);
        return;
      }
      case "check_stock": {
        if (!item) {
          showToast("Which item? Try again.");
          return;
        }
        const res = await checkStockByName(item);
        if (!res.ok) {
          showToast(res.error);
        } else if (!res.found) {
          showToast(`No item matching "${item}" in stock.`);
        } else {
          showToast(`${res.item_name}: ${res.stock_level} ${res.unit_type || ""} in stock`.trim());
        }
        return;
      }
      default: {
        showToast("Didn't catch that. Try: \"add 5kg sugar\", \"sell rice\", \"check stock of oil\".");
      }
    }
  }

  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => {
          e.preventDefault();
          start();
        }}
        onPointerUp={(e) => {
          e.preventDefault();
          stop();
        }}
        onPointerCancel={(e) => {
          e.preventDefault();
          stop();
        }}
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-xl",
          "border border-border bg-card/40 text-foreground",
          listening && "border-primary/50 bg-primary/10",
        )}
        aria-label="Hold to speak"
      >
        <Mic className={cn("h-4 w-4", listening && "text-primary")} />
      </button>

      {toast ? (
        <div className="pointer-events-none fixed left-1/2 top-[calc(3.75rem+env(safe-area-inset-top))] z-[60] w-[min(92vw,36rem)] -translate-x-1/2">
          <div className="rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur">
            {toast.message}
          </div>
        </div>
      ) : null}
    </>
  );
}
