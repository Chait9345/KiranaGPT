import { Card, CardContent } from "@/components/ui/card";
import { PosClient } from "@/components/features/PosClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export default async function PosPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in");
  }

  const { data: inv } = await supabase
    .from("inventory")
    .select("id,item_name,stock_level,price_per_unit,unit_type,barcode")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(200);

  const { data: customers } = await supabase
    .from("khatabook")
    .select("*")
    .eq("owner_id", user.id)
    .order("updated_at", { ascending: false })
    .limit(50);

  const items = (inv ?? []) as Array<Record<string, unknown>>;
  const custRows = (customers ?? []) as Array<Record<string, unknown>>;

  return (
    <Card>
      <CardContent>
        <PosClient items={items} customers={custRows} />
      </CardContent>
    </Card>
  );
}
