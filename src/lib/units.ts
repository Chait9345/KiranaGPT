// The units a kirana shop counts in. The same unit is always written the same way,
// so "Pc", "pcs" and "Pieces" are not three different things.

export const UNITS = ["pcs", "kg", "g", "L", "ml", "packet", "dozen", "box"] as const;

const SAME: Record<string, (typeof UNITS)[number]> = {
  pcs: "pcs", pc: "pcs", "pc.": "pcs", "pcs.": "pcs", piece: "pcs", pieces: "pcs", nos: "pcs", no: "pcs", unit: "pcs", units: "pcs", "पीस": "pcs", "नग": "pcs",
  kg: "kg", kgs: "kg", kilo: "kg", kilogram: "kg", kilograms: "kg", "किलो": "kg", "किग्रा": "kg",
  g: "g", gm: "g", gms: "g", gram: "g", grams: "g", "ग्राम": "g",
  l: "L", lt: "L", ltr: "L", ltrs: "L", litre: "L", litres: "L", liter: "L", liters: "L", "लीटर": "L",
  ml: "ml", "मिली": "ml",
  packet: "packet", packets: "packet", pkt: "packet", pkts: "packet", pack: "packet", packs: "packet", "पैकेट": "packet",
  dozen: "dozen", dozens: "dozen", doz: "dozen", dz: "dozen", darjan: "dozen", "दर्जन": "dozen",
  box: "box", boxes: "box", carton: "box", cartons: "box", peti: "box", "पेटी": "box",
};

/** "Pc" and "pieces" are "pcs". A unit we do not know stays as it was typed. */
export const cleanUnit = (typed: string): string => SAME[typed.normalize("NFC").trim().toLowerCase()] ?? typed.trim();
