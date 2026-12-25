import { BookOpen, Boxes, ChevronRight, IndianRupee, PackageOpen, type LucideIcon } from "lucide-react";
import Link from "next/link";

import type { ToDo, ToDoRow } from "@/lib/todo";
import { cn } from "@/lib/utils";

const look: Record<ToDo["kind"], [LucideIcon, string]> = {
  supplier: [PackageOpen, "bg-voice/20 text-check"],
  cost: [IndianRupee, "bg-missing/10 text-missing"],
  stock: [Boxes, "bg-primary/10 text-primary"],
  udhaar: [BookOpen, "bg-primary/10 text-primary"],
};

/** Jobs that are waiting. Each one opens the page where it can be done. */
export function ToDoList({ rows }: { rows: ToDoRow[] }) {
  return (
    <ul className="grid gap-2">
      {rows.map(({ id, kind, href, title, reason }) => {
        const [Icon, colour] = look[kind];
        return (
          <li key={id}>
            <Link href={href} prefetch={false} className="flex items-center gap-3 rounded-xl border border-border bg-muted/50 px-3 py-3 transition hover:bg-muted">
              <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", colour)}><Icon className="h-4 w-4" aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-medium">{title}</span>
                <span className="mt-0.5 block break-words text-[13px] text-muted-foreground">{reason}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
