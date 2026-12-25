import qrcode from "qrcode-generator";

/** What every UPI app reads: who gets the money, and exactly how much. */
export function upiLink({ id, name, amount, note }: { id: string; name: string; amount: number; note: string }): string {
  const values = { pa: id, pn: name.slice(0, 40) || "Shop", am: amount.toFixed(2), cu: "INR", tn: note.slice(0, 40) };
  return `upi://pay?${Object.entries(values).map(([key, value]) => `${key}=${encodeURIComponent(value).replace(/%40/g, "@")}`).join("&")}`;
}

/** The dark squares as one path, in a square of `size` units. */
export function qrPath(text: string): { size: number; path: string } {
  const code = qrcode(0, "M");
  code.addData(text);
  code.make();
  const size = code.getModuleCount();
  let path = "";
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (code.isDark(y, x)) path += `M${x} ${y}h1v1h-1z`;
  return { size, path };
}
