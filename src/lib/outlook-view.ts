import type { Locale } from "@/lib/i18n/dictionary";
import { comingFestivals, daysUntil, isGood, skyGoods, skyOf, type Good, type Ideas, type Weather } from "@/lib/outlook";
import { quantityText } from "@/lib/quantity";
import type { StockItem } from "@/lib/shop-facts";

export type GoodRow = { name: string; percent: number; /** What is in the shop now. Null when it is not sold here. */ left: string | null; why: string };
export type FestivalRow = { id: string; name: string; from: string; days: number; moon: boolean; byAi: boolean; goods: GoodRow[] };
export type OutlookView = { sky: ReturnType<typeof skyOf> | null; skyRows: GoodRow[]; festivals: FestivalRow[]; own: FestivalRow[] };

const sum = (items: StockItem[]) => items.map((i) => quantityText(i.stock_level, i.unit_type)).slice(0, 2).join(", ");

export function outlookView({ stock, weather, ideas, today, locale }: { stock: StockItem[]; weather: Weather | null; ideas: Ideas[]; today: string; locale: Locale }): OutlookView {
  const rows = (goods: Good[]): GoodRow[] => goods.map((g) => {
    const have = stock.filter((item) => isGood(item.item_name, g));
    return { name: have.length === 1 ? have[0].item_name : g[locale], percent: g.percent, left: have.length ? sum(have) : null, why: "" };
  });
  const aiRows = (idea: Ideas): GoodRow[] => idea.goods.map((g) => {
    const item = stock.find((i) => i.id === g.item);
    return { name: item?.item_name ?? g.name, percent: g.percent, left: item ? quantityText(item.stock_level, item.unit_type) : null, why: g.why };
  });
  const festivals = comingFestivals(today, 75).slice(0, 4).map((f): FestivalRow => {
    const idea = ideas.find((i) => i.from === f.from && [f.en, f.hi].includes(i.name));
    return { id: f.id, name: f[locale], from: f.from, days: Math.max(0, daysUntil(today, f.from)), moon: f.moon === true, byAi: Boolean(idea), goods: idea ? aiRows(idea) : rows(f.goods) };
  });
  const listed = new Set(comingFestivals(today, 400).flatMap((f) => [f.en, f.hi]));
  const own = ideas.filter((i) => !listed.has(i.name)).map((i): FestivalRow => ({ id: `${i.name}-${i.from}`, name: i.name, from: i.from, days: Math.max(0, daysUntil(today, i.from)), moon: false, byAi: true, goods: aiRows(i) }));
  const sky = weather && skyOf(weather);
  return { sky, skyRows: sky ? rows(skyGoods(sky.sky)).filter((row) => row.left !== null) : [], festivals, own };
}
