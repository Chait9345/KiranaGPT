"use client";

import Image from "next/image";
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
  defaultOpen = false,
  forceOpen,
  onNavigate,
}: {
  className?: string;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { t } = useLocale();
  const [open, setOpen] = React.useState(defaultOpen);
  const isOpen = forceOpen ?? open;

  const asideBase = "h-full bg-card";

  const headerBase = "border-b border-border";

  const itemBase = "text-muted-foreground hover:bg-muted hover:text-foreground";

  const itemActive = "bg-muted text-foreground ring-1 ring-border";

  const menuButtonBase = "border border-border bg-muted text-foreground";

  return (
    <aside
      className={cn(
        asideBase,
        isOpen ? "w-[240px]" : "w-[70px]",
        "transition-[width] duration-200",
        className,
      )}
    >
      <div
        className={cn(
          "flex h-14 items-center gap-2",
          headerBase,
          isOpen ? "px-4" : "px-2 justify-center",
        )}
      >
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className={cn(
            "inline-flex h-10 w-10 items-center justify-center rounded-xl",
            menuButtonBase,
            forceOpen && "hidden",
          )}
          aria-label={t("nav.widen")}
          aria-expanded={isOpen}
        >
          <Menu className="h-5 w-5" />
        </button>
        {isOpen ? (
          <Link href="/" className="flex items-center" aria-label="KiranaGPT">
            <Image
              src="/logo.png"
              alt="KiranaGPT"
              width={144}
              height={36}
              priority
              className="h-9 w-auto"
            />
          </Link>
        ) : null}
      </div>

      <nav className={cn("p-2", isOpen && "p-3")}>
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
                "flex items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors",
                isOpen && "justify-start",
                itemBase,
                active && itemActive,
              )}
            >
              <Icon className="h-4 w-4" />
              {isOpen ? <span>{t(item.key)}</span> : null}
            </Link>
          );
        })}

        <form action={signOut} onSubmit={forgetDrafts} className="mt-2">
          <button
            type="submit"
            aria-label={t("nav.signOut")}
            className={cn(
              "flex w-full items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors",
              isOpen && "justify-start",
              itemBase,
            )}
          >
            <LogOut className="h-4 w-4" />
            {isOpen ? <span>{t("nav.signOut")}</span> : null}
          </button>
        </form>
      </nav>
    </aside>
  );
}
