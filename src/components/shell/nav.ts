import { Boxes, BookOpen, ChartNoAxesColumn, House, MessageCircle, PackageCheck, ReceiptText, ShoppingCart, Store, type LucideIcon } from "lucide-react";

import type { TranslationKey } from "@/lib/i18n/dictionary";

export type NavItem = { href: string; key: TranslationKey; icon: LucideIcon };

/** The five jobs of the day. The bottom menu on phones shows only these. */
export const mainNav: NavItem[] = [
  { href: "/dashboard", key: "nav.today", icon: House },
  { href: "/pos", key: "nav.sell", icon: ShoppingCart },
  { href: "/receive", key: "nav.receive", icon: PackageCheck },
  { href: "/inventory", key: "nav.stock", icon: Boxes },
  { href: "/ledger", key: "nav.khata", icon: BookOpen },
];

export const moreNav: NavItem[] = [
  { href: "/bills", key: "bill.list", icon: ReceiptText },
  { href: "/insights", key: "nav.dimaag", icon: ChartNoAxesColumn },
  { href: "/assistant", key: "nav.ask", icon: MessageCircle },
  { href: "/settings", key: "shop.title", icon: Store },
];

/** A customer's page belongs to Khata, and a delivery's page to Receive. */
export const isHere = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
