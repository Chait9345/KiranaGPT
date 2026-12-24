import { PosClient } from "@/components/features/PosClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

import { readPage } from "@/lib/catalog";
import { readShop } from "@/lib/shop";

export default async function PosPage({ searchParams }: {
  searchParams: Promise<{ customer?: string; item?: string }>;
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
  const [items, customers, shop, selection] = await Promise.all([
    readPage(supabase, user.id, "inventory", "", null),
    readPage(supabase, user.id, "khatabook", "", null),
    readShop(supabase, user.id),
    customer ? readPage(supabase, user.id, "khatabook", customer, null, "customer") : null,
  ]);

  return (
    <PosClient key={JSON.stringify([user.id, customer, item])} owner={user.id} shop={shop}
      items={items} customers={customers} initialQuery={item}
      initialCustomer={selection?.ok ? selection.rows[0] : undefined}
      missingCustomer={Boolean(customer && !(selection?.ok && selection.rows.length))} />
  );
}
