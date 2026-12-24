"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { useLocale } from "@/components/providers/LocaleProvider";
import { isHere, mainNav } from "@/components/shell/nav";
import { cn } from "@/lib/utils";

/** Its height is --menu-height in globals.css, which every page keeps clear. */
export function MobileNav() {
  const pathname = usePathname();
  const { t } = useLocale();
  return (
    <nav aria-label={t("nav.main")} className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card pb-[env(safe-area-inset-bottom)] md:hidden">
      <ul className="grid grid-cols-5">
        {mainNav.map(({ href, key, icon: Icon }) => {
          const here = isHere(pathname, href);
          return (
            <li key={href}>
              <Link href={href} aria-current={here ? "page" : undefined} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground", here && "font-semibold text-primary")}>
                <Icon className="h-6 w-6" strokeWidth={here ? 2.4 : 1.8} aria-hidden="true" />
                {t(key)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
