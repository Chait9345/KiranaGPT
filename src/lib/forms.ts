// Reads numbers typed into forms. An empty box is a mistake to point out, never
// a silent zero: saving zero would wipe the item's stock.

import { readTypedCode } from "./barcode.ts";
import { readQuantity, smallUnit } from "./quantity.ts";
import { cleanUnit } from "./units.ts";

export type FormError =
  | "nameMissing" | "stockMissing" | "stockWhole" | "stockLoose" | "stockTooBig" | "upiInvalid"
  | "priceMissing" | "priceInvalid" | "costInvalid" | "amountInvalid" | "limitInvalid" | "phoneInvalid" | "barcodeInvalid";

export type Parsed<T> = { ok: true; value: T } | { ok: false; error: FormError };

const text = (form: FormData, key: string) => String(form.get(key) ?? "").trim();
const plain = /^\d+(\.\d+)?$/; // no signs, no "1e9", no stray letters

function money(raw: string, missing: FormError, invalid: FormError): Parsed<number> {
  if (!raw) return { ok: false, error: missing };
  if (!plain.test(raw)) return { ok: false, error: invalid };
  const value = Number(raw);
  if (value > 10_000_000 || Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) return { ok: false, error: invalid };
  return { ok: true, value: Math.round(value * 100) / 100 };
}

/** Zero is fine here: it means none left. Loose goods may have grams, like 12.5 kg. */
function parseStock(raw: string, unit: string): Parsed<number> {
  if (!raw) return { ok: false, error: "stockMissing" };
  if (plain.test(raw) && Number(raw) > 1_000_000) return { ok: false, error: "stockTooBig" };
  const amount = plain.test(raw) && Number(raw) === 0 ? 0 : readQuantity(raw, unit);
  return amount === null ? { ok: false, error: smallUnit(unit) ? "stockLoose" : "stockWhole" } : { ok: true, value: amount };
}

export type ItemForm = { item_name: string; stock_level: number; unit_type: string; price_per_unit: number; barcode: string | null };

export function parseItemForm(form: FormData): Parsed<ItemForm> {
  const item_name = text(form, "item_name").slice(0, 160);
  if (!item_name) return { ok: false, error: "nameMissing" };

  const unit_type = cleanUnit(text(form, "unit_type")).slice(0, 20);
  const stock = parseStock(text(form, "stock_level"), unit_type);
  if (!stock.ok) return stock;

  const price = money(text(form, "price_per_unit"), "priceMissing", "priceInvalid");
  if (!price.ok) return price;

  const barcode = text(form, "barcode");
  if (barcode && !readTypedCode(barcode)) return { ok: false, error: "barcodeInvalid" };

  return {
    ok: true,
    value: {
      item_name, stock_level: stock.value, unit_type,
      price_per_unit: price.value, barcode: readTypedCode(barcode)?.code ?? null,
    },
  };
}

/** What the owner pays, and when to warn. Undefined when the form has no such box, null when it was left empty. */
export function parseItemExtras(form: FormData): Parsed<{ buy_price?: number | null; reorder_level?: number | null }> {
  const value: { buy_price?: number | null; reorder_level?: number | null } = {};
  if (form.has("cost")) {
    const raw = text(form, "cost");
    const cost = raw ? money(raw, "costInvalid", "costInvalid") : null;
    if (cost && (!cost.ok || cost.value <= 0 || cost.value > 1_000_000)) return { ok: false, error: "costInvalid" };
    value.buy_price = cost?.ok ? cost.value : null;
  }
  if (form.has("low_at")) {
    const raw = text(form, "low_at");
    const level = raw ? readQuantity(raw, "kg") : null;
    if (raw && Number(raw) !== 0 && level === null) return { ok: false, error: "stockLoose" };
    value.reorder_level = level;
  }
  return { ok: true, value };
}

function parsePerson(form: FormData): Parsed<{ customer_name: string; phone_number: string }> {
  const customer_name = text(form, "name").slice(0, 120);
  if (!customer_name) return { ok: false, error: "nameMissing" };
  const phone_number = text(form, "phone");
  const digits = phone_number.replace(/\D/g, "");
  if (phone_number && (digits.length < 8 || digits.length > 15 || /[^\d\s+()-]/.test(phone_number))) {
    return { ok: false, error: "phoneInvalid" };
  }
  return { ok: true, value: { customer_name, phone_number } };
}

export function parseNewCustomer(form: FormData): Parsed<{ customer_name: string; phone_number: string; total_debt: number }> {
  const person = parsePerson(form);
  if (!person.ok) return person;
  const debt = money(text(form, "initial_debt") || "0", "amountInvalid", "amountInvalid");
  return debt.ok ? { ok: true, value: { ...person.value, total_debt: debt.value } } : debt;
}

export function parseCustomerEdit(form: FormData): Parsed<{ customer_name: string; phone_number: string; credit_limit: number }> {
  const person = parsePerson(form);
  if (!person.ok) return person;
  const limit = money(text(form, "credit_limit"), "limitInvalid", "limitInvalid");
  return limit.ok ? { ok: true, value: { ...person.value, credit_limit: limit.value } } : limit;
}

export type ShopForm = { name: string; address: string | null; phone: string | null; upi_id: string | null };

export function parseShop(form: FormData): Parsed<ShopForm> {
  const person = parsePerson(form);
  if (!person.ok) return person;
  const upi = text(form, "upi_id");
  if (upi && !/^[\w.-]{2,}@[A-Za-z][A-Za-z0-9]+$/.test(upi)) return { ok: false, error: "upiInvalid" };
  return {
    ok: true,
    value: { name: person.value.customer_name.slice(0, 80), phone: person.value.phone_number.slice(0, 20) || null, address: text(form, "address").slice(0, 200) || null, upi_id: upi.slice(0, 100) || null },
  };
}
