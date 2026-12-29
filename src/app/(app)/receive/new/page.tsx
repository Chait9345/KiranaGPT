import { redirect } from "next/navigation";

import { ReceiveClient } from "@/components/features/ReceiveClient";
import { readPage } from "@/lib/catalog";
import { pageTitle } from "@/lib/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("receive.new");

export default async function NewDeliveryPage() {
  const db = await createSupabaseServerClient();
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const [products, suppliers] = await Promise.all([
    readPage(db, user.id, "inventory", "", null),
    db.from("suppliers").select("name").eq("owner_id", user.id).order("name").limit(200),
  ]);
  if (suppliers.error) console.error("Suppliers not read", suppliers.error.code);
  return <ReceiveClient owner={user.id} products={products} suppliers={(suppliers.data ?? []).map((row) => String(row.name))} />;
}
