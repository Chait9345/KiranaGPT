import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

// The new look, screen by screen. A screen is added here when it is finished, and stays checked from then on.
const FINISHED = [
  "/dashboard", "/pos", "/inventory", "/ledger", "/ledger/20000000-0000-4000-8000-000000000001", "/bills", "/receive", "/receive/new",
  "/plan", "/plan/item/10000000-0000-4000-8000-000000000006", "/money", "/inventory/setup", "/ledger/offers", "/assistant", "/insights", "/settings", "/offline", "/no-such-page",
];
/** What someone sees before signing in. */
const DOOR = ["/", "/sign-in", "/sign-up", "/demo"];

const axe = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
test.beforeEach(() => bench("reset"));
test.use({ bypassCSP: true });

for (const locale of ["en", "hi"]) {
  test(`@both finished screens in ${locale}: readable colours, no tiny words, buttons a thumb can hit`, async ({ page, context }) => {
    test.setTimeout(120_000);
    await context.addCookies([{ name: "locale", value: locale, url: "http://127.0.0.1:3100" }]);
    await sql("update public.inventory set stock_level = 0 where item_name = 'Soap'");
    const problems = new Set<string>();
    for (const screen of [...DOOR, ...FINISHED]) {
      if (screen === FINISHED[0]) await signIn(page, "audit");
      await page.goto(screen);
      await page.locator(".welcome").waitFor({ state: "hidden" });
      await page.waitForTimeout(900); // things fade in
      await page.evaluate(axe);
      const { violations } = await page.evaluate(() => (window as unknown as { axe: typeof import("axe-core") }).axe.run(document, { runOnly: ["color-contrast"] }));
      for (const { nodes } of violations) for (const node of nodes) problems.add(`${screen}: hard to read: ${node.html.slice(0, 140)}`);
      for (const problem of await page.evaluate(() => {
        const found: string[] = [];
        if (!document.fonts.check("16px Poppins")) found.push("Poppins is not loaded");
        for (const el of document.querySelectorAll<HTMLElement>("body *")) {
          if (!el.checkVisibility() || el.closest(".sr-only, .welcome")) continue;
          const words = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent!.trim()).map((n) => n.textContent!.trim()).join(" ");
          if (words && parseFloat(getComputedStyle(el).fontSize) < 13) found.push(`words under 13px: ${words.slice(0, 40)}`);
          if (el.matches("a, button, summary, select, input:not([type=checkbox], [type=radio], [type=file], [type=hidden])") && !el.closest("p")) {
            const { width, height } = el.getBoundingClientRect();
            if (height < 43.5 || width < 43.5) found.push(`too small to tap, ${Math.round(width)}x${Math.round(height)}: ${el.getAttribute("aria-label") || words || el.textContent!.trim().slice(0, 40)}`);
          }
        }
        return found;
      })) problems.add(`${screen}: ${problem}`);
    }
    expect([...problems]).toEqual([]);
  });
}
