import Groq from "groq-sdk";

// Shared AI calling helper for all four AI features (Smart Scan, voice
// commands, insights, and the shop assistant chat). Centralized here
// instead of duplicated per-file so there's one place to change model
// choice, timeouts, and error/JSON handling.
//
// Uses Groq (https://console.groq.com) instead of a paid API: it has a
// genuine free tier (no card required) and is OpenAI-compatible under
// the hood, so this file is the only place that knows the request/
// response shape - call sites just pass system/content/kind.

// Fast, free-tier text models. gpt-oss-120b first for quality, with a
// Llama fallback in case it's temporarily unavailable/overloaded.
const DEFAULT_TEXT_MODELS = ["openai/gpt-oss-120b", "llama-3.3-70b-versatile"];

// Only one multimodal model is currently offered on Groq (Llama 4 Scout
// was deprecated in favor of this), so there's no fallback list here.
const DEFAULT_VISION_MODEL = "qwen/qwen3.6-27b";

function getClient(): Groq {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GROQ_API_KEY env var");
  }
  return new Groq({ apiKey });
}

function textModelCandidates(): string[] {
  const preferred = String(process.env.GROQ_MODEL ?? "").trim();
  return [preferred, ...DEFAULT_TEXT_MODELS].filter(Boolean);
}

type ContentBlock =
  | { type: "text"; text: string }
  | { type: "image"; source: { type: "base64"; media_type: string; data: string } };

// Call sites describe images the same way regardless of provider; this
// is the one place that translates into Groq/OpenAI's `image_url` shape.
function toGroqContent(content: string | ContentBlock[]): unknown {
  if (typeof content === "string") return content;

  return content.map((block) => {
    if (block.type === "text") {
      return { type: "text", text: block.text };
    }
    return {
      type: "image_url",
      image_url: { url: `data:${block.source.media_type};base64,${block.source.data}` },
    };
  });
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return await Promise.race([
    promise,
    new Promise<never>((_, reject) => setTimeout(() => reject(new Error(`${label} timed out`)), timeoutMs)),
  ]);
}

/**
 * Calls the model with a single user turn, trying each candidate model
 * in order until one succeeds (handles a model being temporarily
 * unavailable/overloaded without failing the whole request).
 */
export async function askAI(input: {
  system?: string;
  content: string | ContentBlock[];
  kind?: "text" | "vision";
  /** Forces response_format: json_object. Only use with prompts that ask for a JSON *object* (not a bare array). */
  json?: boolean;
  maxTokens?: number;
  timeoutMs?: number;
}): Promise<string> {
  const client = getClient();
  const models = input.kind === "vision" ? [DEFAULT_VISION_MODEL] : textModelCandidates();

  type ChatResponse = { choices?: Array<{ message?: { content?: string | null } }> };

  const messages: Array<{ role: "system" | "user"; content: unknown }> = [];
  if (input.system) messages.push({ role: "system", content: input.system });
  messages.push({ role: "user", content: toGroqContent(input.content) });

  let lastErr: unknown = null;
  for (const model of models) {
    try {
      const params: Record<string, unknown> = {
        model,
        max_completion_tokens: input.maxTokens ?? 1024,
        messages,
      };

      if (input.json) {
        params.response_format = { type: "json_object" };
      }

      // qwen3.6-27b and the gpt-oss models are "reasoning" models that
      // burn tokens/time on hidden thinking before the real answer -
      // Qwen inlines that thinking straight into `content` by default,
      // which both slows requests down enough to time out and can push
      // the actual answer past the token budget entirely. Dial reasoning
      // down/off for the models that support it. Llama (the text
      // fallback) isn't a reasoning model and doesn't accept these
      // params, so it's left alone.
      if (model === "qwen/qwen3.6-27b") {
        params.reasoning_effort = "none";
      } else if (model.startsWith("openai/gpt-oss")) {
        params.reasoning_effort = "low";
      }

      const createPromise = client.chat.completions.create(params as never) as unknown as Promise<ChatResponse>;

      const response = await withTimeout(createPromise, input.timeoutMs ?? 20000, "Groq request");
      const text = (response.choices?.[0]?.message?.content ?? "").trim();

      if (text) return text;
      lastErr = new Error("Groq returned an empty response");
    } catch (e) {
      lastErr = e;
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error("Groq request failed");
}

/** Parses JSON out of a model response, tolerating markdown code fences. */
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
      if (!match) throw new Error("Model did not return JSON");
      return JSON.parse(match[0]);
    }
  }
}

export function describeError(e: unknown): string {
  if (e instanceof Error) return e.message;
  return typeof e === "string" ? e : "Unknown error";
}
