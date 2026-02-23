"use server";

import { GoogleGenAI } from "@google/genai";

type VoiceIntentResult =
  | { ok: true; intent: unknown }
  | {
      ok: false;
      error: string;
    };

function describeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : "Unknown error";
}

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const withoutFences = trimmed
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/i, "")
      .trim();

    const match = withoutFences.match(/\{[\s\S]*\}/);
    if (!match) throw new Error("Gemini did not return JSON");
    return JSON.parse(match[0]);
  }
}

export async function parseVoiceIntent(transcript: string): Promise<VoiceIntentResult> {
  const text = String(transcript ?? "").trim();
  if (!text) return { ok: false, error: "Missing transcript" };

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return { ok: false, error: "Missing GEMINI_API_KEY env var" };

  try {
    const ai = new GoogleGenAI({ apiKey });

    const prompt =
      "Return STRICT JSON ONLY. No markdown, no prose.\n" +
      "Parse the user's retail voice command into intent.\n" +
      "Output format:\n" +
      "{\n" +
      '  "action": "add_stock"|"sell"|"check_stock"|"open_inventory"|"open_ledger"|"unknown",\n' +
      '  "item": string|null,\n' +
      '  "quantity": number|null,\n' +
      '  "unit": string|null\n' +
      "}\n" +
      "If unsure, set action=unknown.\n";

    const resp = await ai.models.generateContent({
      model: "gemini-1.5-flash",
      contents: [`${prompt}\nUser said: ${JSON.stringify(text)}`],
    });

    const raw = resp.text ?? "";
    const parsed = extractJson(raw);

    console.log("[voice-intent] transcript:", text);
    console.log("[voice-intent] parsed:", parsed);

    return { ok: true, intent: parsed };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}
