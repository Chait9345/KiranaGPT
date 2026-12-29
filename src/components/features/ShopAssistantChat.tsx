"use client";

import * as React from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import { ChevronRight, Send } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { DraftCard, PlanCard, type DraftEnd } from "@/components/features/DraftCard";
import { PageHead } from "@/components/ui/page-head";
import { talk, type OpenDraft } from "@/lib/actions/agent";
import type { ChatMessage } from "@/lib/actions/chat";
import type { SavedPlan } from "@/lib/actions/plan";
import { openInAssistant, spokenQuestion } from "@/lib/handoff";
import { cn } from "@/lib/utils";

const SUGGESTIONS = ["assistant.askLowStock", "assistant.askDebtors", "assistant.askSales", "assistant.askWeek", "assistant.askPlan", "assistant.askProfit"] as const;

type DisplayMessage = ChatMessage & { id: string; error?: boolean; draft?: OpenDraft; end?: DraftEnd; plan?: SavedPlan; href?: string };

function newId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// Minimal manual styling for markdown content instead of pulling in
// the @tailwindcss/typography plugin for one chat bubble.
const markdownComponents = {
  p: (props: React.ComponentPropsWithoutRef<"p">) => <p className="my-1 first:mt-0 last:mb-0" {...props} />,
  ul: (props: React.ComponentPropsWithoutRef<"ul">) => (
    <ul className="my-1 list-disc space-y-0.5 pl-5" {...props} />
  ),
  ol: (props: React.ComponentPropsWithoutRef<"ol">) => (
    <ol className="my-1 list-decimal space-y-0.5 pl-5" {...props} />
  ),
  li: (props: React.ComponentPropsWithoutRef<"li">) => <li {...props} />,
  strong: (props: React.ComponentPropsWithoutRef<"strong">) => <strong className="font-semibold" {...props} />,
  a: (props: React.ComponentPropsWithoutRef<"a">) => (
    <a className="underline underline-offset-2" target="_blank" rel="noreferrer" {...props} />
  ),
};

export function ShopAssistantChat() {
  const { t } = useLocale();
  const [messages, setMessages] = React.useState<DisplayMessage[]>([]);
  const [input, setInput] = React.useState("");
  const [pending, setPending] = React.useState(false);
  const scrollRef = React.useRef<HTMLDivElement>(null);
  /** Asked while the last answer was still on its way. It is sent right after it. */
  const waiting = React.useRef<string | null>(null);
  const [next, setNext] = React.useState("");

  // To the newest message, at its start: a bill is read from the top. Tapping something on it does not scroll.
  React.useEffect(() => {
    const list = scrollRef.current, newest = list?.querySelector<HTMLElement>("[data-message]:last-of-type");
    if (list && messages.length) list.scrollTo({ top: pending || !newest ? list.scrollHeight : newest.offsetTop - list.offsetTop - 8, behavior: "smooth" });
  }, [messages.length, pending]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return;
    if (pending) { waiting.current = trimmed; setNext(trimmed); return; }

    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    const userMsg: DisplayMessage = { id: newId(), role: "user", content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setPending(true);

    try {
      // What was opened last is what a correction like "make it three" is about.
      const last = messages.findLast((m) => (m.draft && !m.end) || m.plan);
      const res = await talk(history, trimmed, { draft: last?.draft?.id, plan: last?.plan && { series: last.plan.series, budget: last.plan.plan.budget / 100, reserve: last.plan.plan.reserve / 100 } });
      if (res.ok) {
        // A corrected bill moves down to the newest message, so there is never an old copy to tap.
        setMessages((prev) => [
          ...prev.map((m) => ((res.draft && m.draft?.id === res.draft.id) || (res.plan && m.plan?.series === res.plan.series) ? { ...m, draft: undefined, plan: undefined } : m)),
          { id: newId(), role: "assistant", content: res.reply, draft: res.draft, plan: res.plan, href: res.href },
        ]);
      } else {
        setMessages((prev) => [...prev, { id: newId(), role: "assistant", content: t(`error.${res.error}`), error: true }]);
      }
    } catch {
      setMessages((prev) => [...prev, { id: newId(), role: "assistant", content: t("error.aiFailed"), error: true }]);
    } finally {
      setPending(false);
    }
  }

  const anyOpen = messages.some((m) => (m.draft && !m.end) || m.plan);
  React.useEffect(() => {
    openInAssistant.now = anyOpen;
    return () => { openInAssistant.now = false; };
  }, [anyOpen]);
  const update = (id: string, change: Partial<DisplayMessage>) => setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, ...change } : m)));

  // A question asked by voice, on this screen or on another one.
  const answerSpoken = React.useEffectEvent(() => {
    const question = spokenQuestion.take();
    if (question) void send(question);
  });
  React.useEffect(() => {
    const timer = window.setTimeout(() => answerSpoken());
    const stop = spokenQuestion.onGiven(() => answerSpoken());
    return () => { window.clearTimeout(timer); stop(); };
  }, []);

  const sendWaiting = React.useEffectEvent(() => {
    const question = waiting.current;
    if (!question) return;
    waiting.current = null;
    setNext("");
    void send(question);
  });
  React.useEffect(() => { if (!pending) sendWaiting(); }, [pending]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    send(input);
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  }

  return (
    // On a phone it starts right under the top bar, so the header has no gap above it.
    // Before the first question the page itself scrolls: on a short screen all the suggestions can be reached.
    <div className={cn("-mt-5 flex flex-col md:mt-0", messages.length
      ? "h-[calc(100dvh-4.875rem-var(--safe-top)-var(--menu-height))] min-h-72 md:h-[calc(100dvh-6.125rem-var(--safe-top))]"
      : "min-h-[calc(100dvh-4.875rem-var(--safe-top)-var(--menu-height))] md:min-h-[calc(100dvh-6.125rem-var(--safe-top))]")}>
      <div ref={scrollRef} className="-mx-4 flex-auto overflow-y-auto px-4 pb-4">
        <div className="mx-auto grid w-full gap-3 md:max-w-2xl">
          <PageHead className="mt-0" title={t("nav.ask")} hint={t("assistant.intro")} />
          {messages.length ? null : (
            <div className="divide-y divide-border">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(t(s))}
                  className="flex min-h-13 w-full items-center justify-between gap-3 py-2 text-left text-base hover:bg-muted/50"
                >
                  {t(s)}<ChevronRight className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                </button>
              ))}
            </div>
          )}
          {messages.map((m) => (
            <div
              key={m.id}
              data-message=""
              className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
            >
              <div
                className={cn(
                  "max-w-[92%] rounded-2xl px-4 py-3 text-base leading-relaxed",
                  m.role === "user"
                    ? "rounded-br-md bg-primary text-primary-foreground"
                    : m.error
                      ? "border border-missing/40 bg-missing/10 text-missing"
                      : "rounded-bl-md bg-card text-foreground",
                )}
              >
                {m.role === "assistant" ? (
                  <ReactMarkdown components={markdownComponents}>{m.content}</ReactMarkdown>
                ) : (
                  m.content
                )}
                {m.draft ? <div className="mt-2"><DraftCard open={m.draft} end={m.end} onChange={(draft) => update(m.id, { draft })} onEnd={(end) => update(m.id, { end })} /></div> : null}
                {m.href ? <Link href={m.href} className="mt-1 inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-2">{t("draft.openStock")}</Link> : null}
                {m.plan ? <div className="mt-2"><PlanCard saved={m.plan} /></div> : null}
              </div>
            </div>
          ))}

          {pending ? (
            <div className="flex justify-start">
              <div className="rounded-2xl rounded-bl-md bg-card px-4 py-3 text-sm text-muted-foreground" role="status">{t("assistant.thinking")}</div>
            </div>
          ) : null}
          {next ? <p className="justify-self-end rounded-2xl rounded-br-md border border-dashed border-voice px-4 py-3 text-base">{next}</p> : null}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="sticky bottom-[var(--menu-height)] mx-auto flex w-full max-w-2xl items-end gap-2 border-t border-border bg-background pb-1 pt-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t("assistant.placeholder")}
          aria-label={t("assistant.placeholder")}
          rows={1}
          className="max-h-32 min-h-12 flex-1 resize-none rounded-xl border border-border bg-card px-3 py-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        />
        <button
          type="submit"
          disabled={pending || !input.trim()}
          className="inline-flex min-h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-60"
          aria-label={t("assistant.send")}
        >
          <Send className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}
