"use client";

import { Check } from "lucide-react";
import * as React from "react";

import { useLocale } from "@/components/providers/LocaleProvider";
import { secondaryButton } from "@/components/ui/button-styles";
import { whatsappLink } from "@/lib/phone";

/** One message at a time, sent by the owner. Nothing goes out by itself. */
export function OffersClient({ people, start }: { people: Array<{ id: string; name: string; phone: string; shown: string }>; start: string }) {
  const { t } = useLocale();
  const [text, setText] = React.useState(start);
  const [opened, setOpened] = React.useState<string[]>([]);
  if (!people.length) return <p className="rounded-2xl bg-card p-6 text-center text-sm">{t("offers.none")}</p>;
  return (
    <>
      <label className="grid gap-2 text-sm font-medium">{t("offers.text")}
        <textarea rows={4} maxLength={600} value={text} onChange={(e) => setText(e.target.value)} className="w-full rounded-xl border border-border bg-card p-3 text-base font-normal" />
      </label>
      <ul className="divide-y divide-border">
        {people.map((person) => (
          <li key={person.id} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0"><span className="block break-words text-sm font-semibold">{person.name}</span><span className="text-xs text-muted-foreground">{person.shown}</span></span>
            <a href={whatsappLink(text, person.phone)} target="_blank" rel="noreferrer" aria-label={`${t("offers.send")}: ${person.name}`} onClick={() => setOpened((all) => [...all, person.id])} className={`${secondaryButton} shrink-0`}>
              {opened.includes(person.id) ? <Check className="h-4 w-4" aria-hidden="true" /> : null}{t("offers.send")}
            </a>
          </li>
        ))}
      </ul>
    </>
  );
}
