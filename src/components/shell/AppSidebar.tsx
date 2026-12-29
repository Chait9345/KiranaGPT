"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { BarChart3, BookOpen, Boxes, House, IndianRupee, LogOut, Menu, MessageCircle, PackageCheck, Receipt, ReceiptText, ShoppingBasket, Store } from "lucide-react";

import { cn } from "@/lib/utils";
import { signOut } from "@/lib/actions/auth";
import { forgetDrafts } from "@/lib/draft-store";
import { useLocale } from "@/components/providers/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n/dictionary";

type Place = { href: string; key: TranslationKey; icon: typeof Menu };
const groups: Array<{ title?: TranslationKey; places: Place[] }> = [
  { places: [{ href: "/dashboard", key: "nav.home", icon: House }] },
  { title: "nav.sell", places: [
    { href: "/pos", key: "nav.sell", icon: Receipt },
    { href: "/bills", key: "bill.list", icon: ReceiptText },
  ] },
  { title: "nav.stock", places: [
    { href: "/inventory", key: "nav.stock", icon: Boxes },
    { href: "/receive", key: "receive.title", icon: PackageCheck },
    { href: "/plan", key: "plan.title", icon: ShoppingBasket },
  ] },
  { title: "nav.money", places: [
    { href: "/ledger", key: "ledger.title", icon: BookOpen },
    { href: "/money", key: "money.title", icon: IndianRupee },
  ] },
  { title: "nav.ai", places: [
    { href: "/insights", key: "nav.dimaagAi", icon: BarChart3 },
    { href: "/assistant", key: "nav.ask", icon: MessageCircle },
  ] },
  { title: "nav.shop", places: [{ href: "/settings", key: "shop.title", icon: Store }] },
];

const row = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-on-deep transition-colors hover:bg-white/10 hover:text-white";

export function AppSidebar({
  className,
  forceOpen,
  onNavigate,
}: {
  className?: string;
  /** Inside the phone menu, which has its own top row. */
  forceOpen?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const { t } = useLocale();
  const id = React.useId();
  // null: nobody chose yet, so the width of the window decides, in CSS.
  const [open, setOpen] = React.useState<boolean | null>(null);
  const isOpen = forceOpen ?? open;
  // With icons only, the words are still there for a screen reader.
  const words = isOpen === null ? "sr-only xl:not-sr-only" : isOpen ? undefined : "sr-only";

  return (
    <aside
      className={cn(
        "h-full overflow-y-auto overscroll-contain bg-deep text-on-deep transition-[width] duration-200 [scrollbar-color:var(--muted-foreground)_transparent] [scrollbar-width:thin]",
        isOpen === null ? "w-[70px] xl:w-[240px]" : isOpen ? "w-[240px]" : "w-[70px]",
        className,
      )}
    >
      {forceOpen ? null : (
        <div className="flex h-14 items-center border-b border-white/15 px-3">
          <button
            type="button"
            onClick={() => setOpen((v) => !(v ?? window.matchMedia("(min-width: 80rem)").matches))}
            className="inline-flex min-h-12 w-11 items-center justify-center rounded-xl text-white hover:bg-white/10"
            aria-label={t("nav.widen")}
            aria-expanded={isOpen ?? undefined}
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      )}

      <nav className="p-3">
        {groups.map(({ title, places }) => (
          <div key={places[0].href} role={title && "group"} aria-labelledby={title && id + title} className={title && "mt-1.5 border-t border-white/15 pt-1.5"}>
            {title ? <h2 id={id + title} className="px-3 text-xs font-semibold"><span className={words}>{t(title)}</span></h2> : null}
            {places.map(({ href, key, icon: Icon }) => {
              const active = pathname === href || pathname.startsWith(`${href}/`);
              return (
                <Link key={href} href={href} onClick={() => onNavigate?.()} aria-current={active ? "page" : undefined}
                  className={cn(row, active && "bg-background font-semibold text-primary hover:bg-background hover:text-primary")}>
                  <Icon className="h-5 w-5 shrink-0" aria-hidden="true" /><span className={words}>{t(key)}</span>
                </Link>
              );
            })}
            {title === "nav.shop" ? (
              <form action={signOut} onSubmit={forgetDrafts}>
                <button type="submit" className={row}><LogOut className="h-5 w-5 shrink-0" aria-hidden="true" /><span className={words}>{t("nav.signOut")}</span></button>
              </form>
            ) : null}
          </div>
        ))}
      </nav>
    </aside>
  );
}
