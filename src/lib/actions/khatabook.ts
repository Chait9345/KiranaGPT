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

  revalidatePath("/dashboard");
  revalidatePath("/pos");
  revalidatePath("/ledger");
}

export type UpdateCustomerState = { ok: boolean; error?: string };

export async function updateKhatabookCustomer(
  _prevState: UpdateCustomerState,
  formData: FormData,
): Promise<UpdateCustomerState> {
  const id = String(formData.get("id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();
  const rawLimit = String(formData.get("credit_limit") ?? "").trim();
  const creditLimit = Number(rawLimit);
  if (!rawLimit || !Number.isFinite(creditLimit) || creditLimit < 0) {
    return { ok: false, error: "Enter a non-negative credit limit" };
  }

  if (!id) return { ok: false, error: "Missing customer id" };
  if (!name) return { ok: false, error: "Name is required" };

  const supabase = await createSupabaseServerClient();
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) {
    return { ok: false, error: "Unauthenticated" };
  }

  const { data: updated, error } = await supabase
    .from("khatabook")
    .update({ customer_name: name, phone_number: phone, credit_limit: creditLimit })
    .eq("id", id)
    .eq("owner_id", userData.user.id)
    .select("id").maybeSingle();

  if (error) {
    return { ok: false, error: "Could not save customer. Please retry." };
  }

  if (!updated) return { ok: false, error: "Customer no longer available." };
  revalidatePath("/pos");
  revalidatePath("/ledger");
  revalidatePath("/dashboard");
  return { ok: true };
}
