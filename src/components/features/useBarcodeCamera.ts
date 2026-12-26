import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import type { Html5Qrcode } from "html5-qrcode";

import { readScannedCode } from "@/lib/barcode";
import { onIphone } from "@/lib/iphone";

export type CameraState = "starting" | "running" | "denied" | "busy" | "missing" | "insecure" | "failed";

const SCANNING = 2;
const PAUSED = 3;
const MOVE_AWAY_MS = 1500;

// One camera at a time. Each start waits for the previous stop to finish, so
// opening and closing quickly can never leave a camera running behind.
let queue: Promise<void> = Promise.resolve();
const enqueue = (work: () => Promise<void>) => {
  queue = queue.then(work, work);
};

/** Waits for a video that is just about to start, so closing never cuts it off mid-way. */
function firstFrame(view: HTMLElement): Promise<unknown> | undefined {
  const video = view.querySelector("video");
  if (!video || video.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
  return Promise.race([
    new Promise((resolve) => video.addEventListener("playing", resolve, { once: true })),
    new Promise((resolve) => setTimeout(resolve, 1500)),
  ]);
}

async function shutDown(scanner: Html5Qrcode | null) {
  if (!scanner) return;
  try {
    // stop() throws straight away, not through its promise, when the camera
    // never started. That used to crash the whole screen.
    if ([SCANNING, PAUSED].includes(scanner.getState())) await scanner.stop();
    scanner.clear();
  } catch (error) {
    console.warn("Scanner did not close cleanly", error);
  }
}

function reason(error: unknown): CameraState {
  const text = `${(error as { name?: string })?.name ?? ""} ${String(error)}`;
  if (/NotAllowed|Permission|denied/i.test(text)) return "denied";
  if (/NotFound|Overconstrained|DevicesNotFound|not found/i.test(text)) return "missing";
  if (/NotReadable|TrackStart|in use|Could not start video/i.test(text)) return "busy";
  return "failed";
}

export function useBarcodeCamera({ box, paused, onCode }: {
  /** Where the camera picture goes. */
  box: RefObject<HTMLElement | null>;
  /** Keeps the camera open but ignores codes, while the shopkeeper decides. */
  paused: boolean;
  onCode: (code: string) => void;
}) {
  const [status, setStatus] = useState<CameraState>("starting");
  const [cameras, setCameras] = useState<string[]>([]);
  const [cameraId, setCameraId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const running = useRef<Html5Qrcode | null>(null);

  // The camera must not restart when the screen behind it re-renders, so it
  // always calls the newest handler through this ref.
  const latest = useRef({ onCode, paused });
  // The last pack is usually still in front of the camera when it starts looking
  // again. It gets a moment to be moved away before it counts a second time.
  const seen = useRef({ code: "", resumed: 0 });
  useEffect(() => {
    if (latest.current.paused && !paused) seen.current.resumed = performance.now();
    latest.current = { onCode, paused };
  });

  // A layout effect, because its clean-up runs while the video is still on the
  // page. The video is moved aside and closed there, instead of being cut off.
  useLayoutEffect(() => {
    const view = document.createElement("div");
    view.id = `camera-${crypto.randomUUID()}`;
    box.current?.append(view);

    let closed = false;
    let scanner: Html5Qrcode | null = null;

    enqueue(async () => {
      if (closed) return;
      setStatus("starting");
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) return setStatus("insecure");
      try {
        const { Html5Qrcode: Scanner, Html5QrcodeSupportedFormats: Format } = await import("html5-qrcode");
        if (closed) return;
        scanner = new Scanner(view.id, {
          verbose: false,
          useBarCodeDetectorIfSupported: true, // the phone's own decoder is faster
          formatsToSupport: [Format.EAN_13, Format.EAN_8, Format.UPC_A],
        });
        await scanner.start(
          cameraId ? { deviceId: { exact: cameraId } } : { facingMode: "environment" },
          {
            fps: 12,
            disableFlip: true,
            // An iPhone gives a small, soft picture unless a sharp one is asked for. "ideal" never fails.
            ...(onIphone() ? { videoConstraints: { ...(cameraId ? { deviceId: { exact: cameraId } } : { facingMode: "environment" }), width: { ideal: 1920 }, height: { ideal: 1080 } } } : {}),
            // The library draws this box, so the guide is exactly the area it reads.
            qrbox: (width, height) => ({
              width: Math.max(50, Math.floor(Math.min(width * 0.88, 460))),
              height: Math.max(50, Math.floor(Math.min(height * 0.5, 220))),
            }),
          },
          (text) => {
            const code = readScannedCode(text);
            if (!code || closed || latest.current.paused) return;
            if (code === seen.current.code && performance.now() - seen.current.resumed < MOVE_AWAY_MS) return;
            seen.current.code = code;
            latest.current.paused = true; // later frames of the same pack do not count
            latest.current.onCode(code);
          },
          undefined,
        );
        if (closed) return; // the clean-up below shuts it down
        running.current = scanner;
        setStatus("running");
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (!closed) setCameras(devices.filter((d) => d.kind === "videoinput" && d.deviceId).map((d) => d.deviceId));
      } catch (error) {
        if (!closed) setStatus(reason(error));
        await shutDown(scanner);
        scanner = null;
      }
    });

    return () => {
      closed = true;
      running.current = null;
      // Out of sight but still on the page and with a size, which a video that is
      // about to start needs.
      view.setAttribute("aria-hidden", "true");
      view.style.cssText = "position:fixed;left:-9999px;top:0;width:320px;height:240px;pointer-events:none";
      document.body.append(view);
      enqueue(async () => {
        await firstFrame(view);
        await shutDown(scanner);
        view.remove();
      });
    };
  }, [attempt, box, cameraId]);

  useEffect(() => {
    const scanner = running.current;
    if (!scanner || status !== "running") return;
    try {
      if (paused && scanner.getState() === SCANNING) scanner.pause(true);
      if (!paused && scanner.getState() === PAUSED) scanner.resume();
    } catch (error) {
      console.warn("Scanner could not pause", error);
    }
  }, [paused, status]);

  return {
    status,
    retry: () => setAttempt((n) => n + 1),
    switchCamera: cameras.length > 1
      ? () => setCameraId((current) => cameras[(cameras.indexOf(current ?? cameras[0]) + 1) % cameras.length])
      : null,
  };
}
