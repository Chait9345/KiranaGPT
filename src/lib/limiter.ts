/** Says yes to at most `limit` calls per `windowMs` for each person. */
export function createLimiter(limit: number, windowMs: number) {
  const recent = new Map<string, number[]>();
  return (who: string, now = Date.now()): boolean => {
    const calls = (recent.get(who) ?? []).filter((time) => now - time < windowMs);
    if (calls.length >= limit) return false;
    recent.set(who, [...calls, now]);
    return true;
  };
}
