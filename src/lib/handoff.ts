import { onForget } from "@/lib/draft-store";

// Something passed from one screen to the next: a photo to read, or a spoken
// question. It only lives in memory, so nothing is stored or put in a link, and
// it is gone after one use.

export function createHandoff<T>() {
  let waiting: T | null = null;
  const listeners = new Set<() => void>();
  onForget(() => { waiting = null; });
  return {
    give(value: T) {
      waiting = value;
      listeners.forEach((listener) => listener());
    },
    take(): T | null {
      const value = waiting;
      waiting = null;
      return value;
    },
    /** For a screen that is already open when something is handed over. */
    onGiven(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const billPhoto = createHandoff<Blob>();
export const spokenQuestion = createHandoff<string>();
/** True while a bill, payment or plan is open in the assistant. What is said then is about that. */
export const openInAssistant = { now: false };
onForget(() => { openInAssistant.now = false; });
