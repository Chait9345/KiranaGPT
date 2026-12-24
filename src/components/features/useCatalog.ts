import { useEffect, useState } from "react";
import { lookup } from "@/lib/actions/catalog";
import type { Kind, Page, Row } from "@/lib/catalog";

type Request = { term: string; cursor: string | null; rows: Row[] };

export function useCatalog(kind: Kind, query: string, initial: Page) {
  const term = query.trim();
  const [request, setRequest] = useState<Request | null>(null);
  const [response, setResponse] = useState<{
    term: string; request: Request | null; initial: Page; page: Page;
  } | null>(null);
  // Changes in search or server refresh must invalidate a previously paged cursor.
  const [source, setSource] = useState({ term, initial });
  if (source.term !== term || source.initial !== initial) {
    setSource({ term, initial });
    setRequest(null);
    setResponse(null);
  }

  useEffect(() => {
    if (!term && !request) return;
    let active = true;
    const timer = setTimeout(async () => {
      const page: Page = await lookup(kind, term, request?.cursor ?? null)
        .catch(() => ({ ok: false as const }));
      if (active) setResponse({ term, request, initial, page });
    }, term && !request ? 220 : 0);
    return () => { active = false; clearTimeout(timer); };
  }, [term, kind, request, initial]);

  const page = !term && !request ? initial :
    response?.term === term && response.request === request && response.initial === initial
      ? response.page : null;
  const rows = [...(request?.rows ?? []), ...(page?.ok ? page.rows : [])];
  const next = page?.ok ? page.next : null;
  return {
    rows, next, failed: page?.ok === false, loading: !page,
    retry: () => setRequest({ term, cursor: request?.cursor ?? null, rows: request?.rows ?? [] }),
    more: () => setRequest({ term, cursor: next, rows }),
  };
}
