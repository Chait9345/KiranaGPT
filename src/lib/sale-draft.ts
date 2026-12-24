import { useSyncExternalStore } from "react";

import type { SavedBill } from "@/lib/bills";
import type { Product } from "@/lib/catalog";
import { toThousandths } from "@/lib/quantity";

// The sale being made right now. It lives outside the page, so switching
// screens, changing language or refreshing never empties the cart. It stays in
// this browser tab only, and only for the shop that is signed in.

export type CartLine = Product & {
  quantity: number;
  /** Set when the shop's stock changed after this line was added. */
  changed?: "price" | "stock" | "gone";
};

export type Buyer = { id: string; name: string; phone: string; debt: number; limit: number };

export type SaleDraft = {
  owner: string;
  /** Sent with the sale. The same id can only ever make one bill. */
  requestId: string;
  lines: CartLine[];
  buyer: Buyer | null;
  /** The sale was sent but no answer came back, so it may already be saved. */
  unsure: boolean;
  /** The cart was emptied since then, so what is in it now is a different sale. */
  cleared: boolean;
};

const KEY = "kirana.sale";
const nothing: SaleDraft = { owner: "", requestId: "", lines: [], buyer: null, unsure: false, cleared: false };
let current = nothing;
const listeners = new Set<() => void>();

const newDraft = (owner: string): SaleDraft => ({ ...nothing, owner, requestId: crypto.randomUUID() });

function read(owner: string): SaleDraft {
  if (current.owner === owner) return current;
  let saved: SaleDraft | null = null;
  try {
    saved = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
  } catch {
    // Blocked or damaged storage: start with an empty cart.
  }
  current = saved?.owner === owner && saved.requestId && Array.isArray(saved.lines) ? saved : newDraft(owner);
  return current;
}

function write(next: SaleDraft) {
  current = next;
  try {
    sessionStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // The sale still works. It just would not survive a refresh.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export const useSaleDraft = (owner: string) => useSyncExternalStore(subscribe, () => read(owner), () => nothing);

export function updateSaleDraft(owner: string, change: (draft: SaleDraft) => Partial<SaleDraft>) {
  const now = read(owner);
  write({ ...now, ...change(now) });
}

/** Once a sale is safely saved, the next one gets its own id. */
export function startNextSale(owner: string, keep: Partial<Pick<SaleDraft, "lines" | "buyer">> = {}) {
  write({ ...newDraft(owner), ...keep });
}

/**
 * A sale that seemed to fail turned out to be saved. What is on that bill leaves
 * the cart, so it cannot be billed again. Anything added since then stays.
 */
export function settleSale(owner: string, bill: SavedBill) {
  const { lines, buyer, cleared } = read(owner);
  const billed = new Map(bill.lines.map((l) => [l.itemId, toThousandths(l.quantity)]));
  const same = lines.length === billed.size && lines.every((l) => billed.get(l.id) === toThousandths(l.quantity));
  const left = cleared && !same ? lines : lines
    .map((l) => ({ ...l, quantity: (toThousandths(l.quantity) - (billed.get(l.id) ?? 0)) / 1000 }))
    .filter((l) => l.quantity > 0);
  startNextSale(owner, left.length ? { lines: left, buyer } : {});
}

/** Called on sign-out, so nothing is left for the next person on this phone. */
export function forgetSaleDraft() {
  current = nothing;
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing was stored.
  }
}
