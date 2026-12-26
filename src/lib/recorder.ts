// Records one sentence. For iPhones, where only Safari lets a web page use the phone's
// own speech service, and not always. The sound is kept in memory and nowhere else.

const LONGEST_MS = 15_000;
/** Quiet for this long after speaking means the sentence is over. */
const QUIET_MS = 1_600;
/** Nobody has started speaking. */
const NOTHING_MS = 7_000;
/** Below this the room is quiet. In a noisy shop the server decides whether there were words. */
const SILENT = 0.012;
const TYPES = ["audio/mp4", "audio/webm;codecs=opus", "audio/webm"];

export type Recording = { sound: Blob | null };
export type Recorder = {
  /** Ends it early and keeps what was said. */
  stop(): void;
  /** Ends it and forgets it. */
  cancel(): void;
};

type Handlers = {
  /** The microphone is open: speak now. */
  onReady: () => void;
  /** Null when nobody spoke. */
  onDone: (sound: Blob | null) => void;
  /** The browser's own name for what went wrong. */
  onError: (name: string) => void;
};

/** Must be called straight from a tap: iPhones ask for the microphone, and open sound, only then. */
export function recordSentence({ onReady, onDone, onError }: Handlers): Recorder {
  let over = false, keep = true;
  let stream: MediaStream | null = null;
  let recorder: MediaRecorder | null = null;
  let watch: ReturnType<typeof setInterval> | undefined;
  let context: AudioContext | null = null;
  try {
    context = new AudioContext();
    void context.resume().catch(() => {});
  } catch { /* Then a second tap or the time limit ends it. */ }

  const close = () => {
    clearInterval(watch);
    stream?.getTracks().forEach((track) => track.stop()); // the phone's orange dot goes out
    void context?.close().catch(() => {});
    context = null;
  };
  const end = () => {
    if (over) return;
    over = true;
    clearInterval(watch);
    if (recorder && recorder.state !== "inactive") {
      try { return recorder.stop(); } catch { /* closed below */ }
    }
    close();
    if (keep) onDone(null);
  };
  const fail = (name: string) => {
    if (over) return;
    over = true;
    close();
    onError(name);
  };

  void (async () => {
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") return fail("NotSupportedError");
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (over) return close(); // tapped away while the phone was asking
      const type = TYPES.find((one) => MediaRecorder.isTypeSupported(one));
      const parts: Blob[] = [];
      const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48_000 });
      recorder = rec;
      let measured = false, spoke = false, loudest = 0;
      rec.ondataavailable = (event) => { if (event.data.size) parts.push(event.data); };
      rec.onerror = () => fail("RecordError");
      rec.onstop = () => {
        over = true;
        close();
        const sound = new Blob(parts, { type: rec.mimeType || type || "audio/mp4" });
        if (keep) onDone((measured && loudest < SILENT) || !sound.size ? null : sound);
      };
      stream.getAudioTracks()[0]?.addEventListener("ended", end); // a phone call, for example
      rec.start();
      onReady();

      const started = performance.now();
      let level: (() => number) | null = null;
      if (context) {
        const ear = context.createAnalyser();
        ear.fftSize = 1024;
        context.createMediaStreamSource(stream).connect(ear);
        const wave = new Uint8Array(ear.fftSize);
        level = () => {
          ear.getByteTimeDomainData(wave);
          return Math.sqrt(wave.reduce((sum, v) => sum + (v - 128) ** 2, 0) / wave.length) / 128;
        };
      }
      let noise = 1, lastLoud = 0, loudFor = 0;
      watch = setInterval(() => {
        const now = performance.now() - started;
        const loudness = context?.state === "running" && level ? level() : 0;
        if (loudness > 0) {
          measured = true;
          loudest = Math.max(loudest, loudness);
          noise = Math.min(noise * 1.01, loudness); // the shop's own noise, followed slowly
          loudFor = loudness > Math.max(SILENT, noise * 2.2) ? loudFor + 1 : 0;
          if (loudFor >= 2) { spoke = true; lastLoud = now; }
        }
        if (now > LONGEST_MS || (spoke && now - lastLoud > QUIET_MS) || (measured && loudest < SILENT && now > NOTHING_MS)) end();
      }, 80);
    } catch (error) {
      fail((error as { name?: string })?.name ?? "unknown");
    }
  })();

  return { stop: end, cancel: () => { keep = false; end(); } };
}
