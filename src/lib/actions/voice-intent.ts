"use server";

import { aiErrorCode, askAI, extractJson, type AiErrorCode } from "@/lib/ai";
import { requireAiAccess } from "@/lib/ai-access";
import { getLocale } from "@/lib/i18n/server";

const ACTIONS = ["add_stock", "sell", "check_stock", "open_inventory", "open_ledger", "unknown"] as const;

export type VoiceIntent = { action: (typeof ACTIONS)[number]; item: string; quantity: number | null; unit: string };
type VoiceIntentResult = { ok: true; intent: VoiceIntent } | { ok: false; error: AiErrorCode | "signin" };

export async function parseVoiceIntent(transcript: string): Promise<VoiceIntentResult> {
  const text = String(transcript ?? "").trim().slice(0, 200);
  if (!text) return { ok: true, intent: { action: "unknown", item: "", quantity: null, unit: "" } };

  const access = await requireAiAccess();
  if (!access.ok) return access;

  try {
    const locale = await getLocale();
    const raw = extractJson(await askAI({
      json: true,
      system:
        "Turn a shopkeeper's spoken command into JSON. " +
        (locale === "hi" ? "It is probably Hindi or Hinglish. " : "It is probably Indian English. ") +
        `Reply with one JSON object: {"action": one of ${JSON.stringify(ACTIONS)}, "item": string or null, "quantity": number or null, "unit": string or null}. ` +
        "Use \"unknown\" when unsure.",
      text: JSON.stringify(text),
      maxTokens: 512,
      timeoutMs: 15_000,
    })) as Record<string, unknown>;

    const action = ACTIONS.find((a) => a === raw?.action) ?? "unknown";
    const quantity = Number(raw?.quantity);
    return {
      ok: true,
      intent: {
        action,
        item: typeof raw?.item === "string" ? raw.item.trim().slice(0, 80) : "",
        quantity: raw?.quantity != null && Number.isFinite(quantity) && quantity > 0 ? quantity : null,
        unit: typeof raw?.unit === "string" ? raw.unit.trim().slice(0, 20) : "",
      },
    };
  } catch (error) {
    return { ok: false, error: aiErrorCode(error) };
  }
}
