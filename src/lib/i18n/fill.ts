/**
 * Fills the gaps in a text: {n} becomes the value, and {n|item|items} the first
 * word for exactly one and the second for anything else. "1 kg" is also one.
 */
export function fill(text: string, values: Record<string, string | number>, missing = (gap: string) => gap): string {
  return text.replace(/\{(\w+)(?:\|([^|{}]*)\|([^|{}]*))?\}/g, (gap: string, name: string, one?: string, many?: string) =>
    one === undefined ? String(values[name] ?? missing(gap)) : (/^1(?![\d.,])/.test(String(values[name])) ? one : many!));
}
