import { expect, test } from "@playwright/test";
import { bench, pay, signIn, sql, watchErrors } from "./helpers";

test.beforeEach(() => bench("reset"));
const visitors = () => sql<{ id: string }>("select id from auth.users where is_anonymous order by created_at");

test("a fresh browser opens a demo shop with one tap, and everything in it works and adds up", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Try the demo shop" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByRole("heading", { name: "This is a demo shop" })).toBeVisible();
  await expect(page.getByText("Sales Today", { exact: true }).locator("..").getByText("₹567", { exact: true })).toBeVisible(); // 65 + 155 + 347
  await expect(page.getByText("Cash ₹65 · UPI ₹155 · Udhaar ₹347")).toBeVisible();
  await expect(page.getByText("Udhaar Paid Back Today", { exact: true }).locator("..").getByText("₹100", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: /Ask Sample Distributors for 2 pcs Washing Powder 1 kg/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Check the price of Milk 500 ml.*It cost you ₹35 and you sell it at ₹34/ })).toBeVisible();

  await page.goto("/ledger");
  await expect(page.getByRole("link", { name: /Ramesh \(demo\).*₹547/ })).toBeVisible();
  await page.goto("/pos");
  await page.getByRole("button", { name: /Assam Tea/ }).click();
  await pay(page, "Cash");
  await expect(page.getByText(/Sale saved/)).toBeVisible();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await expect(page.getByText("Demo Kirana Store")).toBeVisible(); // a demo bill can never pass for a real one
  errors.expectNone();
});

test("every visitor gets a shop of their own, and leaving it leads to a new account", async ({ browser }) => {
  const [one, two] = await Promise.all([browser.newContext(), browser.newContext()]);
  const [first, second] = [await one.newPage(), await two.newPage()];
  for (const page of [first, second]) {
    await page.goto("/demo");
    await page.getByRole("button", { name: "Try the demo shop" }).click();
    await page.waitForURL("**/dashboard");
  }
  expect(await visitors()).toHaveLength(2);
  await first.goto("/pos");
  await first.getByRole("button", { name: /Toor Dal/ }).click();
  await first.getByRole("dialog").getByRole("button", { name: /^1 kg/ }).click();
  await pay(first, "UPI");
  await expect(first.getByRole("img", { name: "Scan to pay" })).toBeVisible();
  await first.getByRole("button", { name: /received, save bill/ }).click();
  await expect(first.getByText(/Sale saved/)).toBeVisible();
  await second.goto("/bills");
  await expect(second.getByRole("link", { name: /^Bill 59/ })).toBeVisible(); // 56 made-up older ones and today's three
  await expect(second.getByRole("link", { name: /^Bill 60/ })).toHaveCount(0); // the other visitor's sale is not here

  await second.goto("/dashboard");
  await second.getByRole("button", { name: "Create my own shop" }).click();
  await second.waitForURL("**/sign-up");
  await second.goto("/dashboard");
  await expect(second).toHaveURL(/sign-in/);
  await one.close();
  await two.close();
});

test("the sample bill in a demo shop: one name is known already, the rest are one tap", async ({ page }) => {
  await page.goto("/demo");
  await page.getByRole("button", { name: "Try the demo shop" }).click();
  await page.waitForURL("**/dashboard");
  const row = (a_item: string, b_quantity: string, f_amount: string, c_free: string | null = null) => ({ a_item, b_quantity, c_free, d_in_one_case: null, e_rate: null, f_amount, g_mrp: null });
  await bench("ai", { replies: [{ content: { a_supplier: "SAMPLE DISTRIBUTORS", b_bill_no: "SD-1042", c_date: null, e_total: "1458.00", d_items: [
    row("GLUCO BISCUIT 100G", "10", "90.00", "2"), row("NEEM SOAP 125G", "12", "270.00"), row("ASSAM TEA 250G", "6", "708.00"), row("IODISED SALT 1KG", "20", "390.00"),
  ] } }, { content: { matches: [] } }] });
  await page.getByRole("link", { name: "Check a sample bill" }).click();
  await page.getByText("Try a sample bill").click();
  await page.getByRole("button", { name: "Printed bill" }).click();
  const items = page.getByRole("list", { name: "Items" }).getByRole("listitem");
  await expect(items).toHaveCount(4);
  await expect(items.nth(3).getByText("Matched before")).toBeVisible();
  for (const [n, name] of [[0, /Gluco Biscuit/], [1, /Neem Soap/], [2, /Assam Tea/]] as const) await items.nth(n).getByRole("button", { name }).first().click();
  await items.nth(0).getByRole("textbox", { name: /You counted/ }).fill("10");
  await expect(items.nth(0).getByText("2 pcs missing. Count once more.")).toBeVisible();
});

test("without the switch the demo says so, and an owner who is signed in keeps their own shop", async ({ page }) => {
  await bench("demo", { open: false });
  await page.goto("/demo");
  await page.getByRole("button", { name: "Try the demo shop" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The demo shop can't be opened right now." })).toBeVisible();
  await bench("demo", { open: true });
  await signIn(page, "audit");
  await page.goto("/demo");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByText("This is a demo shop")).toHaveCount(0);
  expect(await visitors()).toHaveLength(0);
});

test("चावल, chawal and rice all find Rice when selling and in the stock list", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  for (const word of ["चावल", "chawal", "rice", "RICE"]) {
    await page.getByPlaceholder("Search product or exact barcode…").fill(word);
    await expect(page.getByRole("region", { name: "Products" }).getByRole("button", { name: /Rice/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Products" }).getByRole("button", { name: /Soap/ })).toHaveCount(0);
  }
  await page.goto("/inventory");
  await page.getByPlaceholder("Search inventory...").fill("चीनी");
  await expect(page.getByRole("row", { name: /Sugar/ })).toHaveCount(3);
});
