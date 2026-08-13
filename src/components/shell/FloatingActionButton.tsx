"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Camera, MessageCircle, Plus, Receipt, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import * as React from "react";

import { cn } from "@/lib/utils";

type FabAction = {
  label: string;
  icon: typeof Plus;
  onClick: () => void;
};

export function FloatingActionButton() {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);

  const actions: FabAction[] = [
    {
      label: "Quick Sell",
      icon: Receipt,
      onClick: () => router.push("/pos"),
    },
    {
      label: "Scan Bill",
      icon: Camera,
      onClick: () => router.push("/inventory#smart-scan"),
    },
    {
      label: "Add Customer",
      icon: UserPlus,
      onClick: () => router.push("/ledger?addCustomer=1"),
    },
    {
      label: "Ask KiranaGPT",
      icon: MessageCircle,
      onClick: () => router.push("/assistant"),
    },
  ];

  return (
    <div className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom)+1rem)] right-6 z-50 md:bottom-8 md:right-8">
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
                    key={a.label}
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
                      "group inline-flex items-center gap-3 rounded-2xl px-4 py-3",
                      "bg-slate-950/85 text-white shadow-2xl ring-1 ring-white/10 backdrop-blur",
                    )}
                    aria-label={a.label}
                  >
                    <span className="text-sm font-medium">{a.label}</span>
                    <span className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500 text-emerald-950 ring-1 ring-emerald-400/40 shadow-lg shadow-emerald-500/25">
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
            "bg-slate-950 text-white ring-1 ring-white/10 shadow-2xl",
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          )}
          aria-label="Open actions"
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
  );
}
