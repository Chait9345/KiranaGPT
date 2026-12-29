import { expect, test } from "@playwright/test";
import { bench, chooseCustomer, pay, signIn, sql } from "./helpers";
import { users } from "../bench/seed.mjs";

test.beforeEach(() => bench("reset"));

test.describe("Sell", () => {
  test("shows all six products and matches the stock value on Profit and money", async ({ page }) => {
    await signIn(page, "audit");
    await expect(page.getByText("₹3,000")).toBeVisible();
    await page.goto("/money");
    await expect(page.getByText("Stock at selling prices", { exact: true }).locator("..").getByText("₹13,400", { exact: true })).toBeVisible();
    await page.goto("/ledger");
    await expect(page.getByText("₹3,000").first()).toBeVisible();
    await expect(page.getByText("Customers who owe: 3", { exact: true })).toBeVisible();
    await page.goto("/pos");
    await expect(page.getByRole("button", { name: /Stock: \d+/ })).toHaveCount(6);
    await expect(page.getByRole("button", { name: /Sugar/ })).toHaveCount(3);
  });

  test("cash sale says it is saved, with its bill number", async ({ page }) => {
    await signIn(page, "audit", "/pos");
    await page.getByRole("button", { name: /Soap/ }).click();
    await page.getByRole("button", { name: "Increase Soap" }).click();
    await pay(page, "Cash");
    await expect(page.getByRole("status").filter({ hasText: /Sale saved/ })).toContainText("Bill 1 · ₹50");
    await expect(page.getByText("Tap items to add to cart.")).toBeVisible();
    const bills = await sql("select total_amount::float as total, payment_status, items from public.transactions");
    expect(bills).toHaveLength(1);
    expect(bills[0]).toMatchObject({ total: 50, payment_status: "paid" });
    // The picker shows the new stock without a manual reload.
    await expect(page.getByRole("region", { name: "Products" }).getByRole("button", { name: /Soap/ })).toContainText("Stock: 4 pcs");
  });

  test("udhaar sale adds to the chosen customer and shows on the dashboard", async ({ page }) => {
    await signIn(page, "audit", "/pos");
    await page.getByRole("button", { name: /Soap/ }).click();
    await chooseCustomer(page, "Dev Sample");
    await pay(page, "Add to Udhaar");
    await expect(page.getByRole("status").filter({ hasText: /Sale saved/ })).toContainText("Dev Sample");
    const [dev] = await sql("select total_debt::float as debt from public.khatabook where customer_name = 'Dev Sample'");
    expect(dev.debt).toBe(25);
    await page.goto("/dashboard");
    await expect(page.getByText("₹3,025")).toBeVisible();
  });

  test("a price changed on another phone: nothing is billed until the owner has seen it", async ({ page }) => {
    await signIn(page, "audit", "/pos");
    await page.getByRole("button", { name: /Soap/ }).click();
    await sql("update public.inventory set price_per_unit = 30 where item_name = 'Soap'");
    await pay(page, "Cash");
    await expect(page.getByRole("alert").filter({ hasText: "A price changed" })).toBeVisible();
    await expect(page.getByText("The price is now ₹30.")).toBeVisible();
    expect(await sql("select 1 from public.transactions")).toHaveLength(0);
    await pay(page, "Cash"); // the owner agrees with the new price
    await expect(page.getByRole("status").filter({ hasText: /Sale saved/ })).toContainText("₹30");
  });

  test("a failed stock read offers Retry, an empty shop offers Add first item", async ({ page }) => {
    await signIn(page, "audit");
    await bench("fail", { match: "GET /rest/v1/inventory", times: 1 });
    await page.goto("/pos");
    await expect(page.getByText("Could not load stock.")).toBeVisible();
    await page.getByRole("button", { name: "Retry stock" }).click();
    await expect(page.getByRole("button", { name: /Soap/ })).toBeVisible();

    await page.context().clearCookies();
    await signIn(page, "empty", "/pos");
    await expect(page.getByText("Add your first item")).toBeVisible();
  });

  test("the last of 201 products and 51 customers can be found", async ({ page }) => {
    await signIn(page, "large", "/pos");
    await page.getByPlaceholder("Search items").fill("Item 201");
    await expect(page.getByRole("button", { name: /Item 201/ })).toBeVisible();
    await page.getByPlaceholder("Search items").fill("00000201");
    await expect(page.getByRole("button", { name: /Item 201/ })).toBeVisible();
    await page.getByRole("region", { name: "Cart" }).getByRole("button", { name: "Udhaar", exact: true }).click();
    await page.getByPlaceholder("Customer name or phone…").fill("Buyer 051");
    await expect(page.getByRole("button", { name: /Buyer 051/ })).toBeVisible();
  });
});

test.describe("screens that read sales", () => {
  test.beforeEach(async () => {
    const a = users.audit.id;
    await sql(`insert into public.transactions (owner_id, customer_id, items, total_amount, payment_status, created_at) values
      ($1, null, '[{"item_name":"Soap","quantity":2,"amount":50}]', 50, 'paid', now()),
      ($1, (select id from public.khatabook where customer_name = 'Asha Sample'), '[{"item_name":"Rice","quantity":1,"amount":90}]', 90, 'pending', now())`, [a]);
  });

  test("Home shows today's real sales, Dimaag yesterday's, and the AI gets only the jobs it may choose from", async ({ page }) => {
    await sql("update public.inventory set stock_level = 2 where item_name = 'Soap'");
    await sql(`insert into public.transactions (owner_id, items, total_amount, payment_status, payment_method, created_at) values
      ($1, '[]', 30, 'paid', 'cash', now() - interval '1 day'), ($1, '[]', 45, 'paid', 'upi', now() - interval '1 day'), ($1, '[]', 700, 'paid', 'cash', now() - interval '2 days')`, [users.audit.id]);
    const [{ id }] = await sql<{ id: string }>("insert into public.transactions (owner_id, items, total_amount, payment_status, created_at) values ($1, '[]', 500, 'paid', now() - interval '1 day') returning id", [users.audit.id]);
    await sql("insert into public.bill_cancellations (bill_id, owner_id) values ($1, $2)", [id, users.audit.id]);
    await signIn(page, "audit");
    await expect(page.getByText("Cash ₹50 · UPI ₹0 · Udhaar ₹90")).toBeVisible();
    await page.goto("/insights");
    await expect(page.getByRole("heading", { name: "Order Soap" })).toBeVisible();
    await expect(page.getByText("Yesterday's sales: ₹75 · Bills: 2 · Cash ₹30 · UPI ₹45 · Udhaar ₹0")).toBeVisible(); // not today's, older or cancelled ones
    const calls = await bench<Array<{ ai?: { messages: Array<{ content: string }> } }>>("calls");
    const facts = calls.flatMap((c) => c.ai?.messages.map((m) => m.content) ?? []).at(-1);
    expect(facts).toContain('"job":"Order Soap"');
    expect(facts).not.toMatch(/Asha|0000000001/);
  });

  test("the assistant gets the sales and never gets phone numbers", async ({ page }) => {
    await bench("ai", { replies: [{ content: "You sold ₹140 today." }] });
    await sql("insert into public.khata_payments (owner_id, customer_id, customer_name, amount, method, balance_after, request_id) values ($1, '20000000-0000-4000-8000-000000000001', 'Asha Sample', 45, 'upi', 1455, gen_random_uuid())", [users.audit.id]);
    await signIn(page, "audit", "/assistant");
    await page.getByRole("button", { name: "How much did I sell today?" }).click();
    await expect(page.getByText("You sold ₹140 today.")).toBeVisible();
    const calls = await bench<Array<{ ai?: { messages: Array<{ content: string }> } }>>("calls");
    const prompt = calls.flatMap((c) => c.ai?.messages.map((m) => m.content) ?? []).join("\n");
    expect(prompt).toContain('"total":"₹140"');
    expect(prompt).toContain('"from":"Asha Sample","paid":"₹45","by":"upi"');
    expect(prompt).toContain("Soap");
    expect(prompt).not.toContain("0000000001");
    expect(prompt).not.toContain(users.audit.id);
  });

  test("the assistant answers the way the question was typed, whatever the menu language", async ({ page, context }) => {
    await context.addCookies([{ name: "locale", value: "hi", url: "http://127.0.0.1:3100" }]);
    await bench("ai", { replies: [{ content: "Aaj ki bikri ₹140 hai." }, { content: "आज की बिक्री ₹140 है।" }] });
    await signIn(page, "audit", "/assistant");
    const asked = async (question: string, answer: string) => {
      await page.getByRole("textbox").fill(question);
      await page.getByRole("textbox").press("Enter");
      await expect(page.getByText(answer)).toBeVisible();
      const calls = await bench<Array<{ ai?: { messages: Array<{ content: string }> } }>>("calls");
      return calls.flatMap((c) => c.ai?.messages.map((m) => m.content) ?? []).at(-2) ?? "";
    };
    expect(await asked("aaj kitni bikri hui?", "Aaj ki bikri ₹140 hai.")).toContain("never use Devanagari");
    expect(await asked("आज कितनी बिक्री हुई?", "आज की बिक्री ₹140 है।")).toContain("Respond in Hindi (Devanagari script)");
  });

  test("when sales cannot be read, the assistant says so instead of 'no sales'", async ({ page }) => {
    await signIn(page, "audit", "/assistant");
    await bench("fail", { match: "GET /rest/v1/transactions", times: 5 });
    await page.getByRole("button", { name: "How much did I sell today?" }).click();
    await expect(page.getByText(/couldn't load your shop's data/i)).toBeVisible();
  });

  test("the dashboard shows an error, not ₹0, when a read fails", async ({ page }) => {
    await signIn(page, "audit");
    await bench("fail", { match: "GET /rest/v1/khatabook", times: 5 });
    await page.goto("/dashboard");
    await expect(page.getByRole("alert").filter({ hasText: "Could not load udhaar" })).toBeVisible();
    await expect(page.getByText("Udhaar to collect", { exact: true }).locator("..").getByText("–", { exact: true })).toBeVisible();
    await expect(page.getByText("Sales Today", { exact: true }).locator("..").getByText("₹140", { exact: true })).toBeVisible();

    // The number of customers who owe is on Udhaar now, and it is not shown as zero there either.
    await bench("fail", { match: "GET /rest/v1/khatabook", times: 5 });
    await page.goto("/ledger");
    await expect(page.getByRole("alert").filter({ hasText: "couldn't load your shop's data" })).toBeVisible();
    await expect(page.getByText(/Customers who owe/)).toHaveCount(0);
  });
});

test.describe("stock and customer forms", () => {
  test("a blank or negative stock box is refused and nothing is wiped", async ({ page }) => {
    await signIn(page, "audit", "/inventory");
    await page.getByRole("row", { name: /Soap/ }).getByRole("button", { name: /^Edit/ }).click();
    for (const bad of ["", "-3"]) {
      await page.getByLabel("Stock Level").fill(bad);
      await page.getByRole("button", { name: "Save Changes" }).click();
      await expect(page.getByRole("dialog").getByRole("alert")).toContainText(/stock/i);
    }
    const [soap] = await sql("select stock_level::float as n from public.inventory where item_name = 'Soap'");
    expect(soap.n).toBe(6);
  });

  test("Add item keeps what was typed when saving fails", async ({ page }) => {
    await signIn(page, "audit", "/inventory");
    await page.getByRole("button", { name: "Add item" }).click();
    await page.getByLabel("Item Name").fill("Dal 1 kg");
    await page.getByLabel("Stock Level").fill("12");
    await page.getByLabel("Unit", { exact: true }).selectOption("pcs");
    await page.getByLabel("Selling price").fill("130");
    await bench("fail", { match: "POST /rest/v1/inventory", times: 1 });
    await page.getByRole("button", { name: "Save Item" }).click();
    await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
    await expect(page.getByLabel("Item Name")).toHaveValue("Dal 1 kg");
    await expect(page.getByLabel("Stock Level")).toHaveValue("12");
    await expect(page.getByLabel("Selling price")).toHaveValue("130");
    await page.getByRole("button", { name: "Save Item" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("cell", { name: "Dal 1 kg", exact: true })).toBeVisible();
  });

  test("Add customer shows an error in place and keeps the form", async ({ page }) => {
    await signIn(page, "audit", "/ledger");
    await page.getByRole("button", { name: "Add customer" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Esha Sample");
    await dialog.getByLabel("Udhaar so far").fill("-50");
    await dialog.getByRole("button", { name: "Save Customer" }).click();
    await expect(dialog.getByRole("alert")).toBeVisible();
    await expect(dialog.getByLabel("Name")).toHaveValue("Esha Sample");
    await dialog.getByLabel("Udhaar so far").fill("50");
    await dialog.getByRole("button", { name: "Save Customer" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Esha Sample.*₹50/ })).toBeVisible();
  });

  test("a second shop sees only its own records", async ({ page }) => {
    await signIn(page, "second", "/inventory");
    await expect(page.getByRole("cell", { name: "Second shop tea", exact: true })).toBeVisible();
    await expect(page.getByText("Sugar")).toHaveCount(0);
    await page.goto("/ledger");
    await expect(page.getByText("Asha Sample")).toHaveCount(0);
    await page.goto("/pos");
    await expect(page.getByRole("button", { name: /Stock:/ })).toHaveCount(1);
  });
});

test("the daily database check answers, and reports trouble instead of hiding it", async ({ request }) => {
  const good = await request.get("/api/keep-awake");
  expect([good.status(), await good.json()]).toEqual([200, { ok: true }]);
  await bench("fail", { match: "GET /rest/v1/khatabook", times: 1 });
  const bad = await request.get("/api/keep-awake");
  expect([bad.status(), await bad.json()]).toEqual([503, { ok: false }]);
});
