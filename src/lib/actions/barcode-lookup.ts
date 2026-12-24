"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

// Suggests a name for a barcode the shop has never sold, from Open Food Facts: a
// free public product list. It has no prices, and many Indian packs are missing.

export type BarcodeLookupResult =
  | { ok: true; found: true; name: string; brand: string; imageUrl: string | null }
  | { ok: true; found: false }
  | { ok: false; error: string };

type OpenFoodFactsResponse = {
  status?: number;
  product?: {
    product_name?: string;
    product_name_en?: string;
    brands?: string;
    image_front_small_url?: string;
  };
};

export async function lookupBarcode(code: string): Promise<BarcodeLookupResult> {
  const barcode = String(code ?? "").trim();
  if (!/^\d{6,14}$/.test(barcode)) {
    return { ok: false, error: "That doesn't look like a product barcode." };
  }
  const { data: { user } } = await (await createSupabaseServerClient()).auth.getUser();
  if (!user) return { ok: false, error: "Sign in first." };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(
      `https://world.openfoodfacts.org/api/v2/product/${barcode}.json?fields=product_name,product_name_en,brands,image_front_small_url`,
      {
        signal: controller.signal,
        cache: "no-store",
        headers: {
          // Open Food Facts asks API consumers to identify themselves.
          "User-Agent": "KiranaGPT-KiranaStoreApp/1.0 (+https://github.com/Chait9345/KiranaGPT)",
        },
      },
    );

    if (!res.ok) {
      return { ok: false, error: `Lookup failed (HTTP ${res.status})` };
    }

    const data = (await res.json()) as OpenFoodFactsResponse;
    const name = String(data.product?.product_name_en ?? data.product?.product_name ?? "").trim();

    if (data.status !== 1 || !name) {
      return { ok: true, found: false };
    }

    return {
      ok: true,
      found: true,
      name,
      brand: String(data.product?.brands ?? "").split(",")[0]?.trim() ?? "",
      imageUrl: data.product?.image_front_small_url ?? null,
    };
  } catch {
    return { ok: false, error: "Couldn't reach the product database - enter details manually." };
  } finally {
    clearTimeout(timeout);
  }
}
