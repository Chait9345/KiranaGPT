"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Camera, PackagePlus, Plus, Receipt, UserPlus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";

import { cn } from "@/lib/utils";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n/dictionary";

type FabAction = {
  key: TranslationKey;
  icon: typeof Plus;
  onClick: () => void;
};

export function FloatingActionButton() {
  const router = useRouter();
  const { t } = useLocale();
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();

  const actions: FabAction[] = [
    {
      key: "fab.quickSell",
      icon: Receipt,
      onClick: () => router.push("/pos"),
    },
    {
      key: "fab.addItem",
      icon: PackagePlus,
      onClick: () => router.push("/inventory?addItem=1"),
    },
    {
      key: "fab.scanBill",
      icon: Camera,
      onClick: () => router.push("/receive/new"),
    },
    {
      key: "fab.addCustomer",
      icon: UserPlus,
      onClick: () => router.push("/ledger?addCustomer=1"),
    },
  ];

  // It would sit on top of the payment buttons, the assistant's Send button and the count boxes.
  if (pathname === "/pos" || pathname === "/assistant" || pathname === "/receive/new") return null;

  // The height lets the end of the page scroll clear of the button.
  return (
    <div className="h-16">
      <div data-floating className="fixed bottom-[calc(var(--menu-height)+0.75rem)] right-6 z-50 md:bottom-8 md:right-8">
        <div className="relative flex flex-col items-end gap-3">
          <AnimatePresence>
            {open ? (
              <motion.div
                key="fab-actions"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ type: "spring", stiffness: 520, damping: 34 }}
                className="flex flex-col items-end gap-3"
              >
                {actions.map((a, idx) => {
                  const Icon = a.icon;
                  return (
                    <motion.button
                      key={a.key}
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        a.onClick();
                      }}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ delay: idx * 0.04, type: "spring", stiffness: 520, damping: 34 }}
                      whileHover={{ scale: 1.02 }}
                      whileTap={{ scale: 0.98 }}
                      className={cn(
                        "group inline-flex min-h-13 items-center gap-3 rounded-2xl px-4 py-2",
                        "bg-deep text-white ring-1 ring-white/20",
                      )}
                      aria-label={t(a.key)}
                    >
                      <span className="text-sm font-medium">{t(a.key)}</span>
                      <span className="grid h-9 w-9 place-items-center rounded-xl bg-voice text-primary">
                        <Icon className="h-5 w-5" />
                      </span>
                    </motion.button>
                  );
                })}
              </motion.div>
            ) : null}
          </AnimatePresence>

          <motion.button
            type="button"
            onClick={() => setOpen((v) => !v)}
            whileHover={{ scale: 1.02 }}
            whileTap={{ scale: 0.98 }}
            transition={{ type: "spring", stiffness: 520, damping: 34 }}
            className={cn(
              "grid h-14 w-14 place-items-center rounded-2xl",
              "bg-primary text-white ring-2 ring-background",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-voice focus-visible:ring-offset-2 focus-visible:ring-offset-background",
            )}
            aria-label={t("fab.openActions")}
            aria-expanded={open}
          >
            <motion.span
              animate={{ rotate: open ? 45 : 0 }}
              transition={{ type: "spring", stiffness: 520, damping: 34 }}
            >
              <Plus className="h-6 w-6" />
            </motion.span>
          </motion.button>
        </div>
      </div>
    </div>
  );
}
