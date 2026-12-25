"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Menu, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { useLocale } from "@/components/providers/LocaleProvider";
import { AppSidebar } from "@/components/shell/AppSidebar";

export function MobileSidebar() {
  const { t } = useLocale();
  const [open, setOpen] = React.useState(false);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <DialogPrimitive.Trigger
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-xl",
          "border border-border bg-card/40 text-foreground",
        )}
        aria-label={t("nav.open")}
      >
        <Menu className="h-4 w-4" />
      </DialogPrimitive.Trigger>

      {/* Outside the header, so it covers the bottom menu instead of hiding behind it. */}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px]" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] focus:outline-none">
          <DialogPrimitive.Title className="sr-only">{t("nav.main")}</DialogPrimitive.Title>
          <div className="flex h-full flex-col rounded-r-2xl bg-card text-foreground shadow-2xl ring-1 ring-border">
            <div className="flex h-14 shrink-0 items-center justify-end border-b border-border px-3 pt-[env(safe-area-inset-top)]">
              <DialogPrimitive.Close
                className={cn(
                  "inline-flex h-9 w-9 items-center justify-center rounded-xl",
                  "border border-border bg-muted text-foreground",
                )}
                aria-label={t("nav.close")}
              >
                <X className="h-4 w-4" />
              </DialogPrimitive.Close>
            </div>

            <AppSidebar forceOpen onNavigate={() => setOpen(false)} className="min-h-0 w-full flex-1 overflow-y-auto rounded-br-2xl border-r-0" />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
