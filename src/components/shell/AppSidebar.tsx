"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { BarChart3, BookOpen, Boxes, IndianRupee, LayoutDashboard, LogOut, Menu, MessageCircle, PackageCheck, Receipt, ReceiptText, ShoppingBasket, Store } from "lucide-react";

import { cn } from "@/lib/utils";
import { signOut } from "@/lib/actions/auth";
import { forgetDrafts } from "@/lib/draft-store";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n/dictionary";

const nav: Array<{ href: string; key: TranslationKey; icon: typeof Menu }> = [
  { href: "/dashboard", key: "nav.dashboard", icon: LayoutDashboard },
  { href: "/pos", key: "nav.quickSell", icon: Receipt },
  { href: "/bills", key: "bill.list", icon: ReceiptText },
  { href: "/receive", key: "receive.title", icon: PackageCheck },
  { href: "/inventory", key: "nav.stockManager", icon: Boxes },
  { href: "/plan", key: "plan.title", icon: ShoppingBasket },
  { href: "/ledger", key: "nav.udhaarBook", icon: BookOpen },
  { href: "/money", key: "money.title", icon: IndianRupee },
  { href: "/insights", key: "nav.dimaagAi", icon: BarChart3 },
  { href: "/assistant", key: "nav.askKiranaGpt", icon: MessageCircle },
  { href: "/settings", key: "shop.title", icon: Store },
];

export function AppSidebar({
  className,
  forceOpen,
  onNavigate,
}: {
  className?: string;
  forceOpen?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { t } = useLocale();
  // null: nobody chose yet, so the width of the window decides, in CSS.
  const [open, setOpen] = React.useState<boolean | null>(null);
  const isOpen = forceOpen ?? open;

  const asideBase = "h-full overflow-y-auto overscroll-contain bg-deep text-on-deep";

  const headerBase = "border-b border-white/15";

  const itemBase = "text-on-deep hover:bg-white/10 hover:text-white";

  const itemActive = "bg-background font-semibold text-primary hover:bg-background hover:text-primary";

  const menuButtonBase = "text-white hover:bg-white/10";

  return (
    <aside
      className={cn(
        asideBase,
        isOpen === null ? "w-[70px] xl:w-[240px]" : isOpen ? "w-[240px]" : "w-[70px]",
        "transition-[width] duration-200",
        className,
      )}
    >
      <div
        className={cn(
          "flex h-14 items-center gap-2",
          headerBase,
          isOpen === null ? "justify-center px-2 xl:justify-start xl:px-4" : isOpen ? "px-4" : "justify-center px-2",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !(v ?? window.matchMedia("(min-width: 80rem)").matches))}
          className={cn(
            "inline-flex min-h-12 w-11 items-center justify-center rounded-xl",
            menuButtonBase,
            forceOpen && "hidden",
          )}
          aria-label={t("nav.widen")}
          aria-expanded={isOpen ?? undefined}
        >
          <Menu className="h-5 w-5" />
        </button>
        {isOpen === false ? null : (
          <Link href="/" className={cn("min-h-11 items-center text-lg font-semibold text-white", isOpen ? "flex" : "hidden xl:flex")} aria-label="KiranaGPT">
            KiranaGPT
          </Link>
        )}
      </div>

      <nav className={cn("p-2", isOpen === null && "xl:p-3", isOpen && "p-3")}>
        {nav.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => onNavigate?.()}
              aria-label={t(item.key)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center justify-center gap-3 min-h-11 rounded-xl px-3 text-sm transition-colors",
                isOpen === null && "xl:justify-start",
                isOpen && "justify-start",
                itemBase,
                active && itemActive,
              )}
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              {isOpen === false ? null : <span className={isOpen ? undefined : "hidden xl:inline"}>{t(item.key)}</span>}
            </Link>
          );
        })}

        <form action={signOut} onSubmit={forgetDrafts} className="mt-2">
          <button
            type="submit"
            aria-label={t("nav.signOut")}
            className={cn(
              "flex w-full items-center justify-center gap-3 min-h-11 rounded-xl px-3 text-sm transition-colors",
              isOpen === null && "xl:justify-start",
              isOpen && "justify-start",
              itemBase,
            )}
          >
            <LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />
            {isOpen === false ? null : <span className={isOpen ? undefined : "hidden xl:inline"}>{t("nav.signOut")}</span>}
          </button>
        </form>
      </nav>
    </aside>
  );
}
