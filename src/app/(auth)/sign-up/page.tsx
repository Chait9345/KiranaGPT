import Link from "next/link";
import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { signUpWithPassword } from "@/lib/actions/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function SignUpPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = (await searchParams) ?? {};
  const rawError = params.error;
  const error = typeof rawError === "string" ? rawError : undefined;

  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) {
    redirect("/dashboard");
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create account</CardTitle>
        <CardDescription>Use your email and password to get started.</CardDescription>
      </CardHeader>
      <CardContent>
        <form action={signUpWithPassword} className="grid gap-4">
          <div className="grid gap-2">
            <label htmlFor="email" className="text-sm font-medium">
              Email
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
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              className="h-10 rounded-xl border border-border bg-background px-3 text-sm"
            />
          </div>

          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            className="h-10 rounded-xl bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Create account
          </button>

          <div className="text-sm text-muted-foreground">
            Already have an account?{" "}
            <Link href="/sign-in" className="text-primary">
              Sign in
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
