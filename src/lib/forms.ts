// Reads numbers typed into forms. An empty box is a mistake to point out, never
// a silent zero: saving zero would wipe the item's stock.

import { readTypedCode } from "./barcode.ts";

export type FormError =
  | "nameMissing" | "stockMissing" | "stockWhole" | "stockTooBig"
  | "priceMissing" | "priceInvalid" | "amountInvalid" | "limitInvalid" | "phoneInvalid" | "barcodeInvalid";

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

export type ItemForm = { item_name: string; stock_level: number; unit_type: string; price_per_unit: number; barcode: string | null };

export function parseItemForm(form: FormData): Parsed<ItemForm> {
  const item_name = text(form, "item_name").slice(0, 160);
  if (!item_name) return { ok: false, error: "nameMissing" };

  const stock = text(form, "stock_level");
  if (!stock) return { ok: false, error: "stockMissing" };
  if (!/^\d+$/.test(stock)) return { ok: false, error: "stockWhole" };
  if (Number(stock) > 1_000_000) return { ok: false, error: "stockTooBig" };

  const price = money(text(form, "price_per_unit"), "priceMissing", "priceInvalid");
  if (!price.ok) return price;

  const barcode = text(form, "barcode");
  if (barcode && !readTypedCode(barcode)) return { ok: false, error: "barcodeInvalid" };

  return {
    ok: true,
    value: {
      item_name, stock_level: Number(stock), unit_type: text(form, "unit_type").slice(0, 20),
      price_per_unit: price.value, barcode: readTypedCode(barcode)?.code ?? null,
    },
  };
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
