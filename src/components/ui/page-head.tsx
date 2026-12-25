import type { ReactNode } from "react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * The top of a screen: petrol, with the title and what matters most. On a phone
 * the page below slides over it like a sheet. On a computer it is a block of its own.
 */
export function PageHead({ title, hint, back, side, children, className }: {
  title: ReactNode; hint?: ReactNode; back?: { href: string; label: string };
  /** Next to the title, for one small button. */
  side?: ReactNode; children?: ReactNode; className?: string;
}) {
  return (
    <div className={cn("relative -mx-4 -mb-3 -mt-5 bg-primary px-4 pb-10 pt-3 text-white after:absolute after:inset-x-0 after:-bottom-px after:h-[26px] after:rounded-t-3xl after:bg-background md:mx-0 md:mb-0 md:mt-0 md:rounded-3xl md:px-6 md:py-5 md:after:hidden", className)}>
      {back ? <Link href={back.href} className="-ml-1 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-on-deep"><ArrowLeft className="h-5 w-5" aria-hidden="true" />{back.label}</Link> : null}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h1 className="min-w-0 break-words text-xl font-semibold tracking-tight">{title}</h1>
        {side}
      </div>
      {hint ? <p className="mt-0.5 text-sm text-on-deep">{hint}</p> : null}
      {children}
    </div>
  );
}

/** A button on the petrol surface. */
export const headButton = "inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-background px-4 text-sm font-semibold text-primary";
