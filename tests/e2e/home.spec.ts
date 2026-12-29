import { expect, test, type Page } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

const AUDIT = "aaaaaaaa-0000-4000-8000-000000000001", LARGE = "dddddddd-0000-4000-8000-000000000004";
const recent = (page: Page) => page.getByRole("region", { name: /Recent bills|हाल के बिल/ });
const nameShop = (name: string) => sql("insert into public.shops (owner_id, name) values ($1, $2) on conflict (owner_id) do update set name = excluded.name", [AUDIT, name]);
const addBill = (owner: string, no: number, daysAgo: number, total: number) => sql(
  "insert into public.transactions (owner_id, bill_no, created_at, payment_status, payment_method, total_amount, items) values ($1, $2, now() - make_interval(days => $3), 'paid', 'cash', $4, '[]') returning id", [owner, no, daysAgo, total]);

test.beforeEach(() => bench("reset"));

for (const locale of ["en", "hi"])
  test(`@phone New sale and today's numbers are on the first screen at 390 by 844 in ${locale}`, async ({ page, context }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await context.addCookies([{ name: "locale", value: locale, url: "http://127.0.0.1:3100" }]);
    await signIn(page, "audit");
    const menu = (await page.locator("nav.fixed").boundingBox())!.y;
    let end = 0;
    for (const href of ["/pos", "/bills", "/ledger", "/inventory?lowStock=1", "/receive"]) {
      const box = (await page.locator(`main a[href="${href}"]`).first().boundingBox())!;
      expect(box.y, `${href} in order`).toBeGreaterThanOrEqual(end - (href === "/receive" ? box.height : 0)); // the last two share a row
      end = box.y + box.height;
      expect(end, href).toBeLessThanOrEqual(menu);
    }
    await page.locator('main a[href="/pos"]').first().click();
    await page.waitForURL("**/pos");
  });

test("Home shows the latest five bills of this shop from any day, and opens one", async ({ page }) => {
  for (const [no, days] of [[1, 40], [2, 12], [3, 9], [4, 5], [5, 3], [6, 1]]) await addBill(AUDIT, no, days, no * 10);
  await addBill(LARGE, 99, 0, 999); // somebody else's
  await sql("insert into public.bill_cancellations (bill_id, owner_id) select id, owner_id from public.transactions where owner_id = $1 and bill_no = 5", [AUDIT]);
  await signIn(page, "audit");
  const rows = recent(page).getByRole("listitem");
  await expect(rows).toHaveCount(5);
  for (const [i, no] of [6, 5, 4, 3, 2].entries()) await expect(rows.nth(i)).toContainText(`Bill ${no}`);
  await expect(rows.nth(1)).toContainText("Cancelled");
  await expect(rows.nth(0)).not.toContainText("Cancelled");
  await expect(page.getByText("Sales Today", { exact: true }).locator("..").getByText("₹0", { exact: true })).toBeVisible(); // older bills are not today's sales
  await rows.nth(0).getByRole("link").click();
  await expect(page).toHaveURL(/\/bills\/[0-9a-f-]{36}$/);
});

test("Home says so when there are no bills yet, and when they could not be read", async ({ page }) => {
  await signIn(page, "empty");
  await expect(recent(page).getByText("No bills yet. Your first sale will show here.")).toBeVisible();
  await bench("fail", { match: "GET /rest/v1/transactions", times: 9 });
  await page.goto("/dashboard");
  await expect(recent(page).getByRole("alert")).toContainText("couldn't load your shop's data");
  await expect(page.getByRole("alert").filter({ hasText: "Could not load sales" })).toBeVisible();
});

for (const width of [320, 360, 390])
  test(`@phone the shop's name can be read whole on its sign at ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await signIn(page, "audit");
    for (const name of ["Om", "Demo Kirana Store", "Shree Balaji Kirana and General Store", "श्री बालाजी किराना एंड जनरल स्टोर"]) {
      await nameShop(name);
      await page.goto("/dashboard");
      const words = page.locator("main .\\@container > span");
      await expect(words).toHaveText(name);
      const size = await words.evaluate((el) => ({ font: parseFloat(getComputedStyle(el).fontSize), cut: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth, over: (el as HTMLElement).offsetHeight - (el.parentElement as HTMLElement).offsetHeight }));
      expect(size.font, name).toBeGreaterThanOrEqual(13);
      expect(size.cut, `${name}: lines cut`).toBeLessThanOrEqual(2);
      expect(size.wide, `${name}: words cut`).toBeLessThanOrEqual(0);
      expect(size.over, `${name}: higher than the sign`).toBeLessThanOrEqual(1);
    }
  });
