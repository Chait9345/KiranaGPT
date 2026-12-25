import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

test.use({ serviceWorkers: "block" }); // it would hand out the styles before they can be changed here

// Chromium with the iPhone's own rules switched on and the notch that Chrome on iPhone
// reports. It is not a real iPhone: Safari's own quirks are only seen on a phone.
async function asIphone(page: Page, notch: { top: number; bottom: number }) {
  await page.route("**/*.css*", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace(/@supports\s*\(-webkit-touch-callout:\s*none\)/g, "@supports (display:block)") });
  });
  const devtools = await page.context().newCDPSession(page);
  await devtools.send("Emulation.setSafeAreaInsetsOverride" as never, { insets: notch } as never);
}

for (const [width, height, notch] of [[320, 500, { top: 0, bottom: 0 }], [390, 680, { top: 59, bottom: 34 }], [440, 780, { top: 62, bottom: 34 }]] as const)
  test(`@phone iPhone ${width} wide: the top bar holds its buttons, the menu is not too tall, nothing is too wide`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await asIphone(page, notch);
    await signIn(page, "audit");
    for (const path of ["/dashboard", "/pos", "/inventory", "/plan"]) {
      await page.goto(path);
      const bar = (await page.locator("header").first().boundingBox())!;
      for (const button of await page.locator("header button:visible").all()) {
        const box = (await button.boundingBox())!;
        expect(box.y).toBeGreaterThanOrEqual(bar.y);
        expect(box.y + box.height).toBeLessThanOrEqual(bar.y + bar.height);
      }
      expect(bar.height).toBeLessThanOrEqual(60);
      expect((await page.locator("nav.fixed").boundingBox())!.height).toBeLessThanOrEqual(92);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    }
    const text = await page.locator("nav.fixed a").first().evaluate((link) => parseFloat(getComputedStyle(link).fontSize));
    expect(text).toBeCloseTo(Math.min(13, Math.max(12, width * 0.0315)), 1);
  });
