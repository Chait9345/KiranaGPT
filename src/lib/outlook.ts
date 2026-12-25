// Festivals and weather: what usually sells more, and which of the shop's items
// that is. No AI here. The dates come from published calendars. How much more is
// only a starting estimate, and every screen says so.

import type { Event } from "./forecast.ts";
import { commonName } from "./kirana-words.ts";

/** One thing that sells more, and the words that find it in the shop. */
export type Good = { en: string; hi: string; find: string[]; percent: number };
const good = (en: string, hi: string, percent: number, ...find: string[]): Good => ({ en, hi, percent, find: [en.toLowerCase(), ...find] });

const G = {
  sugar: good("Sugar", "चीनी", 40), jaggery: good("Jaggery", "गुड़", 60), ghee: good("Ghee", "घी", 50), oil: good("Cooking oil", "तेल", 40, "oil"), maida: good("Maida", "मैदा", 50), suji: good("Suji", "सूजी", 50),
  besan: good("Besan", "बेसन", 50), riceFlour: good("Rice flour", "चावल का आटा", 60, "rice atta", "chawal atta"), coconut: good("Coconut", "नारियल", 70, "nariyal", "नारियल", "copra"), til: good("Sesame (til)", "तिल", 80, "til", "sesame", "तिल"),
  peanut: good("Peanuts", "मूंगफली", 60), dryFruit: good("Dry fruits", "मेवे", 60, "badam", "almond", "kaju", "cashew", "kishmish", "raisin", "pista", "dry fruit", "मेवा"), poha: good("Poha", "पोहा", 30), sabudana: good("Sabudana", "साबूदाना", 90, "sago", "साबूदाना"),
  kuttu: good("Kuttu or singhara atta", "कुट्टू या सिंघाड़े का आटा", 90, "kuttu", "singhara", "vrat"), rockSalt: good("Rock salt (sendha)", "सेंधा नमक", 80, "sendha", "rock salt", "सेंधा"), milk: good("Milk", "दूध", 40), curd: good("Curd", "दही", 40),
  agarbatti: good("Agarbatti", "अगरबत्ती", 60), camphor: good("Camphor and puja items", "कपूर और पूजा सामान", 60, "camphor", "kapoor", "kapur", "puja", "pooja", "roli", "कपूर", "पूजा"), candle: good("Candles and diyas", "मोमबत्ती और दीये", 100, "candle", "diya", "दीया"),
  matchbox: good("Matchbox", "माचिस", 30), sweets: good("Sweets and chocolates", "मिठाई और चॉकलेट", 60, "sweet", "chocolate", "mithai", "मिठाई", "चॉकलेट"), vermicelli: good("Vermicelli (sewai)", "सेवई", 100, "sewai", "seviyan", "vermicelli", "सेवई"), rice: good("Rice", "चावल", 30),
  colour: good("Colours (gulal)", "गुलाल और रंग", 150, "gulal", "colour", "color", "गुलाल"), cold: good("Cold drinks", "ठंडे पेय", 40, "cold drink", "cola", "soda", "juice", "sharbat", "lassi", "pepsi", "coke", "thums", "sprite", "frooti", "शरबत"),
  glucose: good("Glucose and ORS", "ग्लूकोज़ और ORS", 40, "glucose", "glucon", "ors", "ग्लूकोज़"), water: good("Water bottles", "पानी की बोतल", 40, "water"), icecream: good("Ice cream", "आइसक्रीम", 50, "ice cream", "kulfi"), lemon: good("Lemon", "नींबू", 40),
  tea: good("Tea", "चाय", 20), coffee: good("Coffee", "कॉफी", 20), noodles: good("Noodles", "नूडल्स", 25), onion: good("Onion and potato", "प्याज और आलू", 20, "onion", "potato"), biscuit: good("Biscuits", "बिस्कुट", 15), soup: good("Soup", "सूप", 30, "soup"),
  lotion: good("Body lotion and cream", "बॉडी लोशन और क्रीम", 30, "lotion", "vaseline", "cold cream", "boroline", "lip balm"), mosquito: good("Mosquito coil or liquid", "मच्छर की कॉइल", 30, "mosquito", "coil", "all out", "good knight", "mortein"), cleaner: good("Cleaners", "सफ़ाई का सामान", 40, "phenyl", "cleaner", "harpic", "lizol", "broom"),
};

export type Festival = { id: string; en: string; hi: string; from: string; to: string; /** Days before it when people start buying. */ before: number; goods: Good[]; /** Seen by the moon. */ moon?: true };
const day = (id: string, en: string, hi: string, from: string, goods: Good[], more: Partial<Festival> = {}): Festival => ({ id, en, hi, from, to: from, before: 5, goods, ...more });

/** 2027. Central government holiday list, and for the rest a published panchang for New Delhi. Checked on 25 December 2026. */
export const FESTIVALS: Festival[] = [
  day("new-year-2027", "New Year", "नया साल", "2026-12-31", [G.cold, G.sweets, G.biscuit, G.noodles], { to: "2027-01-01", before: 2 }),
  day("lohri-2027", "Lohri", "लोहड़ी", "2027-01-13", [G.peanut, G.til, G.jaggery, G.sweets]),
  day("sankranti-2027", "Makar Sankranti and Pongal", "मकर संक्रांति और पोंगल", "2027-01-14", [G.til, G.jaggery, G.poha, G.peanut, G.rice, G.ghee], { to: "2027-01-15" }),
  day("vasant-2027", "Vasant Panchami", "वसंत पंचमी", "2027-02-11", [G.sugar, G.rice, G.besan], { before: 2 }),
  day("shivratri-2027", "Maha Shivratri", "महाशिवरात्रि", "2027-03-06", [G.milk, G.sabudana, G.kuttu, G.rockSalt, G.peanut, G.agarbatti]),
  day("eid-2027", "Eid-ul-Fitr", "ईद-उल-फ़ित्र", "2027-03-10", [G.vermicelli, G.milk, G.sugar, G.dryFruit, G.ghee, G.rice], { moon: true }),
  day("holi-2027", "Holi", "होली", "2027-03-22", [G.colour, G.maida, G.suji, G.oil, G.sugar, G.besan, G.dryFruit, G.cold], { to: "2027-03-23", before: 7 }),
  day("chaitra-navratri-2027", "Gudi Padwa, Ugadi and Chaitra Navratri", "गुड़ी पड़वा, उगादी और चैत्र नवरात्रि", "2027-04-07", [G.sabudana, G.kuttu, G.rockSalt, G.coconut, G.jaggery, G.ghee, G.agarbatti, G.camphor], { to: "2027-04-15" }),
  day("akshaya-2027", "Akshaya Tritiya", "अक्षय तृतीया", "2027-05-09", [G.sweets, G.sugar, G.ghee], { before: 3 }),
  day("bakrid-2027", "Bakrid", "बक़रीद", "2027-05-17", [G.rice, G.oil, G.vermicelli, G.sugar, G.curd], { moon: true }),
  day("rakhi-2027", "Raksha Bandhan", "रक्षाबंधन", "2027-08-17", [G.sweets, G.vermicelli, G.sugar, G.milk, G.ghee, G.dryFruit]),
  day("janmashtami-2027", "Janmashtami", "जन्माष्टमी", "2027-08-24", [G.milk, G.curd, G.sugar, G.poha, G.sabudana, G.ghee, G.dryFruit, G.agarbatti], { to: "2027-08-25" }),
  day("teej-2027", "Hartalika Teej", "हरतालिका तीज", "2027-09-03", [G.suji, G.maida, G.ghee, G.sugar, G.coconut, G.dryFruit, G.camphor, G.agarbatti]),
  day("ganesh-2027", "Ganesh Chaturthi", "गणेश चतुर्थी", "2027-09-04", [G.riceFlour, G.jaggery, G.coconut, G.ghee, G.til, G.besan, G.sugar, G.agarbatti, G.camphor], { to: "2027-09-14" }),
  day("navratri-2027", "Sharad Navratri", "शारदीय नवरात्रि", "2027-09-30", [G.sabudana, G.kuttu, G.rockSalt, G.peanut, G.ghee, G.coconut, G.agarbatti, G.camphor], { to: "2027-10-09" }),
  day("karwa-2027", "Karwa Chauth", "करवा चौथ", "2027-10-18", [G.vermicelli, G.sweets, G.dryFruit, G.milk], { before: 3 }),
  day("diwali-2027", "Diwali", "दिवाली", "2027-10-29", [G.sweets, G.dryFruit, G.candle, G.oil, G.ghee, G.maida, G.besan, G.sugar, G.cleaner, G.matchbox, G.camphor], { to: "2027-10-31", before: 14 }),
  day("chhath-2027", "Chhath Puja", "छठ पूजा", "2027-11-04", [G.jaggery, G.ghee, G.coconut, G.rice, G.sugar, G.camphor], { before: 4 }),
  day("christmas-2027", "Christmas", "क्रिसमस", "2027-12-25", [G.maida, G.sugar, G.dryFruit, G.candle, G.sweets, G.cold]),
];

const shift = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const daysUntil = (today: string, date: string) => Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
/** Festivals that are on or still to come, the nearest first. */
export const comingFestivals = (today: string, within = 60, list = FESTIVALS): Festival[] => list.filter((f) => f.to >= today && daysUntil(today, f.from) <= within).sort((a, b) => a.from.localeCompare(b.from));

const tidy = (text: string) => ` ${text.normalize("NFKC").toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).map(commonName).join(" ")} `;
// "Rice flour" is not rice, "milk biscuit" is not milk, and washing powder is not food.
const NOT_FOOD = /\b(soap|shampoo|detergent|washing|toothpaste|agarbatti|hair)\b/;
/** Whether an item in the shop is this kind of goods. */
export function isGood(name: string, item: Good): boolean {
  const text = tidy(name);
  if (!item.find.some((word) => text.includes(tidy(word)))) return false;
  const says = tidy(item.find.join(" "));
  if (NOT_FOOD.test(text) && !NOT_FOOD.test(says)) return false;
  return !["biscuit", "flour", "chips", "chocolate"].some((other) => text.includes(` ${other} `) && !says.includes(` ${other} `));
}

export type Weather = { days: Array<{ day: string; max: number; min: number; rain: number }> };
export type Sky = "hot" | "cold" | "rain" | "mild";
const HOT = 35, COLD = 14, WET = 5; // degrees and millimetres
const SKY_GOODS: Record<Sky, Good[]> = {
  hot: [G.cold, G.water, G.glucose, G.icecream, G.lemon, G.curd], cold: [G.tea, G.coffee, G.jaggery, G.peanut, G.til, G.soup, G.lotion], rain: [G.tea, G.noodles, G.besan, G.onion, G.mosquito], mild: [],
};
/** The one thing about the coming days that matters most for the shop. */
export function skyOf({ days }: Weather): { sky: Sky; max: number; min: number; wet: number; days: number } {
  const max = Math.round(Math.max(...days.map((d) => d.max))), min = Math.round(Math.min(...days.map((d) => d.min))), wet = days.filter((d) => d.rain >= WET).length;
  return { sky: max >= HOT ? "hot" : wet >= Math.min(2, days.length) ? "rain" : min <= COLD ? "cold" : "mild", max, min, wet, days: days.length };
}
export const skyGoods = (sky: Sky) => SKY_GOODS[sky];

/** What the AI said for one festival, after it was checked. `item` is an item in the shop. */
export type Ideas = { name: string; from: string; to: string; before: number; lang: string; goods: Array<{ name: string; item: string | null; percent: number; why: string }> };

/** The days on which one item should sell more, for the forecast. The owner's own events are added elsewhere. */
export function outlookEvents(item: { id: string; name: string }, { festivals, ideas, weather }: { festivals: Festival[]; ideas: Ideas[]; weather: Weather | null }): Event[] {
  const events: Event[] = [];
  for (const f of festivals) {
    const found = f.goods.find((g) => isGood(item.name, g));
    if (found) events.push({ from: shift(f.from, -f.before), to: f.to, percent: found.percent });
  }
  for (const idea of ideas) {
    const found = idea.goods.find((g) => g.item === item.id);
    if (found) events.push({ from: shift(idea.from, -idea.before), to: idea.to, percent: found.percent });
  }
  if (weather) {
    const has = (sky: Sky) => SKY_GOODS[sky].find((g) => isGood(item.name, g));
    const [hot, cold, rain] = [has("hot"), has("cold"), has("rain")];
    for (const d of weather.days) {
      const today = d.max >= HOT ? hot : d.rain >= WET ? rain : d.min <= COLD ? cold : undefined;
      if (today) events.push({ from: d.day, to: d.day, percent: today.percent });
    }
  }
  return events;
}
