// A saved bill, read back exactly as it was saved. Receipts, history and the
// "Sale saved" panel all use this, so they can never show different numbers.

export type PaymentMethod = "cash" | "upi" | "udhaar";

export type SavedLine = { itemId: string; name: string; unit: string; quantity: number; price: number; amount: number };

export type SavedBill = {
  id: string;
  /** Null only if the database has not been updated for bill numbers yet. */
  no: number | null;
  savedAt: string;
  payment: PaymentMethod;
  total: number;
  lines: SavedLine[];
  /** Who bought, when that was noted. `balance` is only on udhaar bills: what they owed right after this one. */
  customer: { id: string | null; name: string; phone: string; balance: number | null } | null;
  cancelled: boolean;
};

export const billFields =
  "id,bill_no,created_at,payment_status,payment_method,total_amount,items,customer_id,customer_name,balance_after,bill_cancellations(bill_id)";

const number = (value: unknown) => (Number.isFinite(Number(value ?? 0)) ? Number(value ?? 0) : 0);

export function toSavedBill(row: Record<string, unknown>, phone = ""): SavedBill {
  const lines = Array.isArray(row.items) ? (row.items as Array<Record<string, unknown>>) : [];
  const udhaar = row.payment_status === "pending";
  const cancelled = row.bill_cancellations;
  return {
    id: String(row.id),
    no: row.bill_no == null ? null : number(row.bill_no),
    savedAt: String(row.created_at ?? ""),
    payment: udhaar ? "udhaar" : row.payment_method === "upi" ? "upi" : "cash",
    total: number(row.total_amount),
    lines: lines.map((l) => ({
      itemId: String(l?.inventory_id ?? ""), name: String(l?.item_name ?? ""), unit: String(l?.unit_type ?? ""),
      quantity: number(l?.quantity), price: number(l?.price_per_unit), amount: number(l?.amount),
    })),
    customer: udhaar || row.customer_id ? {
      id: row.customer_id ? String(row.customer_id) : null, name: String(row.customer_name ?? ""), phone,
      balance: !udhaar || row.balance_after == null ? null : number(row.balance_after),
    } : null,
    cancelled: Array.isArray(cancelled) ? cancelled.length > 0 : Boolean(cancelled),
  };
}
