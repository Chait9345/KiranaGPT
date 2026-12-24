"use client";

import * as React from "react";
import { Mic } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { parseVoiceIntent, type VoiceIntent } from "@/lib/actions/voice-intent";
import { checkStockByName } from "@/lib/actions/inventory";
import { useLocale } from "@/components/providers/LocaleProvider";
import { speechLang, type TranslationKey } from "@/lib/i18n/dictionary";

// The Web Speech API is not in TypeScript's DOM types yet. Only what we use.
type Recognizer = {
  continuous: boolean; interimResults: boolean; lang: string;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  start(): void; stop(): void;
};
type RecognizerClass = new () => Recognizer;

function speechRecognition(): RecognizerClass | null {
  const w = window as unknown as { SpeechRecognition?: RecognizerClass; webkitSpeechRecognition?: RecognizerClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const MIC_ERRORS: Record<string, TranslationKey> = {
  "not-allowed": "voice.denied",
  "no-speech": "voice.noSpeech",
  "audio-capture": "voice.noMic",
  network: "voice.network",
};

export function VoiceCommandButton() {
  const router = useRouter();
  const { locale, t } = useLocale();
  const recognizer = React.useRef<Recognizer | null>(null);
  const hideTimer = React.useRef<number | null>(null);
  const [listening, setListening] = React.useState(false);
  const [toast, setToast] = React.useState("");

  React.useEffect(() => () => {
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    recognizer.current?.stop();
  }, []);

  function show(message: string) {
    setToast(message);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    // Longer messages stay longer, so they can be read.
    hideTimer.current = window.setTimeout(() => setToast(""), Math.min(8000, Math.max(2500, message.length * 65)));
  }

  function start() {
    const Recognition = speechRecognition();
    if (!Recognition) return show(t("voice.unsupported"));

    const rec = new Recognition();
    recognizer.current = rec;
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = speechLang[locale];
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = (event) => {
      setListening(false);
      if (event.error !== "aborted") show(t(MIC_ERRORS[event.error ?? ""] ?? "voice.failed"));
    };
    rec.onresult = async (event) => {
      const heard = String(event.results?.[0]?.[0]?.transcript ?? "").trim();
      if (!heard) return;
      show(heard); // always show what was heard before acting on it
      const result = await parseVoiceIntent(heard).catch(() => ({ ok: false as const, error: "aiFailed" as const }));
      if (result.ok) await act(result.intent);
      else show(t(`error.${result.error}`));
    };
    try {
      rec.start();
    } catch {
      show(t("voice.failed"));
    }
  }

  // Voice only opens or fills in screens. It never sells or saves by itself.
  async function act(intent: VoiceIntent) {
    switch (intent.action) {
      case "open_inventory": return router.push("/inventory");
      case "open_ledger": return router.push("/ledger");
      case "add_stock": {
        const params = new URLSearchParams({ addItem: "1" });
        if (intent.item) params.set("prefillItem", intent.item);
        if (intent.quantity != null) params.set("prefillQty", String(intent.quantity));
        if (intent.unit) params.set("prefillUnit", intent.unit);
        return router.push(`/inventory?${params}`);
      }
      case "sell": return router.push(intent.item ? `/pos?${new URLSearchParams({ item: intent.item })}` : "/pos");
      case "check_stock": {
        if (!intent.item) return show(t("voice.whichItem"));
        const result = await checkStockByName(intent.item).catch(() => ({ ok: false as const }));
        if (!result.ok) return show(t("voice.failed"));
        return show(result.found
          ? t("voice.found", { name: result.item_name, n: result.stock_level, unit: result.unit_type })
          : t("voice.notFound", { name: intent.item }));
      }
      default: return show(t("voice.unclear"));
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
          recognizer.current?.stop();
        }}
        onPointerCancel={(e) => {
          e.preventDefault();
          recognizer.current?.stop();
        }}
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-xl",
          "border border-border bg-card/40 text-foreground",
          listening && "border-primary/50 bg-primary/10",
        )}
        aria-label={t("voice.hold")}
      >
        <Mic className={cn("h-4 w-4", listening && "text-primary")} />
      </button>

      {toast ? (
        <div className="pointer-events-none fixed left-1/2 top-[calc(3.75rem+env(safe-area-inset-top))] z-[60] w-[min(92vw,36rem)] -translate-x-1/2">
          <div role="status" className="rounded-2xl border border-slate-800 bg-slate-950/90 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur">
            {toast}
          </div>
        </div>
      ) : null}
    </>
  );
}
