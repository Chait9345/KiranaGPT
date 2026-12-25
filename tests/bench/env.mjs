import { createHmac } from "node:crypto";

// Fixed values for the private bench only. They open nothing outside it.
export const JWT_SECRET = "bench-only-secret-that-opens-nothing-else-0001";
export const GATEWAY_PORT = 54321;
export const REST_PORT = 54322;
export const APP_PORT = 3100;
export const PASSWORD = "bench-password";

const part = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
export function sign(claims) {
  const head = `${part({ alg: "HS256", typ: "JWT" })}.${part(claims)}`;
  return `${head}.${createHmac("sha256", JWT_SECRET).update(head).digest("base64url")}`;
}
export const ANON_KEY = sign({ role: "anon", iss: "bench", iat: 1700000000, exp: 4000000000 });

/** Environment that points the app at the bench. */
export const appEnv = {
  NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${GATEWAY_PORT}`,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: ANON_KEY,
  GROQ_API_KEY: "bench",
  AI_CALL_LIMIT: "10000",
  GROQ_BASE_URL: `http://127.0.0.1:${GATEWAY_PORT}/groq`,
  FESTIVALS: "off",
  WEATHER_URL: `http://127.0.0.1:${GATEWAY_PORT}/weather`,
  PLACES_URL: `http://127.0.0.1:${GATEWAY_PORT}/places`,
  NEXT_TELEMETRY_DISABLED: "1",
};
