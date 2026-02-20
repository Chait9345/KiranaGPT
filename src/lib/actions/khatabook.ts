"use server";

import { revalidatePath } from "next/cache";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function addKhatabookCustomer(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const initialDebt = Number(formData.get("initial_debt") ?? 0) || 0;

  if (!name) {
    throw new Error("Missing name");
  }

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    throw new Error("Unauthenticated");
  }

  const { error } = await supabase.from("khatabook").insert({
    owner_id: userData.user.id,
    customer_name: name,
    phone_number: phone,
    total_debt: initialDebt,
  });

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/ledger");
}
