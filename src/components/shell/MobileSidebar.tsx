"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { AppSidebar } from "@/components/shell/AppSidebar";

const button = "inline-flex h-11 w-11 items-center justify-center rounded-xl text-foreground";

export function MobileSidebar() {
  const { t } = useLocale();
  const [open, setOpen] = React.useState(false);
  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger className={button} aria-label={t("nav.open")}><Menu className="h-5 w-5" /></DialogPrimitive.Trigger>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/50" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col bg-card text-foreground shadow-2xl focus:outline-none">
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-border pl-6 pr-2 pt-[env(safe-area-inset-top)]">
            <DialogPrimitive.Title className="font-semibold tracking-tight">KiranaGPT</DialogPrimitive.Title>
            <DialogPrimitive.Close className={button} aria-label={t("nav.close")}><X className="h-5 w-5" /></DialogPrimitive.Close>
          </div>
          <AppSidebar onNavigate={() => setOpen(false)} />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
