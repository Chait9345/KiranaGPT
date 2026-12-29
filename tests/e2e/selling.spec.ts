import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { bench, chooseCustomer, pay, signIn, sql } from "./helpers";

const cart = (page: Page) => page.getByRole("region", { name: "Cart" });
const tile = (page: Page, name: RegExp) => page.getByRole("region", { name: "Products" }).getByRole("button", { name });
const saved = (page: Page) => cart(page).getByRole("status").filter({ hasText: "Sale saved" });
const bills = () => sql<{ no: number; total: number; method: string | null }>("select bill_no::int as no, total_amount::float as total, payment_method as method from public.transactions order by bill_no");
const stockOf = async (name: string, price: number) => (await sql<{ n: number }>("select stock_level::float as n from public.inventory where item_name = $1 and price_per_unit = $2 order by stock_level desc", [name, price]))[0].n;

/** The phone's requests reach the shop and are saved, but no answer comes back until the returned function is called. */
async function loseAnswers(page: Page) {
  await page.route("**/pos", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    await route.fetch().catch(() => null);
    await route.abort("connectionreset");
  });
  return () => page.unrouteAll({ behavior: "wait" });
}
const noAnswer = (page: Page) => expect(cart(page).getByRole("alert")).toContainText("the same sale is never billed twice");
const wentThrough = (page: Page) => expect(cart(page).getByText("Your last tap did go through.", { exact: false })).toBeVisible({ timeout: 10_000 });

test.beforeEach(() => bench("reset"));

test("two ₹25 packs and 250 g of sugar make ₹62.50", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  await tile(page, /Soap/).click();
  await tile(page, /Sugar.*₹50.*10 kg/).click();
  await page.getByRole("dialog", { name: "Sugar" }).getByRole("button", { name: "250 g ₹12.50" }).click();
  await expect(cart(page).getByText("₹62.50")).toBeVisible();
  await pay(page, "Cash");
  await expect(saved(page)).toContainText("Bill 1 · ₹62.50");
  await expect(saved(page)).toContainText("Paid in cash");
  expect(await stockOf("Sugar", 50)).toBe(9.75);
  await expect(tile(page, /Sugar.*9\.75 kg/)).toBeVisible();
});

test("typed amounts: grams or kilos for loose goods, whole numbers for packs", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Rice/).click();
  const sheet = page.getByRole("dialog", { name: "Rice" });
  await sheet.getByRole("button", { name: "kg", exact: true }).click();
  for (const [typed, message] of [["", "Type an amount"], ["0", "Type an amount"], ["1.2345", "Type an amount"], ["71", "Only 70 kg left."]]) {
    await sheet.getByLabel("Or type how much").fill(typed);
    await sheet.getByRole("button", { name: /^Add to cart/ }).click();
    await expect(sheet.getByRole("alert")).toContainText(message);
  }
  await sheet.getByLabel("Or type how much").fill("1.25");
  await sheet.getByRole("button", { name: "Add to cart · 1.25 kg · ₹112.50" }).click();
  await cart(page).getByRole("button", { name: "Change quantity of Rice" }).click();
  await sheet.getByRole("button", { name: "g", exact: true }).click();
  await sheet.getByLabel("Or type how much").fill("750");
  await sheet.getByRole("button", { name: "Update cart · 750 g · ₹67.50" }).click();
  await expect(cart(page).getByText("₹67.50").first()).toBeVisible();

  await tile(page, /Soap/).click();
  await cart(page).getByRole("button", { name: "Change quantity of Soap" }).click();
  const packs = page.getByRole("dialog", { name: "Soap" });
  await packs.getByLabel("Or type how much").fill("2.5");
  await packs.getByRole("button", { name: /^Update cart/ }).click();
  await expect(packs.getByRole("alert")).toContainText("whole number");
  await packs.getByLabel("Or type how much").fill("5");
  await packs.getByRole("button", { name: /^Update cart/ }).click();
  await expect(cart(page).getByText("₹192.50")).toBeVisible();
});

test("UPI is kept apart from cash, and cancelled bills leave every total", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  await pay(page, "UPI");
  await expect(saved(page)).toContainText("Paid by UPI");
  await tile(page, /Salt/).click();
  await pay(page, "Cash");
  await expect(saved(page)).toContainText("Bill 2");
  expect(await bills()).toEqual([{ no: 1, total: 25, method: "upi" }, { no: 2, total: 24, method: "cash" }]);
  const totals = async (today: string, sales: string, received: string) => {
    await page.goto("/dashboard");
    await expect(page.getByText(today)).toHaveCount(1);
    await page.goto("/money?days=week");
    const part = (name: string) => page.getByRole("heading", { name, exact: true }).locator("..");
    await expect(part("Sales").getByText(sales, { exact: true })).toBeVisible();
    await expect(part("Sales").getByText("Sold on udhaar: ₹0")).toBeVisible();
    await expect(part("Money received").getByText(received, { exact: true })).toBeVisible();
  };
  await totals("Cash ₹24 · UPI ₹25 · Udhaar ₹0", "₹49", "Cash ₹24 · UPI ₹25");

  await page.goto("/bills?no=1");
  await page.getByRole("link", { name: /Bill 1/ }).click();
  await page.getByRole("button", { name: "Cancel this bill" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("article").getByText("Cancelled")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel this bill" })).toHaveCount(0);
  expect(await stockOf("Soap", 25)).toBe(6);
  await totals("Cash ₹24 · UPI ₹0 · Udhaar ₹0", "₹24", "Cash ₹24 · UPI ₹0");
});

test("a lost answer: when the connection is back, the app finds the saved bill by itself", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  const answerAgain = await loseAnswers(page);
  await pay(page, "Cash");
  await noAnswer(page);
  await answerAgain();
  await wentThrough(page);
  await expect(saved(page)).toContainText("Bill 1 · ₹25");
  await expect(cart(page).getByText("Tap items to add to cart.")).toBeVisible();
  expect(await bills()).toHaveLength(1);
  expect(await stockOf("Soap", 25)).toBe(5);
});

test("a lost answer: tapping again gives the same bill", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  const answerAgain = await loseAnswers(page);
  await pay(page, "Cash");
  await noAnswer(page);
  await answerAgain();
  await pay(page, "Cash");
  await expect(saved(page)).toContainText("Bill 1 · ₹25");
  expect(await bills()).toHaveLength(1);
  expect(await stockOf("Soap", 25)).toBe(5);
});

test("a lost answer and then a refresh: the saved bill is shown and the cart is empty", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  const answerAgain = await loseAnswers(page);
  await pay(page, "Cash");
  await noAnswer(page);
  await Promise.all([page.reload(), answerAgain()]);
  await wentThrough(page);
  await expect(saved(page)).toContainText("Bill 1 · ₹25");
  await expect(cart(page).getByText("Tap items to add to cart.")).toBeVisible();
  expect(await bills()).toHaveLength(1);
});

test("a lost answer and then one more item: only the new item is left to bill", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  const answerAgain = await loseAnswers(page);
  await pay(page, "Cash");
  await noAnswer(page);
  await tile(page, /Salt/).click();
  await answerAgain();
  await wentThrough(page);
  await expect(cart(page).getByText("The cart below is not billed yet.", { exact: false })).toBeVisible();
  await expect(cart(page).getByRole("button", { name: "Remove Salt 1 kg" })).toBeVisible();
  await expect(cart(page).getByRole("button", { name: "Remove Soap" })).toHaveCount(0);
  await pay(page, "Cash");
  await expect(saved(page)).toContainText("Bill 2 · ₹24");
  expect(await bills()).toEqual([{ no: 1, total: 25, method: "cash" }, { no: 2, total: 24, method: "cash" }]);
});

test("a lost answer and then a cleared cart: the next customer's items are not touched", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  const answerAgain = await loseAnswers(page);
  await pay(page, "Cash");
  await noAnswer(page);
  await cart(page).getByRole("button", { name: "Clear" }).click();
  await tile(page, /Soap/).click();
  await tile(page, /Soap/).click();
  await answerAgain();
  await wentThrough(page);
  await expect(cart(page).getByRole("button", { name: "Change quantity of Soap" })).toHaveText("2");
  await pay(page, "Cash");
  await expect(saved(page)).toContainText("Bill 2 · ₹50");
  expect(await stockOf("Soap", 25)).toBe(3);
});

test("two quick taps make one bill", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  await cart(page).getByRole("button", { name: "Cash", exact: true }).dblclick();
  await expect(saved(page)).toBeVisible();
  expect(await bills()).toHaveLength(1);
});

test("the cart survives a refresh, a language change and a visit to another screen, but not signing out", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  await chooseCustomer(page, "Dev Sample");
  await page.reload();
  await expect(cart(page).getByText("Soap")).toBeVisible();
  await page.getByRole("button", { name: "हिंदी" }).click();
  await expect(page.getByRole("region", { name: "कार्ट" }).getByText("Soap")).toBeVisible();
  await page.getByRole("button", { name: "English" }).click();
  await page.getByRole("link", { name: "Stock", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add item" })).toBeVisible();
  await page.getByRole("link", { name: "Sell", exact: true }).click();
  await expect(cart(page).getByText("Soap")).toBeVisible();

  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/sign-in");
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
  await signIn(page, "second", "/pos");
  await expect(cart(page).getByText("Tap items to add to cart.")).toBeVisible();
});

test("stock sold on another phone: the cart says what is left", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  for (let i = 0; i < 4; i++) await tile(page, /Soap/).click();
  await sql("update public.inventory set stock_level = 3 where item_name = 'Soap'");
  await pay(page, "Cash");
  await expect(cart(page).getByText("Only 3 pcs left.")).toBeVisible();
  await expect(cart(page).getByRole("button", { name: "Cash", exact: true })).toBeDisabled();
  await cart(page).getByRole("button", { name: "Decrease Soap" }).click();
  await pay(page, "Cash");
  await expect(saved(page)).toContainText("₹75");
  expect(await stockOf("Soap", 25)).toBe(0);
});

test("an udhaar sale past the limit is stopped before it is sent", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await tile(page, /Rice/).click();
  await page.getByRole("dialog", { name: "Rice" }).getByLabel("Or type how much").fill("6000");
  await page.getByRole("dialog", { name: "Rice" }).getByRole("button", { name: /^Add to cart/ }).click();
  await chooseCustomer(page, "Asha Sample"); // owes 1,500 of 2,000
  await expect(cart(page).getByText("New balance ₹2,040, limit ₹2,000")).toBeVisible();
  await expect(cart(page).getByRole("button", { name: "Add to Udhaar" })).toBeDisabled();
  await expect(cart(page).getByRole("alert")).toContainText("udhaar limit");
});

test("the bill can be downloaded as a PDF and sent as a message, with the shop's name", async ({ page }) => {
  await signIn(page, "audit", "/settings");
  await page.getByLabel("Shop name").fill("Asha Kirana & Sons");
  await page.getByLabel("UPI ID for payments").fill("not a upi id");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "UPI ID" })).toBeVisible();
  await page.getByLabel("UPI ID for payments").fill("asha@okbank");
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByText("Saved.")).toBeVisible();

  await page.goto("/pos");
  await tile(page, /Sugar.*₹50.*10 kg/).click();
  await page.getByRole("dialog", { name: "Sugar" }).getByRole("button", { name: /250 g/ }).click();
  await pay(page, "Cash");
  const message = decodeURIComponent((await cart(page).getByRole("link", { name: "WhatsApp message" }).getAttribute("href"))!);
  for (const part of ["*Asha Kirana & Sons*", "Bill 1 · ", "Sugar: 250 g x ₹50 = ₹12.50", "Total: ₹12.50", "Paid in cash"]) expect(message).toContain(part);

  const waiting = page.waitForEvent("download");
  await cart(page).getByRole("button", { name: "Download PDF" }).click();
  const download = await waiting;
  expect(download.suggestedFilename()).toBe("Bill-1.pdf");
  const file = await readFile(await download.path());
  expect(file.subarray(0, 8).toString()).toBe("%PDF-1.4");
  expect(file.length).toBeGreaterThan(8_000);
});

test("a PDF that fails, or a share that is closed, never touches the sale", async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { shared: string[]; pdfFails: boolean };
    w.shared = [];
    navigator.canShare = () => true;
    navigator.share = async (data) => { w.shared.push(data!.files![0].name); throw new DOMException("closed", "AbortError"); };
    const real = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (done, ...rest) { return w.pdfFails ? done(null) : real.call(this, done, ...rest); };
  });
  await signIn(page, "audit", "/pos");
  await tile(page, /Soap/).click();
  await pay(page, "Cash");
  await cart(page).getByRole("button", { name: "Share bill" }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { shared: string[] }).shared)).toEqual(["Bill-1.pdf"]);
  await expect(cart(page).getByRole("alert")).toHaveCount(0); // closing the menu is not an error, and nothing claims it was sent

  await page.evaluate(() => { (window as unknown as { pdfFails: boolean }).pdfFails = true; });
  await cart(page).getByRole("button", { name: "Share bill" }).click();
  await expect(cart(page).getByRole("alert")).toContainText("The sale is safe");
  await cart(page).getByRole("link", { name: "Open this bill" }).click(); // still there to try again
  await expect(page.getByRole("heading", { name: "Bill 1" })).toBeVisible();
  expect(await bills()).toHaveLength(1);
  expect((await bench<string[]>("calls")).filter((c) => typeof c === "string" && c.includes("checkout_sale"))).toHaveLength(1);
});

test("old bills can be found by number or day, and another shop's bill cannot be opened", async ({ page }) => {
  await sql(`insert into public.transactions (owner_id, items, total_amount, payment_status, payment_method, bill_no, created_at)
    select 'aaaaaaaa-0000-4000-8000-000000000001', '[]', n, 'paid', 'cash', n, timestamptz '2026-12-01 00:10+05:30' + n * interval '1 day' from generate_series(1, 40) n`);
  const [other] = await sql<{ id: string }>("insert into public.transactions (owner_id, items, total_amount, payment_status, payment_method, bill_no) values ('bbbbbbbb-0000-4000-8000-000000000002', '[]', 77, 'paid', 'cash', 1) returning id");
  await signIn(page, "audit", "/bills");
  await expect(page.getByRole("listitem").filter({ hasText: /Bill \d+/ })).toHaveCount(30);
  await page.getByRole("link", { name: "Next" }).click();
  await expect(page.getByRole("link", { name: /Bill 1 / })).toBeVisible();
  await page.getByLabel("Bill number").fill("17");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByRole("link", { name: /Bill 17.*₹17/ })).toBeVisible();
  await page.goto("/bills?day=2026-12-05"); // saved at 00:10 in India, which is the day before in UTC
  await expect(page.getByRole("link", { name: /Bill 4/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Bill \d+/ })).toHaveCount(1);
  await page.goto(`/bills/${other.id}`);
  await expect(page.getByText("This bill isn't in your shop.")).toBeVisible();
});
