"use client";

import * as React from "react";
import { Mic } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { parseVoiceIntent, type VoiceIntent } from "@/lib/actions/voice-intent";
import { quickTask } from "@/lib/quick-task";
import { openInAssistant, spokenQuestion } from "@/lib/handoff";
import { rupees } from "@/lib/money";
import { SCREENS, screenFor } from "@/lib/voice";
import { useLocale } from "@/components/providers/LocaleProvider";
import { speechLang, type TranslationKey } from "@/lib/i18n/dictionary";

// The Web Speech API is not in TypeScript's DOM types yet. Only what we use.
type Recognizer = {
  continuous: boolean; interimResults: boolean; lang: string;
  onstart: (() => void) | null; onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  start(): void; stop(): void; abort(): void;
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

/** `bar` is the round button in the phone's bottom menu, with its message above the menu. */
export function VoiceCommandButton({ place = "header" }: { place?: "header" | "bar" }) {
  const inBar = place === "bar";
  const router = useRouter();
  const { locale, t } = useLocale();
  const recognizer = React.useRef<Recognizer | null>(null);
  const hideTimer = React.useRef<number | null>(null);
  // An answer that comes after signing out, or after the next command, is ignored.
  const turn = React.useRef(0);
  const [listening, setListening] = React.useState(false);
  const [toast, setToast] = React.useState("");

  React.useEffect(() => () => {
    turn.current = -1;
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    recognizer.current?.abort();
  }, []);

  function show(message: string, stay = false) {
    setToast(message);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    // Longer messages stay longer, so they can be read.
    if (!stay) hideTimer.current = window.setTimeout(() => setToast(""), Math.min(9000, Math.max(2500, message.length * 65)));
  }

  function start() {
    const Recognition = speechRecognition();
    if (!Recognition) return show(t("voice.unsupported"));

    const mine = ++turn.current;
    recognizer.current?.abort();
    const rec = new Recognition();
    recognizer.current = rec;
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = speechLang[locale];
    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = (event) => {
      setListening(false);
      if (event.error !== "aborted" && turn.current === mine) show(t(MIC_ERRORS[event.error ?? ""] ?? "voice.failed"));
    };
    rec.onresult = async (event) => {
      const heard = String(event.results?.[0]?.[0]?.transcript ?? "").trim();
      if (!heard || turn.current !== mine) return;
      const screen = screenFor(heard);
      show(`“${heard}”`, !screen); // always show what was heard before acting on it
      if (screen) return router.push(SCREENS[screen]);
      if (openInAssistant.now || quickTask(heard)) return ask(heard);
      const result = await parseVoiceIntent(heard).catch(() => ({ ok: false as const, error: "aiFailed" as const }));
      if (turn.current !== mine) return;
      if (result.ok) act(result.intent, heard);
      else show(t(`error.${result.error}`));
    };
    try {
      rec.start();
    } catch {
      show(t("voice.failed"));
    }
  }

  function ask(heard: string) {
    setToast("");
    spokenQuestion.give(heard);
    router.push(SCREENS.open_assistant);
  }

  // Voice only opens or fills in screens. It never sells or saves by itself.
  function act({ action, item, search, matches, quantity, unit }: VoiceIntent, heard: string) {
    // Makes each command a new visit, so the same words work twice in a row.
    const go = (path: string, values: Record<string, string>) => router.push(`${path}?${new URLSearchParams({ ...values, at: String(Date.now()) })}`);
    const amount = quantity === null ? "" : String(quantity);
    const named = matches.map((m) => (matches.some((other) => other !== m && other.name === m.name) ? { ...m, name: `${m.name} (${rupees(m.price)})` } : m));

    switch (action) {
      case "unknown": return show(t("voice.unclear"));
      case "ask": return ask(heard);
      case "sell":
        show(`“${heard}”`);
        return item ? go(SCREENS.sell, { item: search, ...(matches.length === 1 && amount ? { quantity: amount } : {}) }) : router.push(SCREENS.sell);
      case "add_stock":
        if (matches.length > 1) {
          show(t("voice.several", { name: item, n: matches.length }));
          return go(SCREENS.open_inventory, { find: search });
        }
        show(`“${heard}”`);
        if (matches.length) return go(SCREENS.open_inventory, { edit: matches[0].id, ...(amount ? { add: amount } : {}) });
        return go(SCREENS.open_inventory, { addItem: "1", prefillItem: item, prefillQty: amount, prefillUnit: unit });
      case "check_stock":
        if (!item) return show(t("voice.whichItem"));
        if (!matches.length) return show(t("voice.notFound", { name: item }));
        return show(named.slice(0, 4).map((m) => t("voice.found", { name: m.name, n: m.left })).join(" · ") + (matches.length > 4 ? ` · +${matches.length - 4}` : ""));
      default:
        show(`“${heard}”`);
        return router.push(SCREENS[action]);
    }
  }

  const stop = () => recognizer.current?.stop();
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
        onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => {
          if ((e.key !== " " && e.key !== "Enter") || e.repeat) return;
          e.preventDefault();
          start();
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") stop();
        }}
        className={cn(
          "inline-flex touch-none items-center justify-center bg-voice text-primary",
          inBar ? "h-14 w-14 rounded-full" : "h-11 w-11 rounded-xl max-md:hidden",
          listening && "ring-4 ring-background",
        )}
        aria-label={t("voice.hold")}
        aria-pressed={listening}
      >
        <Mic className={inBar ? "h-7 w-7" : "h-5 w-5"} />
      </button>

      {toast ? (
        <div className={cn("pointer-events-none fixed left-1/2 z-[60] w-[min(92vw,36rem)] -translate-x-1/2", inBar ? "bottom-[calc(var(--menu-height)+0.75rem)]" : "top-[calc(3.75rem+env(safe-area-inset-top))]")}>
          <div role="status" className="rounded-2xl bg-deep px-4 py-3 text-[15px] text-white shadow-lg ring-1 ring-white/20">
            {toast}
          </div>
        </div>
      ) : null}
    </>
  );
}
