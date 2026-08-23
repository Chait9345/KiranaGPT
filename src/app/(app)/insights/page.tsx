import { redirect } from "next/navigation";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { createSupabaseServerClient } from "@/lib/supabase/server";
import { askAI, extractJson } from "@/lib/ai";
import { getLocale } from "@/lib/i18n/server";
import { translate, aiLanguageInstruction } from "@/lib/i18n/dictionary";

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

type Insight = {
  title: string;
  description: string;
  urgency: "high" | "medium" | "low";
  action_text: string;
};

// The model is asked for a bare array, but instruction-following isn't
// perfect - some responses wrap it as { insights: [...] } instead. Accept
// both shapes rather than silently producing zero insights.
function toInsightArray(parsed: unknown): unknown[] {
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object") {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.insights)) return obj.insights;
  }
  return [];
}

function coerceInsights(value: unknown): Insight[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => (v && typeof v === "object" ? (v as Record<string, unknown>) : null))
    .filter((v): v is Record<string, unknown> => Boolean(v))
    .map((v) => {
      const urgencyRaw = String(v.urgency ?? "low").toLowerCase();
      const urgency: Insight["urgency"] =
        urgencyRaw === "high" ? "high" : urgencyRaw === "medium" ? "medium" : "low";

      return {
        title: String(v.title ?? "Insight").slice(0, 60),
        description: String(v.description ?? "").slice(0, 120),
        urgency,
        action_text: String(v.action_text ?? "").slice(0, 60),
      };
    })
    .filter((v) => v.title.trim().length > 0);
}

export default async function InsightsPage() {
  const supabase = await createSupabaseServerClient();
  const locale = await getLocale();
  const t = (key: string) => translate(locale, key);

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/sign-in");
  }

  const { data: inventory } = await supabase.from("inventory").select("*").eq("owner_id", user.id);
  const { data: khatabook } = await supabase.from("khatabook").select("*").eq("owner_id", user.id);

  const nowDate = new Date();
  const todayStart = new Date(nowDate.getFullYear(), nowDate.getMonth(), nowDate.getDate());
  const yesterdayStart = new Date(todayStart);
  yesterdayStart.setDate(todayStart.getDate() - 1);

  const { data: txRows } = await supabase
    .from("transactions")
    .select("amount,created_at,payment_status")
    .eq("owner_id", user.id)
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

  let rawOutput = "";
  let insights: Insight[] = [];
  let error: string | null = null;

  if (!process.env.GROQ_API_KEY) {
    error = "Missing GROQ_API_KEY env var";
  } else {
    try {
      const system =
        "You are a retail operator copilot. Return STRICT JSON ONLY. No markdown, no prose.\n" +
        "Return a JSON object with this exact shape:\n" +
        "{\"insights\": [{\"title\": string, \"description\": string, \"urgency\": \"high\"|\"medium\"|\"low\", \"action_text\": string}]}\n" +
        "Rules:\n" +
        "- Max 6 insights\n" +
        "- description must be <= 15 words\n" +
        "- action_text must be <= 6 words\n" +
        "- Focus on revenue trends, weather signal (Bengaluru), low stock, dead stock, and high-risk debtors\n" +
        `- ${aiLanguageInstruction[locale]} Keep title/description/action_text in that language too, but keep JSON keys in English.\n`;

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

      rawOutput = await askAI({
        json: true,
        system,
        content: `Data:\n${JSON.stringify(payload)}`,
        maxTokens: 1536,
        timeoutMs: 25000,
      });

      if (!rawOutput.trim()) {
        error = "AI did not return a response.";
      } else {
        try {
          const parsed = extractJson(rawOutput);
          insights = coerceInsights(toInsightArray(parsed)).slice(0, 6);
          if (!insights.length) {
            error = "Couldn't generate insights this time - try refreshing the page.";
          }
        } catch {
          error = "Couldn't generate insights this time - try refreshing the page.";
        }
      }
    } catch (e) {
      error = describeError(e);
    }
  }

  return (
    <div className="grid gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("insights.title")}</CardTitle>
          <CardDescription>{t("insights.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-2xl border border-primary/35 bg-primary/5 p-5">
            <div className="text-sm font-semibold text-primary">{t("insights.priorityAlert")}</div>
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
                          {t("insights.nudge")}
                        </a>
                      ) : (
                        <span className="text-sm text-muted-foreground">{t("insights.missingPhone")}</span>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="text-sm text-muted-foreground">{t("insights.noAlerts")}</div>
              )}
            </div>
          </div>

          <div className="relative overflow-hidden rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
            <div className="relative">
              <div className="text-sm font-semibold text-emerald-700">{t("insights.dimaagAi")}</div>

              {error ? <div className="mt-3 whitespace-pre-wrap text-sm text-foreground">{error}</div> : null}

              {!error && insights.length ? (
                <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {insights.map((it, idx) => {
                    const urgencyClass =
                      it.urgency === "high"
                        ? "border-red-300"
                        : it.urgency === "medium"
                          ? "border-amber-300"
                          : "border-emerald-200";

                    const badgeClass =
                      it.urgency === "high"
                        ? "bg-red-100 text-red-700"
                        : it.urgency === "medium"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-emerald-100 text-emerald-700";

                    return (
                      <div
                        key={`${it.title}-${idx}`}
                        className={
                          "relative overflow-hidden rounded-2xl border bg-white p-4 shadow-sm " +
                          urgencyClass
                        }
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold tracking-tight text-foreground">{it.title}</div>
                            <div className="mt-1 text-xs text-muted-foreground">{it.description}</div>
                          </div>
                          <span className={"shrink-0 rounded-full px-2 py-1 text-[11px] font-medium " + badgeClass}>
                            {it.urgency.toUpperCase()}
                          </span>
                        </div>

                        {it.action_text.trim().length ? (
                          <div className="mt-3">
                            <div className="inline-flex h-9 items-center justify-center rounded-xl bg-emerald-100 px-3 text-sm font-medium text-emerald-800 ring-1 ring-emerald-200">
                              {it.action_text}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
