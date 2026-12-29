import { expect, test, type Page } from "@playwright/test";
import { users } from "../bench/seed.mjs";
import { bench, pay, signIn, sql, watchErrors } from "./helpers";

const shop = users.audit.id;
test.beforeEach(() => bench("reset"));

const idOf = async (name: string) => (await sql<{ id: string }>("select id from public.inventory where owner_id = $1 and item_name = $2 order by id limit 1", [shop, name]))[0].id;
const stocks = () => sql("select id, stock_level from public.inventory order by id");

/** Bills on each of the last days, like a shop that has used the app for a while. */
async function history(name: string, days: number, perDay: number, price: number) {
  await sql(`insert into public.transactions (owner_id, items, total_amount, payment_status, payment_method, created_at, bill_no)
    select $1, jsonb_build_array(jsonb_build_object('inventory_id', $2::text, 'item_name', $3::text, 'unit_type', 'pcs', 'quantity', $4::numeric, 'price_per_unit', $5::numeric, 'amount', $4::numeric * $5::numeric)),
      $4::numeric * $5::numeric, 'paid', 'cash', now() - d * interval '1 day', (select coalesce(max(bill_no), 0) from public.transactions where owner_id = $1) + d from generate_series(1, $6::int) d`, [shop, await idOf(name), name, perDay, price, days]);
}
async function costs(page: Page, name: string, price: string, more: Record<string, string> = {}) {
  await page.goto(`/plan/item/${await idOf(name)}`);
  await page.getByLabel("Buying price now (₹)").fill(price);
  for (const [label, value] of Object.entries(more)) await page.getByLabel(label).fill(value);
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
}
const make = async (page: Page, budget: string, reserve = "") => {
  await page.getByLabel("Money you have (₹)").fill(budget);
  await page.getByLabel("Keep back (₹)").fill(reserve);
  await page.getByRole("button", { name: /Make the plan|Work it out again/ }).click();
};
const plan = (page: Page) => page.getByRole("region", { name: "What to buy" });

test("a plan within the money, changed by the owner, approved, and stock never moves", async ({ page }) => {
  const errors = watchErrors(page);
  await history("Soap", 35, 6, 25);
  await signIn(page, "audit");
  await costs(page, "Soap", "20", { "Comes in packs of": "12" });
  await costs(page, "Salt 1 kg", "18", { "Usually sells in a day": "20" });
  const before = await stocks();

  await page.goto("/plan");
  await make(page, "5000", "300");
  await expect(plan(page).getByText("₹4,700")).toBeVisible();
  // Soap: 6 a day for 1 + 3 + 1 days is 30, 6 are there, 24 are missing, two packs of 12.
  await expect(plan(page).getByRole("textbox", { name: "How much, Soap" })).toHaveValue("24");
  await expect(plan(page).getByText(/About 6 pcs sell in a day, from 35 days of sales. 6 pcs left/)).toBeVisible();
  await expect(plan(page).getByText(/You said about 20 pcs sell in a day.*Not from sales yet/)).toBeVisible();
  await expect(plan(page).getByText("₹480", { exact: true })).toBeVisible();
  await plan(page).getByText(/Left out, and why/).click();
  await expect(plan(page).getByRole("heading", { name: "No sales yet and no estimate from you" })).toBeVisible();

  await plan(page).getByRole("textbox", { name: "How much, Soap" }).fill("36");
  await expect(plan(page).getByText("You changed something")).toBeVisible();
  await expect(plan(page).getByRole("button", { name: "This is my list" })).toHaveCount(0);
  await page.getByRole("button", { name: "Work it out again" }).click();
  await expect(plan(page).getByText("₹720", { exact: true })).toBeVisible();
  await expect(plan(page).getByText(/^Version 2/)).toBeVisible();

  const share = decodeURIComponent((await plan(page).getByRole("link", { name: "Send as WhatsApp message" }).getAttribute("href"))!);
  expect(share).toContain("Soap: 36 pcs (₹720)");
  await plan(page).getByRole("button", { name: "This is my list" }).click();
  await expect(plan(page).getByText(/Approved .*Stock changes only when the goods come/)).toBeVisible();
  expect(await stocks()).toEqual(before);
  expect(await sql("select version, approved_at is not null as ok from public.purchase_plans order by version")).toEqual([{ version: 1, ok: false }, { version: 2, ok: true }]);
  errors.expectNone();
});

test("less money, no money, nonsense: never over the limit, and always a reason", async ({ page }) => {
  await signIn(page, "audit");
  await costs(page, "Soap", "20", { "Usually sells in a day": "6" });
  await page.goto("/plan");
  await make(page, "abc");
  await expect(page.getByRole("alert").filter({ hasText: "Type the money as a number" })).toBeVisible();
  await make(page, "300", "300");
  await expect(plan(page).getByText("Nothing to buy with this. See below why.")).toBeVisible();
  await make(page, "110");
  await expect(plan(page).getByRole("textbox", { name: "How much, Soap" })).toHaveValue("5");
  await expect(plan(page).getByText(/24 pcs would be best, but the money is not enough/)).toBeVisible();
  expect((await sql<{ over: boolean }>("select bool_or(spent > greatest(budget - reserve, 0)) as over from public.purchase_plans"))[0].over).toBe(false);
});

test("a price or stock that changed since: the plan is worked out again before it can be approved", async ({ page }) => {
  await signIn(page, "audit");
  await costs(page, "Soap", "20", { "Usually sells in a day": "6" });
  await page.goto("/plan");
  await make(page, "5000");
  await expect(plan(page).getByText("₹480", { exact: true }).first()).toBeVisible();
  await sql("update public.item_plans set buy_price = 22 where buy_price = 20");
  await plan(page).getByRole("button", { name: "This is my list" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "changed since this plan was made" })).toBeVisible();
  await expect(plan(page).getByText("₹528", { exact: true }).first()).toBeVisible();
  await plan(page).getByRole("button", { name: "This is my list" }).click();
  await expect(plan(page).getByText(/Approved/)).toBeVisible();
});

test("the plan works while the AI is down, and another shop sees nothing of it", async ({ page }) => {
  await bench("ai", { replies: Array(5).fill({ status: 500 }) });
  await signIn(page, "audit");
  await costs(page, "Soap", "20", { "Usually sells in a day": "6" });
  const soap = await idOf("Soap");
  await page.goto("/plan");
  await make(page, "1000");
  await expect(plan(page).getByRole("textbox", { name: "How much, Soap" })).toHaveValue("24");
  await page.context().clearCookies();
  await signIn(page, "large", "/plan");
  await expect(page.getByRole("button", { name: "Make the plan" })).toBeVisible();
  await expect(plan(page)).toHaveCount(0);
  expect((await page.goto(`/plan/item/${soap}`))!.status()).toBe(404);
});

test("low now and 'may run out' are two different things", async ({ page }) => {
  await history("Rice", 40, 20, 90); // 70 kg left is not low, but it goes fast
  await sql("update public.inventory set stock_level = 3 where owner_id = $1 and item_name = 'Soap'", [shop]);
  await signIn(page, "audit", "/plan");
  const rice = page.getByRole("listitem").filter({ hasText: "Rice" });
  await expect(rice.getByText("May run out")).toBeVisible();
  await expect(rice.getByText(/70 kg · about 3 days/)).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "Soap" }).getByText("Low now")).toBeVisible();
  await expect(page.getByText(/there are too few sales to say/)).toBeVisible();
});

test("profit, missing costs, slow goods and dates", async ({ page }) => {
  test.setTimeout(60_000);
  const errors = watchErrors(page);
  const soap = await idOf("Soap");
  await history("Rice", 1, 1, 90); // yesterday, from before costs were known
  await sql("update public.inventory set tracked_since = now() where owner_id = $1", [shop]);
  await signIn(page, "audit", "/money");
  await expect(page.getByText("Not known yet")).toBeVisible();
  await page.getByText(/items have no known cost/).click();
  await page.locator("summary", { hasText: "Soap" }).click();
  await page.locator(`#cost-${soap}`).fill("20");
  await page.locator("form").filter({ has: page.locator(`#cost-${soap}`) }).getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("₹120", { exact: true })).toBeVisible(); // 6 × ₹20

  await page.goto("/pos");
  await page.getByRole("button", { name: /Soap/ }).click();
  await pay(page, "Cash");
  await expect(page.getByText(/Sale saved/)).toBeVisible();
  await page.goto("/money");
  const gross = page.getByRole("heading", { name: "Gross profit" }).locator("..");
  await expect(gross.getByText("₹5", { exact: true })).toBeVisible();
  await expect(gross.getByText(/^For ₹/)).toHaveCount(0); // everything sold today has a known cost
  await page.getByRole("link", { name: "7 days" }).click();
  await expect(gross.getByText("For ₹25 of ₹115 sales. The rest is goods without a known cost.")).toBeVisible();

  // Two dates for the same item. The expired one cannot be sold and is thrown away after a question.
  await page.getByText("Add a date", { exact: true }).click();
  for (const [n, date] of [["2", "2026-01-01"], ["3", "2099-01-01"]]) {
    await page.locator("#batch-item").selectOption({ label: "Soap" });
    await page.locator("#batch-quantity").fill(n);
    await page.locator("#batch-expiry").fill(date);
    await page.locator("form").filter({ has: page.locator("#batch-item") }).getByRole("button", { name: "Save Changes" }).click();
    await expect.poll(async () => (await sql("select 1 from public.batches")).length).toBe(n === "2" ? 1 : 2);
    await expect(page.locator("#batch-quantity")).toHaveValue(""); // empty again, ready for the next date
  }
  await page.goto("/money");
  await expect(page.getByText(/2 pcs · Expired \d+ days ago Cannot be sold any more/)).toBeVisible();
  await page.goto("/pos");
  await page.getByRole("button", { name: /Soap/ }).click();
  await page.getByRole("region", { name: "Cart" }).getByRole("button", { name: /Change quantity of Soap/ }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("4");
  await page.getByRole("dialog").getByRole("button", { name: /^Update cart/ }).click();
  await pay(page, "Cash");
  await expect(page.getByText(/past its expiry date and cannot be sold/)).toBeVisible();
  await page.goto("/money");
  await page.getByRole("button", { name: "Throw away" }).click();
  await expect(page.getByRole("dialog").getByText("Take 2 pcs Soap out of stock?")).toBeVisible();
  await page.getByRole("button", { name: "Yes, take it out" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect((await sql<{ s: string }>("select stock_level::float s from public.inventory where id = $1", [soap]))[0].s).toBe(3);

  // Nothing sold for a long time: slow, until the owner says it is seasonal.
  await sql("update public.inventory set tracked_since = now() - interval '90 days' where owner_id = $1", [shop]);
  await sql("alter table public.inventory disable trigger track_stock");
  await sql("update public.inventory set tracked_since = now() - interval '90 days' where owner_id = $1", [shop]);
  await sql("alter table public.inventory enable trigger track_stock");
  await page.goto("/money");
  const salt = page.getByRole("listitem").filter({ hasText: /Salt 1 kg.*no sale in 90 days/ });
  await expect(salt).toBeVisible();
  await salt.getByRole("button", { name: /Seasonal, leave it/ }).click();
  await expect(salt).toHaveCount(0);
  errors.expectNone();
});
