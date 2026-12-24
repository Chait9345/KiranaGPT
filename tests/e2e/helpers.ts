import { expect, type Page } from "@playwright/test";
import { GATEWAY_PORT, PASSWORD } from "../bench/env.mjs";
import { users } from "../bench/seed.mjs";

export async function bench<T = unknown>(action: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/bench/${action}`, { method: "POST", body: JSON.stringify(body) });
  return res.json() as Promise<T>;
}

export const sql = <T = Record<string, unknown>>(text: string, values: unknown[] = []) => bench<T[]>("sql", { text, values });

export async function signIn(page: Page, who: keyof typeof users, next = "/dashboard") {
  await page.goto("/sign-in");
  await page.getByLabel("Email").fill(users[who].email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL("**/dashboard");
  if (next !== "/dashboard") await page.goto(next);
}

/** Fails the test when the page logs an uncaught error. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return { expectNone: () => expect(errors).toEqual([]) };
}
