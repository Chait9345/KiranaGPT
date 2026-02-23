"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";
import { BarChart3, BookOpen, Boxes, LayoutDashboard, LogOut, Menu, Receipt } from "lucide-react";

import { cn } from "@/lib/utils";
import { signOut } from "@/lib/actions/auth";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/pos", label: "Quick Sell", icon: Receipt },
  { href: "/inventory", label: "Stock manager", icon: Boxes },
  { href: "/ledger", label: "Udhaar Book", icon: BookOpen },
  { href: "/insights", label: "Dimaag AI", icon: BarChart3 },
];

export function AppSidebar({
  className,
  defaultOpen = false,
  forceOpen,
  variant = "default",
}: {
  className?: string;
  defaultOpen?: boolean;
  forceOpen?: boolean;
  variant?: "default" | "mobile";
}) {
  const pathname = usePathname();
  const [open, setOpen] = React.useState(defaultOpen);
  const isOpen = forceOpen ?? open;
  const isMobile = variant === "mobile";

  const asideBase = isMobile
    ? "h-full bg-slate-950/95 text-white backdrop-blur supports-[backdrop-filter]:bg-slate-950/80"
    : "h-full border-r border-border bg-card/40 backdrop-blur supports-[backdrop-filter]:bg-card/30";

  const headerBase = isMobile
    ? "border-b border-white/10"
    : "border-b border-border";

  const itemBase = isMobile
    ? "bg-white/5 text-white/90 hover:bg-white/10 hover:text-white"
    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground";

  const itemActive = isMobile
    ? "bg-white/15 text-white ring-1 ring-white/20"
    : "bg-muted text-foreground ring-1 ring-border";

  const menuButtonBase = isMobile
    ? "border border-white/10 bg-white/10 text-white"
    : "border border-white/10 bg-white/5 text-foreground";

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
          aria-label="Menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        {isOpen ? (
          <Link href="/" className="flex items-center" aria-label="Home">
            <Image
              src="/logo.png"
              alt="KiranaGPT"
              width={144}
              height={36}
              priority
              className="h-9 w-auto mix-blend-screen [filter:drop-shadow(0_0_12px_#22d3ee)]"
            />
          </Link>
        ) : null}
      </div>

      <nav className={cn("p-2", isOpen && "p-3")}>
        {nav.map((item) => {
          const active = pathname === item.href;
          const Icon = item.icon;

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors",
                isOpen && "justify-start",
                itemBase,
                active && itemActive,
              )}
            >
              <Icon className="h-4 w-4" />
              {isOpen ? <span>{item.label}</span> : null}
            </Link>
          );
        })}

        <form action={signOut} className="mt-2">
          <button
            type="submit"
            className={cn(
              "flex w-full items-center justify-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors",
              isOpen && "justify-start",
              itemBase,
            )}
          >
            <LogOut className="h-4 w-4" />
            {isOpen ? <span>Sign Out</span> : null}
          </button>
        </form>
      </nav>
    </aside>
  );
}
