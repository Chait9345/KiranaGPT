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
    const menu = document.querySelector("nav.fixed")?.getBoundingClientRect().top ?? innerHeight;
    if (last > menu + 1) covered.push(`the last ${Math.round(last - menu)}px of the page`);
    return covered;
  });
}

for (const width of [320, 360, 412]) {
  test(`@phone nothing hides under the bottom menu at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    for (const open of ["/", "/sign-in", "/sign-up"]) {
      await page.goto(open);
      expect(await sideways(), `${open} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await signIn(page, "audit");
    for (const screen of ["/dashboard", "/pos", "/inventory", "/ledger", "/insights", "/assistant", "/bills", "/settings", "/receive", "/receive/new", "/ledger/20000000-0000-4000-8000-000000000001"]) {
      await page.goto(screen);
      await page.waitForLoadState("networkidle");
      expect(await coveredAtTheEnd(page), screen).toEqual([]);
      expect(await sideways(), `${screen} scrolls sideways`).toBeLessThanOrEqual(0);
    }
  });
}

test("@phone the total stays in reach while adding items from a long list", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await signIn(page, "large", "/pos");
  await page.getByRole("button", { name: /Item 001/ }).click();
  const bar = page.getByRole("button", { name: /Items: 1 · ₹10/ });
  await expect(bar).toBeVisible();
  await bar.click();
  await expect(bar).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Cash", exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Cash", exact: true }).click(); // and nothing covers it
  await expect(page.getByText(/Sale saved/)).toBeVisible();
});
