"use server";

import { revalidatePath } from "next/cache";

import { customerFields, type Row } from "@/lib/catalog";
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

  const { error } = await supabase.from("khatabook").insert({ owner_id: user.id, ...customer.value, offers_since: formData.get("offers") === "on" ? new Date().toISOString() : null });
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

  // The day they said yes stays the day they said yes.
  const { data: before } = await supabase.from("khatabook").select("offers_since").eq("id", id).eq("owner_id", user.id).maybeSingle();
  const offers_since = formData.get("offers") === "on" ? before?.offers_since ?? new Date().toISOString() : null;
  const { data: updated, error } = await supabase.from("khatabook").update({ ...customer.value, offers_since })
    .eq("id", id).eq("owner_id", user.id).select("id").maybeSingle();
  if (error || !updated) {
    console.error("Customer not updated", error?.code);
    return { ok: false, error: "notSaved" };
  }
  refreshCustomerScreens();
  return { ok: true };
}

export type NewBuyer = { ok: true; customer: Row; known: boolean } | { ok: false; error: NonNullable<CustomerState["error"]> };

/** Added at the counter, while making a bill. Someone with the same phone number is already a customer, so they are used instead. */
export async function addBuyer(form: FormData): Promise<NewBuyer> {
  const customer = parseNewCustomer(form);
  if (!customer.ok) return customer;
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) return { ok: false, error: "signin" };

  const digits = customer.value.phone_number.replace(/\D/g, "").slice(-10);
  if (digits.length === 10) {
    const { data } = await db.from("khatabook").select(customerFields).eq("owner_id", user.id).ilike("phone_number", `%${digits.slice(-3)}`).limit(500).overrideTypes<Row[], { merge: false }>();
    // Saved numbers can have spaces or +91 in them.
    const known = data?.find((row) => String(row.phone_number ?? "").replace(/\D/g, "").slice(-10) === digits);
    if (known) return { ok: true, customer: known, known: true };
  }
  const { data, error } = await db.from("khatabook").insert({ owner_id: user.id, ...customer.value, offers_since: form.get("offers") === "on" ? new Date().toISOString() : null }).select(customerFields).single<Row>();
  if (error) {
    console.error("Customer not added", error.code);
    return { ok: false, error: "notSaved" };
  }
  refreshCustomerScreens();
  return { ok: true, customer: data, known: false };
}
