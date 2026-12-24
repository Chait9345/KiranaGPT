import type { ReactNode } from "react";

import { getTranslate } from "@/lib/i18n/server";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const t = await getTranslate();
  return (
    <main className="min-h-dvh bg-background px-4 py-10">
      <div className="mx-auto w-full max-w-sm">
        <div className="mb-6">
          <div className="text-lg font-semibold tracking-tight">KiranaGPT</div>
          <div className="mt-1 text-sm text-muted-foreground">
            {t("auth.tagline")}
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}
