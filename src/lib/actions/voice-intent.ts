"use server";

import { askAI, extractJson, describeError } from "@/lib/ai";
import { getLocale } from "@/lib/i18n/server";

type VoiceIntentResult =
  | { ok: true; intent: unknown }
  | {
      ok: false;
      error: string;
    };

export async function parseVoiceIntent(transcript: string): Promise<VoiceIntentResult> {
  const text = String(transcript ?? "").trim();
  if (!text) return { ok: false, error: "Missing transcript" };

  try {
    const locale = await getLocale();

    const raw = await askAI({
      json: true,
      system:
        "Return STRICT JSON ONLY. No markdown, no prose.\n" +
        "Parse the user's retail voice command into intent. " +
        (locale === "hi"
          ? "The transcript will likely be in Hindi (Devanagari script) or Hinglish.\n"
          : "The transcript will likely be in English.\n") +
        "Output format:\n" +
        "{\n" +
        '  "action": "add_stock"|"sell"|"check_stock"|"open_inventory"|"open_ledger"|"unknown",\n' +
        '  "item": string|null,\n' +
        '  "quantity": number|null,\n' +
        '  "unit": string|null\n' +
        "}\n" +
        "If unsure, set action=unknown.",
      content: `User said: ${JSON.stringify(text)}`,
      maxTokens: 512,
    });

    const parsed = extractJson(raw);
    return { ok: true, intent: parsed };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}
