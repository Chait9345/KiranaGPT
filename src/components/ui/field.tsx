import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/lib/utils";

export const inputClass =
  "h-10 w-full min-w-0 rounded-xl border border-border bg-background/40 px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60";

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
    <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-700">{children}</div>
  ) : null;
}
