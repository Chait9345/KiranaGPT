"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpenText, House, MessageCircle, Package, ReceiptText } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { cn } from "@/lib/utils";

type Place = { href: string; label: TranslationKey; short: TranslationKey; icon: typeof House };
const left: Place[] = [
  { href: "/dashboard", label: "nav.dashboard", short: "bar.home", icon: House },
  { href: "/pos", label: "nav.quickSell", short: "bar.sell", icon: ReceiptText },
];
const right: Place[] = [
  { href: "/inventory", label: "nav.inventory", short: "bar.stock", icon: Package },
  { href: "/ledger", label: "nav.ledger", short: "bar.khata", icon: BookOpenText },
];

/** Its height is --menu-height in globals.css. Change both together. */
export function MobileNav() {
  const pathname = usePathname();
  const { t } = useLocale();
  const place = ({ href, label, short, icon: Icon }: Place) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return (
      <Link key={href} href={href} aria-label={`${t(short)}, ${t(label)}`} aria-current={active ? "page" : undefined}
        className={cn("flex h-full flex-col items-center justify-center gap-0.5 text-xs", active && "font-semibold text-white")}>
        <Icon className="h-6 w-6" strokeWidth={active ? 2.4 : 1.8} aria-hidden="true" />
        <span>{t(short)}</span>
      </Link>
    );
  };
  return (
    <nav aria-label={t("nav.main")} className="fixed inset-x-0 bottom-0 z-50 bg-deep pb-[env(safe-area-inset-bottom)] text-on-deep md:hidden">
      <div className="mx-auto grid h-[4.75rem] max-w-xl grid-cols-5 items-center">
        {left.map(place)}
        <Link href="/assistant" aria-label={`${t("bar.ask")}, ${t("nav.askKiranaGpt")}`} aria-current={pathname === "/assistant" ? "page" : undefined}
          className={cn("flex h-full flex-col items-center justify-center gap-0.5 text-xs", pathname === "/assistant" && "font-semibold text-white")}>
          <span className="grid h-10 w-10 place-items-center rounded-full bg-background text-primary"><MessageCircle className="h-6 w-6" aria-hidden="true" /></span>
          <span>{t("bar.ask")}</span>
        </Link>
        {right.map(place)}
      </div>
    </nav>
  );
}
