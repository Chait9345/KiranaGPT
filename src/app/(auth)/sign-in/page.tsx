import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FormError } from "@/components/ui/field";
import { signInWithPassword } from "@/lib/actions/auth";
import { authMessage } from "@/lib/auth-message";
import { getTranslate } from "@/lib/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function SignInPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const rawError = params.error;
  const error = typeof rawError === "string" ? authMessage(rawError) : undefined;

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    redirect("/dashboard");
  }

  const t = await getTranslate();

  return (
    <Card>
      <CardHeader>
        <CardTitle as="h1">{t("auth.signIn")}</CardTitle>
        <CardDescription>{t("auth.signInHint")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={signInWithPassword} className="grid gap-4">
          <div className="grid gap-2">
            <label htmlFor="email" className="text-sm font-medium">
              {t("auth.email")}
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>

          <div className="grid gap-2">
            <label htmlFor="password" className="text-sm font-medium">
              {t("auth.password")}
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>

          <FormError>{error ? t(error) : null}</FormError>

          <button
            type="submit"
            className="h-10 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            {t("auth.signIn")}
          </button>

          <div className="text-sm text-muted-foreground">
            {t("auth.newHere")}{" "}
            <Link href="/sign-up" className="text-primary">
              {t("auth.createLink")}
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
