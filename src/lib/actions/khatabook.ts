"use server";

import { revalidatePath } from "next/cache";

import { parseCustomerEdit, parseNewCustomer, type FormError } from "@/lib/forms";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CustomerState = { ok: boolean; error?: FormError | "signin" | "notSaved" };

function refreshCustomerScreens() {
  for (const path of ["/dashboard", "/pos", "/ledger", "/insights"]) revalidatePath(path);
}

export async function addKhatabookCustomer(_previous: CustomerState, formData: FormData): Promise<CustomerState> {
  const customer = parseNewCustomer(formData);
  if (!customer.ok) return customer;

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const { error } = await supabase.from("khatabook").insert({ owner_id: user.id, ...customer.value });
  if (error) {
    console.error("Customer not added", error.code);
    return { ok: false, error: "notSaved" };
  }
  refreshCustomerScreens();
  return { ok: true };
}

export async function updateKhatabookCustomer(_previous: CustomerState, formData: FormData): Promise<CustomerState> {
  const id = String(formData.get("id") ?? "").trim();
  const customer = parseCustomerEdit(formData);
  if (!customer.ok) return customer;

  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const { data: updated, error } = await supabase.from("khatabook").update(customer.value)
    .eq("id", id).eq("owner_id", user.id).select("id").maybeSingle();
  if (error || !updated) {
    console.error("Customer not updated", error?.code);
    return { ok: false, error: "notSaved" };
  }
  refreshCustomerScreens();
  return { ok: true };
}
