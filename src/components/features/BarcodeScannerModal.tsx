"use client";

import * as React from "react";
import { SwitchCamera } from "lucide-react";

import { useBarcodeCamera } from "@/components/features/useBarcodeCamera";
import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FormError, inputClass } from "@/components/ui/field";
import { readTypedCode } from "@/lib/barcode";
import { onIphone } from "@/lib/iphone";
import { useBackToClose } from "@/lib/use-back-to-close";
import { cn } from "@/lib/utils";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once per scan. The dialog closes first unless `children` shows what happened. */
  onDetected: (code: string) => void;
  /** While true the camera waits and `children` takes its place. */
  paused?: boolean;
  /** What happened with the last code, and what to do next. */
  children?: React.ReactNode;
};

// An iPhone plays sound only from a context that a tap has opened, so one is opened by the first tap and kept.
let opened: AudioContext | null = null;
function openSound() {
  if (!onIphone()) return;
  try {
    opened ??= new AudioContext();
    void opened.resume().catch(() => {});
  } catch { /* It stays silent. */ }
}

/** Used where the scanner is opened from, because the tap that opens it must already count. */
export function useScanSound() {
  React.useEffect(() => {
    document.addEventListener("click", openSound, true);
    return () => document.removeEventListener("click", openSound, true);
  }, []);
}

function beep() {
  try {
    const context = opened ?? new AudioContext();
    if (context.state !== "running") void context.resume().catch(() => {}); // opening the camera can pause it
    const tone = context.createOscillator();
    const volume = context.createGain();
    tone.frequency.value = 880;
    volume.gain.value = 0.06;
    tone.connect(volume).connect(context.destination);
    if (context !== opened) tone.onended = () => void context.close();
    tone.start();
    tone.stop(context.currentTime + 0.12);
  } catch {
    // A silent phone is fine. The result is also shown and read aloud.
  }
}

export function BarcodeScannerModal({ open, onOpenChange, ...rest }: Props) {
  const { t } = useLocale();
  useBackToClose(open, () => onOpenChange(false));
  useScanSound();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("scanner.title")}</DialogTitle>
          <DialogDescription className={rest.paused ? "sr-only" : undefined}>{t("scanner.hint")}</DialogDescription>
        </DialogHeader>
        <Scanner onClose={() => onOpenChange(false)} {...rest} />
      </DialogContent>
    </Dialog>
  );
}

function Scanner({ onClose, onDetected, paused = false, children }: Omit<Props, "open" | "onOpenChange"> & { onClose: () => void }) {
  const { t } = useLocale();
  const box = React.useRef<HTMLDivElement>(null);
  const typedId = React.useId();
  const staysOpen = children !== undefined;
  const [typed, setTyped] = React.useState("");
  const [typedError, setTypedError] = React.useState<"scanner.typedShort" | "scanner.typedWrong" | null>(null);

  function detected(code: string) {
    beep();
    if (!staysOpen) onClose();
    onDetected(code);
  }

  const camera = useBarcodeCamera({ box, paused, onCode: detected });

  function submitTyped(event: React.FormEvent) {
    event.preventDefault();
    event.stopPropagation(); // the scanner can sit on top of another form
    const code = readTypedCode(typed);
    if (!code) return setTypedError("scanner.typedShort");
    // One wrong digit is an easy slip. Pressing the button again uses it anyway.
    if (code.looksWrong && typedError !== "scanner.typedWrong") return setTypedError("scanner.typedWrong");
    setTyped("");
    setTypedError(null);
    detected(code.code);
  }

  const failed = camera.status !== "starting" && camera.status !== "running";

  return (
    <div className="mt-3 grid gap-3">
      {/* Kept at zero height, not removed, so the camera is ready again at once. */}
      <div className={cn("relative overflow-hidden rounded-2xl bg-deep text-white", paused ? "invisible -mb-3 h-0" : "min-h-48")}>
        <div ref={box} className="w-full [&_video]:!w-full" />
        {camera.status !== "running" ? (
          <div className="absolute inset-0 grid place-items-center p-5 text-center text-sm">
            {failed ? (
              <div className="grid justify-items-center gap-3">
                <p role="alert">{t(`scanner.${camera.status as "denied" | "busy" | "missing" | "insecure" | "failed"}`)}</p>
                {camera.status !== "insecure" ? (
                  <button type="button" onClick={camera.retry} className="inline-flex min-h-12 items-center rounded-xl bg-background px-4 font-semibold text-primary">{t("scanner.tryAgain")}</button>
                ) : null}
              </div>
            ) : <p role="status">{t("scanner.starting")}</p>}
          </div>
        ) : null}
        {camera.status === "running" && camera.switchCamera ? (
          <button type="button" onClick={camera.switchCamera} aria-label={t("scanner.switch")} className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-xl bg-deep/80 text-white">
            <SwitchCamera className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      {children}

      {paused ? null : <form noValidate onSubmit={submitTyped} className="grid gap-2">
        <label htmlFor={typedId} className="text-sm font-medium">{t("scanner.typeLabel")}</label>
        <div className="flex gap-2">
          <input
            id={typedId}
            inputMode="numeric"
            autoComplete="off"
            value={typed}
            onChange={(e) => { setTyped(e.target.value); setTypedError(null); }}
            className={inputClass}
          />
          <button type="submit" className="inline-flex min-h-12 shrink-0 items-center rounded-xl border border-primary bg-card px-4 text-sm font-semibold text-primary">{t("scanner.useCode")}</button>
        </div>
        <FormError>{typedError ? t(typedError) : null}</FormError>
      </form>}
    </div>
  );
}
