import { Card, CardContent } from "@/components/ui/card";
import { PosClient } from "@/components/features/PosClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

import { readPage } from "@/lib/catalog";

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
  const [items, customers, selection] = await Promise.all([
    readPage(supabase, user.id, "inventory", "", null),
    readPage(supabase, user.id, "khatabook", "", null),
    customer ? readPage(supabase, user.id, "khatabook", customer, null, "customer") : null,
  ]);

  return (
    <Card>
      <CardContent>
        <PosClient key={JSON.stringify([user.id, customer, item])}
          items={items} customers={customers} initialQuery={item}
          initialCustomer={selection?.ok ? selection.rows[0] : undefined}
          missingCustomer={Boolean(customer && !(selection?.ok && selection.rows.length))} />
      </CardContent>
    </Card>
  );
}
