// Numbers and amounts the way they are said in a shop: "dhai kilo", "पौने दो",
// "sawa sau", "teen packet". The AI only copies the words. The value is worked
// out here, so it is the same every time and can be tested.

const ONES: Array<[number, string]> = [
  [0, "zero shunya शून्य"], [1, "one ek एक"], [2, "two do दो"], [3, "three teen tin तीन"], [4, "four char chaar चार"], [5, "five paanch panch पांच"], [6, "six chhe chah che chhah छह छः छै छे"],
  [7, "seven saat sat सात"], [8, "eight aath ath आठ"], [9, "nine nau नौ"], [10, "ten das दस"], [11, "eleven gyarah gyara ग्यारह"], [12, "twelve barah bara बारह"], [13, "thirteen terah tera तेरह"],
  [14, "fourteen chaudah चौदह"], [15, "fifteen pandrah pandra पंद्रह पन्द्रह"], [16, "sixteen solah सोलह"], [17, "seventeen satrah सत्रह"], [18, "eighteen atharah athara अठारह"], [19, "nineteen unnis उन्नीस"],
  [20, "twenty bees bis बीस"], [21, "ikkis इक्कीस"], [22, "bais baees बाईस"], [23, "teis tees-3 तेईस"], [24, "chaubis चौबीस"], [25, "pachees pachis पच्चीस"], [30, "thirty tees तीस"], [35, "paintees पैंतीस"],
  [40, "forty chalis chaalis चालीस"], [45, "paintalis पैंतालीस"], [50, "fifty pachas pachaas पचास"], [55, "pachpan पचपन"], [60, "sixty saath साठ"], [65, "painsath पैंसठ"], [70, "seventy sattar सत्तर"],
  [75, "pachhattar pachattar पचहत्तर"], [80, "eighty assi अस्सी"], [85, "pachasi पचासी"], [90, "ninety nabbe नब्बे"], [95, "pachanve पचानवे पंचानवे"], [99, "ninyanve निन्यानवे"],
];
const plain = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\u0966-\u096F]/g, (d) => String(d.charCodeAt(0) - 0x966)).replace(/\u093C/g, "").replace(/ँ/g, "ं");
const words = (list: string) => list.split(" ").map(plain);
const SMALL = new Map(ONES.flatMap(([n, names]) => words(names).map((name) => [name, n] as const)));
const BIG = new Map([[100, "hundred sau सौ"], [1000, "thousand hazaar hazar hajar हजार"], [100_000, "lakh lac लाख"]].flatMap(([n, names]) => words(String(names)).map((name) => [name, Number(n)] as const)));
const SCORE = new Map([[12, "dozen darjan दर्जन"]].flatMap(([n, names]) => words(String(names)).map((name) => [name, Number(n)] as const)));
/** Whole amounts by themselves. */
const PARTS = new Map([[0.5, "half aadha adha aadhi adhi aadhe आधा आधी आधे"], [0.25, "quarter paav pav pao पाव"], [0.75, "pauna paun pauna पौना पौन"], [1.5, "dedh ded derh डेढ"], [2.5, "dhai dhaai adhai ढाई अढाई"]]
  .flatMap(([n, names]) => words(String(names)).map((name) => [name, Number(n)] as const)));
/** Words before a number: paune do is a quarter less than two, sawa do a quarter more, saadhe teen a half more. */
const BEFORE = new Map([[-0.25, "paune पौने"], [0.25, "sawa savva sava सवा"], [0.5, "saadhe sadhe sarhe साढे"]].flatMap(([n, names]) => words(String(names)).map((name) => [name, Number(n)] as const)));
const AND = new Set(words("and aur और"));
const SKIP = new Set(words("a and of aur ka ki ke और का की के rupaye rupay rupees rupee rs ₹ रुपये रुपए रुपया रुपे only sirf सिर्फ"));

/** 2.5 for "dhai", 125 for "sawa sau", 1500 for "dedh hazaar". Null when any word is not a number. */
export function spokenNumber(said: string): number | null {
  const tokens = plain(said).replace(/(\d),(?=\d)/g, "$1").replace(/₹|\brs\.?(?=\s|\d|$)/g, " ").replace(/\/-/g, " ").split(/[\s-]+/).filter((word) => word && (AND.has(word) || !SKIP.has(word)));
  while (AND.has(tokens[0])) tokens.shift();
  if (!tokens.length) return null;
  let total = 0;
  let now: number | null = null;
  let lead: number | null = null;
  let and = false; // "one and a half"
  for (const word of tokens) {
    if (AND.has(word)) { and = true; continue; }
    const digit = /^\d+(\.\d+)?$/.test(word) ? Number(word) : /^\d+\/\d+$/.test(word) && Number(word.split("/")[1]) ? Number(word.split("/")[0]) / Number(word.split("/")[1]) : null;
    const small = digit ?? SMALL.get(word) ?? PARTS.get(word);
    const big = BIG.get(word) ?? SCORE.get(word);
    if (BEFORE.has(word)) {
      if (lead !== null || now !== null) return null;
      lead = BEFORE.get(word)!;
    } else if (small !== undefined && small !== null) {
      // "do sau pachaas" adds up. "do teen" is not one number.
      if (now !== null) {
        if (!and || small >= 1 || !Number.isInteger(now)) return null;
        now += small;
      } else now = small + (lead ?? 0);
      lead = null;
    } else if (big) {
      const times = lead !== null ? 1 + lead : now ?? 1; // sawa sau is 125, paune sau 75
      total += times * big;
      [now, lead] = [null, null];
    } else return null;
  }
  if (lead !== null) return lead === 0.25 && !total ? 1.25 : null; // "sawa kilo"
  const value = Math.round((total + (now ?? 0)) * 1000) / 1000;
  return value >= 0 && value <= 10_000_000 ? value : null;
}

const pieces = (text: string) => plain(text).replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) ?? [];
// "Likh do" and "teen kar do" ask for something to be done. That do is not the number two.
const VERB = /(^|\s)(de|kar|bana|likh|hata|laga|daal|dal|bata|jod|rakh|nikal|दे|कर|बना|लिख|हटा|लगा|डाल|बता|जोड|जोड़|रख|निकाल) (do|दो)(?!\s+(?:kilo|kg|gram|litre|liter|packet|pcs|piece|darjan|dozen|sau|hazaar|hazar|किलो|ग्राम|लीटर|पैकेट|दर्जन|सौ|हज़ार|हजार))(?=\s|$)/gu;

const isNumber = (word: string) => BEFORE.has(word) || spokenNumber(word) !== null;

/** Every number in a sentence, each one as long as it goes: "paune do kilo aur teen" has 1.75 and 3, not 2. */
export function numbersIn(sentence: string): Array<{ words: string[]; n: number }> {
  const words = pieces(pieces(sentence).join(" ").replace(VERB, "$1$2"));
  const found: Array<{ words: string[]; n: number }> = [];
  for (let at = 0; at < words.length;) {
    let length = 0, n = 0;
    for (let l = 1; l <= 7 && at + l <= words.length; l++) {
      const last = words[at + l - 1];
      if (!isNumber(last) && !(l > 1 && AND.has(last))) break;
      const value = AND.has(last) ? null : spokenNumber(words.slice(at, at + l).join(" "));
      if (value !== null) [length, n] = [l, value];
    }
    if (length) found.push({ words: words.slice(at, at + length), n });
    at += length || 1;
  }
  return found;
}

/**
 * The number the AI read, but only when that same number was really said: "ek",
 * "एक" and "1" are one number. When it copied only half of one, like "do" out of
 * "paune do", the whole one counts.
 */
export function numberSaid(read: string, whole: string): number | null {
  const n = spokenNumber(read), said = numbersIn(whole);
  if (n === null) return null;
  if (said.some((number) => number.n === n)) return n;
  const around = said.filter((number) => pieces(read).every((word) => number.words.includes(word)));
  return around.length === 1 ? around[0].n : null;
}

/** True when every word is really in what was said, so the AI cannot add a number of its own. */
export function wasSaid(part: string, whole: string): boolean {
  const said = new Set(pieces(whole));
  return pieces(part).every((word) => said.has(word));
}
