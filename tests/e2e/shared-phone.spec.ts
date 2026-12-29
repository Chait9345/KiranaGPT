import { expect, test } from "@playwright/test";
import { bench, pay, signIn, sql, watchErrors } from "./helpers";

test.beforeEach(() => bench("reset"));

test("offline: a clear message, and no shop data stored on the phone", async ({ page, context }) => {
  const errors = watchErrors(page);
  await signIn(page, "audit");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  for (const screen of ["/pos", "/ledger", "/inventory", "/dashboard"]) {
    await page.goto(screen);
    await page.waitForLoadState("networkidle");
  }

  // Only the app's own files may be on the phone, and none may contain shop data.
  const stored = await page.evaluate(async () => {
    const appFile = /^\/(_next\/static|icons)\/|^\/(offline|logo\.png|favicon\.ico|manifest\.json)$/;
    const found: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const text = await (await cache.match(request))!.clone().text();
        if (!appFile.test(new URL(request.url).pathname) || /Asha Sample|13,400/.test(text)) found.push(request.url);
      }
    }
    return found;
  });
  expect(stored).toEqual([]);

  await context.setOffline(true);
  await page.goto("/ledger").catch(() => {});
  await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible();
  await expect(page.getByText("Asha Sample")).toHaveCount(0);
  await context.setOffline(false); // comes back by itself
  await expect(page.getByRole("link", { name: /Asha Sample/ })).toBeVisible();
  errors.expectNone();
});

test("losing the connection during a sale keeps the cart and never bills twice", async ({ page, context }) => {
  await signIn(page, "audit", "/pos");
  await page.getByRole("button", { name: /Soap/ }).click();
  const cart = page.getByRole("region", { name: "Cart" });

  await context.setOffline(true);
  await pay(page, "Cash");
  await expect(cart.getByRole("alert")).toContainText("No answer came back");
  await context.setOffline(false);
  await page.waitForTimeout(1000);
  await expect(cart.getByText("Soap")).toBeVisible(); // still there after the connection returns
  expect(await sql("select 1 from public.transactions")).toHaveLength(0);

  await pay(page, "Cash");
  await expect(cart.getByText(/Sale saved/)).toBeVisible();
  expect(await sql("select 1 from public.transactions")).toHaveLength(1);
});

test("after signing out, the back button and old links show nothing from the shop", async ({ page }) => {
  await signIn(page, "audit", "/ledger");
  await expect(page.getByRole("link", { name: /Asha Sample/ })).toBeVisible();
  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page.getByRole("cell", { name: "Rice", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/sign-in");
  for (let i = 0; i < 3; i++) {
    await page.goBack().catch(() => null);
    await page.waitForTimeout(700);
    await expect(page.getByText("Asha Sample")).toHaveCount(0);
    await expect(page.getByText("Rice")).toHaveCount(0);
  }
  await page.goto("/ledger");
  await expect(page).toHaveURL(/sign-in/);
});

test("the next shop on the same phone sees only its own data", async ({ page }) => {
  await signIn(page, "audit", "/ledger");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/sign-in");
  await signIn(page, "second", "/ledger");
  await expect(page.getByRole("link", { name: /Second shop buyer/ })).toBeVisible();
  await expect(page.getByText("Asha Sample")).toHaveCount(0);
});

test("a phone left alone for hours stays signed in, and later pages do not renew it again", async ({ page }) => {
  const renewals = async () => (await bench<unknown[]>("calls")).filter((call) => call === "renewed").length;
  await signIn(page, "shortSession"); // this sign-in runs out after five seconds
  await page.waitForTimeout(5500);
  await page.goto("/ledger");
  await page.waitForLoadState("networkidle");
  const first = await renewals();
  expect(first).toBeGreaterThan(0);
  for (const screen of ["/inventory", "/pos", "/dashboard"]) {
    await page.goto(screen);
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveURL(new RegExp(`${screen}$`));
  }
  expect(await renewals()).toBe(first);
});

test("signed out from somewhere else: nothing is billed, and the cart waits for its own shop only", async ({ page }) => {
  const cart = page.getByRole("region", { name: "Cart" });
  await signIn(page, "audit", "/pos");
  await page.getByRole("button", { name: /Soap/ }).click();
  await page.context().clearCookies();
  await pay(page, "Cash");
  await page.waitForURL("**/sign-in**");
  await expect(page.getByRole("alert").filter({ hasText: "your cart is still here" })).toBeVisible();
  expect(await sql("select 1 from public.transactions")).toHaveLength(0);

  await signIn(page, "second", "/pos"); // another shop on the same phone
  await expect(page.getByRole("button", { name: /Second shop tea/ })).toBeVisible();
  await expect(cart.getByText("Soap")).toHaveCount(0);
  await page.context().clearCookies();
  await signIn(page, "audit", "/pos");
  await expect(cart.getByText("Soap")).toBeVisible();
  await pay(page, "Cash");
  await expect(cart.getByText(/Sale saved/)).toBeVisible();
});

test("sign-up and sign-in explain problems in the owner's language, and links cannot add their own words", async ({ page, context }) => {
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill("audit@example.test");
  await page.getByLabel("Password").fill("whatever-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This email already has an account." })).toBeVisible();
  await page.goto("/sign-up");
  await page.getByLabel("Email").fill("confirm-me@example.test");
  await page.getByLabel("Password").fill("whatever-1");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Open the link we sent to your email" })).toBeVisible();

  await context.addCookies([{ name: "locale", value: "hi", url: "http://127.0.0.1:3100" }]);
  await page.goto("/sign-in");
  await page.getByLabel("ईमेल").fill("audit@example.test");
  await page.getByLabel("पासवर्ड").fill("wrong-password");
  await page.getByRole("button", { name: "साइन इन" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "ईमेल या पासवर्ड ग़लत है।" })).toBeVisible();
  await page.goto("/sign-in?error=Your+account+is+blocked.+Call+98765");
  await expect(page.getByText("98765")).toHaveCount(0);
});
