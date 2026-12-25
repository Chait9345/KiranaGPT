// Compares what the AI read with what the bill really says. An empty box is not
// a mistake: the owner is asked. A wrong number in a box is one.
import { closest, textKey } from "../../src/lib/match.ts";

const paid = (l) => (l.packs ?? 0) + (l.cases ?? 0) * (l.per_case ?? 1);
const free = (l) => (l.free_packs ?? 0) + (l.free_cases ?? 0) * (l.per_case ?? 1);
const verdict = (right, wanted, got, empty) => (right ? "right" : empty ? "empty" : `wrong: ${JSON.stringify(got)} instead of ${JSON.stringify(wanted)}`);

/** One entry per field: [field, "right" | "empty" | "wrong: …"]. */
export function scoreBill(expected, read) {
  const results = [];
  const check = (field, wanted, got, same = (a, b) => a === b) => results.push([field, verdict(same(wanted, got), wanted, got, got === null || got === "")]);
  check("supplier", expected.supplier, read.supplier, (a, b) => textKey(a) === textKey(b));
  check("bill number", expected.billNo, read.billNo, (a, b) => textKey(a) === textKey(b));
  check("date", expected.billDate, read.billDate);
  check("total", expected.total, read.total);

  const left = read.lines.map((line, i) => ({ ...line, i, name: line.text }));
  for (const line of expected.lines) {
    const found = left.find((l) => textKey(l.text) === textKey(line.text)) ?? closest(line.text, left, 1)[0];
    if (!found) { results.push([`${line.text}: line`, "wrong: missing"]); continue; }
    left.splice(left.indexOf(found), 1);
    const name = line.text;
    check(`${name}: name`, line.text, found.text, (a, b) => textKey(a) === textKey(b) || textKey(b).startsWith(textKey(a)));
    if (line.unclear?.includes("packs")) {
      results.push([`${name}: unreadable quantity`, paid(found) === 0 ? "right" : `wrong: made up ${paid(found)}`]);
    } else {
      // A case size that was not read is asked for, so it counts as empty.
      const asked = (found.cases ?? 0) > 0 && !found.per_case && line.per_case;
      results.push([`${name}: quantity`, verdict(paid(found) === paid(line), paid(line), paid(found), asked || paid(found) === 0)]);
    }
    results.push([`${name}: free`, verdict(free(found) === free(line), free(line), free(found), free(found) === 0 && found.unclear.some((f) => f.startsWith("free")))]);
    check(`${name}: amount`, line.amount ?? null, found.amount, (a, b) => (a ?? 0) === (b ?? 0));
    if (line.mrp !== undefined) check(`${name}: MRP`, line.mrp, found.mrp);
  }
  for (const extra of left) results.push([`${extra.text}: line`, "wrong: not on the bill"]);
  return results;
}

export function summary(results) {
  const count = (kind) => results.filter(([, result]) => result.startsWith(kind)).length;
  return { fields: results.length, right: count("right"), empty: count("empty"), wrong: count("wrong") };
}
