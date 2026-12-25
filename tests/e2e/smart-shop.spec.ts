import { expect, test, type Page } from "@playwright/test";
import { id } from "../bench/seed.mjs";
import { bench, pay, signIn, sql } from "./helpers";

test.beforeEach(() => bench("reset"));
const SHOP = "aaaaaaaa-0000-4000-8000-000000000001";
const cart = (page: Page) => page.getByRole("region", { name: "Cart" });
const lastBill = async () => (await sql<{ customer_name: string | null; payment_method: string | null; total: number }>("select customer_name, payment_method, total_amount::float total from public.transactions order by created_at desc limit 1"))[0];

test("a new customer is added while selling, a cash bill keeps the name, and the change is worked out", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await page.getByRole("button", { name: /Soap/ }).click();
  await page.getByPlaceholder("Customer name or phone…").fill("Meena");
  await expect(cart(page).getByText("No customers found.")).toBeVisible();
  await cart(page).getByRole("button", { name: 'Add "Meena"' }).click();
  await page.getByLabel("Phone").fill("98000 00001");
  await expect(page.getByLabel("They agreed to get offers on WhatsApp")).not.toBeChecked();
  await page.getByRole("button", { name: "Add customer", exact: true }).click();
  await expect(page.getByPlaceholder("Customer name or phone…")).toHaveValue("Meena");
  await page.getByLabel("Cash given (₹)").fill("20");
  await expect(cart(page).getByText("₹5 less than the total")).toBeVisible();
  await page.getByLabel("Cash given (₹)").fill("100");
  await expect(cart(page).getByText("Give back ₹75")).toBeVisible();
  await pay(page, "Cash");
  await expect(page.getByText(/Sale saved/)).toBeVisible();
  await expect(cart(page).getByText("Give back ₹75")).toBeVisible();
  expect(await lastBill()).toEqual({ customer_name: "Meena", payment_method: "cash", total: 25 });
  expect(await sql("select total_debt::float d, offers_since o from public.khatabook where customer_name = 'Meena'")).toEqual([{ d: 0, o: null }]);
  await expect(page.getByPlaceholder("Customer name or phone…")).toHaveValue(""); // the next bill starts without them

  // The same phone number again is the same person.
  await page.getByPlaceholder("Customer name or phone…").fill("Someone else");
  await cart(page).getByRole("button", { name: 'Add "Someone else"' }).click();
  await page.getByLabel("Phone").fill("+91 9800000001");
  await page.getByRole("button", { name: "Add customer", exact: true }).click();
  await expect(page.getByPlaceholder("Customer name or phone…")).toHaveValue("Meena");
  expect(await sql("select 1 from public.khatabook where customer_name = 'Someone else'")).toHaveLength(0);
});

test("UPI shows the exact amount as a QR, and saves only after the owner says the money came", async ({ page }) => {
  await sql("insert into public.shops (owner_id, name, upi_id) values ($1, 'Test Store', 'test.store@okbank')", [SHOP]);
  await signIn(page, "audit", "/pos");
  await page.getByRole("button", { name: /Soap/ }).click();
  await pay(page, "UPI");
  await expect(page.getByRole("img", { name: "Scan to pay" })).toBeVisible();
  expect(await sql("select 1 from public.transactions")).toHaveLength(0);
  await page.keyboard.press("Escape");
  expect(await sql("select 1 from public.transactions")).toHaveLength(0);
  await pay(page, "UPI");
  await page.getByRole("button", { name: "₹25 received, save bill" }).click();
  await expect(page.getByText(/Sale saved/)).toBeVisible();
  expect((await lastBill()).payment_method).toBe("upi");
});

test("a new item with a buying price shows its profit from the first sale, and what is really left", async ({ page }) => {
  await signIn(page, "audit", "/inventory");
  await page.getByRole("button", { name: "Quick Add" }).click();
  await page.getByLabel("Item Name").fill("Poha");
  await page.getByLabel("Stock Level").fill("10");
  await page.getByLabel("Unit", { exact: true }).selectOption("other");
  await page.getByLabel("Type the unit").fill("Pkt");
  await page.getByLabel("Buying price").fill("40");
  await page.getByLabel("Selling price").fill("50");
  await expect(page.getByText("You earn ₹10 on each (20%)")).toBeVisible();
  await page.getByRole("button", { name: "Save Item" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await sql("select unit_type from public.inventory where item_name = 'Poha'")).toEqual([{ unit_type: "packet" }]);
  await page.goto("/pos");
  await page.getByRole("button", { name: /Poha/ }).click();
  await pay(page, "Cash");
  await expect(page.getByText(/Sale saved/)).toBeVisible();
  await page.goto("/money");
  await expect(page.getByRole("heading", { name: "Gross profit" }).locator("..").getByText("₹10", { exact: true })).toBeVisible();
  await page.getByLabel(/Rent, salaries/).fill("150");
  await page.locator("form").filter({ has: page.locator("#monthly") }).getByRole("button").click();
  await expect(page.getByRole("heading", { name: "Real profit (estimate)" }).locator("..").getByText("₹5", { exact: true })).toBeVisible(); // 150 a month is 5 a day

  await page.getByLabel("Cash at the start (₹)").fill("500");
  await expect(page.getByText("There should be ₹550")).toBeVisible();
  await page.getByLabel("Counted now (₹)").fill("540");
  await expect(page.getByText("₹10 less than it should be")).toBeVisible();
  await page.locator("form").filter({ has: page.locator("#cash-counted") }).getByRole("button").click();
  await expect.poll(() => sql("select opening::float o, expected::float e, counted::float c from public.cash_counts")).toEqual([{ o: 500, e: 550, c: 540 }]);
});

test("a shop without any history: the AI guesses, the owner corrects, and What to buy then has a plan", async ({ page }) => {
  await signIn(page, "audit", "/plan");
  await expect(page.getByText(/6 have no price and 6 have no daily sale/)).toBeVisible();
  await page.goto("/inventory/setup");
  await bench("ai", { replies: [{ content: { items: [1, 2, 3, 4, 5, 6].map((n) => ({ a_number: n, b_per_day: n === 1 ? 2.5 : 4 })) } }] });
  await page.getByRole("button", { name: "Let AI guess the daily sale" }).click();
  await expect(page.getByText("6 guesses filled in.", { exact: false })).toBeVisible();
  expect(await sql("select 1 from public.item_plans")).toHaveLength(0); // a guess is not saved by itself
  await page.getByRole("textbox", { name: "Sells in a day, Soap" }).fill("5");
  await page.getByRole("textbox", { name: "Buying price (₹), Soap" }).fill("20");
  await page.getByRole("textbox", { name: "Warn me when below, Soap" }).fill("8");
  await page.getByRole("button", { name: "Save all" }).click();
  await expect(page.getByText("Saved 6 items.")).toBeVisible();
  expect(await sql("select typical_daily::float d, typical_guess g, reorder_level::float l from public.item_plans where inventory_id = $1", [id("1", 6)])).toEqual([{ d: 5, g: false, l: 8 }]);
  expect(await sql("select count(*)::int n from public.item_plans where typical_guess")).toEqual([{ n: 5 }]);
  await page.goto("/plan");
  await page.locator("main input").first().fill("1000");
  await page.getByRole("button", { name: "Make the plan" }).click();
  await expect(page.getByRole("region", { name: "What to buy" }).getByRole("textbox", { name: "How much, Soap" })).toBeVisible();
  await page.goto("/inventory?lowStock=1");
  await expect(page.getByRole("row", { name: /Soap/ })).toBeVisible(); // 6 left is low for soap now
});

test("the AI says what sells for a festival, only the shop's own items get a forecast, and it is asked once", async ({ page }) => {
  await sql("insert into public.item_plans (owner_id, inventory_id, buy_price, typical_daily) values ($1, $2, 20, 10)", [SHOP, id("1", 6)]);
  await signIn(page, "audit", "/plan");
  const before = await page.locator("main").getByText("Soap").count();
  expect(before).toBeGreaterThan(0);
  await bench("ai", { replies: [{ content: { goods: [{ a_number: 99, b_name: "Modak mould", c_more: "much", d_why: "Used to shape modak." }, { a_number: 1, b_name: "x", c_more: "clear", d_why: "People buy more of it." }, { a_number: 0, b_name: "Gold", c_more: "900", d_why: "x" }] } }] });
  await page.getByText("Another festival or event").click();
  await page.getByLabel("Name, like Mela or Teej").fill("Village mela");
  const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  await page.getByLabel("First day").fill(today);
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await expect(page.getByText(/^Village mela:/)).toBeVisible();
  await expect(page.getByText("Modak mould")).toBeVisible();
  await expect(page.locator("details").filter({ hasText: "Village mela:" }).getByRole("listitem").filter({ hasText: "Modak mould" }).getByText("+80% (estimate)")).toBeVisible(); // the app sets the number, not the AI
  await expect(page.getByText("Gold")).toHaveCount(0); // an answer that is not one of the three is dropped
  await expect(page.getByText("Not in your shop").first()).toBeVisible();
  const calls = async () => (await bench<Array<{ ai?: unknown }>>("calls")).filter((c) => c.ai).length;
  const asked = await calls();
  await page.getByRole("button", { name: "Ask AI", exact: true }).click();
  await page.waitForTimeout(800);
  expect(await calls()).toBe(asked);
});

test("Dimaag asks the AI once for the same jobs, and the city gives the weather", async ({ page }) => {
  await signIn(page, "audit");
  await sql("update public.inventory set stock_level = 2 where item_name = 'Soap'");
  await bench("ai", { replies: [{ content: { a_first: { a_id: 1, b_reason: "Order it today." } } }] });
  const calls = async () => (await bench<Array<{ ai?: unknown }>>("calls")).filter((c) => c.ai).length;
  await page.goto("/insights");
  await expect(page.getByText("Chosen by AI", { exact: false })).toBeVisible();
  const asked = await calls();
  await page.reload();
  await expect(page.getByText("Chosen by AI", { exact: false })).toBeVisible();
  expect(await calls()).toBe(asked);

  await page.goto("/settings");
  await page.getByLabel("Shop name").fill("Test Store");
  await page.getByLabel("City or town (for the weather)").fill("Nowhereville");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "could not find this city" })).toBeVisible();
  await page.getByLabel("City or town (for the weather)").fill("Indore");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();
  await page.goto("/dashboard");
  await expect(page.getByText("Ordinary weather ahead: 17 to 27°C")).toBeVisible();
});

test("offers list only people who said yes", async ({ page }) => {
  await sql("update public.khatabook set offers_since = now(), phone_number = '9800000011' where customer_name = 'Asha Sample'");
  await signIn(page, "audit", "/ledger/offers");
  await expect(page.getByText("Asha Sample")).toBeVisible();
  await expect(page.getByText("Bilal Sample")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Open WhatsApp: Asha Sample" })).toHaveAttribute("href", /wa\.me\/919800000011/);
});
