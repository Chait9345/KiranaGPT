// Is "गुप्ता" the same name as "Gupta"? Vowels are written in many ways, the
// consonants hardly are. Only used between the two scripts, and the owner still
// sees who was found before anything is saved.

const HINDI: Record<string, string> = {
  क: "k", ख: "K", ग: "g", घ: "G", ङ: "n", च: "c", छ: "C", ज: "j", झ: "J", ञ: "n", ट: "t", ठ: "T", ड: "d", ढ: "D", ण: "n", त: "t", थ: "T", द: "d", ध: "D", न: "n",
  प: "p", फ: "f", ब: "b", भ: "B", म: "m", य: "y", र: "r", ल: "l", व: "v", श: "S", ष: "S", स: "s", ह: "h", "ं": "n", "ँ": "n", ळ: "l",
};
const LATIN: Array<[RegExp, string]> = [[/ksh|x/g, "kS"], [/kh/g, "K"], [/gh/g, "G"], [/jh|zh/g, "J"], [/th/g, "T"], [/dh/g, "D"], [/ph/g, "f"], [/bh/g, "B"], [/sh/g, "S"], [/z/g, "j"], [/[qc]/g, "k"], [/w/g, "v"]];

const isHindi = (word: string) => /[\u0900-\u097F]/.test(word);

/** The consonants of one word, and whether it starts with a vowel. */
function bones(word: string): string {
  const text = word.normalize("NFKC").toLowerCase().replace(/\u093C/g, "");
  let out: string;
  if (isHindi(text)) out = [...text].map((c) => HINDI[c] ?? "").join("");
  else {
    out = text.replace(/chh|ch/g, (c) => (c === "chh" ? "C" : "\u0001"));
    for (const [from, to] of LATIN) out = out.replace(from, to);
    out = out.replace(/\u0001/g, "c").replace(/[^a-zA-Z]/g, "").replace(/[aeiou]/g, "");
  }
  // Double letters, and a last y or h, are not always written: Pandey and पांडे.
  out = out.replace(/(.)\1+/g, "$1").replace(/(?<=.)[yh]$/, "");
  return (/^[aeiou\u0904-\u0914]/.test(text) ? "a" : "") + out;
}

/** True when a Hindi and an English spelling can be the same word. Words in the same letters are not compared here. */
export function sameSound(one: string, other: string): boolean {
  if (isHindi(one) === isHindi(other)) return false;
  const [a, b] = [bones(one), bones(other)];
  return a.length >= 2 && a === b;
}
