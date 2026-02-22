"use server";

import { GoogleGenAI } from "@google/genai";
import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

type ParsedItems = {
  items: Array<{
    item_name: string;
    stock_level: number;
    price_per_unit: number;
    unit_type: string;
  }>;
};

function parseDataUrl(base64OrDataUrl: string): { data: string; mimeType: string } {
  if (base64OrDataUrl.startsWith("data:")) {
    const match = base64OrDataUrl.match(/^data:([^;]+);base64,(.*)$/);
    if (!match) return { data: base64OrDataUrl, mimeType: "image/jpeg" };
    return { mimeType: match[1], data: match[2] };
  }

  return { data: base64OrDataUrl, mimeType: "image/jpeg" };
}

function coerceResult(input: unknown): ParsedItems {
  const obj = (input ?? {}) as Partial<ParsedItems>;
  const items = Array.isArray(obj.items) ? obj.items : [];

  return {
    items: items.map((it) => {
      const raw = (it ?? {}) as Record<string, unknown>;
      const item_name =
        typeof raw.item_name === "string"
          ? raw.item_name
          : typeof raw.name === "string"
            ? raw.name
            : "";
      const stock_level =
        typeof raw.stock_level === "number"
          ? raw.stock_level
          : Number(raw.stock_level ?? raw.qty ?? 0) || 0;
      const price_per_unit =
        typeof raw.price_per_unit === "number"
          ? raw.price_per_unit
          : Number(raw.price_per_unit ?? raw.price ?? 0) || 0;
      const unit_type = typeof raw.unit_type === "string" ? raw.unit_type : "";

      return { item_name, stock_level, price_per_unit, unit_type };
    }),
  };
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

    try {
      return JSON.parse(withoutFences);
    } catch {
      const match = withoutFences.match(/\{[\s\S]*\}/);
      if (!match) throw new Error("Gemini did not return JSON");
      return JSON.parse(match[0]);
    }
  }
}

export async function processImage(base64Image: string): Promise<ParsedItems> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY env var");
  }

  const { data: imageData, mimeType } = parseDataUrl(base64Image);

  const ai = new GoogleGenAI({ apiKey });

  const systemInstruction =
    "Analyze this retail note. For every item, extract the name, the weight/quantity (e.g., 1kg), and the price. Return a JSON array: { items: [{ item_name: string, stock_level: number, price_per_unit: number, unit_type: string }] }. Ensure you capture the quantity even if it is handwritten messy.";

  const response = await ai.models.generateContent({
    model: "gemini-1.5-flash",
    contents: [
      "Extract items from this image.",
      {
        inlineData: {
          data: imageData,
          mimeType,
        },
      },
    ],
    config: {
      systemInstruction,
    },
  });

  const text = response.text ?? "";
  const parsed = extractJson(text);
  return coerceResult(parsed);
}

export async function confirmInventoryItems(items: ParsedItems["items"]) {
  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    throw new Error("Unauthenticated");
  }

  const userId = userData.user.id;
  const rows = (items ?? [])
    .filter((it) => it.item_name.trim().length > 0)
    .map((it) => {
      const stock_level = Number(it.stock_level ?? 0) || 0;
      const price_per_unit = Number(it.price_per_unit ?? 0) || 0;

      return {
        owner_id: userId,
        item_name: it.item_name,
        stock_level,
        price_per_unit,
        unit_type: it.unit_type ?? "",
      };
    });

  if (rows.length === 0) return;

  const { error } = await supabase.from("inventory").insert(rows);
  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/inventory");
}
