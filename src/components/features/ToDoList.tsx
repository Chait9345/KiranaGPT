import { BookOpen, Boxes, ChevronRight, IndianRupee, PackageOpen, type LucideIcon } from "lucide-react";
import Link from "next/link";

import type { ToDo } from "@/lib/todo";
import { cn } from "@/lib/utils";

const look: Record<ToDo["kind"], [LucideIcon, string]> = {
  supplier: [PackageOpen, "bg-amber-100 text-amber-900"],
  cost: [IndianRupee, "bg-red-100 text-red-800"],
  stock: [Boxes, "bg-primary/10 text-primary"],
  udhaar: [BookOpen, "bg-primary/10 text-primary"],
};

export type ToDoRow = { id: string; kind: ToDo["kind"]; href: string; title: string; reason: string };

export function ToDoList({ rows }: { rows: ToDoRow[] }) {
  return (
    <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
      {rows.map(({ id, kind, href, title, reason }) => {
        const [Icon, colour] = look[kind];
        return (
          <li key={id}>
            <Link href={href} prefetch={false} className="flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted/50">
              <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", colour)}><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold">{title}</span>
                <span className="block break-words text-xs text-muted-foreground">{reason}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
