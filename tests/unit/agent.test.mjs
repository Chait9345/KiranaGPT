import test from "node:test";
import assert from "node:assert/strict";
import { numberSaid, numbersIn, spokenNumber, wasSaid } from "../../src/lib/spoken-number.ts";
import { looksLikeTask, noTask, quickTask, toTask } from "../../src/lib/agent-ai.ts";
import { balanceAnswer, profitAnswer } from "../../src/lib/agent-answers.ts";
import { agentWords, sayIn } from "../../src/lib/agent-words.ts";
import { sameSound } from "../../src/lib/letters.ts";
import { correct, draftInWords, draftKey, peopleNamed, sameCard, settle, startDraft } from "../../src/lib/drafts.ts";

test("numbers the way they are said in a shop", () => {
  for (const [said, n] of Object.entries({
    "do": 2, "दो": 2, "aadha": 0.5, "आधा": 0.5, "dhai": 2.5, "ढाई": 2.5, "dedh": 1.5, "डेढ़": 1.5, "paav": 0.25, "paune do": 1.75, "पौने दो": 1.75, "sawa": 1.25, "sawa do": 2.25, "saadhe teen": 3.5, "साढ़े तीन": 3.5,
    "sau rupaye": 100, "pachaas": 50, "पाँच सौ": 500, "500": 500, "₹5,000": 5000, "5,000 rupaye": 5000, "do sau pachaas": 250, "dedh hazaar": 1500, "sawa sau": 125, "paune sau": 75, "saadhe teen sau": 350, "dhai sau": 250,
    "ek darjan": 12, "aadha darjan": 6, "५": 5, "1/2": 0.5, "2.5": 2.5, "paanch hazaar": 5000, "tees": 30, "half": 0.5, "three": 3, "Rs. 50/-": 50, "ek lakh": 100000, "one and a half": 1.5, "two and a half": 2.5, "do aur aadha": 2.5, "two hundred and fifty": 250,
  })) assert.equal(spokenNumber(said), n, said);
  for (const wrong of ["", "kilo", "do teen", "bahut", "paune", "saadhe", "minus do", "1e9", "paune paune do", "do aur teen", "and", "half and a half"]) assert.equal(spokenNumber(wrong), null, wrong);
});

test("a number the owner did not say is noticed", () => {
  assert.ok(wasSaid("dhai", "Dhai kilo atta de do") && wasSaid("5000", "₹5,000 mein kya lun") && wasSaid("आधा", "आधा किलो चीनी"));
  assert.ok(!wasSaid("10", "do kilo chawal"));
});

const shop = () => ({
  items: [["r1", "Rice", "kg", 90, 70], ["s1", "Sugar", "kg", 50, 10], ["s2", "Sugar", "kg", 100, 5], ["b1", "Parle-G Biscuit", "pcs", 10, 20], ["o1", "Mustard Oil 1 L", "pcs", 180, 4], ["m1", "Milk", "l", 60, 8]]
    .map(([id, item_name, unit_type, price_per_unit, sellable]) => ({ id, item_name, unit_type, price_per_unit, stock_level: sellable, sellable, barcode: null })),
  customers: [["c1", "Ravi Sharma", 500, 2000], ["c2", "Sharma", 0, 1000], ["c3", "Gupta", 800, 1000], ["c4", "Asha", 0, 500], ["c5", "Asha", 50, 500]].map(([id, customer_name, total_debt, credit_limit]) => ({ id, customer_name, total_debt, credit_limit, phone_number: "9999999999" })),
});
const row = (name, english, quantity, unit, remove = false) => ({ a_name: name, b_name_in_english: english, c_name_in_english_letters: name, d_quantity: quantity, e_unit: unit, f_remove: remove });
const answer = (task, more = {}) => ({ a_task: task, b_items: [], c_customer: null, d_customer_in_english_letters: null, e_pay: null, f_amount: null, g_keep_back: null, h_days: null, i_period: null, j_what: null, ...more });

test("clear questions need no AI, and nothing else is taken for one", () => {
  const kind = (s) => quickTask(s)?.kind ?? null;
  assert.deepEqual([quickTask("₹5,000 mein kya kharidu?").kind, quickTask("₹5,000 mein kya kharidu?").amount], ["plan", 5000]);
  assert.deepEqual([kind("aaj kitna munafa hua"), kind("कल कितना मुनाफ़ा हुआ"), kind("mera paisa kahan phansa hai"), kind("kya expire hone wala hai"), kind("kaunsa maal nahi bik raha")], ["profit", "profit", "money", "expiry", "slow"]);
  assert.equal(quickTask("कल कितना मुनाफ़ा हुआ").period, "yesterday");
  for (const other of ["do kilo chawal de do", "Gupta ne 500 jama kiye", "agar tel 5 rupaye mehnga ho to munafa?", "5000 ka plan, 1000 bachakar", "aaj kitni bikri hui", "kis cheez mein munafa zyada hai", "10 din ka chawal order"]) assert.equal(quickTask(other), null, other);
  for (const plain of ["What did I sell this week?", "How much did I sell today?", "Who owes me the most?", "aaj kitni bikri hui", "sabse zyada udhaar kiska hai"]) assert.equal(looksLikeTask(plain), false, plain);
  for (const task of ["do kilo chawal aur teen biscuit ka bill banao", "Gupta ji ne 500 jama kiye", "chawal kitne din chalega", "Sharma ko ek tel udhaar mein do", "गुप्ता जी ने पाँच सौ दिए", "delete bill 5", "Ravi paid 200"]) assert.equal(looksLikeTask(task), true, task);
});

test("the AI can only copy: numbers, items and people it made up are dropped", () => {
  const said = "do kilo chawal aur dhai kilo cheeni ka bill";
  const task = toTask(answer("sell", { b_items: [row("chawal", "rice", "do", "kg"), row("cheeni", "sugar", "2.5", "kg"), row("ghee", "ghee", "do", "kg")], c_customer: "Ravi", f_amount: "9000" }), said);
  assert.deepEqual(task.items.map((i) => [i.names[0], i.quantity]), [["chawal", 2], ["cheeni", 2.5]]); // dhai and 2.5 are one number
  assert.deepEqual([task.customer, task.amount, task.doubtful], [[], null, true]);
  for (const wrong of [null, "x", [], { a_task: "drop table", b_items: "x" }]) assert.equal(toTask(wrong, said).kind, "ask");
});

test("a spoken bill: units, several items, and nothing is guessed", () => {
  const sentence = "aadha kilo chawal, teen parle g aur do cheeni ka bill Sharma ji ke udhaar mein";
  const task = toTask(answer("sell", { b_items: [row("chawal", "rice", "aadha", "kg"), row("parle g", "Parle-G", "teen", "pcs"), row("cheeni", "sugar", "do", null)], c_customer: "Sharma", e_pay: "udhaar" }), sentence);
  const draft = startDraft(task, shop());
  assert.deepEqual(draft.items.map((i) => [i.name, i.quantity, i.amount, i.problem]), [["Rice", 0.5, 45, null], ["Parle-G Biscuit", 3, 30, null], ["cheeni", null, 0, "which"]]);
  assert.deepEqual(draft.items[2].options.map((o) => [o.id, o.detail]), [["s1", 50], ["s2", 100]]);
  assert.deepEqual([draft.customer.problem, draft.customer.options.map((o) => o.id)], ["which", ["c1", "c2"]]);
  assert.equal(draft.ready, false);
  const done = settle(draft, shop(), { items: ["r1", "b1", "s1"], customer: "c1" });
  assert.deepEqual([done.total, done.after, done.ready], [175, 675, true]);
});

test("grams, whole things, too little stock, a limit, and people with one name", () => {
  const sale = (name, english, quantity, unit, more = {}) => startDraft(toTask(answer("sell", { b_items: [row(name, english, quantity, unit)], e_pay: "cash", ...more }), `${name} ${quantity} ${unit} Asha Gupta ${"e_pay" in more ? more.e_pay ?? "" : "cash"}`), shop());
  assert.deepEqual([sale("chawal", "rice", "250", "g")].map((d) => [d.items[0].quantity, d.total, d.ready])[0], [0.25, 22.5, true]);
  assert.equal(sale("biscuit", "biscuit", "dhai", "pcs").items[0].problem, "quantity");
  assert.equal(sale("biscuit", "biscuit", "do", "kg").items[0].problem, "unit");
  assert.deepEqual([sale("tel", "mustard oil", "do", "l").items[0]].map((i) => [i.quantity, i.problem])[0], [2, null]); // two packets of 1 L
  assert.equal(sale("tel", "mustard oil", "aadha", "l").items[0].problem, "unit"); // half of a packet
  assert.equal(sale("mustard oil", "mustard oil", "paanch", "pcs").items[0].problem, "stock");
  assert.equal(sale("candle", "candle", "do", "pcs").items[0].problem, "notFound");
  assert.deepEqual(sale("chawal", "rice", "do", "kg", { c_customer: "Asha", e_pay: "udhaar" }).customer.options.map((o) => o.id), ["c4", "c5"]);
  const over = sale("chawal", "rice", "paanch", "kg", { c_customer: "Gupta", e_pay: "udhaar" });
  assert.deepEqual([over.customer.problem, over.ready], ["limit", false]);
  // A name alone is not udhaar, and without a way to pay there is no bill.
  assert.deepEqual([sale("chawal", "rice", "do", "kg", { c_customer: "Gupta", e_pay: null })].map((d) => [d.pay, d.ready])[0], [null, false]);
});

test("corrections change only what was said", () => {
  const first = startDraft(toTask(answer("sell", { b_items: [row("chawal", "rice", "do", "kg"), row("biscuit", "biscuit", "teen", "pcs")], e_pay: "cash" }), "do kilo chawal teen biscuit cash"), shop());
  const say = (draft, sentence, more) => correct(draft, toTask(answer("change", more), sentence), shop()).draft;
  const three = say(first, "chawal do nahi teen kilo", { b_items: [row("chawal", "rice", "teen", "kg")] });
  assert.deepEqual(three.items.map((i) => i.quantity), [3, 3]);
  const less = say(three, "biscuit hata do", { b_items: [row("biscuit", "biscuit", null, null, true)] });
  assert.deepEqual(less.items.map((i) => i.name), ["Rice"]);
  const more = say(less, "ek doodh bhi", { b_items: [row("doodh", "milk", "ek", null)] });
  assert.deepEqual(more.items.map((i) => [i.name, i.quantity]), [["Rice", 3], ["Milk", 1]]);
  const owes = say(more, "cash nahi Gupta ke udhaar mein", { c_customer: "Gupta", e_pay: "udhaar" });
  assert.deepEqual([owes.pay, owes.customer.id, owes.customer.problem], ["udhaar", "c3", "limit"]);
  const other = say(owes, "Gupta nahi Ravi Sharma", { c_customer: "Ravi Sharma" });
  assert.deepEqual([other.customer.id, other.after, other.ready], ["c1", 830, true]);
  assert.ok(draftKey(other) !== draftKey(owes));
});

test("a payment: who, how much, and never more than they owe", () => {
  const pay = (sentence, more) => startDraft(toTask(answer("payment", more), sentence), shop());
  const good = pay("Gupta ji ne paanch sau UPI se diye", { c_customer: "Gupta ji", f_amount: "paanch sau", e_pay: "upi" });
  assert.deepEqual([good.customer.id, good.amount, good.pay, good.after, good.ready], ["c3", 500, "upi", 300, true]);
  assert.deepEqual([pay("Gupta ne 900 diye", { c_customer: "Gupta", f_amount: "900" })].map((d) => [d.customer.problem, d.ready])[0], ["tooMuch", false]);
  assert.equal(pay("Gupta ne paise diye", { c_customer: "Gupta" }).ready, false);
  assert.equal(pay("Mohan ne 100 diye", { c_customer: "Mohan", f_amount: "100" }).customer.problem, "notFound");
  assert.equal(pay("500 mil gaye", { f_amount: "500" }), null);
});

test("what changed in the shop changes the draft's key", () => {
  const draft = startDraft(toTask(answer("sell", { b_items: [row("chawal", "rice", "do", "kg")], e_pay: "cash" }), "do kilo chawal cash"), shop());
  const dearer = shop(); dearer.items[0].price_per_unit = 95;
  const gone = shop(); gone.items[0].sellable = 1;
  const other = shop(); other.items[3].price_per_unit = 99;
  assert.notEqual(draftKey(settle(draft, dearer)), draftKey(draft));
  assert.notEqual(draftKey(settle(draft, gone)), draftKey(draft));
  assert.equal(draftKey(settle(draft, other)), draftKey(draft));
  assert.ok(!/9999999999|500|total/i.test(draftInWords(draft))); // no phone numbers or balances for the AI
});

test("answers from the records say what is not known", () => {
  const say = sayIn("english"), ask = (kind, more = {}) => ({ ...noTask, kind, ...more });
  const p = { bills: 3, sales: 500, costedSales: 300, uncostedSales: 200, cost: 240, gross: 60 };
  assert.match(profitAnswer(p, ask("profit"), say), /₹60\. Sales ₹500.*only ₹300.*other ₹200 the cost is not known.*Rent/);
  assert.match(profitAnswer({ ...p, gross: null }, ask("profit"), say), /profit is not known/);
  assert.equal(profitAnswer({ ...p, bills: 0 }, ask("profit"), say), "No sales today.");
  assert.match(balanceAnswer(ask("balance", { customer: ["Gupta"] }), shop().customers, say), /Gupta owes ₹800/);
  const two = balanceAnswer(ask("balance", { customer: ["Sharma"] }), shop().customers, say);
  assert.ok(/Which one/.test(two) && !/₹/.test(two));
  for (const [key, list] of Object.entries(agentWords)) {
    const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
    assert.ok(list.length === 3 && list.every((s) => s && holes(s) === holes(list[0])), key);
  }
});

test("the suggestions in both languages are understood without the AI", () => {
  for (const s of ["What should I buy with ₹5,000?", "₹5,000 में क्या ख़रीदूँ?"]) assert.deepEqual([quickTask(s)?.kind, quickTask(s)?.amount], ["plan", 5000], s);
  for (const s of ["How much profit did I make today?", "आज कितना मुनाफ़ा हुआ?"]) assert.deepEqual([quickTask(s)?.kind, quickTask(s)?.period], ["profit", "today"], s);
});

test("a correction without the item's name: only when it is clear, and never silently ignored", () => {
  const start = (rows, words) => startDraft(toTask(answer("sell", { b_items: rows, e_pay: "cash" }), words), shop());
  const fix = (draft, sentence, rows, more = {}) => { const r = correct(draft, toTask(answer("change", { b_items: rows, ...more }), sentence), shop()); return { ...r, same: sameCard(draft, r.draft), amounts: r.draft.items.map((i) => i.quantity) }; };
  const one = start([row("biscuit", "biscuit", "do", "pcs")], "do biscuit cash");
  const two = start([row("biscuit", "biscuit", "do", "pcs"), row("chawal", "rice", "do", "kg")], "do biscuit do kilo chawal cash");
  // Seen on the live site on 25 December: the name comes from the open bill, not from the sentence.
  for (const name of ["Parle-G Biscuit", "biscuit", ""]) assert.deepEqual([fix(one, "do nahi, teen kar do", [row(name, name, "teen", "pcs")])].map((r) => [r.amounts, r.missed, r.same])[0], [[3], false, false], name);
  assert.deepEqual([fix(one, "do nahi, teen kar do", [row("biscuit", "biscuit", "3", null)])].map((r) => r.amounts)[0], [3]);
  assert.deepEqual([fix(one, "do nahi, teen kar do", [], { f_amount: "teen" })].map((r) => r.amounts)[0], [3]);
  // The AI wrote the name in other letters than the owner.
  assert.deepEqual(fix(two, "बिस्कुट हटा दो", [row("Parle-G Biscuit", "biscuit", null, null, true)]).draft.items.map((i) => i.name), ["Rice"]);
  // Two items on the bill, or another item than the one on it: nothing changes, and it is noticed.
  for (const r of [fix(two, "do nahi, teen kar do", [row("biscuit", "biscuit", "teen", "pcs")]), fix(one, "do nahi, teen kar do", [row("ghee", "ghee", "teen", "pcs")])]) assert.deepEqual([r.amounts[0], r.missed, r.same], [2, true, true]);
});

test("a number counts when it was said, in words or digits, and 'likh do' is not two", () => {
  for (const [read, sentence, n] of [["1", "ek QA Test Biscuit ka bill cash", 1], ["एक", "1 biscuit", 1], ["2.5", "dhai kilo atta", 2.5], ["500", "Gupta ne paanch sau diye", 500], ["do", "do kilo chawal de do", 2], ["2", "do kilo likh do", 2],
    ["do", "chawal udhaar mein likh do", null], ["2", "चावल दे दो", null], ["3", "do kilo chawal", null], ["10", "ek kilo", null], ["do", "teen kar do", null], ["1500", "dedh hazaar", 1500]]) assert.equal(numberSaid(read, sentence), n, `${read} in ${sentence}`);
});

test("the same name in Hindi and in English letters", () => {
  for (const [a, b] of [["गुप्ता", "Gupta"], ["आशा", "Asha"], ["शर्मा", "Sharma"], ["वर्मा", "Verma"], ["मोहन", "Mohan"], ["पांडे", "Pandey"], ["सुनीता", "Sunita"], ["छोटू", "Chhotu"], ["चौधरी", "Chaudhary"], ["ज़ाकिर", "Zakir"], ["लक्ष्मी", "Laxmi"]]) assert.ok(sameSound(a, b), `${a} ${b}`);
  for (const [a, b] of [["गुप्ता", "Verma"], ["आशा", "Usman"], ["शर्मा", "Sunita"], ["Gupta", "Gupte"], ["ऋ", "R"]]) assert.ok(!sameSound(a, b), `${a} ${b}`);
  assert.deepEqual(peopleNamed(["आशा"], shop().customers).map((c) => c.id), ["c4", "c5"]);
  const paid = startDraft(toTask(answer("payment", { c_customer: "Gupta", f_amount: "पाँच सौ" }), "गुप्ता जी ने पाँच सौ रुपये दिए"), shop());
  assert.deepEqual([paid.customer.id, paid.amount], ["c3", 500]);
  assert.deepEqual(toTask(answer("payment", { c_customer: "Verma", f_amount: "500" }), "गुप्ता जी ने 500 दिए").customer, []); // not said
});

test("half of a number is never taken for all of it, and paying counts only when it was said", () => {
  assert.deepEqual(numbersIn("paune do kilo dal, saadhe teen kilo atta aur do sau gram chini").map((x) => x.n), [1.75, 3.5, 200]);
  assert.deepEqual(numbersIn("do nahi teen kar do").map((x) => x.n), [2, 3]);
  for (const [read, sentence, n] of [["do", "paune do kilo toor dal", 1.75], ["paanch", "paanch sau rupaye", 500], ["teen", "saadhe teen kilo", 3.5], ["do", "do biscuit aur paune do kilo dal", 2]]) assert.equal(numberSaid(read, sentence), n, sentence);
  const pay = (sentence, e_pay = null) => toTask(answer("sell", { b_items: [row("chawal", "rice", "do", "kg")], e_pay }), sentence).pay;
  assert.deepEqual([pay("Sharma ko do kilo chawal udhaar mein de do"), pay("शर्मा जी को दो किलो चावल उधार में दे दो"), pay("do kilo chawal ka bill", "cash"), pay("do kilo chawal UPI se", "upi"), pay("cash nahi udhaar", "udhaar"), pay("cash nahi")], ["udhaar", "udhaar", null, "upi", "udhaar", null]);
});
