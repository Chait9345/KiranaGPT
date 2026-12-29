import { expect, test, type Locator, type Page } from "@playwright/test";
import { bench, payBar, signIn, sql, tapBar } from "./helpers";

// Selling from the bar on a phone: two taps to save, and the answer is where the eyes are.
const AUDIT = "aaaaaaaa-0000-4000-8000-000000000001", LARGE = "dddddddd-0000-4000-8000-000000000004";
const giveUpi = (owner: string) => sql("insert into public.shops (owner_id, name, upi_id) values ($1, 'Asha Kirana', 'asha@upi')", [owner]);
const tile = (page: Page, name: RegExp) => page.getByRole("region", { name: "Products" }).getByRole("button", { name });
const quick = (page: Page, name: string) => payBar(page).getByRole("button", { name, exact: true });
const saved = (page: Page) => page.getByRole("status").filter({ hasText: "Sale saved" });
const bills = () => sql<{ total: number; method: string }>("select total_amount::float as total, payment_method as method from public.transactions order by created_at");

/** All of it is between the top bar and the bottom menu, and nothing lies on top of it. */
const inSight = (part: Locator) => expect.poll(() => part.evaluate((el) => {
  const box = el.getBoundingClientRect(), menu = document.querySelector("nav.fixed");
  const top = document.querySelector("header")!.getBoundingClientRect().bottom;
  const bottom = menu?.checkVisibility() ? menu.getBoundingClientRect().top : innerHeight;
  if (box.top < top) return `${Math.round(top - box.top)}px under the top bar`;
  if (box.bottom > bottom) return `${Math.round(box.bottom - bottom)}px too low`;
  const seen = [[0.05, 0.1], [0.5, 0.5], [0.95, 0.9]].every(([x, y]) => el.contains(document.elementFromPoint(box.left + box.width * x, box.top + box.height * y)));
  return seen ? "in sight" : "covered";
})).toBe("in sight");
/** A screen reader reads out what gets the focus. */
const readOut = (part: Locator) => expect.poll(() => part.evaluate((el) => document.activeElement !== document.body && Boolean(document.activeElement?.contains(el)))).toBe(true);

test.beforeEach(() => bench("reset"));

for (const [width, height] of [[320, 640], [360, 740], [390, 844], [768, 1024]])
  test(`@phone two taps on Cash save one bill from the middle of a long list, at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await signIn(page, "large", "/pos");
    await tile(page, /Item 030/).click();
    await expect(payBar(page).getByText("₹10", { exact: true })).toBeVisible();
    await tapBar(page, "Cash");
    const sure = quick(page, "Cash Save ₹10?");
    await expect(sure).toBeFocused(); // still the same button, so a keyboard can go on
    await expect(payBar(page).getByRole("status")).toHaveText("Save ₹10? Tap again to save.");
    expect(await bills()).toEqual([]);
    await tapBar(page, "Cash Save ₹10?");

    await inSight(saved(page));
    await readOut(saved(page));
    expect(await bills()).toEqual([{ total: 10, method: "cash" }]);
    await expect(payBar(page)).toHaveCount(0);
    await inSight(page.getByRole("button", { name: "New sale" }));
    await page.getByRole("button", { name: "New sale" }).click();
    await inSight(page.getByPlaceholder("Search items"));
  });

test("@phone fast taps save nothing, and the question goes away by itself or when the cart changes", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  await expect(payBar(page)).toBeVisible();
  await page.waitForTimeout(600);
  await quick(page, "Cash").dblclick();
  await expect(quick(page, "Cash Save ₹25?")).toBeVisible();
  await expect(quick(page, "Cash")).toBeVisible({ timeout: 8000 }); // after a few seconds

  for (let n = 0; n < 5; n++) { await payBar(page).getByRole("button", { name: /^Cash/ }).click(); await page.waitForTimeout(200); } // as fast as a thumb
  await payBar(page).getByRole("button", { name: /^Cash/ }).focus();
  for (let n = 0; n < 5; n++) await page.keyboard.press("Enter"); // or a key that is held down
  await expect(quick(page, "Cash Save ₹25?")).toBeVisible();

  await tile(page, /Salt/).click();
  await expect(quick(page, "Cash")).toBeVisible();
  await tapBar(page, "Cash"); // a new total is a new question
  await expect(quick(page, "Cash Save ₹49?")).toBeVisible();
  await page.waitForTimeout(600);
  expect(await bills()).toEqual([]);
});

test("@phone a second tap on goods that the bar has just covered pays nothing", async ({ page }) => {
  await giveUpi(LARGE);
  await signIn(page, "large", "/pos");
  const goods = tile(page, /Item 030/);
  await goods.evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().bottom + 8 - document.querySelector("nav.fixed")!.getBoundingClientRect().top));
  const box = (await goods.boundingBox())!, x = box.x + box.width * 0.7, y = box.y + box.height - 25;
  await page.mouse.click(x, y);
  await expect(payBar(page)).toBeVisible();
  expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.textContent, [x, y])).toBe("UPI");
  await page.mouse.click(x, y);
  await page.waitForTimeout(600);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(payBar(page).getByRole("button")).toHaveText([/^₹10/, "Cash", "UPI"]);
});

test("@phone UPI without a UPI ID asks like Cash, and one can change over from the other", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  await tapBar(page, "Cash");
  await tapBar(page, "UPI");
  await expect(quick(page, "Cash")).toBeVisible();
  await tapBar(page, "UPI Save ₹25?");
  await inSight(saved(page));
  await expect(page.getByText("Paid by UPI")).toBeVisible();
  expect(await bills()).toEqual([{ total: 25, method: "upi" }]);
});

for (const [width, height] of [[390, 844], [768, 1024]])
  test(`@phone UPI with a UPI ID shows the QR first, and a double tap neither saves nor closes it, at ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await giveUpi(AUDIT);
    await signIn(page, "audit", "/pos");
    await tile(page, /Salt/).click();
    await tapBar(page, "Cash");
    await tapBar(page, "UPI"); // changed over: Cash does not go on asking behind the QR
    await expect(page.getByRole("img", { name: "Scan to pay" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(payBar(page).getByRole("button")).toHaveText([/^₹24/, "Cash", "UPI"]);
    await page.waitForTimeout(600);
    const { x, y, width: wide, height: high } = (await quick(page, "UPI").boundingBox())!;
    await page.mouse.dblclick(x + wide / 2, y + high / 2, { delay: 40 });
    await page.waitForTimeout(600);
    await expect(page.getByRole("img", { name: "Scan to pay" })).toBeVisible();
    expect(await bills()).toEqual([]);
    await page.getByRole("button", { name: "₹24 received, save bill" }).dblclick();
    await inSight(saved(page));
    await readOut(saved(page));
    expect(await bills()).toEqual([{ total: 24, method: "upi" }]);
  });

for (const [width, height, how] of [[320, 640, "Cash"], [390, 844, "UPI"], [768, 1024, "Cash"]] as const)
  test(`@phone what went wrong is on screen and read out, at ${width} by ${height} with ${how}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    if (how === "UPI") await giveUpi(LARGE);
    await signIn(page, "large", "/pos");
    await tile(page, /Item 030/).click();
    await tapBar(page, how);
    await sql("update public.inventory set stock_level = 0 where item_name = 'Item 030'"); // sold on another phone
    if (how === "UPI") await page.getByRole("button", { name: "₹10 received, save bill" }).click();
    else await tapBar(page, "Cash Save ₹10?");
    const problem = page.getByRole("alert").filter({ hasText: "There isn't enough stock." });
    await inSight(problem);
    await readOut(problem);
    expect(await bills()).toEqual([]);
  });

for (const locale of ["en", "hi"])
  test(`@phone a big total, Cash and UPI fit beside each other, and names are never cut, in ${locale}`, async ({ page, context }) => {
    const NAME = "Instant Noodles Masala Family Pack 70 g";
    await context.addCookies([{ name: "locale", value: locale, url: "http://127.0.0.1:3100" }]);
    await sql("update public.inventory set price_per_unit = 123456.5, item_name = $1 where item_name = 'Soap'", [NAME]);
    await signIn(page, "audit", "/pos");
    await page.getByRole("button", { name: new RegExp(NAME) }).first().click();
    const parts = payBar(page).getByRole("button");
    for (const width of [320, 360, 390, 768]) {
      await page.setViewportSize({ width, height: 640 });
      await page.reload();
      await expect(parts).toHaveCount(3);
      for (const state of ["before", "asking"]) {
        if (state === "asking") {
          await page.waitForTimeout(600);
          await parts.nth(1).click();
          await expect(parts.nth(1)).toContainText("₹1,23,456.50");
        }
        let end = 0;
        for (const part of await parts.all()) {
          const box = (await part.boundingBox())!, what = `${width}, ${state}: ${await part.textContent()}`;
          expect(box.x, `${what}: beside the one before it`).toBeGreaterThanOrEqual(end);
          expect(Math.min(box.width, box.height), `${what}: big enough for a thumb`).toBeGreaterThanOrEqual(44);
          expect(await part.evaluate((el) => el.scrollWidth - el.clientWidth), `${what}: cut off`).toBeLessThanOrEqual(0);
          end = box.x + box.width;
        }
        expect(end).toBeLessThanOrEqual(width);
      }
      const names = await page.getByText(NAME, { exact: true }).all();
      expect(names).toHaveLength(2); // on the shelf and in the cart
      for (const name of names) expect(await name.evaluate((el) => el.scrollHeight - el.clientHeight), `${width}: the whole name`).toBeLessThanOrEqual(0);
    }
  });
