"use client";

import { Camera, PackagePlus, Plus, Receipt, UserPlus } from "lucide-react";
import Link from "next/link";

import { useLocale } from "@/components/providers/LocaleProvider";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

const actions = [
  { href: "/pos", key: "nav.sell", icon: Receipt },
  { href: "/inventory?addItem=1", key: "fab.addItem", icon: PackagePlus },
  { href: "/receive/new", key: "receive.new", icon: Camera },
  { href: "/ledger?addCustomer=1", key: "customer.addTitle", icon: UserPlus },
] as const;

/** The + in the top bar, on every screen. */
export function QuickActions() {
  const { t } = useLocale();
  return (
    <Dialog>
      <DialogTrigger aria-label={t("fab.openActions")} className="grid h-12 w-11 place-items-center rounded-xl text-white hover:bg-white/10">
        <Plus className="h-7 w-7" aria-hidden="true" />
      </DialogTrigger>
      <DialogContent aria-describedby={undefined}>
        <DialogTitle>{t("fab.title")}</DialogTitle>
        <ul className="mt-3 divide-y divide-border">
          {actions.map(({ href, key, icon: Icon }) => (
            <li key={href}>
              <DialogClose asChild>
                <Link href={href} prefetch={false} className="flex min-h-14 items-center gap-4 rounded-xl px-2 text-base font-semibold text-primary hover:bg-muted">
                  <Icon className="h-6 w-6 shrink-0" aria-hidden="true" />{t(key)}
                </Link>
              </DialogClose>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
