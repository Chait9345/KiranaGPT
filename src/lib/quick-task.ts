// What can be understood without the AI. This also runs on the phone, so nothing
// that belongs to the server may be imported here.

export const TASKS = [
  "sell", "payment", "add_stock", "change", "plan", "forecast", "profit", "balance", "money", "slow", "expiry", "margin", "what_if", "stock", "price", "ask", "unsupported",
] as const;
export type TaskKind = (typeof TASKS)[number];
export type Period = "today" | "yesterday" | "week" | "month";
export type SaidItem = {
  /** The name as said, and its other spellings. */
  names: string[];
  /** Word for word, like "dhai". */
  said: string;
  quantity: number | null; unit: string; remove: boolean; /** The name was not in the sentence, only the AI said it. */ unsaid?: boolean ;
};
export type Task = {
  kind: TaskKind; items: SaidItem[]; customer: string[]; pay: "cash" | "upi" | "udhaar" | null;
  amount: number | null; keepBack: number | null; days: number | null; period: Period; what: "price" | "cost" | "cost_up" | "cost_down" | null;
  /** The AI gave a number that was not in the sentence. */
  doubtful: boolean;
};
export const noTask: Task = { kind: "ask", items: [], customer: [], pay: null, amount: null, keepBack: null, days: null, period: "today", what: null, doubtful: false };

export const low = (text: string) => text.normalize("NFKC").toLowerCase().replace(/\u093C/g, "").replace(/ँ/g, "ं");
export const has = (text: string, words: string) => new RegExp(`(^|[^\\p{L}\\p{M}])(${words})(?![\\p{L}\\p{M}])`, "u").test(text);

/** Clear questions need no AI, so they also work when it is down. Null when it is not clear enough. */
export function quickTask(sentence: string): Task | null {
  const text = low(sentence);
  const period: Period = has(text, "kal|yesterday|कल") ? "yesterday" : has(text, "hafte|hafta|week|7 din|हफ्ते|हफ्ता|सप्ताह") ? "week" : has(text, "mahine|mahina|month|30 din|महीने|महीना") ? "month" : "today";
  if (has(text, "agar|if|अगर")) return null;
  const amounts = [...text.replace(/(\d),(?=\d)/g, "$1").matchAll(/(?:₹|rs\.?|rupees?|rupaye)?\s*(\d+(?:\.\d+)?)\s*(din|days?|दिन)?/gu)].filter((m) => !m[2]).map((m) => ({ n: Number(m[1]), at: m.index }));
  const buying = has(text, "mangwana|mangwau|mangwaun|mangau|mangaun|manga|mangana|kharidu|kharidun|kharid|kharidna|khareedu|purchase|restock|stock kharidu|buy|plan|मंगवाना|मंगाना|मंगाऊं|खरीदूं|खरीदना|खरीद");
  // "50 kilo" and "for three days" need a closer look.
  const more = has(text, "supplier|din|days?|दिन|kilo|kg|gram|litre|liter|packet|pcs|piece|darjan|dozen|किलो|ग्राम|लीटर|पैकेट|दर्जन");
  if (buying && !more && amounts.length === 1 && amounts[0].n >= 50 && !has(text, "bachakar|bacha kar|bachake|reserve|keep|बचाकर|बचा कर")) return { ...noTask, kind: "plan", amount: amounts[0].n };
  if (has(text, "munafa|munafe|profit|kamaya|kamai|मुनाफा|कमाई|कमाया") && !amounts.length && !has(text, "kis|kaunsa|kaunse|which|product|किस|कौनसा|कौन सा")) return { ...noTask, kind: "profit", period };
  if (has(text, "phansa|phasa|phansi|atka|blocked|फंसा|अटका")) return { ...noTask, kind: "money" };
  if (has(text, "expire|expiry|expired|expiring|एक्सपायर|एक्सपायरी")) return { ...noTask, kind: "expiry" };
  if (has(text, "nahi bik|nahin bik|not selling|slow moving|dead stock|नहीं बिक")) return { ...noTask, kind: "slow" };
  return null;
}

/** Whether a sentence is worth one AI call to find a task in it. Everything else is a plain question. */
export function looksLikeTask(sentence: string): boolean {
  const text = low(sentence);
  if (has(text, [
    "mangwana|manga|mangau|mangana|kharid|kharidu|kharidna|kharidun|plan|budget|buy|order|restock", "kitne din|chalega|chalegi|chalenge|khatam|kab tak|run out|how many days|how long|chahiye|need|forecast",
    "agar|if|margin|bhav|daam|price|rate", "मंगवाना|मंगाना|मंगवाऊं|मंगाऊं|खरीद|खरीदूं|खरीदना|प्लान|बजट|कितने दिन|कब तक|चलेगा|चलेगी|खत्म|चाहिए|अगर|मार्जिन|भाव|दाम",
  ].join("|"))) return true;
  // "How much did I sell?" asks about the past. "Sell two soaps" is something to do.
  if (has(text, "what|how|who|which|when|why|kya|kitna|kitne|kitni|kaun|kaunsa|kaunse|kis|kiska|kisne|kisko|kab|kyun|क्या|कितना|कितने|कितनी|कौन|किस|किसका|किसने|किसको|कब|क्यों")) return false;
  return has(text, [
    "becho|bech|bechu|bechun|bill|de do|dedo|de diya|dena|likh|likho|likhna|udhaar|udhar|credit|khate|khaate|jama|wapas|chuka|chukaya|diye|diya|sell|sold|add|jodo|jod|daalo|dalo|put|give|paid|received|got",
    "hata do|hatao|nahi|nahin|kar do|remove|instead|change|not|delete|cancel|send|bhejo|bhej",
    "बेचो|बेच|बिल|दे दो|देदो|दिया|देना|लिखो|लिख|उधार|खाते|जमा|वापस|दिए|हटा|नहीं|कर दो|भेजो|भेज|जोडो|जोड|डालो|डाल",
  ].join("|"));
}
