import Link from "next/link";
import { redirect } from "next/navigation";

import { DemoButton } from "@/components/features/DemoButton";
import { DoorPage } from "@/components/shop/DoorPage";
import { primaryButton } from "@/components/ui/button-styles";
import { FormError } from "@/components/ui/field";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("demo.title");

/** A link to share: anyone can try the app here without signing up. */
export default async function DemoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");

  const [t, { error }] = await Promise.all([getTranslate(), searchParams]);
  return (
    <DoorPage>
      <h1 className="text-2xl font-semibold tracking-tight">{t("demo.title")}</h1>
      <p className="mb-5 mt-1 text-sm text-muted-foreground">{t("demo.text")}</p>
      <div className="grid gap-4">
        <FormError>{error ? t("demo.closed") : null}</FormError>
        <DemoButton className={`${primaryButton} min-h-13 text-base`} />
        <div className="text-sm text-muted-foreground">
          {t("auth.newHere")} <Link href="/sign-up" className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">{t("auth.createLink")}</Link>
        </div>
      </div>
    </DoorPage>
  );
}
