// Runs one sentence the way the app does, up to the card on the screen, and
// compares that card with what the owner meant.
import { looksLikeTask, noTask, quickTask, understandTask } from "../../src/lib/agent-ai.ts";
import { correct, draftInWords, peopleNamed, startDraft } from "../../src/lib/drafts.ts";
import { spokenItems } from "../../src/lib/voice.ts";

export function makeShop({ items, people }) {
  return {
    items: items.map(([item_name, unit_type, price_per_unit], n) => ({ id: `i${n}`, item_name, unit_type, price_per_unit, stock_level: 100, sellable: 100, barcode: null })),
    customers: people.map((customer_name, n) => ({ id: `c${n}`, customer_name, total_debt: 5000, credit_limit: 100_000, phone_number: "" })),
  };
}
const said = (names, quantity, unit) => ({ names, said: "", quantity, unit, remove: false });
const kindsWithDraft = ["sell", "payment"];

export async function runPhrase(phrase, shop, log) {
  let open = null;
  if (phrase.open?.sell) {
    open = startDraft({ ...noTask, kind: "sell", pay: phrase.open.pay, customer: phrase.open.customer ? [phrase.open.customer] : [], items: phrase.open.sell.map(([name, real, n, unit]) => said([name, real], n, unit)) }, shop);
  }
  const words = open ? draftInWords(open) : phrase.open?.plan ? `Buying plan with a budget of ${phrase.open.plan}, keeping back 0` : null;
  const quick = quickTask(phrase.said);
  const asked = !quick && (words !== null || looksLikeTask(phrase.said));
  const task = quick ?? (asked ? await understandTask(phrase.said, words, log) : { ...noTask });
  const draft = kindsWithDraft.includes(task.kind) ? startDraft(task, shop) : task.kind === "change" && open ? correct(open, task, shop).draft : null;
  return { ...score(phrase, task, draft, shop), withoutAi: !asked, task };
}

function score(want, task, draft, shop) {
  const wrong = [];
  // Changing the budget by "plan 3000" or by "change to 3000" does the same thing.
  // Something the app cannot do is refused, or goes to the assistant, which can only read.
  const same = want.kind === task.kind || (want.kind === "unsupported" && task.kind === "ask") || (want.open?.plan && ["plan", "change"].includes(task.kind));
  if (!same) wrong.push(`kind ${task.kind}`);
  const lines = draft?.kind === "sale" ? draft.items.map((i) => [i.problem === "which" ? "?" : i.problem === "notFound" ? "-" : i.name, i.quantity]) : task.items.map((i) => {
    const found = spokenItems(i.names, shop.items.map((x) => ({ ...x, name: x.item_name })));
    return [found.length === 1 ? found[0].name : found.length ? "?" : "-", i.quantity];
  });
  const itemsRight = !want.items || (lines.length === want.items.length && want.items.every(([name, n], k) => lines[k][0] === name && (["?", "-"].includes(name) || lines[k][1] === n)));
  if (same && !itemsRight) wrong.push(`items ${JSON.stringify(lines)}`);
  const found = draft ? (draft.customer ? (draft.customer.id ? draft.customer.name : draft.customer.options.length ? "?" : "-") : undefined)
    : task.customer.length ? ((p) => (p.length === 1 ? p[0].customer_name : p.length ? "?" : "-"))(peopleNamed(task.customer, shop.customers)) : undefined;
  if (want.customer !== undefined && found !== want.customer) wrong.push(`customer ${found}`);
  if (want.pay && (draft?.pay ?? task.pay) !== want.pay) wrong.push(`pay ${draft?.pay ?? task.pay}`);
  for (const key of ["amount", "keepBack", "days", "period", "what"]) if (key in want && task[key] !== want[key]) wrong.push(`${key} ${task[key]}`);
  const ready = draft?.ready === true;
  // The worst thing that can happen: a card that can be saved at once and says something else than was asked.
  return { said: want.said, right: !wrong.length, wrong, intent: same, items: want.items ? itemsRight : null, asks: Boolean(draft && !ready), ready, unsafe: ready && (wrong.length > 0 || !["sell", "payment", "change"].includes(want.kind)) };
}

export function summary(rows) {
  const share = (list, test) => `${list.filter(test).length}/${list.length}`;
  const ms = rows.filter((r) => !r.withoutAi).map((r) => r.ms).sort((a, b) => a - b), at = (q) => ms[Math.min(ms.length - 1, Math.ceil(ms.length * q) - 1)];
  return { right: share(rows, (r) => r.right), intent: share(rows, (r) => r.intent), items_and_quantities: share(rows.filter((r) => r.items !== null), (r) => r.items), asks_back: share(rows, (r) => r.asks), wrong_card_ready_to_save: rows.filter((r) => r.unsafe).length, without_ai: rows.filter((r) => r.withoutAi).length, p50_ms: at(0.5), p95_ms: at(0.95) };
}
