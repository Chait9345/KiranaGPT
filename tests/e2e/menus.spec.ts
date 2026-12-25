import { expect, test } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

test.beforeEach(() => bench("reset"));

test("a tap goes through the welcome logo, even if a phone never takes it away", async ({ page }) => {
  await page.goto("/sign-in", { waitUntil: "commit" });
  await page.addStyleTag({ content: ".welcome { animation: none !important; opacity: 0; }" });
  await page.locator("#email").click({ timeout: 3000 });
  await page.keyboard.type("a@b.c");
  await expect(page.locator("#email")).toHaveValue("a@b.c");
});

test("the welcome logo greets, then fades out by itself, even when the page's scripts never load", async ({ page }) => {
  await page.route(/_next\/static\/.*\.js/, (route) => route.abort());
  await page.goto("/sign-in");
  await expect(page.locator(".welcome")).toBeVisible();
  await expect(page.locator(".welcome")).toBeHidden();
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("nothing slides in for people who asked their phone for less motion", async ({ page }) => {
  // Watches every frame for something that can be seen while it is still on its way.
  await page.addInitScript(() => {
    const seen = window as unknown as { sliding: number };
    seen.sliding = 0;
    const look = () => {
      for (const el of document.querySelectorAll("main *")) {
        const { transform, opacity } = getComputedStyle(el);
        const { m41, m42 } = new DOMMatrixReadOnly(transform);
        if (Number(opacity) > 0 && Math.abs(m41) + Math.abs(m42) > 0.1) seen.sliding += 1;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await signIn(page, "audit");
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/dashboard");
    await expect(page.locator("main").getByText("Live Feed")).toBeVisible();
    await page.waitForTimeout(1200);
    const slid = await page.evaluate(() => (window as unknown as { sliding: number }).sliding > 0);
    expect(slid, reducedMotion).toBe(reducedMotion === "no-preference");
  }
});

test("@phone the menu holds the keyboard, closes with Escape and reaches every screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await signIn(page, "audit");
  const open = page.getByRole("button", { name: "Open menu" });
  await open.click();
  const menu = page.getByRole("dialog", { name: "Main menu" });
  await expect(menu).toBeVisible();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(open).toBeFocused();

  for (const [name, path] of [["Quick Sell", "/pos"], ["Receive goods", "/receive"], ["Bills", "/bills"], ["Shop details", "/settings"]]) {
    await open.click();
    await menu.getByRole("link", { name, exact: true }).click();
    await page.waitForURL(`**${path}`);
    await expect(menu).toHaveCount(0);
  }
  await open.click();
  await menu.getByRole("button", { name: "Sign Out" }).click(); // on a small phone too, not hidden behind the bottom menu
  await page.waitForURL("**/sign-in");
});

test("@phone the quick-action button leads to selling, a new item, a supplier bill and a new customer", async ({ page }) => {
  await signIn(page, "audit");
  for (const [name, path] of [["Quick Sell", "/pos"], ["Add item", "/inventory?addItem=1"], ["Scan Bill", "/receive/new"], ["Add Customer", "/ledger?addCustomer=1"]]) {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Open actions" }).click();
    await page.getByRole("button", { name, exact: true }).click();
    await page.waitForURL(`**${path}`);
  }
});

test("every item is listed in a shop with more than 1000, and a link can open one for editing", async ({ page }) => {
  await sql("insert into public.inventory (id, owner_id, item_name, stock_level, price_per_unit, unit_type) select ('77777777-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'aaaaaaaa-0000-4000-8000-000000000001', 'Bulk ' || lpad(n::text, 4, '0'), 50, 5, 'pcs' from generate_series(1, 1200) n");
  await signIn(page, "audit", "/inventory");
  await page.getByPlaceholder("Search inventory...").fill("Bulk 1200");
  await expect(page.getByRole("cell", { name: "Bulk 1200", exact: true })).toBeVisible();
  await page.goto("/inventory?edit=77777777-0000-4000-8000-000000001200");
  await expect(page.getByRole("dialog").getByLabel("Item Name")).toHaveValue("Bulk 1200");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/inventory$/);
});
