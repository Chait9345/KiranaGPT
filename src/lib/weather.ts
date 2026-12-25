import type { Weather } from "@/lib/outlook";

// Weather by Open-Meteo.com (CC BY 4.0). Free for non-commercial use, without a key.
// Only the town's position is sent, rounded to about 100 metres. Nothing about the shop.
const FORECAST = process.env.WEATHER_URL ?? "https://api.open-meteo.com/v1/forecast";
const PLACES = process.env.PLACES_URL ?? "https://geocoding-api.open-meteo.com/v1/search";

const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/** The next 7 days. Null when it could not be read: the plan then simply goes without it. */
export async function readWeather(place: { latitude: number; longitude: number }): Promise<Weather | null> {
  try {
    const query = new URLSearchParams({ latitude: String(place.latitude), longitude: String(place.longitude), daily: "temperature_2m_max,temperature_2m_min,precipitation_sum", timezone: "Asia/Kolkata", forecast_days: "7" });
    const res = await fetch(`${FORECAST}?${query}`, { signal: AbortSignal.timeout(2500), next: { revalidate: 3 * 60 * 60 } });
    if (!res.ok) return null;
    const { daily } = (await res.json()) as { daily?: Record<string, unknown[]> };
    const days = (daily?.time ?? []).flatMap((day, i) => {
      const [max, min, rain] = [number(daily?.temperature_2m_max?.[i]), number(daily?.temperature_2m_min?.[i]), number(daily?.precipitation_sum?.[i])];
      return typeof day === "string" && max !== null && min !== null ? [{ day, max, min, rain: rain ?? 0 }] : [];
    });
    return days.length ? { days } : null;
  } catch {
    return null;
  }
}

/** Where an Indian town is. `null` when there is none with that name, `undefined` when the service did not answer. */
export async function findCity(name: string): Promise<{ latitude: number; longitude: number } | null | undefined> {
  try {
    const res = await fetch(`${PLACES}?${new URLSearchParams({ name, count: "10", language: "en", format: "json" })}`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return undefined;
    const { results } = (await res.json()) as { results?: Array<Record<string, unknown>> };
    const found = (results ?? []).find((row) => row.country_code === "IN");
    const [latitude, longitude] = [number(found?.latitude), number(found?.longitude)];
    return latitude === null || longitude === null ? null : { latitude: Math.round(latitude * 1000) / 1000, longitude: Math.round(longitude * 1000) / 1000 };
  } catch {
    return undefined;
  }
}
