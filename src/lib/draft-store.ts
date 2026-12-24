import { useSyncExternalStore } from "react";

// Work that is not saved yet: a cart, or a delivery being checked. It lives
// outside the page, so switching screens, changing language or refreshing never
// loses it. It stays in this browser tab, and only for the shop that is signed in.

const PREFIX = "kirana.";
const stores: Array<{ forget: () => void }> = [];

/** For anything else that is kept in memory and belongs to one shop. */
export const onForget = (forget: () => void) => { stores.push({ forget }); };

export type DraftStore<T> = {
  nothing: T;
  read: (owner: string) => T;
  write: (next: T) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createDraftStore<T extends { owner: string }>(
  name: string, nothing: T, start: (owner: string) => T, sound: (saved: T) => boolean,
): DraftStore<T> {
  const key = PREFIX + name;
  let current = nothing;
  const listeners = new Set<() => void>();

  stores.push({ forget: () => { current = nothing; } });
  return {
    nothing,
    read(owner) {
      if (current.owner === owner) return current;
      let saved: T | null = null;
      try {
        saved = JSON.parse(sessionStorage.getItem(key) ?? "null");
      } catch {
        // Blocked or damaged storage: start fresh.
      }
      current = saved?.owner === owner && sound(saved) ? saved : start(owner);
      return current;
    },
    write(next) {
      current = next;
      try {
        sessionStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Everything still works. It just would not survive a refresh.
      }
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

export const useDraft = <T,>(store: DraftStore<T>, owner: string): T =>
  useSyncExternalStore(store.subscribe, () => store.read(owner), () => store.nothing);

/** Called on sign-out, so nothing is left for the next person on this phone. */
export function forgetDrafts() {
  stores.forEach((store) => store.forget());
  try {
    Object.keys(sessionStorage).filter((key) => key.startsWith(PREFIX)).forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // Nothing was stored.
  }
}
