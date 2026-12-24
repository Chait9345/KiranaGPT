"use client";

import { useFormStatus } from "react-dom";

import { useLocale } from "@/components/providers/LocaleProvider";
import { openDemoShop } from "@/lib/actions/demo";

function Submit({ className }: { className: string }) {
  const { pending } = useFormStatus();
  const { t } = useLocale();
  return <button type="submit" disabled={pending} className={className}>{t(pending ? "demo.opening" : "demo.open")}</button>;
}

/** Filling the shop takes a second or two, so the button says that it is working. */
export function DemoButton({ className }: { className: string }) {
  return <form action={openDemoShop} className="contents"><Submit className={className} /></form>;
}
