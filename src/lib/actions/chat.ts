"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { askAI, describeError } from "@/lib/ai";
import { getLocale } from "@/lib/i18n/server";
import { aiLanguageInstruction } from "@/lib/i18n/dictionary";

export type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type ChatResult = { ok: true; reply: string } | { ok: false; error: string };

// Keep the context window bounded so a long-running conversation
// doesn't balloon the prompt (and the bill) on every turn.
const MAX_HISTORY_TURNS = 8;

export async function askShopAssistant(history: ChatMessage[], message: string): Promise<ChatResult> {
  const text = String(message ?? "").trim();
  if (!text) return { ok: false, error: "Message is empty" };
  if (text.length > 500) return { ok: false, error: "Please keep questions under 500 characters" };

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return { ok: false, error: "Unauthenticated" };

  const ownerId = userData.user.id;

  // Bounded, owner-scoped snapshot of the shop's own data - same shape
  // and limits as the Insights page, so this doesn't introduce a new
  // cross-tenant data-access pattern to get wrong.
  const [inventoryRes, khatabookRes, transactionsRes] = await Promise.all([
    supabase
      .from("inventory")
      .select("item_name,stock_level,unit_type,price_per_unit")
      .eq("owner_id", ownerId)
      .limit(300),
    supabase
      .from("khatabook")
      .select("customer_name,phone_number,total_debt,credit_limit")
      .eq("owner_id", ownerId)
      .limit(300),
    supabase
      .from("transactions")
      .select("item_name,quantity,amount,payment_status,created_at")
      .eq("owner_id", ownerId)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);

  const dataPayload = {
    inventory: inventoryRes.data ?? [],
    khatabook: khatabookRes.data ?? [],
    recent_transactions: transactionsRes.data ?? [],
  };

  const boundedHistory = (history ?? []).slice(-MAX_HISTORY_TURNS);
  const conversationText = boundedHistory
    .map((m) => `${m.role === "user" ? "Shopkeeper" : "Assistant"}: ${m.content}`)
    .join("\n");

  const locale = await getLocale();

  const system =
    "You are the in-app assistant for KiranaGPT, used by the owner of a small Indian kirana (grocery) store. " +
    "Answer questions about their OWN shop using only the JSON data given to you - their inventory, their udhaar/khatabook customers, and their recent transactions. " +
    "Keep answers short: a couple of sentences, or a brief list. Use rupee formatting like ₹12,000. " +
    "If asked to change something (add stock, record a sale, edit a customer), tell them which screen does that (Inventory, POS, or Ledger) instead of pretending you did it. " +
    "If the data doesn't answer the question, say so plainly instead of guessing. " +
    aiLanguageInstruction[locale];

  const prompt =
    `Shop data (JSON):\n${JSON.stringify(dataPayload)}\n\n` +
    (conversationText ? `Conversation so far:\n${conversationText}\n\n` : "") +
    `Shopkeeper: ${text}`;

  try {
    const reply = await askAI({ system, content: prompt, maxTokens: 512, timeoutMs: 20000 });
    if (!reply) return { ok: false, error: "The assistant didn't return a response - try again." };
    return { ok: true, reply };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}
