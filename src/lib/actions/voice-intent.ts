"use server";

import { aiErrorCode, type AiErrorCode } from "@/lib/ai";
import { logAi, requireAiAccess } from "@/lib/ai-access";
import { quantityText } from "@/lib/quantity";
import { readStock } from "@/lib/shop-data";
import { spokenItems, spokenQuantity } from "@/lib/voice";
import { understand, type VoiceAction } from "@/lib/voice-ai";

export type VoiceIntent = {
  action: VoiceAction;
  /** The item in the owner's own words, and a word that finds it with search. */
  item: string;
  search: string;
  /** Items in the shop that fit, best first. Never picked for the owner when there are more. */
  matches: Array<{ id: string; name: string; left: string; price: number }>;
  /** In the item's own unit when exactly one item fits. */
  quantity: number | null;
  unit: string;
};
type VoiceIntentResult = { ok: true; intent: VoiceIntent } | { ok: false; error: AiErrorCode | "signin" | "shopData" };

export async function parseVoiceIntent(transcript: string): Promise<VoiceIntentResult> {
  const heard = String(transcript ?? "").trim().slice(0, 200);
  const nothing: VoiceIntent = { action: "unknown", item: "", search: "", matches: [], quantity: null, unit: "" };
  if (!heard) return { ok: true, intent: nothing };

  const access = await requireAiAccess();
  if (!access.ok) return access;

  try {
    const [{ action, item, names, quantity, unit }, items] = await Promise.all([understand(heard, logAi(access, "voice")), readStock(access.db, access.user.id)]);
    if (!["add_stock", "sell", "check_stock"].includes(action)) return { ok: true, intent: { ...nothing, action } };
    if (!items) return { ok: false, error: "shopData" };

    const found = spokenItems([item, ...names], items.map((i) => ({ ...i, name: i.item_name })));
    const one = found.length === 1 ? found[0] : null;
    // The search box looks for these letters in the name, so it gets the word that is really there.
    const search = one?.name ?? [item, ...names].find((name) => name && found.some((i) => i.name.toLowerCase().includes(name.toLowerCase()))) ?? found[0]?.name ?? item;
    return {
      ok: true,
      intent: {
        action, item: item || names[0] || "", search, unit,
        matches: found.map((i) => ({ id: i.id, name: i.name, left: quantityText(i.stock_level, i.unit_type), price: i.price_per_unit })),
        quantity: one ? spokenQuantity(quantity, unit, one.unit_type) : quantity,
      },
    };
  } catch (error) {
    return { ok: false, error: aiErrorCode(error) };
  }
}
