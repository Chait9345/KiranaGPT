import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

export const inputClass =
  "h-12 w-full min-w-0 rounded-xl border border-border bg-card px-3 text-base outline-none focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40";

export function Field({ label, id, children, className, ...input }: ComponentProps<"input"> & { label: string; id: string; children?: ReactNode }) {
  return (
    <div className="grid gap-2">
      <label htmlFor={id} className="text-sm font-medium">{label}</label>
      {children ?? <input id={id} className={cn(inputClass, className)} {...input} />}
    </div>
  );
}

/** Announced by screen readers as soon as it appears. */
export function FormError({ children }: { children: ReactNode }) {
  return children ? (
    <div role="alert" className="rounded-xl border border-missing/40 bg-missing/10 px-3 py-2 text-sm text-missing">{children}</div>
  ) : null;
}
