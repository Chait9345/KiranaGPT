// How the owner typed a question, so the answer can match it. The AI is told
// which one it is, because left to itself it sometimes answers in English.

const HINDI_WORDS = new Set((
  "aaj kal parso abhi kitna kitne kitni kya kyu kyun kaun kaunsa kisne kisko kiska kiski kis kab kahan kaise batao bata bataiye dikhao " +
  "hai hain tha thi hua hui hue gaya gayi hoga ka ki ke ko se mein mai par aur ya bhi nahi nahin sab sabse zyada jyada kam bacha bache bachi " +
  "bikri becha bechi udhaar udhar udhari bakaya paisa paise maal saman samaan dukaan dukan mera meri mere hafte mahine din khatam karna chahiye " +
  "ek teen chaar paanch aadha dhai dedh kar karo likh likho hata hatao bana banao jodo bech becho diye diya jama munafa rupaye badal badlo"
).split(" "));

export type QuestionLanguage = "hindi" | "hinglish" | "english";

export function questionLanguage(question: string): QuestionLanguage {
  if (/[\u0900-\u097F]/.test(question)) return "hindi";
  const words = question.toLowerCase().match(/[a-z]+/g) ?? [];
  const hindi = words.filter((word) => HINDI_WORDS.has(word)).length;
  // One such word can be a name or "udhaar" inside an English question.
  return hindi >= 2 || (hindi === 1 && words.length <= 2) ? "hinglish" : "english";
}
