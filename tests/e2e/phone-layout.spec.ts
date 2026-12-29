import { expect, test, type Page } from "@playwright/test";
import { bench, signIn } from "./helpers";

test.beforeEach(() => bench("reset"));

/**
 * Scrolls the page to its end and lists every button, link and box that
 * something else sits on top of, so a thumb would hit the wrong thing.
 */
async function coveredAtTheEnd(page: Page) {
  await expect(page.locator(".welcome")).toBeHidden(); // the logo fades out by itself
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await page.waitForTimeout(250);
  return page.evaluate(() => {
    const covered: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>("main a, main button, main input, main textarea, main select, main label")) {
      if (!el.checkVisibility()) continue; // inside a part that is folded away
      const box = el.getBoundingClientRect();
      if (box.width < 4 || box.height < 4 || box.bottom > innerHeight || box.top < 0) continue;
      // Corners as well as the middle: half a button hidden is still a problem.
      const points = [[0.5, 0.5], [0.1, 0.9], [0.5, 0.9], [0.9, 0.9], [0.9, 0.5]];
      const blocked = points.some(([x, y]) => {
        const top = document.elementFromPoint(box.left + box.width * x, box.top + box.height * y);
        return top?.closest("nav, [data-floating]") && !el.contains(top);
      });
      if (blocked) covered.push(el.innerText?.trim() || el.getAttribute("aria-label") || el.tagName);
    }
    const last = document.querySelector("main")!.lastElementChild!.getBoundingClientRect().bottom;
    const bottomMenu = document.querySelector("nav.fixed"); // phones only
    const menu = bottomMenu?.checkVisibility() ? bottomMenu.getBoundingClientRect().top : innerHeight;
    if (last > menu + 1) covered.push(`the last ${Math.round(last - menu)}px of the page`);
    return covered;
  });
}

// Small, usual and large phones, a tablet, and a 1280-pixel laptop zoomed to 200%.
for (const [width, height] of [[320, 640], [360, 700], [390, 780], [768, 1024], [640, 400]]) {
  test(`@phone nothing is covered or cut off at ${width} by ${height}`, async ({ page }) => {
    test.setTimeout(60_000); // twenty screens, each waited for
    await page.setViewportSize({ width, height });
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    for (const open of ["/", "/sign-in", "/sign-up", "/demo"]) {
      await page.goto(open);
      expect(await sideways(), `${open} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await signIn(page, "audit");
    for (const screen of ["/dashboard", "/pos", "/inventory", "/ledger", "/insights", "/assistant", "/bills", "/settings", "/receive", "/receive/new", "/plan", "/plan/item/10000000-0000-4000-8000-000000000006", "/money", "/inventory/setup", "/ledger/offers", "/ledger/20000000-0000-4000-8000-000000000001"]) {
      await page.goto(screen);
      await page.waitForLoadState("networkidle");
      expect(await coveredAtTheEnd(page), screen).toEqual([]);
      expect(await sideways(), `${screen} scrolls sideways`).toBeLessThanOrEqual(0);
    }
  });
}

test("@phone held sideways: every box and button in every window can be reached", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 340 });
  const reachable = async (name: string) => {
    const parts = page.getByRole("dialog").locator("a:visible, button:visible, input:visible");
    await expect(parts.first()).toBeVisible();
    await page.waitForTimeout(300);
    for (const part of await parts.all()) {
      await part.scrollIntoViewIfNeeded();
      const hit = await part.evaluate((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        const there = document.elementFromPoint(left + width / 2, top + height / 2);
        return el.contains(there) || !!there?.closest("label")?.contains(el);
      });
      expect(hit, `${name}: ${await part.evaluate((el) => el.getAttribute("aria-label") || el.textContent || el.id)}`).toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };

  await signIn(page, "audit", "/pos");
  await page.getByRole("button", { name: /Rice/ }).first().click();
  await reachable("How much?");
  await page.getByRole("button", { name: "Scan Barcode" }).click();
  await reachable("Scanner");
  await page.goto("/inventory");
  await page.getByRole("button", { name: "Add item" }).click();
  await reachable("Add item");
  await page.locator("main button:has(svg.lucide-pencil):visible").first().click();
  await reachable("Edit item");
  await page.goto("/ledger");
  await page.getByRole("button", { name: "Add customer" }).first().click();
  await reachable("Add customer");
  await page.goto("/ledger/20000000-0000-4000-8000-000000000001");
  await page.getByRole("button", { name: "Record payment" }).click();
  await reachable("Record payment");
  await page.locator("header button").first().click();
  await reachable("Menu");
  await page.getByRole("button", { name: "Open actions" }).click();
  await reachable("The + window");
});

test("@phone the total stays in reach while adding items from a long list", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await signIn(page, "large", "/pos");
  await page.getByRole("button", { name: /Item 001/ }).click();
  const bar = page.getByRole("button", { name: /₹10 Items: 1 · View cart/ });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cash", exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Cash", exact: true }).click(); // and nothing covers it
  await expect(page.getByText(/Sale saved/)).toBeVisible();
});
