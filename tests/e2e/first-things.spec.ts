import { expect, test, type Page } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

// Dimaag AI and Profit and money: what matters comes first, explanations wait for a tap, warnings never do.
const AUDIT = "aaaaaaaa-0000-4000-8000-000000000001", SOAP = "10000000-0000-4000-8000-000000000006";
test.beforeEach(() => bench("reset"));

/** Each one starts below the one before it. */
async function inOrder(page: Page, names: Array<string | RegExp>) {
  let end = 0;
  for (const name of names) {
    const box = (await page.locator("main").getByText(name, { exact: true }).filter({ visible: true }).first().boundingBox())!;
    expect(box.y, String(name)).toBeGreaterThan(end);
    end = box.y;
  }
}

test("@both Dimaag AI starts with the jobs, then one line for yesterday, and says so when nothing waits", async ({ page }) => {
  await signIn(page, "audit", "/insights");
  await expect(page.getByText("Nothing is waiting for you.")).toBeVisible();
  await expect(page.getByText(/Yesterday's sales: ₹0 · Bills: 0/)).toBeVisible();
  await sql("update public.inventory set stock_level = 2 where id = $1", [SOAP]);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Order Soap" })).toBeVisible();
  await inOrder(page, ["Do these first", "Order Soap", /Yesterday's sales/, "Priority Alert"]);
});

test("@both Profit and money: profit first, explanations on a tap or a key, and the warnings always there", async ({ page }) => {
  await sql(`insert into public.transactions (owner_id, items, total_amount, payment_status, created_at) values
    ($1, '[{"item_name":"Soap","quantity":2,"amount":50,"cost":30}, {"item_name":"Rice","quantity":1,"amount":90}]', 140, 'paid', now())`, [AUDIT]);
  await sql("insert into public.batches (owner_id, inventory_id, expiry, date_kind, received, remaining) values ($1, $2, '2026-01-01', 'expiry', 2, 2)", [AUDIT, SOAP]);
  await signIn(page, "audit", "/money");
  await inOrder(page, ["Gross profit", "Real profit (estimate)", "Sales", "Cash in the drawer today", "Where your money is", "Not selling", "Dates", "Margins that need a look"]);

  const warnings = [/^For ₹50 of ₹140 sales/, /no buying price, so their profit is not known/, /are not in this, because their cost is not known/, /Expired \d+ days ago Cannot be sold any more/, /items have no known cost/, /Loans, rent and what you owe suppliers are not recorded/];
  const seen = async () => { for (const warning of warnings) await expect(page.getByText(warning).first()).toBeVisible(); };
  await expect(page.locator("details[open]")).toHaveCount(0);
  await seen();

  const how = page.locator("summary", { hasText: "How is this worked out?" });
  await expect(how).toHaveCount(3);
  for (const [i, words] of ["Sales minus what the goods cost.", "This is not what is in the drawer.", "No sale for 30 days or more."].entries()) {
    const text = page.getByText(words);
    await expect(text).toBeHidden();
    await how.nth(i).click();
    await expect(text).toBeVisible();
    await how.nth(i).click();
    await expect(text).toBeHidden();
    await how.nth(i).focus();
    await page.keyboard.press("Enter");
    await expect(text).toBeVisible();
    await page.keyboard.press("Space");
    await expect(text).toBeHidden();
    expect((await how.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await seen();

  // At selling prices: apart from the sums, and with its own words.
  await expect(page.locator("dl").getByText("Stock at selling prices")).toHaveCount(0);
  await expect(page.getByText("It is not profit, and not part of the amounts above.")).toBeVisible();
  for (const label of [/Rent, salaries/, "Cash at the start (₹)", "Taken out today (₹)", "Counted now (₹)"]) await expect(page.getByLabel(label)).toBeVisible();
});
