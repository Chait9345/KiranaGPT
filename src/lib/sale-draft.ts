import type { SavedBill } from "@/lib/bills";
import type { Product } from "@/lib/catalog";
import { createDraftStore, useDraft } from "@/lib/draft-store";
import { toThousandths } from "@/lib/quantity";

// The sale being made right now.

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

const nothing: SaleDraft = { owner: "", requestId: "", lines: [], buyer: null, unsure: false, cleared: false };
const newDraft = (owner: string): SaleDraft => ({ ...nothing, owner, requestId: crypto.randomUUID() });
const store = createDraftStore("sale", nothing, newDraft, (saved) => Boolean(saved.requestId) && Array.isArray(saved.lines));

export const useSaleDraft = (owner: string) => useDraft(store, owner);

export function updateSaleDraft(owner: string, change: (draft: SaleDraft) => Partial<SaleDraft>) {
  const now = store.read(owner);
  store.write({ ...now, ...change(now) });
}

/** Once a sale is safely saved, the next one gets its own id. */
export function startNextSale(owner: string, keep: Partial<Pick<SaleDraft, "lines" | "buyer">> = {}) {
  store.write({ ...newDraft(owner), ...keep });
}

/**
 * A sale that seemed to fail turned out to be saved. What is on that bill leaves
 * the cart, so it cannot be billed again. Anything added since then stays.
 */
export function settleSale(owner: string, bill: SavedBill) {
  const { lines, buyer, cleared } = store.read(owner);
  const billed = new Map(bill.lines.map((l) => [l.itemId, toThousandths(l.quantity)]));
  const same = lines.length === billed.size && lines.every((l) => billed.get(l.id) === toThousandths(l.quantity));
  const left = cleared && !same ? lines : lines
    .map((l) => ({ ...l, quantity: (toThousandths(l.quantity) - (billed.get(l.id) ?? 0)) / 1000 }))
    .filter((l) => l.quantity > 0);
  startNextSale(owner, left.length ? { lines: left, buyer } : {});
}
