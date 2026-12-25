"use server";

import { aiErrorCode } from "@/lib/ai";
import { logAi, requireAiAccess } from "@/lib/ai-access";
import { looksLikeTask, quickTask, understandTask, type Task } from "@/lib/agent-ai";
import { addAnswer, balanceAnswer, forecastAnswer, moneyAnswer, profitAnswer, stockAnswer } from "@/lib/agent-answers";
import { sayIn } from "@/lib/agent-words";
import { askShopAssistant, type ChatMessage, type ChatResult } from "@/lib/actions/chat";
import { recordPayment } from "@/lib/actions/payments";
import { planPurchase, type SavedPlan } from "@/lib/actions/plan";
import { checkoutPos } from "@/lib/actions/pos";
import { correct, draftInWords, draftKey, sameCard, settle, startDraft, type Draft, type Shop } from "@/lib/drafts";
import { isId } from "@/lib/ids";
import { readMoneyData, readProfit } from "@/lib/money-data";
import { readExpired, readPlanData } from "@/lib/plan-data";
import { paise } from "@/lib/plan-words";
import { questionLanguage } from "@/lib/question-language";
import { getBill } from "@/lib/read-bill";
import { readCustomers, readStock } from "@/lib/shop-data";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { istDay, istDayStart } from "@/lib/time";

type Db = Awaited<ReturnType<typeof createSupabaseServerClient>>;
export type OpenDraft = { id: string; version: number; draft: Draft };
export type OpenPlan = { series: string; budget: number; reserve: number };
export type AgentReply =
  | { ok: true; reply: string; draft?: OpenDraft; plan?: SavedPlan; href?: string }
  | Extract<ChatResult, { ok: false }>;

async function readShop(db: Db, owner: string): Promise<Shop | null> {
  const [items, customers, expired] = await Promise.all([readStock(db, owner), readCustomers(db, owner), readExpired(db, owner, istDay(new Date()))]);
  if (!items || !customers || !expired) return null;
  return { customers, items: items.map((i) => ({ ...i, sellable: Math.max(0, i.stock_level - (expired.get(i.id) ?? 0)) })) };
}

type Row = { id: string; kind: string; payload: Draft; version: number; expires_at: string; done_at: string | null; cancelled_at: string | null; result: { bill_id?: string } | null };
async function readDraft(db: Db, owner: string, id: string): Promise<Row | null> {
  if (!isId(id)) return null;
  const { data } = await db.from("action_drafts").select("id,kind,payload,version,expires_at,done_at,cancelled_at,result").eq("owner_id", owner).eq("id", id).maybeSingle();
  return data as Row | null;
}
const isOpen = (row: Row | null): row is Row => row !== null && !row.done_at && !row.cancelled_at && Date.parse(row.expires_at) > Date.now();

/** Saves the next version. Null when another phone or tap changed it in between. */
async function saveNext(db: Db, owner: string, row: Pick<Row, "id" | "version">, draft: Draft): Promise<OpenDraft | null> {
  const { data } = await db.from("action_drafts").update({ payload: draft, version: row.version + 1, expires_at: new Date(Date.now() + 15 * 60_000).toISOString() })
    .eq("owner_id", owner).eq("id", row.id).eq("version", row.version).is("done_at", null).is("cancelled_at", null).select("version").maybeSingle();
  return data ? { id: row.id, version: Number(data.version), draft } : null;
}

/**
 * One message to the assistant, typed or spoken. It can answer, prepare a bill or
 * a payment, or work out a buying plan. It never sells, never takes a payment and
 * never changes stock: that takes the owner's tap on what is shown (confirmDraft).
 */
export async function talk(history: ChatMessage[], message: string, open: { draft?: string; plan?: OpenPlan } = {}): Promise<AgentReply> {
  const sentence = String(message ?? "").trim();
  if (!sentence || sentence.length > 500) return { ok: false, error: "tooLong" };
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const row = open.draft ? await readDraft(db, user.id, open.draft) : null;
  const current = isOpen(row) ? row : null;
  const plan = open.plan && isId(open.plan.series) ? open.plan : null;
  const language = questionLanguage(sentence);
  const say = sayIn(language);

  let task: Task | null = quickTask(sentence);
  if (!task) {
    // Only an open bill or plan, or words that ask for something to be done, are worth the extra AI call.
    if (!current && !plan && !looksLikeTask(sentence)) return askShopAssistant(history, sentence);
    const access = await requireAiAccess();
    if (!access.ok) return access;
    const words = [current && draftInWords(current.payload), plan && `Buying plan with a budget of ${plan.budget}, keeping back ${plan.reserve}`].filter(Boolean).join(". ") || null;
    try {
      task = await understandTask(sentence, words, logAi(access, "task"));
    } catch (error) {
      return { ok: false, error: aiErrorCode(error) };
    }
  }
  const now = new Date();
  const failed = { ok: false, error: "shopData" } as const;

  if (task.kind === "ask") return askShopAssistant(history, sentence);
  if (task.kind === "unsupported") return { ok: true, reply: say("unsupported") };

  if (task.kind === "plan" || (task.kind === "change" && !current && plan)) {
    const budget = task.amount ?? (task.kind === "change" || task.keepBack !== null ? plan?.budget ?? null : null);
    if (budget === null) return { ok: true, reply: say("planAsk") };
    const cover = task.days !== null && task.days >= 1 ? Math.round(task.days) : undefined;
    const result = await planPurchase({ budget, reserve: task.keepBack ?? plan?.reserve ?? 0, cover, series: plan?.series });
    if (!result.ok) return failed;
    const { plan: made } = result.saved;
    return { ok: true, plan: result.saved, reply: made.lines.length ? say("plan", { limit: paise(made.limit), spent: paise(made.spent) }) : say("planNone") };
  }
  if (task.kind === "forecast") {
    const data = await readPlanData(db, user.id, now);
    return data ? { ok: true, reply: forecastAnswer(task, data, say) } : failed;
  }
  if (task.kind === "profit") {
    const from = istDayStart(now, { today: 0, yesterday: 1, week: 6, month: 29 }[task.period]);
    const p = await readProfit(db, from, task.period === "yesterday" ? istDayStart(now) : new Date(now.getTime() + 60_000));
    return p ? { ok: true, reply: profitAnswer(p, task, say) } : failed;
  }
  if (["money", "slow", "expiry", "margin", "what_if"].includes(task.kind)) {
    const data = await readMoneyData(db, user.id);
    return data ? { ok: true, reply: moneyAnswer(task, data, say, now) } : failed;
  }

  const shop = await readShop(db, user.id);
  if (!shop) return failed;
  if (task.kind === "balance") return { ok: true, reply: balanceAnswer(task, shop.customers, say) };
  if (task.kind === "add_stock") return { ok: true, ...addAnswer(task, shop.items.map((i) => ({ id: i.id, name: i.item_name, unit: i.unit_type })), say) };
  if (task.kind === "stock" || task.kind === "price") return { ok: true, reply: stockAnswer(task, shop.items.map((i) => ({ name: i.item_name, unit: i.unit_type, stock: i.sellable, price: i.price_per_unit })), say) };

  if (task.kind === "change") {
    if (!current) return { ok: true, reply: say("nothingOpen") };
    const { draft, missed } = correct(current.payload, task, shop);
    const same = sameCard(settle(current.payload, shop), draft);
    const next = await saveNext(db, user.id, current, draft);
    return next ? { ok: true, draft: next, reply: say(same ? "noChange" : missed ? "partly" : draft.ready ? draft.kind : "unclear") } : failed;
  }
  const draft = startDraft(task, shop);
  if (!draft) return { ok: true, reply: say("sayMore") };
  const { data, error } = await db.from("action_drafts").insert({ owner_id: user.id, kind: draft.kind, payload: draft }).select("id,version").single();
  if (error) {
    console.error("Draft not saved", error.code);
    return failed;
  }
  return { ok: true, draft: { id: String(data.id), version: Number(data.version), draft }, reply: say(!draft.ready ? "unclear" : task.doubtful ? "partly" : draft.kind) };
}

export type Choice = { item?: { place: number; id?: string; quantity?: number; remove?: boolean }; customer?: string; pay?: "cash" | "upi" | "udhaar"; amount?: number };
export type DraftResult = { ok: true; open: OpenDraft } | { ok: false; error: "signin" | "gone" | "shopData"; open?: OpenDraft };

/** A tap on the card: which item, which customer, how much, how it is paid. Works without the AI. */
export async function changeDraft(id: string, version: number, choice: Choice): Promise<DraftResult> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const [row, shop] = await Promise.all([readDraft(db, user.id, id), readShop(db, user.id)]);
  if (!shop) return { ok: false, error: "shopData" };
  if (!isOpen(row) || row.version !== version) return { ok: false, error: "gone", open: isOpen(row) ? { id: row.id, version: row.version, draft: row.payload } : undefined };

  let draft = row.payload;
  const chosen = { items: draft.kind === "sale" ? draft.items.map((i) => i.id) : [], customer: draft.customer?.id ?? null };
  if (isId(choice?.customer)) {
    const who = shop.customers.find((c) => c.id === choice.customer);
    if (who) {
      chosen.customer = who.id;
      const person = { said: who.customer_name, names: [who.customer_name], id: who.id, name: who.customer_name, balance: who.total_debt, limit: who.credit_limit, options: [], problem: null };
      draft = draft.kind === "sale" ? { ...draft, customer: person } : { ...draft, customer: person };
    }
  }
  if (draft.kind === "sale") {
    if (choice.pay && ["cash", "upi", "udhaar"].includes(choice.pay)) draft = { ...draft, pay: choice.pay };
    const at = choice.item?.place;
    if (choice.item && Number.isInteger(at) && draft.items[at!]) {
      if (choice.item.remove) {
        draft = { ...draft, items: draft.items.filter((_, i) => i !== at) };
        chosen.items.splice(at!, 1);
      } else {
        if (isId(choice.item.id)) chosen.items[at!] = choice.item.id!;
        // Typed into the card, so it is in the shop's own unit.
        if (typeof choice.item.quantity === "number" && choice.item.quantity > 0) draft = { ...draft, items: draft.items.map((line, i) => (i === at ? { ...line, asked: { quantity: choice.item!.quantity!, unit: "" } } : line)) };
      }
    }
  } else {
    if (choice.pay === "cash" || choice.pay === "upi") draft = { ...draft, pay: choice.pay };
    if (typeof choice.amount === "number" && choice.amount > 0 && choice.amount <= 10_000_000) draft = { ...draft, amount: Math.round(choice.amount * 100) / 100 };
  }
  const next = await saveNext(db, user.id, row, settle(draft, shop, chosen));
  return next ? { ok: true, open: next } : { ok: false, error: "gone" };
}

export type ConfirmResult =
  | { ok: true; kind: "sale"; billId: string; billNo: number | null; total: number }
  | { ok: true; kind: "payment"; balance: number; amount: number }
  | { ok: false; error: "signin" | "gone" | "expired" | "changed" | "notReady" | "notSaved" | "shopData"; open?: OpenDraft };

/**
 * The only way from words to a sale or a payment, and only for exactly the
 * version that was on the screen. The records are read again first: a new price,
 * less stock or another balance means the owner sees it before anything happens.
 */
export async function confirmDraft(id: string, version: number): Promise<ConfirmResult> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };
  const row = await readDraft(db, user.id, id);
  if (!row) return { ok: false, error: "gone" };

  // Pressed again, or the first answer was lost on the way: the same sale or payment, never a second one.
  if (row.kind === "sale") {
    const bill = await getBill(db, user.id, "request_id", id).catch(() => undefined);
    if (bill === undefined) return { ok: false, error: "shopData" };
    if (bill) return { ok: true, kind: "sale", billId: bill.id, billNo: bill.no, total: bill.total };
  } else {
    const { data: paid, error } = await db.from("khata_payments").select("amount,balance_after").eq("owner_id", user.id).eq("request_id", id).maybeSingle();
    if (error) return { ok: false, error: "shopData" };
    if (paid) return { ok: true, kind: "payment", balance: Number(paid.balance_after), amount: Number(paid.amount) };
  }
  if (row.done_at || row.cancelled_at) return { ok: false, error: "gone" };
  if (!isOpen(row)) return { ok: false, error: "expired" };

  const shop = await readShop(db, user.id);
  if (!shop) return { ok: false, error: "shopData" };
  const draft = settle(row.payload, shop);
  if (row.version !== version || draftKey(draft) !== draftKey(row.payload)) {
    const next = await saveNext(db, user.id, row, draft);
    return { ok: false, error: "changed", open: next ?? undefined };
  }
  if (!draft.ready) return { ok: false, error: "notReady", open: { id, version, draft } };

  const again = async (error: "changed" | "notSaved"): Promise<ConfirmResult> => {
    const fresh = await readShop(db, user.id);
    const next = fresh && await saveNext(db, user.id, row, settle(row.payload, fresh));
    return { ok: false, error, open: next ?? undefined };
  };
  if (draft.kind === "sale") {
    const result = await checkoutPos({
      requestId: id, payment: draft.pay!, customerId: draft.pay === "udhaar" ? draft.customer!.id : null,
      items: draft.items.map((line) => ({ id: line.id!, quantity: line.quantity!, price: line.price })),
    });
    if (!result.ok) return again(["stock", "price", "product", "expired", "limit", "quantity"].includes(result.error) ? "changed" : "notSaved");
    await db.from("action_drafts").update({ done_at: new Date().toISOString(), result: { bill_id: result.bill.id } }).eq("owner_id", user.id).eq("id", id);
    return { ok: true, kind: "sale", billId: result.bill.id, billNo: result.bill.no, total: result.bill.total };
  }
  const result = await recordPayment({ customerId: draft.customer.id!, amount: draft.amount!, method: draft.pay, requestId: id });
  if (!result.ok) return again(result.error === "tooMuch" ? "changed" : "notSaved");
  await db.from("action_drafts").update({ done_at: new Date().toISOString(), result: {} }).eq("owner_id", user.id).eq("id", id);
  return { ok: true, kind: "payment", balance: result.balance, amount: draft.amount! };
}

export async function dropDraft(id: string): Promise<{ ok: boolean }> {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user || !isId(id)) return { ok: false };
  const { error } = await db.from("action_drafts").update({ cancelled_at: new Date().toISOString() }).eq("owner_id", user.id).eq("id", id).is("done_at", null);
  return { ok: !error };
}
