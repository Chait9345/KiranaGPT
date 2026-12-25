import { Compass } from "lucide-react";
import Link from "next/link";

import { getTranslate } from "@/lib/i18n/server";

export default async function NotFound() {
  const t = await getTranslate();
  return (
    <main className="grid min-h-dvh place-items-center bg-background px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Compass className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="mt-4 text-base font-semibold tracking-tight">{t("missing.title")}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{t("missing.text")}</p>
        <Link href="/dashboard" className="mt-5 inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
          {t("crash.home")}
        </Link>
      </div>
    </main>
  );
}
