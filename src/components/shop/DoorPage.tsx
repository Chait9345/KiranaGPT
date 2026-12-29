import type { ReactNode } from "react";

import { LanguageToggle } from "@/components/shell/LanguageToggle";
import { ShopImage } from "@/components/shop/ShopScene";

/** Sign in, sign up and the demo: the shop on petrol, and the form on an ivory sheet over it. */
export function DoorPage({ tagline, children }: { tagline?: string; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh grid-cols-1 grid-rows-[auto_1fr] bg-primary md:grid-cols-2 md:grid-rows-1">
      <div className="px-4 pb-3 pt-6 text-white md:grid md:content-center md:px-10">
        <div className="flex items-center justify-between gap-3">
          <div className="text-xl font-semibold tracking-tight md:text-2xl">KiranaGPT</div>
          <LanguageToggle />
        </div>
        {tagline ? <div className="mt-1 text-sm text-on-deep">{tagline}</div> : null}
        <ShopImage name="KiranaGPT" sizes="(min-width: 48rem) 45vw, 288px" className="mx-auto mt-2 w-full max-w-72 md:max-w-[620px]" />
      </div>
      <div className="grid content-start rounded-t-3xl bg-background px-4 pb-10 pt-7 md:content-center md:rounded-l-3xl md:rounded-tr-none md:px-10">
        <div className="mx-auto w-full max-w-sm">{children}</div>
      </div>
    </main>
  );
}
