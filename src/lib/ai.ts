import Groq from "groq-sdk";

// The only file that knows which AI provider and models we use. Models retire
// often, so both can be changed in the environment without touching code.
// Checked against console.groq.com/docs on 24 December 2026.
const TEXT_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];
const VISION_MODEL = "qwen/qwen3.8-27b";

export type AiErrorCode = "aiSetup" | "aiBusy" | "aiTimeout" | "aiFailed";

/** Carries a safe code for the screen. Details stay in the server log. */
export class AiError extends Error {
  readonly code: AiErrorCode;
  constructor(code: AiErrorCode) {
    super(code);
    this.code = code;
  }
}

export const aiErrorCode = (error: unknown): AiErrorCode => (error instanceof AiError ? error.code : "aiFailed");

function models(kind: "text" | "vision"): string[] {
  const chosen = String((kind === "vision" ? process.env.GROQ_VISION_MODEL : process.env.GROQ_MODEL) ?? "").trim();
  return [...new Set([chosen, ...(kind === "vision" ? [VISION_MODEL] : TEXT_MODELS)].filter(Boolean))];
}

// Reasoning models spend tokens on hidden thinking before they answer. Reading
// a bill or a short question does not need it, and it causes timeouts.
function reasoning(model: string, think: boolean): Record<string, string> {
  if (model.startsWith("qwen/")) return { reasoning_effort: "none" };
  if (model.startsWith("openai/gpt-oss")) return { reasoning_effort: think ? "medium" : "low" };
  return {};
}

/** How a call went. Never the words in it. */
export type AiCall = { model: string | null; ms: number; ok: boolean; problem?: AiErrorCode; tokensIn?: number; tokensOut?: number };

type AskInput = {
  system: string;
  text: string;
  /** data: URL of a JPEG, PNG or WebP image. */
  image?: string;
  /** Ask for a JSON object, or for one that follows this schema exactly. */
  json?: true | { name: string; schema: Record<string, unknown> };
  /** For choosing and explaining, where a second more is worth a better answer. */
  think?: boolean;
  maxTokens?: number;
  /** Total time for all attempts together. */
  timeoutMs?: number;
  log?: (call: AiCall) => void;
};

/** Free plans allow only a few photos a minute. The provider says how long to wait, for example 17 s. */
function waitFor(error: unknown): number {
  const headers = (error as { headers?: Headers | Record<string, string> })?.headers;
  const seconds = Number(headers instanceof Headers ? headers.get("retry-after") : headers?.["retry-after"]);
  return Number.isFinite(seconds) && seconds > 0 ? (seconds + 0.5) * 1000 : Infinity;
}

export async function askAI(input: AskInput): Promise<string> {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) throw new AiError("aiSetup");
  const client = new Groq({ apiKey, maxRetries: 0 });

  const started = Date.now();
  const deadline = started + (input.timeoutMs ?? 20_000);
  const user = input.image
    ? [{ type: "text", text: input.text }, { type: "image_url", image_url: { url: input.image } }]
    : input.text;

  let code: AiErrorCode = "aiFailed";
  const queue = models(input.image ? "vision" : "text");
  let waits = 0;
  for (let i = 0; i < queue.length; i++) {
    const model = queue[i];
    const left = deadline - Date.now();
    if (left < 1_500) break;
    try {
      const response = (await client.chat.completions.create({
        model,
        max_completion_tokens: input.maxTokens ?? 1024,
        messages: [{ role: "system", content: input.system }, { role: "user", content: user }],
        // The same bill or question should give the same answer every time.
        temperature: 0,
        ...reasoning(model, input.think === true),
        ...(input.json === true ? { response_format: { type: "json_object" } } : {}),
        ...(typeof input.json === "object"
          ? { response_format: { type: "json_schema", json_schema: { ...input.json, strict: true } } }
          : {}),
      } as never, { timeout: left })) as unknown as { choices?: Array<{ message?: { content?: string | null } }>; usage?: { prompt_tokens?: number; completion_tokens?: number } };
      const text = (response.choices?.[0]?.message?.content ?? "").trim();
      if (text) {
        input.log?.({ model, ms: Date.now() - started, ok: true, tokensIn: response.usage?.prompt_tokens, tokensOut: response.usage?.completion_tokens });
        return text;
      }
      console.error("AI returned nothing", model);
    } catch (error) {
      const status = (error as { status?: number })?.status;
      const name = error instanceof Error ? error.name : "unknown";
      console.error("AI request failed", model, status ?? name);
      code = status === 429 ? "aiBusy" : /timeout/i.test(name) || /timed out/i.test(String(error)) ? "aiTimeout" : "aiFailed";
      // Every model is busy. Wait, when there is still time for an answer after it.
      const pause = status === 429 && i === queue.length - 1 && waits < 2 ? waitFor(error) : Infinity;
      if (Date.now() + pause + 8_000 < deadline) {
        waits++;
        await new Promise((resolve) => setTimeout(resolve, pause));
        i--;
      }
    }
  }
  const spare = input.image ? null : await askSpare(input, deadline);
  if (spare) {
    input.log?.({ model: spare.model, ms: Date.now() - started, ok: true });
    return spare.text;
  }
  input.log?.({ model: null, ms: Date.now() - started, ok: false, problem: code });
  throw new AiError(code);
}

/**
 * A second provider for when the first one is full. Any service with the same kind
 * of chat address works. Off until BACKUP_AI_URL, BACKUP_AI_KEY and BACKUP_AI_MODEL
 * are set on the server.
 */
async function askSpare(input: AskInput, deadline: number): Promise<{ model: string; text: string } | null> {
  const { BACKUP_AI_URL: url, BACKUP_AI_KEY: key, BACKUP_AI_MODEL: model } = process.env;
  const left = deadline - Date.now();
  if (!url || !key || !model || left < 1_500) return null;
  try {
    const shape = typeof input.json === "object" ? ` Answer only with JSON that follows this schema: ${JSON.stringify(input.json.schema)}` : "";
    const res = await fetch(url, {
      method: "POST", signal: AbortSignal.timeout(left), headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({ model, temperature: 0, max_tokens: input.maxTokens ?? 1024, messages: [{ role: "system", content: input.system + shape }, { role: "user", content: input.text }], ...(input.json ? { response_format: { type: "json_object" } } : {}) }),
    });
    if (!res.ok) {
      console.error("Backup AI failed", res.status);
      return null;
    }
    const text = String(((await res.json()) as { choices?: Array<{ message?: { content?: string } }> }).choices?.[0]?.message?.content ?? "").trim();
    return text ? { model, text } : null;
  } catch {
    console.error("Backup AI failed");
    return null;
  }
}

/** Parses JSON out of a model response, tolerating markdown code fences. */
export function extractJson(text: string): unknown {
  const bare = text.trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
  try {
    return JSON.parse(bare);
  } catch {
    const start = bare.search(/[[{]/);
    const end = Math.max(bare.lastIndexOf("}"), bare.lastIndexOf("]"));
    if (start < 0 || end <= start) throw new AiError("aiFailed");
    try {
      return JSON.parse(bare.slice(start, end + 1));
    } catch {
      throw new AiError("aiFailed");
    }
  }
}
