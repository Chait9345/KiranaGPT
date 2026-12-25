import type { SavedBill } from "@/lib/bills";
import type { Translate } from "@/lib/i18n/dictionary";
import { rupees } from "@/lib/money";
import { billName, lineText, paymentText } from "@/lib/receipt";
import type { Shop } from "@/lib/shop";
import { formatIst } from "@/lib/time";

// The bill as a PDF, made on the phone and never uploaded. The browser draws the
// text first, because it shapes Hindi correctly and most PDF tools do not.

const WIDTH = 360;
const EDGE = 22;
const INK = "#152521";
const SOFT = "#465953";

type Look = { size?: number; bold?: boolean; color?: string; align?: "left" | "center" | "right" };

/** Breaks between words, or inside a word that is wider than the paper. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number): string[] {
  const letters = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  const rows: string[] = [];
  let row = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const longer = row ? `${row} ${word}` : word;
    if (ctx.measureText(longer).width <= width) { row = longer; continue; }
    if (row) rows.push(row);
    row = "";
    for (const { segment } of letters.segment(word)) {
      if (row && ctx.measureText(row + segment).width > width) { rows.push(row); row = ""; }
      row += segment;
    }
  }
  return row ? [...rows, row] : rows;
}

/** Draws the bill and returns its height. Run once to measure and once to paint. */
function paint(ctx: CanvasRenderingContext2D, font: string, bill: SavedBill, shop: Shop | null, t: Translate): number {
  let y = EDGE;
  const write = (text: string, { size = 14, bold = false, color = INK, align = "left" }: Look = {}, from = EDGE, to = WIDTH - EDGE, top = y) => {
    ctx.font = `${bold ? 700 : 400} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = "middle";
    const x = align === "left" ? from : align === "right" ? to : (from + to) / 2;
    const rowHeight = size * 1.5; // Hindi needs room above and below the line
    const rows = wrap(ctx, text, to - from);
    rows.forEach((row, i) => ctx.fillText(row, x, top + rowHeight * (i + 0.5)));
    return rows.length * rowHeight;
  };
  const add = (text: string, look?: Look) => { y += write(text, look); };
  /** Text on the left with an amount on the right, level with its first row. */
  const pair = (left: string, right: string, look: Look = {}) => {
    ctx.font = `${look.bold ? 700 : 400} ${look.size ?? 14}px ${font}`;
    const room = ctx.measureText(right).width + 12;
    write(right, { ...look, align: "right" });
    y += write(left, look, EDGE, WIDTH - EDGE - room);
  };
  const rule = () => {
    y += 8;
    ctx.fillStyle = "#B9C4BF";
    ctx.fillRect(EDGE, y, WIDTH - EDGE * 2, 1);
    y += 9;
  };

  if (shop?.name) add(shop.name, { size: 20, bold: true, align: "center" });
  if (shop?.address) add(shop.address, { size: 12, color: SOFT, align: "center" });
  if (shop?.phone) add(shop.phone, { size: 12, color: SOFT, align: "center" });
  if (shop?.name) y += 6;
  add(t("bill.receipt"), { size: 13, color: SOFT, align: "center" });
  rule();
  pair(billName(bill, t), formatIst(bill.savedAt, t("lang")), { size: 13, bold: true });
  if (bill.cancelled) add(t("bill.cancelled"), { bold: true, color: "#A32222" });
  rule();
  for (const line of bill.lines) {
    pair(line.name, rupees(line.amount), { bold: true });
    add(lineText(line).replace(" x ", " × "), { size: 13, color: SOFT });
    y += 5;
  }
  rule();
  pair(t("pos.total"), rupees(bill.total), { size: 20, bold: true });
  y += 4;
  for (const text of paymentText(bill, t)) add(text, { size: 14 });
  y += 12;
  add(t("bill.thanks"), { size: 13, color: SOFT, align: "center" });
  return y + EDGE;
}

export function drawReceipt(bill: SavedBill, shop: Shop | null, t: Translate): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No canvas");
  const font = getComputedStyle(document.body).fontFamily;
  const height = Math.ceil(paint(ctx, font, bill, shop, t));
  // Phones refuse very large pictures, so a very long bill gets a little less sharp.
  const scale = Math.min(3, 16_000 / height, Math.sqrt(16_000_000 / (WIDTH * height)));
  canvas.width = Math.floor(WIDTH * scale);
  canvas.height = Math.floor(height * scale);
  ctx.scale(canvas.width / WIDTH, canvas.height / height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, WIDTH, height);
  paint(ctx, font, bill, shop, t);
  return canvas;
}

/** One page as wide as a shop printer's paper (80 mm) and as long as the bill. */
function pdfAround(jpeg: Uint8Array<ArrayBuffer>, width: number, height: number): Blob {
  const pageWidth = 226.77;
  const page = `${pageWidth} ${((pageWidth * height) / width).toFixed(2)}`;
  const parts: Uint8Array<ArrayBuffer>[] = [];
  const starts: number[] = [];
  let size = 0;
  const put = (part: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof part === "string" ? new TextEncoder().encode(part) : part;
    parts.push(bytes);
    size += bytes.length;
  };
  const object = (...body: Array<string | Uint8Array<ArrayBuffer>>) => {
    starts.push(size);
    [`${starts.length} 0 obj\n`, ...body, "\nendobj\n"].forEach(put);
  };
  const drawing = `q ${page.replace(" ", " 0 0 ")} 0 0 cm /Bill Do Q`;

  put("%PDF-1.4\n");
  object("<< /Type /Catalog /Pages 2 0 R >>");
  object("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  object(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page}] /Resources << /XObject << /Bill 4 0 R >> >> /Contents 5 0 R >>`);
  object(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`, jpeg, "\nendstream");
  object(`<< /Length ${drawing.length} >>\nstream\n${drawing}\nendstream`);
  const table = size;
  put(`xref\n0 ${starts.length + 1}\n0000000000 65535 f \n${starts.map((at) => `${String(at).padStart(10, "0")} 00000 n \n`).join("")}`);
  put(`trailer\n<< /Size ${starts.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

export async function receiptFile(bill: SavedBill, shop: Shop | null, t: Translate): Promise<File> {
  // A canvas does not wait for a font. Without this the first bill could be drawn in another one.
  const words = JSON.stringify([bill, shop]) + t("bill.receipt") + t("pos.total") + "₹0123456789";
  const font = getComputedStyle(document.body).fontFamily;
  await Promise.all(["400", "700"].map((weight) => document.fonts.load(`${weight} 14px ${font}`, words))).catch(() => null);
  await document.fonts.ready;
  const canvas = drawReceipt(bill, shop, t);
  const picture = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
  if (!picture) throw new Error("No picture");
  const pdf = pdfAround(new Uint8Array(await picture.arrayBuffer()), canvas.width, canvas.height);
  return new File([pdf], `Bill-${bill.no ?? bill.id.slice(0, 8)}.pdf`, { type: "application/pdf" });
}
