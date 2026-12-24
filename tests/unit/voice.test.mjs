import assert from "node:assert/strict";
import { test } from "node:test";

import { authMessage } from "../../src/lib/auth-message.ts";
import { formatDay, formatIst } from "../../src/lib/time.ts";
import { screenFor, spokenItems, spokenQuantity } from "../../src/lib/voice.ts";

test("opening a screen by voice works in English, Hindi and Hinglish without the AI", () => {
  for (const [said, screen] of [
    ["open stock", "open_inventory"], ["Go to inventory", "open_inventory"], ["स्टॉक दिखाओ", "open_inventory"], ["stock kholo", "open_inventory"],
    ["udhaar dikhao", "open_ledger"], ["खाता खोलो", "open_ledger"], ["Khata book", "open_ledger"], ["उधार बही दिखाएँ", "open_ledger"],
    ["scan bill", "receive"], ["माल आया है", "receive"], ["maal aa gaya", "receive"], ["बिल स्कैन करो", "receive"],
    ["बिल", "open_bills"], ["show bills", "open_bills"], ["दिमाग़ खोलो", "open_insights"], ["दिमाग खोलो", "open_insights"], ["dashboard", "open_dashboard"], ["नया बिल", "sell"],
  ]) assert.equal(screenFor(said), screen, said);
  // Anything more than that is for the AI to understand.
  for (const said of ["स्टॉक में चावल कितना है", "sell rice", "चीनी जोड़ो", "aaj kitni bikri hui", "Asha ka udhaar kitna hai", "", "do sabun becho"]) assert.equal(screenFor(said), null, said);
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
