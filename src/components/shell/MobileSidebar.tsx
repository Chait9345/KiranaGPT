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
          "inline-flex min-h-12 w-11 items-center justify-center rounded-xl",
          "text-white",
        )}
        aria-label={t("nav.open")}
      >
        <Menu className="h-6 w-6" />
      </DialogPrimitive.Trigger>

      {/* Outside the header, so it covers the bottom menu instead of hiding behind it. */}
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-deep/60" />
        <DialogPrimitive.Content aria-describedby={undefined} className="fixed inset-y-0 left-0 z-50 w-80 max-w-[85vw] focus:outline-none">
          <DialogPrimitive.Title className="sr-only">{t("nav.main")}</DialogPrimitive.Title>
          <div className="flex h-full flex-col rounded-r-2xl bg-deep text-on-deep">
            <div className="flex h-[calc(3.5rem+var(--safe-top))] shrink-0 items-center justify-between pl-6 pr-3 pt-[var(--safe-top)]">
              <p className="text-lg font-semibold text-white">KiranaGPT</p>
              <DialogPrimitive.Close
                className={cn(
                  "inline-flex min-h-12 w-11 items-center justify-center rounded-xl",
                  "text-white",
                )}
                aria-label={t("nav.close")}
              >
                <X className="h-5 w-5" />
              </DialogPrimitive.Close>
            </div>

            <AppSidebar forceOpen onNavigate={() => setOpen(false)} className="min-h-0 w-full flex-1 rounded-br-2xl" />
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
