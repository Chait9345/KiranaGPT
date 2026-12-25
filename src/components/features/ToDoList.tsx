import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { GoodsPicture } from "@/components/shop/GoodsPicture";
import { ShopPicture } from "@/components/shop/ShopPicture";
import type { ToDo, ToDoRow } from "@/lib/todo";

const pictures = { supplier: "cartons", cost: "cash", udhaar: "khata" } as const;

/** What the job is about, as decoration next to its words. */
export function ToDoPicture({ kind, title }: Pick<ToDoRow, "title"> & { kind: ToDo["kind"] }) {
  return kind === "stock" ? <GoodsPicture name={title} /> : <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-muted"><ShopPicture of={pictures[kind]} className="h-9 w-9" /></span>;
}

/** Jobs that are waiting. Each one opens the page where it can be done. */
export function ToDoList({ rows }: { rows: ToDoRow[] }) {
  return (
    <ul className="divide-y divide-border">
      {rows.map(({ id, kind, href, title, reason }) => (
        <li key={id}>
          <Link href={href} prefetch={false} className="flex min-h-16 items-center gap-3 py-2.5 hover:bg-muted/50">
            <ToDoPicture kind={kind} title={title} />
            <span className="min-w-0 flex-1">
              <span className="block break-words text-sm font-semibold">{title}</span>
              <span className="block break-words text-xs text-muted-foreground">{reason}</span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  );
}
