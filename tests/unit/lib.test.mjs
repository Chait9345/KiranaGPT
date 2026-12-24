import test from "node:test";
import assert from "node:assert/strict";
import { lineAmount, rupees, sumRupees } from "../../src/lib/money.ts";
import { formatIst, istDayStart } from "../../src/lib/time.ts";
import { whatsappLink, whatsappNumber } from "../../src/lib/phone.ts";
import { creditFacts, overdue, salesBetween, stockFacts, toBill, toCustomer, toStockItem } from "../../src/lib/shop-facts.ts";
import { barcodeSpellings, readScannedCode, readTypedCode } from "../../src/lib/barcode.ts";
import { parseCustomerEdit, parseItemForm, parseNewCustomer } from "../../src/lib/forms.ts";

const form = (fields) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };

test("rupees use Indian grouping and show paise only when needed", () => {
  assert.equal(rupees(125000.5), "₹1,25,000.50");
  assert.equal(rupees(12.5), "₹12.50");
  assert.equal(rupees(13400), "₹13,400");
  assert.equal(rupees("3012.50"), "₹3,012.50");
  assert.equal(rupees(-50), "-₹50");
  assert.equal(rupees(0.1 + 0.2), "₹0.30");
  assert.equal(rupees("not a number"), "₹0");
});

test("totals do not pick up floating-point dust", () => {
  assert.equal(sumRupees([0.1, 0.2, 12.5]), 12.8);
  assert.equal(lineAmount(12.35, 3), 37.05);
});

test("a shop day starts at midnight in India, not in UTC", () => {
  // 18:29 UTC is 23:59 on 24 December in India; one minute later it is the 25th.
  assert.equal(istDayStart(new Date("2026-12-24T18:29:59Z")).toISOString(), "2026-12-23T18:30:00.000Z");
  assert.equal(istDayStart(new Date("2026-12-24T18:30:00Z")).toISOString(), "2026-12-24T18:30:00.000Z");
  assert.equal(istDayStart(new Date("2026-12-24T18:30:00Z"), 1).toISOString(), "2026-12-23T18:30:00.000Z");
  assert.match(formatIst("2026-12-24T10:45:00Z"), /24 Dec, 4:15\s?pm/i);
});

test("WhatsApp numbers always carry a country code", () => {
  assert.equal(whatsappNumber("98765 43210"), "919876543210");
  assert.equal(whatsappNumber("09876543210"), "919876543210");
  assert.equal(whatsappNumber("+91-98765-43210"), "919876543210");
  assert.equal(whatsappNumber("919876543210"), "919876543210");
  assert.equal(whatsappNumber("+1 415 555 0100"), "14155550100");
  for (const bad of ["", null, "12345", "1234567890"]) assert.equal(whatsappNumber(bad), "", String(bad));
  assert.equal(whatsappLink("Hi & bye", "12345"), "https://wa.me/?text=Hi%20%26%20bye");
});

test("stock and udhaar facts match the audited shop", () => {
  const items = [[50, 100], [10, 50], [5, 50], [50, 24], [70, 90], [6, 25]]
    .map(([stock_level, price_per_unit], i) => toStockItem({ id: i, item_name: `Item ${i}`, stock_level, price_per_unit: String(price_per_unit) }));
  assert.equal(stockFacts(items).value, 13400);
  assert.equal(stockFacts(items).low.length, 0, "exactly 5 is not low");
  const more = [...items, toStockItem({ id: 9, item_name: "QA biscuit", stock_level: 3, price_per_unit: 12.5 })];
  assert.equal(stockFacts(more).value, 13437.5);
  assert.deepEqual(stockFacts(more).low.map((i) => i.item_name), ["QA biscuit"]);
  const people = [1500, 1000, 500, 0].map((total_debt, i) => toCustomer({ id: i, customer_name: `C${i}`, total_debt }));
  assert.equal(creditFacts(people).outstanding, 3000);
  assert.equal(creditFacts(people).debtors.length, 3);
});

test("sales split into cash and udhaar for the right day", () => {
  const now = new Date("2026-12-24T19:00:00Z"); // 00:30 on the 25th in India
  const bill = (created_at, total_amount, payment_status) => toBill({ id: created_at, created_at, total_amount, payment_status, items: null });
  const bills = [
    bill("2026-12-24T18:45:00Z", "50", "paid"), bill("2026-12-24T18:50:00Z", "90.5", "pending"),
    bill("2026-12-24T18:29:00Z", "10", "paid"), bill("2026-12-22T10:00:00Z", "999", "paid"),
  ];
  assert.deepEqual(salesBetween(bills, istDayStart(now)), { bills: 2, total: 140.5, cash: 50, udhaar: 90.5 });
  assert.deepEqual(salesBetween(bills, istDayStart(now, 1), istDayStart(now)), { bills: 1, total: 10, cash: 10, udhaar: 0 });
});

test("reminders are suggested only for large, quiet balances", () => {
  const now = new Date("2026-12-24T12:00:00Z");
  const person = (id, total_debt, last_transaction_at) => toCustomer({ id, customer_name: id, total_debt, last_transaction_at });
  const list = overdue([person("quiet", 1500, "2026-12-01T00:00:00Z"), person("recent", 5000, "2026-12-24T00:00:00Z"), person("small", 900, "2026-01-01T00:00:00Z")], now);
  assert.deepEqual(list.map((c) => c.id), ["quiet"]);
});

test("item form refuses blanks, negatives and fractions instead of saving zero", () => {
  const good = { item_name: " Soap ", stock_level: "6", price_per_unit: "25.50", unit_type: "pcs", barcode: "0012345678905" };
  assert.deepEqual(parseItemForm(form(good)), { ok: true, value: { item_name: "Soap", stock_level: 6, price_per_unit: 25.5, unit_type: "pcs", barcode: "0012345678905" } });
  assert.equal(parseItemForm(form({ ...good, stock_level: "0", price_per_unit: "0" })).ok, true);
  for (const [field, value, error] of [
    ["item_name", "  ", "nameMissing"], ["stock_level", "", "stockMissing"], ["stock_level", "-3", "stockWhole"], ["stock_level", "1.5", "stockWhole"],
    ["stock_level", "1e9", "stockWhole"], ["stock_level", "9999999", "stockTooBig"], ["price_per_unit", "", "priceMissing"],
    ["price_per_unit", "-1", "priceInvalid"], ["price_per_unit", "1.234", "priceInvalid"], ["price_per_unit", "Infinity", "priceInvalid"],
  ]) assert.deepEqual(parseItemForm(form({ ...good, [field]: value })), { ok: false, error }, `${field}=${value}`);
});

test("customer forms check phone, debt and limit", () => {
  assert.deepEqual(parseNewCustomer(form({ name: "Asha", phone: "", initial_debt: "" })), { ok: true, value: { customer_name: "Asha", phone_number: "", total_debt: 0 } });
  assert.deepEqual(parseNewCustomer(form({ name: "Asha", phone: "", initial_debt: "-50" })), { ok: false, error: "amountInvalid" });
  assert.deepEqual(parseNewCustomer(form({ name: "Asha", phone: "call me", initial_debt: "0" })), { ok: false, error: "phoneInvalid" });
  assert.deepEqual(parseCustomerEdit(form({ name: "Asha", phone: "+91 98765 43210", credit_limit: "2000" })), { ok: true, value: { customer_name: "Asha", phone_number: "+91 98765 43210", credit_limit: 2000 } });
  assert.deepEqual(parseCustomerEdit(form({ name: "Asha", credit_limit: "" })), { ok: false, error: "limitInvalid" });
});

test("only complete retail barcodes are accepted from the camera", () => {
  for (const good of ["8901030865275", "2000000000015", "0012345678905", "012345678905", "96385074"]) assert.equal(readScannedCode(good), good);
  for (const bad of ["8901030865276", "https://example.com", "12345", "", null, "890103086527", "00123"]) assert.equal(readScannedCode(bad), null, String(bad));
});

test("typed codes keep leading zeros, allow shop codes and flag a slip", () => {
  assert.deepEqual(readTypedCode(" 8901 0308 65275 "), { code: "8901030865275", looksWrong: false });
  assert.deepEqual(readTypedCode("00123"), { code: "00123", looksWrong: false });
  assert.deepEqual(readTypedCode("SHOP-7"), { code: "SHOP-7", looksWrong: false });
  assert.deepEqual(readTypedCode("8901030865276"), { code: "8901030865276", looksWrong: true });
  assert.equal(readTypedCode("1"), null);
  assert.deepEqual(barcodeSpellings("8901030865275"), ["8901030865275"]);
});
