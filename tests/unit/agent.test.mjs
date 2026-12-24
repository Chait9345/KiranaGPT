import test from "node:test";
import assert from "node:assert/strict";
import { spokenNumber, wasSaid } from "../../src/lib/spoken-number.ts";

test("numbers the way they are said in a shop", () => {
  for (const [said, n] of Object.entries({
    "do": 2, "दो": 2, "aadha": 0.5, "आधा": 0.5, "dhai": 2.5, "ढाई": 2.5, "dedh": 1.5, "डेढ़": 1.5, "paav": 0.25, "paune do": 1.75, "पौने दो": 1.75, "sawa": 1.25, "sawa do": 2.25, "saadhe teen": 3.5, "साढ़े तीन": 3.5,
    "sau rupaye": 100, "pachaas": 50, "पाँच सौ": 500, "500": 500, "₹5,000": 5000, "5,000 rupaye": 5000, "do sau pachaas": 250, "dedh hazaar": 1500, "sawa sau": 125, "paune sau": 75, "saadhe teen sau": 350, "dhai sau": 250,
    "ek darjan": 12, "aadha darjan": 6, "५": 5, "1/2": 0.5, "2.5": 2.5, "paanch hazaar": 5000, "tees": 30, "half": 0.5, "three": 3, "Rs. 50/-": 50, "ek lakh": 100000,
  })) assert.equal(spokenNumber(said), n, said);
  for (const wrong of ["", "kilo", "do teen", "bahut", "paune", "saadhe", "minus do", "1e9", "paune paune do"]) assert.equal(spokenNumber(wrong), null, wrong);
});

test("a number the owner did not say is noticed", () => {
  assert.ok(wasSaid("dhai", "Dhai kilo atta de do") && wasSaid("5000", "₹5,000 mein kya lun") && wasSaid("आधा", "आधा किलो चीनी"));
  assert.ok(!wasSaid("10", "do kilo chawal"));
});
