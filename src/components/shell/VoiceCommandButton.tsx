"use client";

import * as React from "react";
import { Mic } from "lucide-react";
import { useRouter } from "next/navigation";

import { cn } from "@/lib/utils";
import { hearSentence } from "@/lib/actions/hear";
import { parseVoiceIntent, type VoiceIntent } from "@/lib/actions/voice-intent";
import { quickTask } from "@/lib/quick-task";
import { openInAssistant, spokenQuestion } from "@/lib/handoff";
import { onIphone } from "@/lib/iphone";
import { rupees } from "@/lib/money";
import { recordSentence, type Recorder } from "@/lib/recorder";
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
  "service-not-allowed": "voice.unsupported",
  // What an iPhone calls them when it records.
  NotAllowedError: "voice.deniedIphone",
  NotFoundError: "voice.noMic",
  NotSupportedError: "voice.unsupported",
};

/** Held longer than this, it stops when the finger lifts. A shorter tap keeps listening until the owner is quiet. */
const HOLD_MS = 450;

/**
 * One tap to speak. The phone hears by itself when the sentence is over. A second
 * tap ends it earlier, and holding the button works as well.
 */
export function VoiceCommandButton() {
  const router = useRouter();
  const { locale, t } = useLocale();
  const recognizer = React.useRef<Recognizer | null>(null);
  const recording = React.useRef<Recorder | null>(null);
  const hideTimer = React.useRef<number | null>(null);
  // An answer that comes after signing out, or after the next command, is ignored.
  const turn = React.useRef(0);
  const [listening, setListening] = React.useState(false);
  const pressed = React.useRef(0);
  const [toast, setToast] = React.useState("");

  React.useEffect(() => () => {
    turn.current = -1;
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    recognizer.current?.abort();
    recording.current?.cancel();
  }, []);

  function show(message: string, stay = false) {
    setToast(message);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    // Longer messages stay longer, so they can be read.
    if (!stay) hideTimer.current = window.setTimeout(() => setToast(""), Math.min(9000, Math.max(2500, message.length * 65)));
  }

  /** iPhones: record the sentence, then the server turns it into text. */
  function record() {
    const mine = ++turn.current;
    recording.current?.cancel();
    setListening(true);
    show(t("voice.opening"), true);
    const over = () => { recording.current = null; setListening(false); };
    recording.current = recordSentence({
      onReady: () => { if (turn.current === mine) show(t("voice.listeningTap"), true); },
      onError: (name) => {
        if (turn.current !== mine) return;
        over();
        show(t(MIC_ERRORS[name] ?? "voice.failed"));
      },
      onDone: async (sound) => {
        if (turn.current !== mine) return;
        over();
        if (!sound) return show(t("voice.noSpeech"));
        show(t("voice.thinking"), true);
        const form = new FormData();
        form.set("sound", sound);
        form.set("lang", locale);
        const result = await hearSentence(form).catch(() => null);
        if (turn.current !== mine) return;
        if (!result) return show(t("voice.network"));
        if (!result.ok) return show(t(`error.${result.error}`));
        if (!result.text) return show(t("voice.noSpeech"));
        await understood(result.text, mine);
      },
    });
  }

  function start() {
    const Recognition = speechRecognition();
    if (!Recognition) return show(t("voice.unsupported"));

    const mine = ++turn.current;
    let heardAny = false, told = false;
    const before = recognizer.current;
    if (before) {
      // What the last one still sends is not about this turn.
      before.onstart = before.onend = before.onerror = before.onresult = null;
      try { before.abort(); } catch { /* it had already ended */ }
    }
    const rec = new Recognition();
    recognizer.current = rec;
    rec.continuous = false;
    rec.interimResults = false;
    rec.lang = speechLang[locale];
    setListening(true);
    show(t("voice.listening"), true);
    rec.onend = () => {
      if (recognizer.current !== rec) return;
      recognizer.current = null;
      setListening(false);
      if (!heardAny && !told && turn.current === mine) show(t("voice.noSpeech"));
    };
    rec.onerror = (event) => {
      if (turn.current !== mine) return;
      told = true;
      setListening(false);
      show(t(MIC_ERRORS[event.error ?? ""] ?? "voice.failed"));
    };
    rec.onresult = async (event) => {
      const heard = String(event.results?.[0]?.[0]?.transcript ?? "").trim();
      if (!heard || turn.current !== mine) return;
      heardAny = true;
      await understood(heard, mine);
    };
    try {
      rec.start();
    } catch {
      told = true;
      recognizer.current = null;
      setListening(false);
      show(t("voice.failed"));
    }
  }

  async function understood(heard: string, mine: number) {
    const screen = screenFor(heard);
    show(`“${heard}”`, !screen); // always show what was heard before acting on it
    if (screen) return router.push(SCREENS[screen]);
    if (openInAssistant.now || quickTask(heard)) return ask(heard);
    const result = await parseVoiceIntent(heard).catch(() => ({ ok: false as const, error: "aiFailed" as const }));
    if (turn.current !== mine) return;
    if (result.ok) act(result.intent, heard);
    else show(t(`error.${result.error}`));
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

  const stop = () => {
    if (recording.current) return recording.current.stop();
    const rec = recognizer.current;
    try { rec?.stop(); } catch { /* it had already ended */ }
    // Some browsers never answer. The button must not stay on.
    window.setTimeout(() => {
      if (!rec || recognizer.current !== rec) return;
      recognizer.current = null;
      setListening(false);
      try { rec.abort(); } catch { /* it had already ended */ }
      show(t("voice.noSpeech"));
    }, 4_000);
  };
  return (
    <>
      <button
        type="button"
        onPointerDown={(e) => {
          if (onIphone()) return; // there, only a finished tap may open the microphone
          e.preventDefault();
          if (listening) { pressed.current = 0; return stop(); }
          pressed.current = Date.now();
          start();
        }}
        onPointerUp={(e) => {
          if (onIphone()) return;
          e.preventDefault();
          if (pressed.current && Date.now() - pressed.current > HOLD_MS) stop();
        }}
        onContextMenu={(e) => e.preventDefault()}
        onClick={(e) => {
          const iphone = onIphone();
          if (!iphone && e.detail !== 0) return; // the finger was answered above; this is the keyboard, or a screen reader
          if (listening) stop(); else if (iphone) record(); else start();
        }}
        className={cn(
          "inline-flex h-12 min-w-12 touch-manipulation select-none items-center justify-center gap-2 rounded-full bg-voice px-3 text-primary",
          listening && "ring-4 ring-background motion-safe:animate-pulse",
        )}
        aria-label={t("voice.speak")}
        aria-pressed={listening}
      >
        <Mic className="h-6 w-6" aria-hidden="true" /><span className="text-sm font-semibold max-[359px]:hidden">{t("voice.speak")}</span>
      </button>

      {toast ? (
        <div className="pointer-events-none fixed left-1/2 top-[calc(3.75rem+var(--safe-top))] z-[60] w-[min(92vw,36rem)] -translate-x-1/2">
          <div role="status" className="rounded-2xl bg-deep px-4 py-3 text-sm text-white ring-1 ring-white/20">
            {toast}
          </div>
        </div>
      ) : null}
    </>
  );
}
