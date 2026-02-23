"use client";

import * as React from "react";
import { Mic } from "lucide-react";

import { cn } from "@/lib/utils";
import { parseVoiceIntent } from "@/lib/actions/voice-intent";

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

export function VoiceCommandButton() {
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
    hideTimer.current = window.setTimeout(() => setToast(null), 2200);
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
    rec.lang = "hi-IN";

    rec.onstart = () => setListening(true);
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);

    rec.onresult = async (event: any) => {
      const t = String(event?.results?.[0]?.[0]?.transcript ?? "").trim();
      if (!t) return;

      showToast(t);

      const res = await parseVoiceIntent(t);
      if (!res.ok) {
        console.log("[voice-intent] error:", res.error);
      } else {
        console.log("[voice-intent] intent:", res.intent);
      }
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
          <div className="rounded-2xl border border-white/10 bg-slate-950/85 px-4 py-3 text-sm text-white shadow-2xl backdrop-blur">
            {toast.message}
          </div>
        </div>
      ) : null}
    </>
  );
}
