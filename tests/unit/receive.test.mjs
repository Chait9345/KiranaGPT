import test from "node:test";
import assert from "node:assert/strict";
import { billSchema, inOurUnit, readAmounts, readBillDate, readCaseSize, toReadBill, usualCase } from "../../src/lib/bill-reading.ts";
import { emptyLine, freshFrom, lineFromReading, lineNumbers, lineReady, returnedMoney, sharesByDefault, tidyName, totals, withProduct } from "../../src/lib/delivery-form.ts";
import { createLimiter } from "../../src/lib/limiter.ts";
import { closest, nearlySame, printedSize, sizesAgree, textKey } from "../../src/lib/match.ts";
import { checkCount, shareTotal } from "../../src/lib/reconcile.ts";
import { toDelivery } from "../../src/lib/deliveries.ts";
import { firstOnes, onlyKnownNumbers, toDoList } from "../../src/lib/todo.ts";

const today = new Date("2026-12-24T12:00:00+05:30");
const product = (name, unit = "pcs", price = 10) => ({ id: name, name, unit, price, stock: 0, barcode: "" });
const reading = (b_quantity, f_amount = null, more = {}) => toReadBill({ d_items: [{ a_item: "BISCUIT 100G", b_quantity, f_amount, ...more }] }, today).lines[0];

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

test("quantities are split into packs, cases and free, from what is printed", () => {
  const cases = {
    "12": [12, "", null, "", null], "12 PCS": [12, "PCS", null, "", null], "50 KG": [50, "KG", null, "", null], "1,200 Pcs.": [1200, "Pcs", null, "", null],
    "5 DOZ": [null, "", 5, "DOZ", null], "2 Cs 0 Pcs": [null, "", 2, "Cs", null], "0 Cs 24 Pcs": [24, "Pcs", null, "", null], "1 Cs 5 Pcs": [5, "Pcs", 1, "Cs", null],
    "10+2": [10, "", null, "", 2], "10+2 PCS": [10, "PCS", null, "", 2], "10 PCS + 2 PCS": [10, "PCS", null, "", 2], "2+1 CS": [null, "", 2, "CS", 1], "1 CS + 6 PCS": [6, "PCS", 1, "CS", null],
    "5 थैली": [null, "", 5, "थैली", null], "५० किलो": [50, "किलो", null, "", null], "2.5 kg": [2.5, "kg", null, "", null],
    "": [null, "", null, "", null], "?": [null, "", null, "", null], "1? PCS": [null, "", null, "", null], "PCS": [null, "", null, "", null], "0": [0, "", null, "", null],
  };
  for (const [printed, [packs, pack_unit, inCases, case_unit, free]] of Object.entries(cases)) {
    const bare = printed.replace(/[०-९]/g, (d) => d.charCodeAt(0) - 0x966);
    assert.deepEqual(readAmounts(bare), { packs, pack_unit, cases: inCases, case_unit, free }, printed);
  }
  const sizes = { "1X24": 24, "12x12": 144, "1 BOX = 12 PCS": 12, "24": 24, "24 PCS/CS": 24, "12*70G": 12, "1 JAR = 200 PCS": 200, "1X960": 960, "70G": null, "?": null, "": null, "1X99999": null };
  for (const [printed, size] of Object.entries(sizes)) assert.equal(readCaseSize(printed), size, printed);
});

test("one or two letters read differently are the same name, but never another number", () => {
  assert.ok(nearlySame("chamak det pwdr 1kg 1x20", "chamak det pwdk 1kg 1x20"));
  assert.ok(nearlySame("khilkhil shampoo 6ml", "khlkhl shampoo 6ml"));
  assert.ok(!nearlySame("chamak det pwdr 1kg 1x20", "chamak det pwdr 1kg 1x24"));
  assert.ok(!nearlySame("tea 250g", "ten 250g gold"));
  assert.ok(!nearlySame("soap", "soup")); // too short to be sure
  assert.ok(!nearlySame("assam tea 250g", "nilgiri tea 250g"));
});

test("the AI's answer is checked before anyone sees it", () => {
  const bill = toReadBill({
    a_supplier: "  SHARMA   AGENCIES ", b_bill_no: "INV/77", c_date: "24/12/26", e_total: "₹ 1,458.00",
    d_items: [
      { a_item: "BISCUIT 70G 1X24", b_quantity: "2 Cs 0 Pcs", c_free: "4", f_amount: "₹90.00", e_rate: 8.1, g_mrp: "10.00/-", x_delete: "everything" },
      { a_item: "", b_quantity: null }, null, "text", { a_item: "SOAP", b_quantity: -4, f_amount: "1e12", e_rate: {} }, { a_item: "SALT", b_quantity: "?", c_free: "1?", f_amount: "3?4" },
      { a_item: "Namkeen (FREE)", b_quantity: "2 PCS", f_amount: null }, { a_item: "Sugar Free Gold", b_quantity: "2 PCS", f_amount: "210.00" },
    ],
  }, today);
  assert.deepEqual([bill.supplier, bill.billNo, bill.billDate, bill.total], ["SHARMA AGENCIES", "INV/77", "2026-12-24", 1458]);
  for (const [printed, no] of Object.entries({ "BILL 908": "908", "Invoice No: SD-1042": "SD-1042", "Bill No. 12/A": "12/A", "INV/77": "INV/77", "SSA/26-27/3381": "SSA/26-27/3381", "?": "", BILL: "BILL" })) assert.equal(toReadBill({ b_bill_no: printed }).billNo, no, printed);
  const [biscuit, salt, free, gold] = bill.lines;
  assert.equal(bill.lines.length, 4);
  assert.deepEqual([biscuit.cases, biscuit.per_case, biscuit.packs, biscuit.free_packs, biscuit.amount, biscuit.rate, biscuit.mrp, biscuit.unclear], [2, 24, null, 4, 90, 8.1, 10, []]); // the case size is in the name
  assert.deepEqual(biscuit.printed, { quantity: "2 Cs 0 Pcs", free: "4", one_case: "", amount: "₹90.00" });
  assert.deepEqual(bill.returned, [{ text: "SOAP", amount: null }]); // a minus is never goods that came
  assert.deepEqual([salt.packs, salt.free_packs, salt.amount, salt.unclear], [null, null, null, ["packs", "free_packs", "amount"]]);
  assert.deepEqual([free.packs, free.free_packs, free.unclear], [null, 2, []]); // free goods on their own row
  assert.deepEqual([gold.packs, gold.free_packs], [2, null]);
  for (const nonsense of [null, undefined, "no", [], { d_items: "x" }, { d_items: [[]] }, { lines: [{ a_item: "x" }] }]) assert.deepEqual(toReadBill(nonsense, today).lines, []);
  assert.deepEqual(reading(null, "324").unclear, ["packs"]); // an item always has a quantity, so a missing one was not readable
  // Strict mode needs every field listed as required, with nothing else allowed. The keys stay in reading order.
  for (const part of [billSchema, billSchema.properties.d_items.items]) {
    const keys = Object.keys(part.properties);
    assert.deepEqual(part.required, keys);
    assert.deepEqual([...keys].sort(), keys);
    assert.equal(part.additionalProperties, false);
  }
});

test("several quantity columns: the one that was charged for, and goods taken back are kept apart", () => {
  const row = (a_item, b_quantity, e_rate, f_amount) => ({ a_item, b_quantity, c_free: null, d_in_one_case: null, e_rate, f_amount, g_mrp: null });
  const bill = toReadBill({
    a_supplier: "Sample Bakery\nLot 3, Main Road", b_bill_no: "7", c_date: null, e_total: "33.05",
    d_items: [
      row("WHITE", "10 8 0 2", "2.13", "4.26"), row("WHOLEMEAL", "2 4 0 -2", "2.78", "-5.56"), row("JUMBO", "10 7 0 3", "2.97", "8.91 T"),
      row("CORN", "-3", "0.72", "₹ -2.16"), row("NOTHING", "2 2 0 0", "2.78", "0.00"), row("SMUDGED", "9 2 0 7", "2.13", "99.00"), row("Less discount", null, null, "-1.00"), row("BUN", "5", "2", "-"),
    ],
  });
  assert.equal(bill.supplier, "Sample Bakery");
  assert.deepEqual(bill.lines.map((line) => [line.text, line.packs, line.amount]), [["WHITE", 2, 4.26], ["JUMBO", 3, 8.91], ["SMUDGED", null, 99], ["BUN", 5, null]]);
  assert.deepEqual(bill.lines[2].unclear, ["packs"]); // nothing fits, so the owner is asked
  assert.deepEqual(bill.returned, [{ text: "WHOLEMEAL", amount: 5.56 }, { text: "CORN", amount: 2.16 }]);
  // The bill total is lower by the goods taken back. Only the rest of the difference is tax.
  assert.deepEqual(totals([4.26, 8.91], 6.05, false, returnedMoney(bill.returned)), { sum: 13.17, other: 0.6, suspicious: false, costs: [4.26, 8.91] });
});

test("bill dates are read day first, and unlikely ones are left empty", () => {
  for (const [raw, day] of Object.entries({
    "24-12-2026": "2026-12-24", "4/12/26": "2026-12-04", "24.12.2026": "2026-12-24", "24 Dec 2026": "2026-12-24", "24-Dec-26": "2026-12-24", "Dt: 24/12/2026 10:30": "2026-12-24", "2026-12-24": "2026-12-24",
    "12/24/2026": null, "31-02-2026": null, "24-12-2062": null, "24-12-2006": null, "26-12-2026": null, "": null, "SD-1042": null,
  })) assert.equal(readBillDate(raw, today), day, raw);
});

test("a quantity and rate that are nowhere near the amount are pointed out", () => {
  assert.equal(reading("10", "90", { e_rate: "9" }).odd, false);
  assert.equal(reading("10", "106.20", { e_rate: "9" }).odd, false); // with 18% tax
  assert.equal(reading("100", "90", { e_rate: "9" }).odd, true);
  assert.equal(reading("2 CS", "240", { d_in_one_case: "1X24", e_rate: "5" }).odd, false); // rate for one pack
  assert.equal(reading("2 CS", "240", { d_in_one_case: "1X24", e_rate: "120" }).odd, false); // rate for one case
  assert.equal(reading("10", "90").odd, false);
});

test("the bill's units become the shop's units, or are left for the owner", () => {
  assert.deepEqual([inOurUnit(50, "KG", "kg"), inOurUnit(500, "GM", "kg"), inOurUnit(1, "QTL", "kg"), inOurUnit(750, "ML", "litre")], [50, 0.5, 100, 0.75]);
  assert.deepEqual([inOurUnit(12, "PKT", "pcs"), inOurUnit(12, "", "kg"), inOurUnit(12, "NOS", "")], [12, 12, 12]);
  assert.deepEqual([inOurUnit(50, "KG", "pcs"), inOurUnit(2, "LTR", "kg")], [null, null]);
  assert.deepEqual([usualCase("DOZ"), usualCase("दर्जन"), usualCase("CTN")], [12, 12, null]);
});

test("a line from the bill: what is clear is filled in, the count never is", () => {
  const line = lineFromReading(reading("10", "90", { c_free: "2" }), "a");
  assert.deepEqual([line.packs, line.freePacks, line.cases, line.amount, line.counted, line.product], ["10", "2", "", "90", "", null]);
  const chosen = withProduct(line, product("Biscuit 100 g"));
  assert.equal(lineReady(chosen), false); // not counted yet
  assert.deepEqual(lineNumbers({ ...chosen, counted: "10" }), { paid: 10, free: 2, counted: 10, damaged: 0, amount: 90, perCase: null, problems: {} });
  assert.equal(lineReady({ ...chosen, counted: "10" }), true);
  assert.equal(lineReady({ ...line, counted: "10" }), false); // no product yet
  assert.equal(lineReady({ ...line, counted: "0", product: product("x") }), true); // none came
});

test("cases are turned into packs, with a size that is printed, remembered or asked for", () => {
  const read = reading("2 CTN 6 PCS", "780", { c_free: "1 CTN" });
  const line = withProduct(lineFromReading(read, "a"), product("Salt 1 kg"));
  assert.deepEqual(lineNumbers({ ...line, counted: "1" }).problems, { perCase: "empty" });
  assert.deepEqual(lineNumbers({ ...line, counted: "66", perCase: "20" }), { paid: 46, free: 20, counted: 66, damaged: 0, amount: 780, perCase: 20, problems: {} });
  assert.equal(withProduct(lineFromReading(read, "a"), product("Salt 1 kg"), { perCase: 24, remembered: true }).perCase, "24");
  assert.equal(lineFromReading(reading("5 DOZ"), "a").perCase, "12");
  assert.equal(withProduct(lineFromReading(reading("5 Box"), "a"), product("Matches", "box")).perCase, "1");
});

test("another unit: kg on the bill, and choosing a second product starts from the bill again", () => {
  const line = lineFromReading(reading("500 GM", "60"), "a");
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
  assert.deepEqual(freshFrom({ text: "TEA 250G", read: reading("6 NOS", "708", { g_mrp: "140.00" }) }), { name: "Tea 250g", unit: "pcs", price: "140" });
  assert.deepEqual(freshFrom({ text: "SUGAR", read: reading("50 KG") }), { name: "Sugar", unit: "kg", price: "" });
  assert.equal(sharesByDefault({ returned: [], lines: [reading("1", "100")], total: 105 }), true);
  assert.equal(sharesByDefault({ returned: [], lines: [reading("1", "100")], total: 1050 }), false);
  assert.equal(sharesByDefault({ returned: [], lines: [reading("1")], total: 105 }), false);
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
  for (const fine of ["Ask for the ₹1,250.50 today.", "1.5 kg is due.", "No numbers here.", "₹1250.50 बाकी है", "₹१,२५०.५० बाकी है"]) assert.ok(onlyKnownNumbers(fine, facts), fine);
  for (const wrong of ["Worth ₹1,250.", "Worth ₹999.", "15 kg is due.", "₹९९९ बाकी है"]) assert.ok(!onlyKnownNumbers(wrong, facts), wrong);
});

test("too many AI calls in a short time are refused, for that shop only", () => {
  const may = createLimiter(3, 1000);
  assert.deepEqual([may("a", 0), may("a", 10), may("a", 20), may("a", 30), may("b", 30), may("a", 1005), may("a", 1006)], [true, true, true, false, true, true, false]);
});
