"use client";

import * as React from "react";
import ReactMarkdown from "react-markdown";
import { Send, Sparkles } from "lucide-react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { askShopAssistant, type ChatMessage } from "@/lib/actions/chat";
import { spokenQuestion } from "@/lib/handoff";
import { cn } from "@/lib/utils";

const SUGGESTIONS = ["assistant.askLowStock", "assistant.askDebtors", "assistant.askSales", "assistant.askWeek"] as const;

type DisplayMessage = ChatMessage & { id: string; error?: boolean };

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

  React.useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, pending]);

  async function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed || pending) return;

    const history = messages.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.content }));
    const userMsg: DisplayMessage = { id: newId(), role: "user", content: trimmed };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setPending(true);

    try {
      const res = await askShopAssistant(history, trimmed);
      if (res.ok) {
        setMessages((prev) => [...prev, { id: newId(), role: "assistant", content: res.reply }]);
      } else {
        setMessages((prev) => [...prev, { id: newId(), role: "assistant", content: t(`error.${res.error}`), error: true }]);
      }
    } catch {
      setMessages((prev) => [...prev, { id: newId(), role: "assistant", content: t("error.aiFailed"), error: true }]);
    } finally {
      setPending(false);
    }
  }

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
    <div className="flex h-[calc(100dvh-6.125rem-var(--menu-height))] min-h-72 flex-col overflow-hidden rounded-2xl border border-border bg-card">
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4">
        {messages.length === 0 ? (
          <div className="grid h-full place-items-center px-4 text-center">
            <div>
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary">
                <Sparkles className="h-6 w-6" aria-hidden="true" />
              </div>
              <h1 className="mt-3 text-base font-semibold text-foreground">{t("assistant.heading")}</h1>
              <p className="mt-1 text-sm text-muted-foreground">{t("assistant.intro")}</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => send(t(s))}
                    className="min-h-10 rounded-full border border-border bg-muted px-4 py-2 text-sm font-medium text-foreground hover:bg-muted/70"
                  >
                    {t(s)}
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="grid gap-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={cn("flex", m.role === "user" ? "justify-end" : "justify-start")}
              >
                <div
                  className={cn(
                    "max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
                    m.role === "user"
                      ? "bg-primary text-primary-foreground"
                      : m.error
                        ? "border border-red-300 bg-red-50 text-red-700"
                        : "bg-muted text-foreground",
                  )}
                >
                  {m.role === "assistant" ? (
                    <ReactMarkdown components={markdownComponents}>{m.content}</ReactMarkdown>
                  ) : (
                    m.content
                  )}
                </div>
              </div>
            ))}

            {pending ? (
              <div className="flex justify-start">
                <div className="rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground" role="status">{t("assistant.thinking")}</div>
              </div>
            ) : null}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex items-end gap-2 border-t border-border p-3">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={t("assistant.placeholder")}
          aria-label={t("assistant.placeholder")}
          rows={1}
          className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
        />
        <button
          type="submit"
          disabled={pending || !input.trim()}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-60"
          aria-label={t("assistant.send")}
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
