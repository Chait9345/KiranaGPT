"use server";

import { createSupabaseServerClient } from "@/lib/supabase/server";

type UploadResult =
  | { ok: true; publicUrl: string }
  | {
      ok: false;
      error: string;
    };

function decodeBase64(base64: string): Uint8Array {
  const buf = Buffer.from(base64, "base64");
  return new Uint8Array(buf);
}

export async function uploadReceiptPdf(input: {
  base64: string;
  contentType: string;
}): Promise<UploadResult> {
  const base64 = String(input.base64 ?? "").trim();
  if (!base64) return { ok: false, error: "Missing PDF data" };

  const contentType = String(input.contentType ?? "application/pdf");

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, error: "Unauthenticated" };
  }

  const ownerId = userData.user.id;
  const bytes = decodeBase64(base64);
  const filePath = `${ownerId}/${Date.now()}-receipt.pdf`;

  const { error: uploadErr } = await supabase.storage
    .from("receipts")
    .upload(filePath, bytes, { contentType, upsert: true });

  if (uploadErr) {
    return { ok: false, error: uploadErr.message };
  }

  const { data } = supabase.storage.from("receipts").getPublicUrl(filePath);
  const publicUrl = String(data.publicUrl ?? "").trim();
  if (!publicUrl) return { ok: false, error: "Failed to get public URL" };

  return { ok: true, publicUrl };
}
