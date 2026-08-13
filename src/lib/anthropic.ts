import Anthropic from "@anthropic-ai/sdk";

// Shared Claude calling helper for all four AI features (Smart Scan,
// voice commands, insights, and the shop assistant chat). Centralized
// here instead of duplicated per-file so there's one place to change
// model choice, timeouts, and error/JSON handling.

// Cheapest/fastest first, since most calls here are small structured
// tasks (parse a voice command, format a few insights) rather than
// deep reasoning. Smart Scan overrides this with a vision-first list
// since handwriting OCR benefits more from a stronger model.
const DEFAULT_TEXT_MODELS = ["claude-haiku-4-5-20251001", "claude-sonnet-5"];
const DEFAULT_VISION_MODELS = ["claude-sonnet-5", "claude-haiku-4-5-20251001"];

function getClient(): Anthropic {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("Missing ANTHROPIC_API_KEY env var");
  }
  return new Anthropic({ apiKey });
}

function modelCandidates(kind: "text" | "vision"): string[] {
  const preferred = String(process.env.ANTHROPIC_MODEL ?? "").trim();
  const defaults = kind === "vision" ? DEFAULT_VISION_MODELS : DEFAULT_TEXT_MODELS;
  return [preferred, ...defaults].filter(Boolean);
}

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return await Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs)),
  ]);
}

/**
 * Calls Claude with a single user turn, trying each candidate model in
 * order until one succeeds (handles a model being temporarily
 * unavailable/overloaded without failing the whole request).
 */
export async function askClaude(input: {
  system?: string;
  content: string | ContentBlock[];
  kind?: "text" | "vision";
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const client = getClient();
  const models = modelCandidates(input.kind ?? "text");

  type MessageResponse = { content: Array<{ type: string; text?: string }> };

  let lastErr: unknown = null;
  for (const model of models) {
    try {
      const createPromise = client.messages.create({
        model,
        max_tokens: input.maxTokens ?? 1024,
        system: input.system,
        messages: [{ role: "user", content: input.content as never }],
      }) as unknown as Promise<MessageResponse>;

      const response = await withTimeout(createPromise, input.timeoutMs ?? 20000, "Claude request");

      const text = response.content
        .filter((block) => block.type === "text")
        .map((block) => block.text ?? "")
        .join("\n")
        .trim();

      if (text) return text;
      lastErr = new Error("Claude returned an empty response");
    } catch (e) {
      lastErr = e;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("Claude request failed");
}

/** Parses JSON out of a Claude response, tolerating markdown code fences. */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const withoutFences = trimmed
      .replace(/^```(?:json)?/i, "")
      .replace(/```$/i, "")
      .trim();

    try {
      return JSON.parse(withoutFences);
    } catch {
      const objMatch = withoutFences.match(/\{[\s\S]*\}/);
      const arrMatch = withoutFences.match(/\[[\s\S]*\]/);
      const match = arrMatch && (!objMatch || arrMatch.index! < objMatch.index!) ? arrMatch : objMatch;
      if (!match) throw new Error("Claude did not return JSON");
      return JSON.parse(match[0]);
    }
  }
}

export function describeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : "Unknown error";
}
