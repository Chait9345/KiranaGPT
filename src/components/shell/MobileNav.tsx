"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { BookOpenText, LayoutDashboard, MessageCircle, Package, TrendingUp } from "lucide-react";

import { cn } from "@/lib/utils";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n/dictionary";

type MobileNavItem = {
  href: string;
  key: TranslationKey;
  icon: typeof LayoutDashboard;
  primary?: boolean;
};

const items: MobileNavItem[] = [
  { href: "/dashboard", key: "nav.dashboard", icon: LayoutDashboard },
  { href: "/inventory", key: "nav.inventory", icon: Package },
  { href: "/assistant", key: "nav.askKiranaGpt", icon: MessageCircle, primary: true },
  { href: "/ledger", key: "nav.ledger", icon: BookOpenText },
  { href: "/insights", key: "nav.insights", icon: TrendingUp },
];

export function MobileNav() {
  const pathname = usePathname();
  const { t } = useLocale();

  return (
    <nav aria-label={t("nav.main")} className="fixed inset-x-0 bottom-0 z-50 md:hidden">
      <div className="mx-auto max-w-6xl px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-5 items-end gap-1 rounded-2xl border border-border bg-card p-2 shadow-lg">
          {items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;

            if (item.primary) {
              return (
                <Link
                  key={item.key}
                  href={item.href}
                  className="group -mt-6 flex flex-col items-center gap-1 rounded-2xl px-2 py-2"
                  aria-label={t(item.key)}
                  aria-current={active ? "page" : undefined}
                >
                  <motion.span
                    whileHover={{ scale: 1.02 }}
                    whileTap={{ scale: 1.08 }}
                    transition={{ type: "spring", stiffness: 500, damping: 28 }}
                    className={cn(
                      "grid h-14 w-14 place-items-center rounded-2xl bg-primary text-primary-foreground ring-1 ring-primary/30 shadow-lg shadow-primary/20",
                      active && "ring-2 ring-primary/60",
                    )}
                  >
                    <Icon className="h-6 w-6" />
                  </motion.span>
                  <span className="text-[11px] font-medium text-primary">KiranaGPT</span>
                </Link>
              );
            }

            return (
              <Link
                key={item.key}
                href={item.href}
                className={cn(
                  "flex flex-col items-center gap-1 rounded-xl px-2 py-2 text-muted-foreground",
                  active && "text-foreground",
                )}
                aria-label={t(item.key)}
                aria-current={active ? "page" : undefined}
              >
                <motion.span
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 1.08 }}
                  transition={{ type: "spring", stiffness: 500, damping: 28 }}
                  className={cn(
                    "grid h-10 w-10 place-items-center rounded-2xl",
                    active && "bg-muted/50",
                  )}
                >
                  <Icon className="h-5 w-5" />
                </motion.span>
                <span className="text-[11px] font-medium">{t(item.key)}</span>
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
