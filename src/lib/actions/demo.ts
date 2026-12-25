"use server";

import { redirect } from "next/navigation";

import { fillDemoShop } from "@/lib/demo-shop";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** Opens a new demo shop for this visitor only. It needs no email or password, and holds only made-up things. */
export async function openDemoShop() {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/dashboard"); // an owner who is signed in keeps their own shop

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    console.error("Demo shop not opened", error?.code);
    redirect("/demo?error=closed");
  }
  await fillDemoShop(supabase, data.user.id);
  redirect("/dashboard");
}

/** From the demo to a real, empty shop. */
export async function leaveDemoShop() {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect("/sign-up");
}
