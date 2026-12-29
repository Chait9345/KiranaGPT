import type { ReactNode } from "react";

import type { Translate } from "@/lib/i18n/dictionary";

/** A long explanation, closed until somebody wants it. Never put a warning in here. */
export function How({ of, t, children }: { /** What it explains, for screen readers. */ of: string; t: Translate; children: ReactNode }) {
  return (
    <details>
      <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold text-primary">{t("common.how")}<span className="sr-only">: {of}</span></summary>
      <div className="grid gap-2 pb-2 text-sm text-muted-foreground">{children}</div>
    </details>
  );
}
