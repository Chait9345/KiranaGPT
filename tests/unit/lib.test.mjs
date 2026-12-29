import test from "node:test";
import assert from "node:assert/strict";
import { lineAmount, rupees, sumRupees } from "../../src/lib/money.ts";
import { formatIst, istDayStart } from "../../src/lib/time.ts";
import { maskedPhone, whatsappLink, whatsappNumber } from "../../src/lib/phone.ts";
import { quantityText, readQuantity } from "../../src/lib/quantity.ts";
import { toSavedBill } from "../../src/lib/bills.ts";
import { questionLanguage } from "../../src/lib/question-language.ts";
import { bestSellers, collectedSince, creditFacts, overdue, salesBetween, standingPayments, stockFacts, toBill, toCustomer, toPayment, toStockItem } from "../../src/lib/shop-facts.ts";
import { barcodeSpellings, readScannedCode, readTypedCode } from "../../src/lib/barcode.ts";
import { parseCustomerEdit, parseItemForm, parseNewCustomer, parseShop } from "../../src/lib/forms.ts";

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

test("sales split into cash, UPI and udhaar for the right day, without cancelled bills", () => {
  const now = new Date("2026-12-24T19:00:00Z"); // 00:30 on the 25th in India
  const bill = (created_at, total_amount, payment_status, more = {}) => toBill({ id: created_at, created_at, total_amount, payment_status, items: null, ...more });
  const bills = [
    bill("2026-12-24T18:45:00Z", "50", "paid"), bill("2026-12-24T18:50:00Z", "90.5", "pending"),
    bill("2026-12-24T18:46:00Z", "20.25", "paid", { payment_method: "upi" }),
    bill("2026-12-24T18:47:00Z", "700", "paid", { bill_cancellations: { bill_id: "x" } }),
    bill("2026-12-24T18:29:00Z", "10", "paid", { payment_method: "cash", bill_cancellations: null }), bill("2026-12-22T10:00:00Z", "999", "paid"),
  ];
  assert.deepEqual(salesBetween(bills, istDayStart(now)), { bills: 3, total: 160.75, cash: 50, upi: 20.25, udhaar: 90.5 });
  assert.deepEqual(salesBetween(bills, istDayStart(now, 1), istDayStart(now)), { bills: 1, total: 10, cash: 10, upi: 0, udhaar: 0 });
});

test("a payment that was taken back no longer counts and is no longer listed", () => {
  const payment = (id, amount, more = {}) => toPayment({ id, customer_name: "Asha", created_at: "2026-12-24T18:45:00Z", amount, method: "upi", ...more });
  const payments = [payment("c", "5", { undoes: "a" }), payment("b", "20.5", { method: "cash" }), payment("a", "5")];
  assert.deepEqual(collectedSince(payments, new Date("2026-12-24T00:00:00Z")), { total: 20.5, cash: 20.5, upi: 0 });
  assert.deepEqual(standingPayments(payments).map((p) => [p.id, p.customer]), [["b", "Asha"]]);
});

test("amounts of goods read the way a shopkeeper says them", () => {
  assert.equal(quantityText(0.25, "kg"), "250 g");
  assert.equal(quantityText(1.5, "Kg"), "1.5 Kg");
  assert.equal(quantityText(0.75, "litre"), "750 ml");
  assert.equal(quantityText(9.75, "kg"), "9.75 kg");
  assert.equal(quantityText(3, "pcs"), "3 pcs");
  assert.equal(quantityText(0, "kg"), "0 kg");
  assert.equal(quantityText(0.1 + 0.2, "kg"), "300 g");
  assert.equal(quantityText(1200, ""), "1,200");
});

test("typed amounts: grams for loose goods, whole numbers for packs", () => {
  assert.equal(readQuantity("0.25", "kg"), 0.25);
  assert.equal(readQuantity(" 12 ", "pcs"), 12);
  for (const [raw, unit] of [["0.0005", "kg"], ["1.5", "pcs"], ["0", "kg"], ["-1", "kg"], ["", "kg"], ["1e3", "pcs"], ["2 kg", "kg"]]) {
    assert.equal(readQuantity(raw, unit), null, `${raw} ${unit}`);
  }
});

test("line amounts work in paise and grams, so the last paisa is right", () => {
  assert.equal(lineAmount(33.35, 0.3), 10.01); // 10.005 rounds up; floating point says 10.00
  assert.equal(lineAmount(50, 0.25), 12.5);
  assert.equal(sumRupees([lineAmount(25, 2), lineAmount(50, 0.25)]), 62.5);
});

test("a saved bill is read back as it was saved", () => {
  const row = {
    id: "b1", bill_no: "12", created_at: "2026-12-24T10:45:00Z", payment_status: "pending", payment_method: null, total_amount: "12.50",
    items: [{ inventory_id: "i1", item_name: "Sugar", unit_type: "kg", quantity: 0.25, price_per_unit: 50, amount: 12.5 }],
    customer_id: "c1", customer_name: "Asha", balance_after: "37.50", bill_cancellations: null,
  };
  const bill = toSavedBill(row, "9876543210");
  assert.deepEqual([bill.no, bill.payment, bill.total, bill.cancelled], [12, "udhaar", 12.5, false]);
  assert.deepEqual(bill.customer, { id: "c1", name: "Asha", phone: "9876543210", balance: 37.5 });
  assert.equal(toSavedBill({ ...row, bill_cancellations: { bill_id: "b1" } }).cancelled, true);
  assert.equal(toSavedBill({ ...row, bill_cancellations: [] }).cancelled, false);
  const paid = toSavedBill({ ...row, payment_status: "paid", payment_method: "upi" });
  assert.deepEqual([paid.payment, paid.customer], ["upi", { id: "c1", name: "Asha", phone: "", balance: null }]);
  assert.equal(toSavedBill({ ...row, payment_status: "paid", customer_id: null }).customer, null);
});

test("phone numbers in lists show only the last four digits", () => {
  assert.equal(maskedPhone("+91 98765 43210"), "•••• 3210");
  assert.equal(maskedPhone(null), "");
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

test("loose goods may have grams in stock, and part of a barcode is refused", () => {
  const sugar = { item_name: "Sugar", stock_level: "12.5", price_per_unit: "50", unit_type: "Kg", barcode: "" };
  assert.equal(parseItemForm(form(sugar)).value.stock_level, 12.5);
  assert.equal(parseItemForm(form({ ...sugar, stock_level: "0" })).value.stock_level, 0);
  assert.equal(parseItemForm(form({ ...sugar, stock_level: "0.0001" })).error, "stockLoose");
  assert.equal(parseItemForm(form({ ...sugar, barcode: "12" })).error, "barcodeInvalid");
});

test("shop details: a name is needed, the UPI ID must look like one", () => {
  const shop = { name: " Om Stores ", address: "", phone: "98765 43210", upi_id: "om.stores@okaxis" };
  assert.deepEqual(parseShop(form(shop)), { ok: true, value: { name: "Om Stores", address: null, phone: "98765 43210", upi_id: "om.stores@okaxis" } });
  assert.equal(parseShop(form({ ...shop, name: "" })).error, "nameMissing");
  for (const upi_id of ["9876543210", "om@", "a b@upi", "javascript:x@y z"]) assert.equal(parseShop(form({ ...shop, upi_id })).error, "upiInvalid", upi_id);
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

test("the app knows whether a question is English, Hindi or Hinglish", () => {
  for (const question of ["aaj kitni bikri hui?", "aaj ki bikri batao: cash, UPI aur udhaar alag alag", "Sabse zyada udhaar kiska hai", "kya khatam hua", "udhaar batao", "bikri?"]) {
    assert.equal(questionLanguage(question), "hinglish", question);
  }
  for (const question of ["आज कितनी बिक्री हुई?", "Parle-G कितना बचा है"]) assert.equal(questionLanguage(question), "hindi", question);
  for (const question of ["How much did I sell today?", "Who owes me the most udhaar?", "Which bills were cancelled today?", "What is low in stock?", "Show me sales by day", "Is Kam a customer?", ""]) {
    assert.equal(questionLanguage(question), "english", question);
  }
});

test("best sellers add up the same item over many bills, without cancelled ones", () => {
  const bill = (created_at, items, cancelled = false) => ({ id: created_at, no: 1, created_at, payment: "cash", total_amount: 0, customer_id: null, cancelled, items });
  const line = (item_name, quantity, amount, unit = "pcs") => ({ item_name, unit, quantity, amount });
  const bills = [
    bill("2026-12-24T05:00:00Z", [line("Rice", 0.25, 22.5, "kg"), line("Soap", 2, 50)]), bill("2026-12-23T05:00:00Z", [line("Rice", 1.1, 99, "kg")]),
    bill("2026-12-23T06:00:00Z", [line("Soap", 99, 2475)], true), bill("2026-11-01T05:00:00Z", [line("Soap", 50, 1250)]),
  ];
  assert.deepEqual(bestSellers(bills, new Date("2026-12-20T00:00:00Z")), [line("Rice", 1.35, 121.5, "kg"), line("Soap", 2, 50)]);
  assert.deepEqual(bestSellers(bills, new Date("2026-12-20T00:00:00Z"), 1).map((l) => l.item_name), ["Rice"]);
});

test("no code that iPhones before iOS 16.4 cannot read: one such line stops the whole page", async () => {
  const { readdir, readFile } = await import("node:fs/promises");
  const root = new URL("../../src/", import.meta.url);
  for (const file of (await readdir(root, { recursive: true })).filter((f) => /\.tsx?$/.test(f))) assert.ok(!/\(\?<[=!]/.test(await readFile(new URL(file, root), "utf8")), file);
});

test("one is one: singular words in English and Hindi, and no text is left with a gap", async () => {
  const { translate } = await import("../../src/lib/i18n/dictionary.ts"), { sayIn, agentWords } = await import("../../src/lib/agent-words.ts"), { fill } = await import("../../src/lib/i18n/fill.ts");
  assert.equal(translate("en", "setup.missingCost", { n: 1 }), "1 item has no buying price, so its profit is not known.");
  assert.equal(translate("en", "setup.missingCost", { n: 2 }), "2 items have no buying price, so their profit is not known.");
  assert.equal(translate("en", "outlook.runsOut", { name: "Milk", n: 1 }), "Milk: lasts about 1 day");
  assert.equal(translate("hi", "money.inStockUnknown", { n: 1 }), "1 सामान इसमें नहीं है, क्योंकि उसकी लागत पता नहीं।");
  assert.equal(translate("hi", "money.inStockUnknown", { n: 3 }), "3 सामान इसमें नहीं हैं, क्योंकि उनकी लागत पता नहीं।");
  assert.equal(sayIn("english")("moneyUnknown", { n: 1 }), "1 item is not counted, because its cost is not known.");
  assert.equal(sayIn("hinglish")("moneyUnknown", { n: 2 }), "2 saamaan ismein nahi gine gaye, kyunki unki laagat pata nahi.");
  for (const [value, word] of [[1, "day"], ["1", "day"], ["1 kg", "day"], [0, "days"], [11, "days"], [1.5, "days"], ["1.5 kg", "days"], ["1,000", "days"], [undefined, "days"]]) assert.equal(fill("{n|day|days}", { n: value }), word, String(value));
  assert.equal(fill("{a} and {b}", { a: "x" }), "x and {b}");
  const { readFileSync } = await import("node:fs");
  const all = [readFileSync(new URL("../../src/lib/i18n/dictionary.ts", import.meta.url), "utf8"), JSON.stringify(agentWords)].join();
  for (const [gap] of all.matchAll(/\{\w+\|[^}]*\}/g)) assert.match(gap, /^\{\w+\|[^|]+\|[^|]+\}$/);
});
