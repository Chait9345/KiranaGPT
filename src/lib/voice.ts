// What the owner said, turned into something the app can do. Opening a screen
// needs no AI. For everything else the AI says what was meant, and the shop's
// own list decides which item it is.

import { inOurUnit } from "./bill-reading.ts";
import { alike, textKey } from "./match.ts";

export const SCREENS = {
  open_dashboard: "/dashboard", open_inventory: "/inventory", open_ledger: "/ledger", open_bills: "/bills",
  open_insights: "/insights", open_assistant: "/assistant", receive: "/receive/new", sell: "/pos",
  open_plan: "/plan", open_money: "/money", open_shop: "/settings",
} as const;
export type Screen = keyof typeof SCREENS;

// The names on the screens in both languages, and every older or shorter name.
const NAMES: Record<Screen, string[]> = {
  open_dashboard: ["dashboard", "home", "डैशबोर्ड", "डैश बोर्ड", "होम"],
  open_inventory: ["inventory", "stock", "stock manager", "इन्वेंटरी", "इन्वेंट्री", "स्टॉक", "स्टाक"],
  open_ledger: ["ledger", "udhaar", "udhar", "udhaar book", "khata", "khatabook", "khata book", "उधार", "उधारी", "खाता", "बही खाता", "उधार बही", "खाता बही"],
  open_bills: ["bills", "old bills", "purane bill", "बिल", "पुराने बिल", "सारे बिल"],
  open_insights: ["insights", "dimaag", "dimag", "dimaag ai", "दिमाग", "दिमाग ai", "दिमाग एआई", "इनसाइट्स", "इनसाइट"],
  open_assistant: ["ask ai", "assistant", "ask kiranagpt", "ai से पूछें", "एआई से पूछें", "असिस्टेंट"],
  receive: ["receive", "receive goods", "check a delivery", "delivery", "scan bill", "bill scan", "supplier bill", "maal aaya", "maal aya", "maal aa gaya", "maal lena hai", "डिलीवरी", "बिल स्कैन", "सप्लायर बिल", "सप्लायर का बिल", "माल आया", "माल आया है", "माल आ गया", "माल लेना है", "माल लें", "आया हुआ माल जाँचें"],
  sell: ["sell", "quick sell", "billing", "new bill", "naya bill", "bikri", "बेचें", "बिक्री", "बिलिंग", "नया बिल", "बेचना है"],
  // Only the full names. "Munafa" or "profit" alone is a question for the assistant.
  open_plan: ["what to buy", "क्या मँगाना है"],
  open_money: ["profit and money", "मुनाफ़ा और पैसा"],
  open_shop: ["shop details", "दुकान की जानकारी"],
};
// Words that say "open it" and nothing about what to open.
const FILLER = new Set([
  "open", "show", "go", "to", "the", "my", "me", "page", "screen", "please", "kholo", "khol", "kholiye", "dikhao", "dikha", "do", "karo", "kar", "jao", "chalo", "par", "pe", "ka", "ki", "wala",
  "खोलो", "खोल", "खोलें", "खोलिए", "दिखाओ", "दिखा", "दिखाएं", "दिखाएँ", "दिखाइए", "दो", "करो", "कर", "करें", "जाओ", "चलो", "पर", "पे", "पेज", "स्क्रीन", "वाला",
]);
// Written in two ways, but one word: दिमाग़ and दिमाग, जाँचें and जांचें.
const plain = (text: string) => textKey(text).replace(/\u093C/g, "").replace(/ँ/g, "ं");
const bare = (text: string) => plain(text).split(" ").filter((word) => !FILLER.has(word)).join(" ");
const byName = new Map(Object.entries(NAMES).flatMap(([screen, names]) => names.flatMap((name) => [[plain(name), screen as Screen], [bare(name), screen as Screen]] as const)));

/** "स्टॉक दिखाओ" opens Stock at once. Null when something else was said with it. */
export function screenFor(heard: string): Screen | null {
  return byName.get(plain(heard)) ?? byName.get(bare(heard)) ?? null;
}

/** Items the owner may have meant, by the spoken name or another name for it. An exact name wins. */
export function spokenItems<T extends { name: string }>(names: string[], items: T[]): T[] {
  const said = [...new Set(names.map((name) => name.trim()).filter(Boolean))];
  for (const name of said) {
    const exact = items.filter((item) => textKey(item.name) === textKey(name));
    if (exact.length) return exact;
  }
  // "haldi powder" also looks a little like Chilli Powder. Only the best ones count.
  const scores = new Map<T, number>();
  for (const { product, score } of said.flatMap((name) => alike(name, items))) scores.set(product, Math.max(score, scores.get(product) ?? 0));
  const best = Math.max(0, ...scores.values());
  return [...scores].filter(([, score]) => score >= best * 0.85).sort((a, b) => b[1] - a[1]).map(([item]) => item);
}

/** "500 gram" for an item kept in kg is 0.5. Null when the two cannot be compared, or nothing was said. */
export function spokenQuantity(quantity: number | null, unit: string, itemUnit: string): number | null {
  if (quantity === null) return null;
  return inOurUnit(quantity, unit, itemUnit);
}
