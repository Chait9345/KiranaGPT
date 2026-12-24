// Amounts of goods. Loose goods (kg, litres) can be sold by the gram or ml.
// Everything else is sold whole.

// The database has the same list in is_loose_unit(). A test compares the two.
const LOOSE: Record<string, "g" | "ml"> = {
  kg: "g", kgs: "g", kilo: "g", kilogram: "g", kilograms: "g", "किलो": "g", "किग्रा": "g",
  l: "ml", lt: "ml", ltr: "ml", litre: "ml", litres: "ml", liter: "ml", liters: "ml", "लीटर": "ml",
};
export const looseUnits = Object.keys(LOOSE);

/** The small unit for loose goods, or null for things sold whole. */
export const smallUnit = (unit: string): "g" | "ml" | null => LOOSE[unit.trim().toLowerCase()] ?? null;

/** Grams or ml, so sums never pick up floating-point dust. */
export const toThousandths = (quantity: number) => Math.round(quantity * 1000);

/** 0.25 kg reads as "250 g", 1.5 kg as "1.5 kg", 3 pcs as "3 pcs". */
export function quantityText(quantity: number, unit: string): string {
  const small = smallUnit(unit);
  const n = toThousandths(quantity) / 1000;
  if (small && Math.abs(n) < 1 && n !== 0) return `${toThousandths(quantity)} ${small}`;
  return [n.toLocaleString("en-IN", { maximumFractionDigits: 3 }), unit.trim()].filter(Boolean).join(" ");
}

/** Reads a typed amount. Null when it is empty, zero, negative, too fine, or part of a whole thing. */
export function readQuantity(raw: string, unit: string): number | null {
  const text = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const n = Number(text);
  if (n <= 0 || n > 1_000_000) return null;
  if (!smallUnit(unit)) return Number.isInteger(n) ? n : null;
  return Math.abs(n * 1000 - toThousandths(n)) < 1e-6 ? toThousandths(n) / 1000 : null;
}
