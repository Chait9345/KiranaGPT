import test from "node:test";
import assert from "node:assert/strict";
import { forecast } from "../../src/lib/forecast.ts";
import { comingFestivals, FESTIVALS, isGood, outlookEvents, skyOf } from "../../src/lib/outlook.ts";
import { plainGuess } from "../../src/lib/outlook-ai.ts";
import { smallUnit } from "../../src/lib/quantity.ts";
import { cleanUnit, UNITS } from "../../src/lib/units.ts";
import { qrPath, upiLink } from "../../src/lib/upi.ts";

const goods = (id) => FESTIVALS.find((f) => f.id === id).goods;
const sells = (id, name) => goods(id).some((g) => isGood(name, g));

test("festival goods are found by any of their names, and not by look-alikes", () => {
  for (const name of ["Gud 1 kg", "गुड़", "Jaggery", "Rice flour 500 g", "Desi Ghee", "Nariyal"]) assert.ok(sells("ganesh-2027", name), name);
  for (const name of ["Basmati Rice", "Coconut Hair Oil soap", "Washing Powder 1 kg", "Matchbox"]) assert.ok(!sells("ganesh-2027", name), name);
  assert.ok(sells("holi-2027", "Gulal pink"));
  assert.ok(!sells("eid-2027", "Milk biscuit"));
});

test("the calendar is in order, has real days, and the nearest comes first", () => {
  for (const f of FESTIVALS) assert.ok(!Number.isNaN(Date.parse(f.from)) && f.to >= f.from && f.goods.length && f.hi, f.id);
  assert.equal(new Set(FESTIVALS.map((f) => f.id)).size, FESTIVALS.length);
  assert.deepEqual(comingFestivals("2027-09-01", 10).map((f) => f.id), ["teej-2027", "ganesh-2027"]);
  assert.equal(comingFestivals("2027-09-10", 5)[0].id, "ganesh-2027"); // still on
});

test("a festival raises only its own goods, only on its days, by plain arithmetic", () => {
  const festivals = comingFestivals("2027-09-01", 10);
  const expected = (name, today) => forecast({ days: [], today, ahead: 1, typicalDaily: 10, events: outlookEvents({ id: "a", name }, { festivals, ideas: [], weather: null }) }).expected;
  assert.equal(expected("Jaggery", "2027-09-04"), 16);
  assert.equal(expected("Jaggery", "2027-08-20"), 10);
  assert.equal(expected("Soap", "2027-09-04"), 10);
});

test("weather: hot days sell cold drinks, and an ordinary week changes nothing", () => {
  const week = (max, min, rain) => ({ days: Array.from({ length: 7 }, (_, i) => ({ day: `2027-05-0${i + 1}`, max, min, rain })) });
  assert.equal(skyOf(week(41, 28, 0)).sky, "hot");
  assert.equal(skyOf(week(29, 24, 20)).sky, "rain");
  assert.equal(skyOf(week(22, 8, 0)).sky, "cold");
  assert.equal(skyOf(week(28, 18, 0)).sky, "mild");
  const events = (weather, name) => outlookEvents({ id: "a", name }, { festivals: [], ideas: [], weather });
  assert.equal(events(week(41, 28, 0), "Cola 2 L").length, 7);
  assert.equal(events(week(41, 28, 0), "Tea").length, 0);
  assert.equal(events(week(28, 18, 0), "Cola 2 L").length, 0);
});

test("an AI idea counts only for the item it was linked to", () => {
  const ideas = [{ name: "Mela", from: "2027-05-10", to: "2027-05-10", before: 2, lang: "en", goods: [{ name: "Soap", item: "a", percent: 50, why: "" }, { name: "Toys", item: null, percent: 90, why: "" }] }];
  assert.deepEqual(outlookEvents({ id: "a", name: "Soap" }, { festivals: [], ideas, weather: null }), [{ from: "2027-05-08", to: "2027-05-10", percent: 50 }]);
  assert.deepEqual(outlookEvents({ id: "b", name: "Toys" }, { festivals: [], ideas, weather: null }), []);
});

test("one way to write each unit, and kg and litres can still be weighed", () => {
  for (const [typed, unit] of [["Pcs", "pcs"], ["pc", "pcs"], [" KG ", "kg"], ["Ltr", "L"], ["पैकेट", "packet"], ["darjan", "dozen"], ["bori", "bori"]]) assert.equal(cleanUnit(typed), unit);
  assert.deepEqual(UNITS.filter((u) => smallUnit(u)), ["kg", "L"]);
  assert.ok(plainGuess(0) > 0);
});

test("the QR asks for the exact amount and draws a real code", () => {
  const link = upiLink({ id: "shop.one@okbank", name: "Gupta & Sons", amount: 402.5, note: "Bill" });
  assert.equal(link, "upi://pay?pa=shop.one@okbank&pn=Gupta%20%26%20Sons&am=402.50&cu=INR&tn=Bill");
  const { size, path } = qrPath(link);
  assert.ok(size >= 25 && path.startsWith("M0 0h1v1h-1z"));
});
