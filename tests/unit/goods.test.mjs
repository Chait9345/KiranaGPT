import assert from "node:assert/strict";
import { test } from "node:test";
import { goodsFor } from "../../src/lib/goods.ts";

test("goods get a plain picture by their name, in any spelling", () => {
  for (const [name, picture] of [["Rice", "chawal"], ["चावल", "chawal"], ["Toor Dal 1 kg", "dal"], ["Sarson tel 1 L", "tel"], ["Milk biscuit", "biscuit"], ["Rice bran oil", "tel"], ["Assam Tea 250 g", "chai"], ["Washing Powder 1 kg", "packet"], ["", "packet"]]) {
    assert.equal(goodsFor(name), picture, name);
  }
});
