"use server";

import { aiErrorCode, hearAI, type AiErrorCode } from "@/lib/ai";
import { logAi, requireAiAccess } from "@/lib/ai-access";

/** 15 seconds is about 100 KB. */
const MOST_BYTES = 1_500_000;

/** Speech to text for iPhones. The sound is passed on and never stored or logged. */
export async function hearSentence(form: FormData): Promise<{ ok: true; text: string } | { ok: false; error: AiErrorCode | "signin" }> {
  const access = await requireAiAccess();
  if (!access.ok) return access;
  const sound = form.get("sound");
  if (!(sound instanceof Blob) || !sound.size || sound.size > MOST_BYTES || !/^(audio|video)\/(mp4|webm|ogg|aac|x-m4a)/.test(sound.type)) return { ok: false, error: "aiFailed" };
  try {
    return { ok: true, text: await hearAI(sound, form.get("lang") === "hi", logAi(access, "voice")) };
  } catch (error) {
    return { ok: false, error: aiErrorCode(error) };
  }
}
