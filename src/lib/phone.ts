/**
 * The number WhatsApp needs: country code first, digits only. Indian mobiles
 * are usually saved as ten digits, and wa.me would read those as a foreign
 * number, so 91 is added. Returns "" when the number cannot be trusted.
 */
export function whatsappNumber(raw: unknown): string {
  const text = String(raw ?? "").trim();
  const digits = text.replace(/\D/g, "");
  if (text.startsWith("+")) return digits.length >= 8 && digits.length <= 15 ? digits : "";
  const local = digits.replace(/^0+/, "");
  if (/^[6-9]\d{9}$/.test(local)) return `91${local}`;
  if (/^91[6-9]\d{9}$/.test(local)) return local;
  return "";
}

/** Opens a chat with this number, or WhatsApp's own contact picker without one. */
export function whatsappLink(message: string, phone?: unknown): string {
  return `https://wa.me/${whatsappNumber(phone)}?text=${encodeURIComponent(message)}`;
}
