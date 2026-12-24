import test from "node:test";
import assert from "node:assert/strict";
import { billSchema, inOurUnit, readBillDate, readFields, toReadBill, usualCase } from "../../src/lib/bill-reading.ts";
import { emptyLine, freshFrom, lineFromReading, lineNumbers, lineReady, sharesByDefault, tidyName, totals, withProduct } from "../../src/lib/delivery-form.ts";
import { createLimiter } from "../../src/lib/limiter.ts";
import { closest, printedSize, sizesAgree, textKey } from "../../src/lib/match.ts";
import { checkCount, shareTotal } from "../../src/lib/reconcile.ts";
import { toDelivery } from "../../src/lib/deliveries.ts";
import { firstOnes, onlyKnownNumbers, toDoList } from "../../src/lib/todo.ts";

const today = new Date("2026-12-24T12:00:00+05:30");
const product = (name, unit = "pcs", price = 10) => ({ id: name, name, unit, price, stock: 0, barcode: "" });
const reading = (fields) => toReadBill({ lines: [{ text: "BISCUIT 100G", ...fields }] }, today).lines[0];

test("the count is compared with paid and free packs, and the cost uses good packs only", () => {
  const count = { paid: 10, free: 2, counted: 10, damaged: 0, cost: 90 };
  assert.deepEqual(checkCount(count), { expected: 12, short: 2, extra: 0, good: 10, open: 2, unitCost: 9, billCost: 7.5 });
  assert.deepEqual(checkCount({ ...count, counted: 12, damaged: 1 }), { expected: 12, short: 0, extra: 0, good: 11, open: 1, unitCost: 8.18, billCost: 7.5 });
  assert.deepEqual(checkCount({ ...count, counted: 13 }), { expected: 12, short: 0, extra: 1, good: 13, open: 0, unitCost: 6.92, billCost: 7.5 });
  // Replaced packs bring the cost back down. Money back lowers it too. Nothing is counted twice.
  assert.deepEqual(checkCount(count, { replaced: 2, credited: 0, creditAmount: 0, closed: 0 }), { expected: 12, short: 2, extra: 0, good: 12, open: 0, unitCost: 7.5, billCost: 7.5 });
  assert.deepEqual(checkCount(count, { replaced: 0, credited: 2, creditAmount: 15, closed: 0 }), { expected: 12, short: 2, extra: 0, good: 10, open: 0, unitCost: 7.5, billCost: 7.5 });
  assert.equal(checkCount({ ...count, cost: null }).unitCost, null);
  assert.equal(checkCount({ ...count, counted: 0 }).unitCost, null); // nothing came, so there is no cost per pack
  assert.deepEqual(checkCount({ paid: 25, free: 0.3, counted: 25.1, damaged: 0.1, cost: 2530 }), { expected: 25.3, short: 0.2, extra: 0, good: 25, open: 0.3, unitCost: 101.2, billCost: 100 });
});

test("tax or discount is shared to the last paisa, and only when every amount is known", () => {
  assert.deepEqual(shareTotal([90, 270, 708, 390], 1531), [94.51, 283.51, 743.45, 409.53]);
  for (const total of [1000, 999.99, 0.01, 1458.37]) {
    const shared = shareTotal([33.33, 33.33, 33.34, 0, 912.77], total);
    assert.equal(Math.round(shared.reduce((sum, n) => sum + n * 100, 0)), Math.round(total * 100));
    assert.ok(shared.every((n) => n >= 0));
  }
  assert.deepEqual(shareTotal([null, 100], 105), [null, 100]);
  assert.deepEqual(totals([90, 270], 378, true), { sum: 360, other: 18, suspicious: false, costs: [94.5, 283.5] });
  assert.deepEqual(totals([90, 270], 378, false).costs, [90, 270]);
  assert.equal(totals([90, 270], 3780, true).suspicious, true);
  assert.deepEqual(totals([90, null], 378, true), { sum: null, other: 0, suspicious: false, costs: [90, null] });
  assert.equal(totals([90], null, true).other, 0);
});

test("names are compared without capitals and signs, in any script", () => {
  assert.equal(textKey("  PARLE-G  70G (₹5) "), "parle g 70g 5");
  assert.equal(textKey("नमक (आयोडीन) 1 किलो"), "नमक आयोडीन 1 किलो");
  assert.equal(textKey("OIL 1.5 LTR."), "oil 1.5 ltr");
  assert.equal(textKey("--"), "");
});

test("printed sizes are understood, and different sizes never match", () => {
  const sizes = { "BISCUIT 100G": ["g", 100], "SALT 1KG": ["g", 1000], "Oil 1.5 Ltr": ["ml", 1500], "MILK 500ML": ["ml", 500], "SOAP 3X125G": ["g", 125], "चीनी 5 किलो": ["g", 5000], "MAGGI 12 PCS": null, "LAYS 52 GREEN": null, "5 GLASSES": null };
  for (const [text, size] of Object.entries(sizes)) assert.deepEqual(printedSize(text), size && { of: size[0], n: size[1] }, text);
  assert.ok(sizesAgree("SALT 1KG", "Salt 1000 g") && sizesAgree("SOAP 125G", "Soap"));
  assert.ok(!sizesAgree("BISCUIT 100G", "Biscuit 50 g") && !sizesAgree("OIL 1L", "Oil 1 kg"));
});

test("close names are suggested, with their size, and strangers are not", () => {
  const shop = ["Parle-G Biscuit 70g", "Parle-G Biscuit 140g", "Neem Soap 125g", "Tata Salt 1 kg", "Sugar", "Assam Tea 250g", "Clinic Plus Shampoo 6 ml", "Sugar"].map((name) => product(name));
  const first = (line) => closest(line, shop).map((p) => p.name);
  assert.deepEqual(first("PRL G BSCT 70G"), ["Parle-G Biscuit 70g"]);
  assert.deepEqual(first("TATA SLT 1KG"), ["Tata Salt 1 kg"]);
  assert.deepEqual(first("SHAMPOO CLINIC PLS 6ML"), ["Clinic Plus Shampoo 6 ml"]);
  assert.deepEqual(first("SUGAR 50KG BAG"), ["Sugar", "Sugar"]); // both are offered, none is chosen
  assert.deepEqual(first("ATTA 5KG"), []);
  assert.deepEqual(first("NEEM SOAP 75G"), []);
  assert.deepEqual(first(""), []);
});

test("the AI's answer is checked before anyone sees it", () => {
  const bill = toReadBill({
    supplier: "  SHARMA   AGENCIES ", bill_no: "INV/77", bill_date: "24/12/26", total: "1,458.00",
    lines: [
      { text: "BISCUIT", packs: "10", free_packs: 2, amount: "₹90.00", rate: 9, unclear: ["mrp", "delete_everything"] },
      { text: "", packs: null }, null, "text", { text: "SOAP", packs: -4, amount: 1e12, unclear: "packs" },
    ],
  }, today);
  assert.deepEqual([bill.supplier, bill.billNo, bill.billDate, bill.total], ["SHARMA AGENCIES", "INV/77", "2026-12-24", 1458]);
  assert.equal(bill.lines.length, 2);
  assert.deepEqual([bill.lines[0].packs, bill.lines[0].free_packs, bill.lines[0].amount, bill.lines[0].unclear], [10, 2, 90, ["mrp"]]);
  assert.deepEqual([bill.lines[1].packs, bill.lines[1].amount, bill.lines[1].unclear], [null, null, []]);
  for (const nonsense of [null, undefined, "no", [], { lines: "x" }, { lines: [[]] }]) assert.deepEqual(toReadBill(nonsense, today).lines, []);
  // Strict mode needs every field listed as required, with nothing else allowed.
  const line = billSchema.properties.lines.items;
  assert.deepEqual(line.required, Object.keys(line.properties));
  assert.ok(readFields.every((field) => field in line.properties) && line.additionalProperties === false);
});

test("bill dates are read day first, and unlikely ones are left empty", () => {
  for (const [raw, day] of Object.entries({
    "24-12-2026": "2026-12-24", "4/12/26": "2026-12-04", "24.12.2026": "2026-12-24", "24 Dec 2026": "2026-12-24", "24-Dec-26": "2026-12-24", "Dt: 24/12/2026 10:30": "2026-12-24", "2026-12-24": "2026-12-24",
    "12/24/2026": null, "31-02-2026": null, "24-12-2062": null, "24-12-2006": null, "26-12-2026": null, "": null, "SD-1042": null,
  })) assert.equal(readBillDate(raw, today), day, raw);
});

test("a quantity and rate that are nowhere near the amount are pointed out", () => {
  assert.equal(reading({ packs: 10, rate: 9, amount: 90 }).odd, false);
  assert.equal(reading({ packs: 10, rate: 9, amount: 106.2 }).odd, false); // with 18% tax
  assert.equal(reading({ packs: 100, rate: 9, amount: 90 }).odd, true);
  assert.equal(reading({ cases: 2, per_case: 24, rate: 5, amount: 240 }).odd, false); // rate for one pack
  assert.equal(reading({ cases: 2, per_case: 24, rate: 120, amount: 240 }).odd, false); // rate for one case
  assert.equal(reading({ packs: 10, amount: 90 }).odd, false);
});

test("the bill's units become the shop's units, or are left for the owner", () => {
  assert.deepEqual([inOurUnit(50, "KG", "kg"), inOurUnit(500, "GM", "kg"), inOurUnit(1, "QTL", "kg"), inOurUnit(750, "ML", "litre")], [50, 0.5, 100, 0.75]);
  assert.deepEqual([inOurUnit(12, "PKT", "pcs"), inOurUnit(12, "", "kg"), inOurUnit(12, "NOS", "")], [12, 12, 12]);
  assert.deepEqual([inOurUnit(50, "KG", "pcs"), inOurUnit(2, "LTR", "kg")], [null, null]);
  assert.deepEqual([usualCase("DOZ"), usualCase("दर्जन"), usualCase("CTN")], [12, 12, null]);
});

test("a line from the bill: what is clear is filled in, the count never is", () => {
  const line = lineFromReading(reading({ packs: 10, free_packs: 2, amount: 90, unclear: [] }), "a");
  assert.deepEqual([line.packs, line.freePacks, line.cases, line.amount, line.counted, line.product], ["10", "2", "", "90", "", null]);
  const chosen = withProduct(line, product("Biscuit 100 g"));
  assert.equal(lineReady(chosen), false); // not counted yet
  assert.deepEqual(lineNumbers({ ...chosen, counted: "10" }), { paid: 10, free: 2, counted: 10, damaged: 0, amount: 90, perCase: null, problems: {} });
  assert.equal(lineReady({ ...chosen, counted: "10" }), true);
  assert.equal(lineReady({ ...line, counted: "10" }), false); // no product yet
  assert.equal(lineReady({ ...line, counted: "0", product: product("x") }), true); // none came
});

test("cases are turned into packs, with a size that is printed, remembered or asked for", () => {
  const read = reading({ cases: 2, case_unit: "CTN", packs: 6, free_cases: 1, amount: 780 });
  const line = withProduct(lineFromReading(read, "a"), product("Salt 1 kg"));
  assert.deepEqual(lineNumbers({ ...line, counted: "1" }).problems, { perCase: "empty" });
  assert.deepEqual(lineNumbers({ ...line, counted: "66", perCase: "20" }), { paid: 46, free: 20, counted: 66, damaged: 0, amount: 780, perCase: 20, problems: {} });
  assert.equal(withProduct(lineFromReading(read, "a"), product("Salt 1 kg"), { perCase: 24, remembered: true }).perCase, "24");
  assert.equal(lineFromReading(reading({ cases: 5, case_unit: "DOZ" }), "a").perCase, "12");
  assert.equal(withProduct(lineFromReading(reading({ cases: 5, case_unit: "Box" }), "a"), product("Matches", "box")).perCase, "1");
});

test("another unit: kg on the bill, and choosing a second product starts from the bill again", () => {
  const line = lineFromReading(reading({ packs: 500, pack_unit: "GM", amount: 60 }), "a");
  const loose = withProduct(line, product("Jeera", "kg"));
  assert.equal(loose.packs, "0.5");
  const pieces = withProduct(loose, product("Jeera 500 g packet", "pcs"));
  assert.deepEqual([pieces.packs, pieces.unclear], ["", ["packs"]]); // grams are not pieces, so the owner types it
  assert.equal(withProduct({ ...loose, packs: "0.45" }, product("Jeera 2", "kg")).packs, "0.45"); // typed by the owner, so it stays
});

test("boxes with nonsense are pointed out", () => {
  const line = { ...emptyLine("a"), product: product("Soap"), packs: "5", counted: "5" };
  const problems = (change) => lineNumbers({ ...line, ...change }).problems;
  assert.deepEqual(problems({}), {});
  assert.deepEqual(problems({ counted: "" }), { counted: "empty" });
  assert.deepEqual(problems({ counted: "4.5" }), { counted: "bad" });
  assert.deepEqual(problems({ counted: "-5" }), { counted: "bad" });
  assert.deepEqual(problems({ counted: "1e3" }), { counted: "bad" });
  assert.deepEqual(problems({ damaged: "6" }), { damaged: "bad" });
  assert.deepEqual(problems({ packs: "" }), { packs: "empty" });
  assert.deepEqual(problems({ packs: "0", counted: "0" }), { packs: "empty" });
  assert.deepEqual(problems({ amount: "12.345" }), { amount: "bad" });
  assert.deepEqual(problems({ product: product("Rice", "kg"), counted: "4.25" }), {});
  assert.equal(lineReady({ ...line, unclear: ["amount"] }), true); // an unknown amount never stops the goods
  assert.equal(lineReady({ ...line, product: null, fresh: { name: "Soap", unit: "pcs", price: "" } }), false);
  assert.equal(lineReady({ ...line, product: null, fresh: { name: "Soap", unit: "pcs", price: "25.50" } }), true);
});

test("a new product starts with a readable name, its unit and the printed MRP", () => {
  assert.equal(tidyName("GLUCO BISCUIT 100G"), "Gluco Biscuit 100g");
  assert.equal(tidyName("Parle-G 70g"), "Parle-G 70g");
  assert.equal(tidyName("पारले 70G"), "पारले 70g");
  assert.deepEqual(freshFrom({ text: "TEA 250G", read: reading({ mrp: 140, pack_unit: "NOS" }) }), { name: "Tea 250g", unit: "pcs", price: "140" });
  assert.deepEqual(freshFrom({ text: "SUGAR", read: reading({ pack_unit: "KG" }) }), { name: "Sugar", unit: "kg", price: "" });
  assert.equal(sharesByDefault({ lines: [reading({ amount: 100 })], total: 105 }), true);
  assert.equal(sharesByDefault({ lines: [reading({ amount: 100 })], total: 1050 }), false);
  assert.equal(sharesByDefault({ lines: [reading({})], total: 105 }), false);
});

test("what needs the owner: real things, most urgent kind first, each with its own page", () => {
  const delivery = toDelivery({
    id: "d1", created_at: "2026-12-24T05:00:00Z", supplier_name: "Sharma", bill_no: "1", bill_total: 90, delivery_cancellations: [],
    delivery_lines: [{ id: "l1", place: 1, inventory_id: "i1", item_name: "Biscuit", unit_type: "pcs", paid: 10, free: 2, counted: 10, damaged: 0, amount: 90, cost: 90, delivery_fixes: [
      { id: "f1", created_at: "2", kind: "replaced", quantity: 1, undoes: null }, { id: "f2", created_at: "3", kind: "replaced", quantity: 1, undoes: "f1" }, { id: "f3", created_at: "4", kind: "closed", quantity: 1, undoes: null }] }],
  });
  assert.equal(delivery.lines[0].check.open, 1); // one came and was taken back, one was let go
  const item = (id, stock_level, price_per_unit = 10) => ({ id, item_name: id, stock_level, price_per_unit, unit_type: "pcs", barcode: "" });
  const customer = (id, total_debt, days, credit_limit = 2000) => ({ id, customer_name: id, phone: "9876543210", total_debt, credit_limit, last_transaction_at: new Date(today.getTime() - days * 86_400_000).toISOString() });
  const list = toDoList({
    deliveries: [delivery], items: [item("Soap", 0), item("Salt", 3), item("Rice", 50), item("Tea", 9, 100)], costs: new Map([["Rice", 12], ["Tea", 80]]),
    customers: [customer("Asha", 1500, 9), customer("Bilal", 500, 30), customer("Chitra", 2000, 1), customer("Dev", 0, 90)], now: today,
  });
  assert.deepEqual(list.map((todo) => [todo.id, todo.href]), [
    ["line-l1", "/receive/d1"], ["cost-Rice", "/inventory?edit=Rice"], ["stock-Soap", "/inventory?edit=Soap"], ["udhaar-Chitra", "/ledger/Chitra"], ["udhaar-Asha", "/ledger/Asha"], ["stock-Salt", "/inventory?edit=Salt"],
  ]);
  assert.ok(!JSON.stringify(list).includes("9876543210"));
  assert.deepEqual(firstOnes(list, 4).map((todo) => todo.kind), ["supplier", "cost", "stock", "udhaar"]);
  assert.deepEqual(toDoList({ deliveries: [], items: [], costs: new Map(), customers: [], now: today }), []);
});

test("an AI sentence with a number that is not in the facts is caught", () => {
  const facts = '{"why":"Due since 24 Dec 2026. Worth about ₹1,250.50.","left":"1.5 kg"}';
  for (const fine of ["Ask for the ₹1,250.50 today.", "1.5 kg is due.", "No numbers here.", "₹1250.50 बाकी है"]) assert.ok(onlyKnownNumbers(fine, facts), fine);
  for (const wrong of ["Worth ₹1,250.", "Worth ₹999.", "15 kg is due."]) assert.ok(!onlyKnownNumbers(wrong, facts), wrong);
});

test("too many AI calls in a short time are refused, for that shop only", () => {
  const may = createLimiter(3, 1000);
  assert.deepEqual([may("a", 0), may("a", 10), may("a", 20), may("a", 30), may("b", 30), may("a", 1005), may("a", 1006)], [true, true, true, false, true, true, false]);
});
