"use server";

import { askClaude, extractJson, describeError } from "@/lib/anthropic";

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
    const raw = await askClaude({
      system:
        "Return STRICT JSON ONLY. No markdown, no prose.\n" +
        "Parse the user's retail voice command into intent.\n" +
        "Output format:\n" +
        "{\n" +
        '  "action": "add_stock"|"sell"|"check_stock"|"open_inventory"|"open_ledger"|"unknown",\n' +
        '  "item": string|null,\n' +
        '  "quantity": number|null,\n' +
        '  "unit": string|null\n' +
        "}\n" +
        "If unsure, set action=unknown.",
      content: `User said: ${JSON.stringify(text)}`,
      maxTokens: 256,
    });

    const parsed = extractJson(raw);
    return { ok: true, intent: parsed };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}
