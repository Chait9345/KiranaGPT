"use client";

import { useLocale } from "@/components/providers/LocaleProvider";

export const PAGE_SIZE = 50;

export function PaginationBar({
  page,
  totalPages,
  total,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const { t } = useLocale();

  if (total <= PAGE_SIZE) return null;

  return (
    <div className="flex items-center justify-between gap-3 px-1 text-sm">
      <div className="text-xs text-muted-foreground">
        {t("pagination.showing", { from: (page - 1) * PAGE_SIZE + 1, to: Math.min(page * PAGE_SIZE, total), total })}
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onChange(page - 1)}
          disabled={page <= 1}
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground disabled:opacity-40"
        >
          {t("pagination.prev")}
        </button>
        <div className="text-xs text-muted-foreground">
          {t("pagination.page", { page, pages: totalPages })}
        </div>
        <button
          type="button"
          onClick={() => onChange(page + 1)}
          disabled={page >= totalPages}
          className="inline-flex min-h-12 items-center justify-center rounded-xl border border-border bg-card px-3 text-sm font-medium text-foreground disabled:opacity-40"
        >
          {t("pagination.next")}
        </button>
      </div>
    </div>
  );
}
