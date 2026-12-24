"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const { t } = useLocale();
  useEffect(() => {
    // Keep a trace in the browser console for debugging - the message
    // shown to the user stays generic in production (see notes below).
    console.error(error);
  }, [error]);

  return (
    <div className="grid min-h-[60vh] place-items-center px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-red-50 text-red-600">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <div className="mt-4 text-base font-semibold tracking-tight">{t("crash.title")}</div>
        <div className="mt-2 text-sm text-muted-foreground">
          {t("crash.text")}
        </div>

        {error.digest ? (
          <div className="mt-3 text-xs text-muted-foreground">
            {t("crash.reference")} <span className="font-mono">{error.digest}</span>
          </div>
        ) : null}

        <div className="mt-5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex h-10 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            {t("crash.again")}
          </button>
          <Link
            href="/dashboard"
            className="inline-flex h-10 items-center justify-center rounded-xl border border-border bg-muted px-4 text-sm font-medium text-foreground"
          >
            {t("crash.home")}
          </Link>
        </div>
      </div>
    </div>
  );
}
