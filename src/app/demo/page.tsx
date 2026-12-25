import Link from "next/link";
import { redirect } from "next/navigation";

import { DemoButton } from "@/components/features/DemoButton";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/field";
import { getTranslate } from "@/lib/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/** A link to share: anyone can try the app here without signing up. */
export default async function DemoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const supabase = await createSupabaseServerClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) redirect("/dashboard");

  const [t, { error }] = await Promise.all([getTranslate(), searchParams]);
  return (
    <main className="min-h-dvh bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-6 text-lg font-semibold tracking-tight">KiranaGPT</div>
        <Card>
          <CardHeader>
            <CardTitle as="h1">{t("demo.title")}</CardTitle>
            <CardDescription>{t("demo.text")}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4">
              <FormError>{error ? t("demo.closed") : null}</FormError>
              <DemoButton className="h-11 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60" />
              <div className="text-sm text-muted-foreground">
                {t("auth.newHere")} <Link href="/sign-up" className="text-primary">{t("auth.createLink")}</Link>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
