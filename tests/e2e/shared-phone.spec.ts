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
    const appFile = /^\/(_next\/static|icons|samples)\/|^\/(offline|logo\.png|favicon\.ico|manifest\.json)$/;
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
  await page.getByRole("link", { name: "Stock manager" }).click();
  await expect(page.getByRole("cell", { name: "Rice", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign Out" }).click();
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
  await page.getByRole("button", { name: "Sign Out" }).click();
  await page.waitForURL("**/sign-in");
  await signIn(page, "second", "/ledger");
  await expect(page.getByRole("link", { name: /Second shop buyer/ })).toBeVisible();
  await expect(page.getByText("Asha Sample")).toHaveCount(0);
});
