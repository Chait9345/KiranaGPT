// Product barcodes in Indian shops are EAN-13, EAN-8 or UPC-A. A UPC-A code is
// the same number as an EAN-13 with a zero in front, and phones disagree about
// which of the two they report, so both spellings must find the same pack.

const RETAIL_LENGTHS = [8, 12, 13];

/** The last digit of a retail code is worked out from the others. */
export function hasValidCheckDigit(code: string): boolean {
  if (!/^\d+$/.test(code) || !RETAIL_LENGTHS.includes(code.length)) return false;
  const digits = [...code].reverse().map(Number);
  const sum = digits.slice(1).reduce((total, digit, i) => total + digit * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === digits[0];
}

/** Codes read by the camera: only real retail barcodes, never a QR link or a half-read number. */
export function readScannedCode(raw: unknown): string | null {
  const code = String(raw ?? "").trim();
  return hasValidCheckDigit(code) ? code : null;
}

/** Codes typed by hand. Shops also use their own short codes, so most text is allowed. */
export function readTypedCode(raw: unknown): { code: string; looksWrong: boolean } | null {
  const text = String(raw ?? "").trim();
  const digits = text.replace(/[\s-]/g, "");
  const code = /^\d+$/.test(digits) ? digits : text;
  if (code.length < 3 || code.length > 64) return null;
  return { code, looksWrong: RETAIL_LENGTHS.includes(code.length) && /^\d+$/.test(code) && !hasValidCheckDigit(code) };
}

/** Every way the same barcode may have been saved. Leading zeros matter and are kept. */
export function barcodeSpellings(code: string): string[] {
  if (/^\d{12}$/.test(code)) return [code, `0${code}`];
  if (/^0\d{12}$/.test(code)) return [code, code.slice(1)];
  return [code];
}
