import Link from "next/link";
import { redirect } from "next/navigation";

import { FormError } from "@/components/ui/field";
import { signInWithPassword } from "@/lib/actions/auth";
import { authMessage } from "@/lib/auth-message";
import { getTranslate, pageTitle } from "@/lib/i18n/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const generateMetadata = pageTitle("auth.signIn");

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
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t("auth.signIn")}</h1>
      <p className="mb-5 mt-1 text-sm text-muted-foreground">{t("auth.signInHint")}</p>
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
              className="h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base"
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
              className="h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base"
            />
          </div>

          <FormError>{error ? t(error) : null}</FormError>

          <button
            type="submit"
            className="h-13 rounded-xl bg-primary px-4 text-base font-semibold text-primary-foreground"
          >
            {t("auth.signIn")}
          </button>

          <div className="text-sm text-muted-foreground">
            {t("auth.newHere")}{" "}
            <Link href="/sign-up" className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-4">
              {t("auth.createLink")}
            </Link>
          </div>
        </form>
    </>
  );
}
