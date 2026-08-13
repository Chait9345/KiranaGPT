"use client";

import * as React from "react";
import { Menu, X } from "lucide-react";

import { cn } from "@/lib/utils";
import { AppSidebar } from "@/components/shell/AppSidebar";

export function MobileSidebar() {
  const [open, setOpen] = React.useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-9 w-9 items-center justify-center rounded-xl",
          "border border-border bg-card/40 text-foreground",
        )}
        aria-label="Open navigation"
      >
        <Menu className="h-4 w-4" />
      </button>

      {open ? (
        <div className="fixed inset-0 z-50">
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          />

          <div className="absolute inset-y-0 left-0 w-80 max-w-[85vw]">
            <div className="h-full rounded-r-2xl bg-card text-foreground shadow-2xl ring-1 ring-border">
              <div className="flex h-14 items-center justify-end border-b border-border px-3 pt-[env(safe-area-inset-top)]">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className={cn(
                    "inline-flex h-9 w-9 items-center justify-center rounded-xl",
                    "border border-border bg-muted text-foreground",
                  )}
                  aria-label="Close navigation"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <AppSidebar
                forceOpen
                variant="mobile"
                onNavigate={() => setOpen(false)}
                className="h-[calc(100dvh-3.5rem)] w-full border-r-0"
              />
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}