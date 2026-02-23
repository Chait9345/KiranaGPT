import { Card, CardContent } from "@/components/ui/card";
import { PosClient } from "@/components/features/PosClient";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function PosPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: inv } = user
    ? await supabase
        .from("inventory")
        .select("id,item_name,stock_level,price_per_unit,unit_type")
        .eq("owner_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(12)
    : await supabase.from("inventory").select("id").limit(0);

  const { data: customers } = user
    ? await supabase
        .from("khatabook")
        .select("id,customer_name,phone_number,total_debt")
        .eq("owner_id", user.id)
        .order("updated_at", { ascending: false })
        .limit(50)
    : await supabase.from("khatabook").select("id").limit(0);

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
