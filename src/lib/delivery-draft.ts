import { createDraftStore, useDraft } from "@/lib/draft-store";
import type { ReadBill } from "@/lib/bill-reading";
import type { DraftLine } from "@/lib/delivery-form";

/** The delivery being checked right now. Nothing here is in stock yet. */
export type DeliveryDraft = {
  owner: string;
  /** Sent with the delivery. The same id can only ever be added to stock once. */
  requestId: string;
  started: boolean;
  fromPhoto: boolean;
  supplier: string;
  billNo: string;
  billDate: string;
  total: string;
  /** Add tax or discount from the bottom of the bill to what each item cost. */
  share: boolean;
  lines: DraftLine[];
  /** Goods the supplier took back on this bill. Only shown, never added. */
  returned: ReadBill["returned"];
  /** This bill was received before. */
  earlier: { id: string; savedAt: string } | null;
  /** The owner says it is a different bill. */
  again: boolean;
};

const nothing: DeliveryDraft = {
  owner: "", requestId: "", started: false, fromPhoto: false, supplier: "", billNo: "", billDate: "", total: "", share: false, lines: [], returned: [], earlier: null, again: false,
};
const newDraft = (owner: string): DeliveryDraft => ({ ...nothing, owner, requestId: crypto.randomUUID() });
const store = createDraftStore("delivery", nothing, newDraft, (saved) => Boolean(saved.requestId) && Array.isArray(saved.lines) && Array.isArray(saved.returned));

export const useDeliveryDraft = (owner: string) => useDraft(store, owner);
export const readDeliveryDraft = (owner: string) => store.read(owner);

export function updateDeliveryDraft(owner: string, change: (draft: DeliveryDraft) => Partial<DeliveryDraft>) {
  const now = store.read(owner);
  store.write({ ...now, ...change(now) });
}

export const startNextDelivery = (owner: string) => store.write(newDraft(owner));
