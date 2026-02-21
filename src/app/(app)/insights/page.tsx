import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { GoogleGenAI } from "@google/genai";
import ReactMarkdown from "react-markdown";

import { createSupabaseServerClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { cache: "no-store", signal: controller.signal });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function describeError(e: unknown): string {
  if (e instanceof Error) {
    const anyErr = e as any;
    const cause = anyErr?.cause;
    const causeMsg =
      cause instanceof Error
        ? cause.message
        : typeof cause === "string"
          ? cause
          : cause
            ? JSON.stringify(cause)
            : "";
    return causeMsg ? `${e.message}\nCause: ${causeMsg}` : e.message;
  }

  return typeof e === "string" ? e : "Unknown error";
}

function toWhatsAppLink(input: {
  phone_number?: unknown;
  customer_name?: unknown;
  total_debt?: unknown;
}) {
  const phone = String(input.phone_number ?? "").replace(/\D/g, "");
  const name = String(input.customer_name ?? "");
  const amount = Number(input.total_debt ?? 0) || 0;

  const text = `Hello ${name}, this is a reminder regarding your balance of ₹${amount} at our shop.`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

function asDate(value: unknown): Date | null {
  if (!value) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

async function generateWithTimeout(
  ai: GoogleGenAI,
  input: { model: string; contents: string[] },
  timeoutMs: number,
) {
  return await Promise.race([
    ai.models.generateContent(input),
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("AI request timed out")), timeoutMs),
    ),
  ]);
}

export default async function InsightsPage() {
  const supabase = await createSupabaseServerClient();
  const { data: inventory } = await supabase.from("inventory").select("*");
  const { data: khatabook } = await supabase.from("khatabook").select("*");

  const nowDate = new Date();
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(todayStart.getDate() - 1);

  const { data: txRows } = await supabase
    .from("transactions")
    .select("amount,created_at,payment_status")
    .gte("created_at", yesterdayStart.toISOString())
    .order("created_at", { ascending: false })
    .limit(500);

  const tx = (txRows ?? []) as Array<Record<string, unknown>>;
  const todayRevenue = tx
    .filter((r) => {
      const d = asDate(r.created_at);
      return d ? d.getTime() >= todayStart.getTime() : false;
    })
    .reduce((sum, r) => sum + (Number(r.amount ?? 0) || 0), 0);

  const yesterdayRevenue = tx
    .filter((r) => {
      const d = asDate(r.created_at);
      return d ? d.getTime() >= yesterdayStart.getTime() && d.getTime() < todayStart.getTime() : false;
    })
    .reduce((sum, r) => sum + (Number(r.amount ?? 0) || 0), 0);

  const weather = await fetchJsonWithTimeout<Record<string, unknown>>(
    "https://api.open-meteo.com/v1/forecast?latitude=12.9716&longitude=77.5946&current=temperature_2m,precipitation,weather_code&timezone=Asia%2FKolkata",
    5000,
  ).catch(() => null);

  const current = (weather?.current ?? {}) as Record<string, unknown>;
  const temperatureC = Number(current.temperature_2m ?? NaN);
  const precipitation = Number(current.precipitation ?? NaN);

  const now = Date.now();
  const inactiveCutoffMs = 7 * 24 * 60 * 60 * 1000;
  const priority = (khatabook ?? [])
    .map((r) => r as Record<string, unknown>)
    .map((r) => {
      const debt = Number(r.total_debt ?? 0) || 0;
      const updatedAt = asDate(r.updated_at);
      const inactive = updatedAt ? now - updatedAt.getTime() > inactiveCutoffMs : true;

      return {
        customer_name: String(r.customer_name ?? ""),
        phone_number: String(r.phone_number ?? ""),
        total_debt: debt,
        updated_at: r.updated_at,
        inactive,
      };
    })
    .filter((r) => r.total_debt > 1000 && r.inactive)
    .sort((a, b) => b.total_debt - a.total_debt)
    .slice(0, 5);

  const apiKey = process.env.GEMINI_API_KEY;
  let recommendation = "";
  let error: string | null = null;

  if (!apiKey) {
    error = "Missing GEMINI_API_KEY env var";
  } else {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const prompt =
        "You are a Business Analyst for a predictive retail OS. Return a Markdown report using:\n" +
        "- ## section headers\n" +
        "- **bold** for key terms, names, and numbers\n" +
        "- bullet points\n" +
        "- Use blockquotes for urgent callouts, e.g. > **URGENT:** ...\n\n" +
        "Analyze: (1) Inventory vs Weather in Bengaluru, (2) Dead stock (items not updated in 14+ days), (3) High-risk debtors (high debt + inactive), (4) Revenue trends from transactions.\n\n" +
        "Include these sections:\n" +
        "## Revenue Trends\n" +
        "## Weather Signal (Bengaluru)\n" +
        "## Inventory vs Weather Recommendations\n" +
        "## Dead Stock Watchlist\n" +
        "## High-Risk Debtors\n" +
        "## Next 7 Days Plan\n";

      const payload = {
        weather: {
          temperature_c: Number.isFinite(temperatureC) ? temperatureC : null,
          precipitation_mm: Number.isFinite(precipitation) ? precipitation : null,
        },
        revenue_trends: {
          today_revenue: todayRevenue,
          yesterday_revenue: yesterdayRevenue,
        },
        transactions: tx.slice(0, 200),
        inventory: (inventory ?? []).slice(0, 50),
        khatabook: (khatabook ?? []).slice(0, 50),
      };

      const input = {
        model: "gemini-2.5-flash",
        contents: [`${prompt}\n\nData:\n${JSON.stringify(payload)}`],
      };

      let resp:
        | Awaited<ReturnType<GoogleGenAI["models"]["generateContent"]>>
        | undefined;

      try {
        resp = await generateWithTimeout(ai, input, 25000);
      } catch (e) {
        if (e instanceof Error && e.message.includes("timed out")) {
          resp = await generateWithTimeout(ai, input, 35000);
        } else {
          throw e;
        }
      }

      recommendation = resp.text ?? "";
      if (!recommendation.trim()) {
        error = "AI did not return a response.";
      }
    } catch (e) {
      error = describeError(e);
    }
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>AI Insights</CardTitle>
          <CardDescription>Recommendations generated from your inventory + credit ledger.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-2xl border border-primary/35 bg-primary/5 p-5">
            <div className="text-sm font-semibold text-primary">Priority Alert</div>
            <div className="mt-2 grid gap-2">
              {priority.length ? (
                priority.map((p, idx) => {
                  const hasPhone = String(p.phone_number ?? "").trim().length > 0;
                  return (
                    <div
                      key={`${p.customer_name}-${idx}`}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background/50 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-medium">{p.customer_name}</div>
                        <div className="text-xs text-muted-foreground">Owes ₹ {p.total_debt.toLocaleString("en-IN")}</div>
                      </div>

                      {hasPhone ? (
                        <a
                          href={toWhatsAppLink(p)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex h-9 items-center justify-center rounded-xl bg-primary px-3 text-sm font-medium text-primary-foreground"
                        >
                          Nudge
                        </a>
                      ) : (
                        <span className="text-sm text-muted-foreground">Missing phone</span>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="text-sm text-muted-foreground">No high-priority debt alerts right now.</div>
              )}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-emerald-500/50 bg-emerald-500/20 p-5 shadow-xl shadow-emerald-500/10">
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-emerald-500/10 via-transparent to-transparent" />
            <div className="relative">
              <div className="text-sm font-semibold text-emerald-300">AI Recommendation</div>
              <div className="mt-3 text-sm text-foreground">
                {error ? (
                  <div className="whitespace-pre-wrap">{error}</div>
                ) : (
                  <ReactMarkdown
                    components={{
                      blockquote: ({ children }) => (
                        <blockquote className="my-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm">
                          {children}
                        </blockquote>
                      ),
                      h2: ({ children }) => (
                        <h2 className="mt-4 text-sm font-semibold tracking-tight text-foreground">{children}</h2>
                      ),
                      ul: ({ children }) => <ul className="mt-2 list-disc space-y-1 pl-5">{children}</ul>,
                    }}
                  >
                    {recommendation}
                  </ReactMarkdown>
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
