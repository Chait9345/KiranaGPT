"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { isHere, mainNav, moreNav, type NavItem } from "@/components/shell/nav";
import { signOut } from "@/lib/actions/auth";
import { forgetDrafts } from "@/lib/draft-store";
import { cn } from "@/lib/utils";

const row = "flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground";

/** Every screen, with its name. Fixed at the side on wide screens, behind the menu button on phones. */
export function AppSidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { t } = useLocale();
  const links = (items: NavItem[]) => items.map(({ href, key, icon: Icon }) => {
    const here = isHere(pathname, href);
    return (
      <li key={href}>
        <Link href={href} onClick={onNavigate} aria-current={here ? "page" : undefined} className={cn(row, here && "bg-muted font-semibold text-foreground")}>
          <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />{t(key)}
        </Link>
      </li>
    );
  });
  return (
    <nav aria-label={t("nav.all")} className="flex h-full flex-col overflow-y-auto p-3">
      <ul className="grid gap-1">{links(mainNav)}</ul>
      <ul className="mt-3 grid gap-1 border-t border-border pt-3">{links(moreNav)}</ul>
      <form action={signOut} onSubmit={forgetDrafts} className="mt-3 border-t border-border pt-3">
        <button type="submit" className={row}><LogOut className="h-5 w-5 shrink-0" aria-hidden="true" />{t("nav.signOut")}</button>
      </form>
    </nav>
  );
}
