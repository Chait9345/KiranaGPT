import { PosClient } from "@/components/features/PosClient";
import { pageTitle } from "@/lib/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

import { readPage, toProduct } from "@/lib/catalog";
import { readShop } from "@/lib/shop";

export const generateMetadata = pageTitle("nav.sell");

export default async function PosPage({ searchParams }: {
  searchParams: Promise<{ customer?: string; item?: string; quantity?: string; at?: string }>;
}) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in");
  }

  const params = await searchParams;
  const customer = typeof params.customer === "string" ? params.customer : "";
  const item = typeof params.item === "string" ? params.item : "";
  // Said out loud, like "sell 2 kg rice". It is only typed in: the owner still adds it.
  const amount = Number(params.quantity);
  const [items, customers, shop, selection, spoken] = await Promise.all([
    readPage(supabase, user.id, "inventory", "", null),
    readPage(supabase, user.id, "khatabook", "", null),
    readShop(supabase, user.id),
    customer ? readPage(supabase, user.id, "khatabook", customer, null, "customer") : null,
    item && amount > 0 && Number.isFinite(amount) ? readPage(supabase, user.id, "inventory", item, null) : null,
  ]);
  const said = spoken?.ok ? spoken.rows.map(toProduct).filter((product) => product.name === item) : [];

  return (
    <PosClient key={JSON.stringify([user.id, customer, item, params.at])} owner={user.id} shop={shop}
      items={items} customers={customers} initialQuery={item}
      spoken={said.length === 1 ? { item: said[0], quantity: amount } : undefined}
      initialCustomer={selection?.ok ? selection.rows[0] : undefined}
      missingCustomer={Boolean(customer && !(selection?.ok && selection.rows.length))} />
  );
}
