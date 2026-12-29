import assert from "node:assert/strict";
import { test } from "node:test";

import { authMessage } from "../../src/lib/auth-message.ts";
import { formatDay, formatIst } from "../../src/lib/time.ts";
import { commonName, otherNames } from "../../src/lib/kirana-words.ts";
import { closest } from "../../src/lib/match.ts";
import { screenFor, spokenItems, spokenQuantity } from "../../src/lib/voice.ts";

test("opening a screen by voice works in English, Hindi and Hinglish without the AI", () => {
  for (const [said, screen] of [
    ["open stock", "open_inventory"], ["Go to inventory", "open_inventory"], ["स्टॉक दिखाओ", "open_inventory"], ["stock kholo", "open_inventory"],
    ["udhaar dikhao", "open_ledger"], ["खाता खोलो", "open_ledger"], ["Khata book", "open_ledger"], ["उधार बही दिखाएँ", "open_ledger"],
    ["scan bill", "receive"], ["माल आया है", "receive"], ["maal aa gaya", "receive"], ["बिल स्कैन करो", "receive"],
    ["बिल", "open_bills"], ["show bills", "open_bills"], ["दिमाग़ खोलो", "open_insights"], ["दिमाग खोलो", "open_insights"], ["dashboard", "open_dashboard"], ["नया बिल", "sell"],
  ]) assert.equal(screenFor(said), screen, said);
  // The names on the menu today, the way a phone writes them down.
  for (const [said, screen] of [
    ["Home", "open_dashboard"], ["होम", "open_dashboard"], ["Sell", "sell"], ["बेचें", "sell"], ["Bills", "open_bills"], ["Stock", "open_inventory"], ["स्टॉक", "open_inventory"],
    ["Receive goods", "receive"], ["माल लें", "receive"], ["Check a delivery", "receive"], ["आया हुआ माल जांचें", "receive"], ["What to buy", "open_plan"], ["क्या मंगाना है", "open_plan"], ["क्या मँगाना है", "open_plan"],
    ["Udhaar", "open_ledger"], ["उधार", "open_ledger"], ["open profit and money", "open_money"], ["मुनाफा और पैसा खोलो", "open_money"], ["Dimaag AI", "open_insights"], ["दिमाग एआई", "open_insights"],
    ["Ask AI", "open_assistant"], ["AI से पूछें", "open_assistant"], ["show my shop details", "open_shop"], ["दुकान की जानकारी दिखाओ", "open_shop"],
  ]) assert.equal(screenFor(said), screen, said);
  // Anything more than that is for the AI to understand.
  for (const said of ["स्टॉक में चावल कितना है", "sell rice", "चीनी जोड़ो", "aaj kitni bikri hui", "Asha ka udhaar kitna hai", "", "do sabun becho", "aaj ka munafa", "profit", "munafa dikhao", "what to buy with 5000"]) assert.equal(screenFor(said), null, said);
});

test("a spoken item is found by its own name or its English one, and every match is kept", () => {
  const items = ["Sugar", "Sugar", "Rice", "Basmati Rice 5 kg", "Neem Soap 125g", "पारले-जी 70 ग्राम", "Parle-G 140g", "Sunflower Oil 1 L"].map((name, id) => ({ id, name }));
  const found = (...names) => spokenItems(names, items).map((i) => i.id);
  assert.deepEqual(found("चीनी", "sugar"), [0, 1]); // two with the same name: the owner chooses
  assert.deepEqual(found("चावल", "rice"), [2]); // the exact name wins over a longer one
  assert.deepEqual(found("साबुन", "soap"), [4]);
  assert.deepEqual(found("oil"), [7]);
  assert.deepEqual(found("पारले जी", "Parle-G").sort(), [5, 6]);
  assert.deepEqual(found("मोमबत्ती", "candle"), []);
  assert.deepEqual(found("", ""), []);
});

test("a spoken amount is turned into the item's own unit, or left out", () => {
  assert.equal(spokenQuantity(500, "g", "kg"), 0.5);
  assert.equal(spokenQuantity(2, "kg", "kg"), 2);
  assert.equal(spokenQuantity(2, "", "kg"), 2);
  assert.equal(spokenQuantity(5, "pcs", "packet"), 5);
  assert.equal(spokenQuantity(2, "kg", "pcs"), null);
  assert.equal(spokenQuantity(null, "kg", "kg"), null);
});

test("dates read the same everywhere, in English and in Hindi", () => {
  assert.equal(formatIst("2026-12-24T10:45:00Z"), "24 Dec, 4:15 pm");
  assert.equal(formatIst("2026-12-24T18:30:00Z"), "25 Dec, 12:00 am"); // midnight in India
  assert.equal(formatIst("2026-12-24T06:35:00Z", "hi"), "24 दिसंबर, 12:05 pm");
  assert.equal(formatDay("2026-12-24"), "24 Dec 2026");
  assert.equal(formatDay("2026-12-24T19:00:00Z", "hi"), "25 दिसंबर 2026");
  assert.equal(formatIst("nonsense"), "");
});

test("the sign-in page shows only its own words, whatever is in the link", () => {
  assert.equal(authMessage("invalid_credentials"), "auth.error.wrong");
  assert.equal(authMessage("user_already_exists"), "auth.error.exists");
  assert.equal(authMessage("Your account is blocked, call 98765"), "auth.error.failed");
});

test("everyday names mean the same thing in Hindi, Hinglish and English", () => {
  for (const [a, b] of [["चावल", "rice"], ["Chawal", "rice"], ["प्याज़", "onion"], ["प्याज", "onion"], ["Maachis", "matchbox"], ["आटे", "atta"], ["उड़द", "urad"], ["उडद", "urad"], ["Colgate", "colgate"]]) assert.equal(commonName(a), b);
  assert.deepEqual(otherNames(" Rice").slice(0, 2), ["chawal", "chaval"]);
  assert.deepEqual(otherNames("Basmati Rice"), []); // only a whole, single word has other names
  assert.equal(new Set(otherNames("चीनी")).size, otherNames("चीनी").length);
  // No word may belong to two things.
  const all = ["sugar", "rice", "atta", "tea", "oil", "salt", "soap", "milk", "egg", "potato", "chilli", "turmeric"].flatMap((word) => otherNames(word));
  assert.equal(new Set(all).size, all.length);
});

test("other names help match a supplier's bill, and the best match is not mixed up with a weaker one", () => {
  const items = ["Turmeric Powder 100 g", "Chilli Powder 100 g", "Basmati Rice", "Rice Flour 1 kg", "Green Chilli"].map((name) => ({ name }));
  assert.deepEqual(closest("HALDI PWDR 100G", items, 1).map((i) => i.name), ["Turmeric Powder 100 g"]);
  assert.deepEqual(closest("CHAWAL BASMATI", items, 1).map((i) => i.name), ["Basmati Rice"]);
  assert.deepEqual(spokenItems(["हल्दी", "turmeric powder", "haldi"], items).map((i) => i.name), ["Turmeric Powder 100 g"]);
  assert.deepEqual(spokenItems(["मिर्ची"], items).map((i) => i.name), ["Chilli Powder 100 g", "Green Chilli"]); // both fit equally: the owner chooses
});
