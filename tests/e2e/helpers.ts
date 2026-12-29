import { expect, type Page } from "@playwright/test";
import { GATEWAY_PORT, PASSWORD } from "../bench/env.mjs";
import { users } from "../bench/seed.mjs";

export async function bench<T = unknown>(action: string, body: unknown = {}): Promise<T> {
  const res = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/bench/${action}`, { method: "POST", body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`bench ${action}: ${await res.text()}`); // a typo in a test's SQL must not look like an empty shop
  return res.json() as Promise<T>;
}

export const sql = <T = Record<string, unknown>>(text: string, values: unknown[] = []) => bench<T[]>("sql", { text, values });

export async function signIn(page: Page, who: keyof typeof users, next = "/dashboard") {
  await page.goto("/sign-in");
  // Not by their labels: the page can be in Hindi.
  await page.locator("#email").fill(users[who].email);
  await page.locator("#password").fill(PASSWORD);
  await page.locator("form button[type=submit]").click();
  await page.waitForURL("**/dashboard");
  if (next !== "/dashboard") await page.goto(next);
}

const cart = (page: Page) => page.getByRole("region", { name: "Cart" });

/** One tap on Cash, UPI or (after choosing the customer) "Add to Udhaar". */
export const pay = (page: Page, how: "Cash" | "UPI" | "Add to Udhaar") => cart(page).getByRole("button", { name: how, exact: true }).click();

/** On phones: the bar with the total, Cash and UPI. */
export const payBar = (page: Page) => page.locator("[data-floating]");

/** A tap in its first half second, or right after another tap, does not count. */
export async function tapBar(page: Page, name: string) {
  await expect(payBar(page)).toBeVisible();
  await page.waitForTimeout(600);
  await payBar(page).getByRole("button", { name, exact: true }).click();
}

export async function chooseCustomer(page: Page, name: string) {
  await cart(page).getByRole("button", { name: "Udhaar", exact: true }).click();
  await page.getByPlaceholder("Customer name or phone…").fill(name.slice(0, 5));
  await cart(page).getByRole("button", { name: new RegExp(name) }).click();
}

/** Fails the test when the page logs an uncaught error. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return { expectNone: () => expect(errors).toEqual([]) };
}
