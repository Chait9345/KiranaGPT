import { expect, test, type Page } from "@playwright/test";
import { bench, chooseCustomer, pay, signIn, sql } from "./helpers";
import { id } from "../bench/seed.mjs";

const asha = id("2", 1); // owes ₹1,500, limit ₹2,000
const debt = async () => (await sql<{ n: number }>("select total_debt::float as n from public.khatabook where id = $1", [asha]))[0].n;
const history = (page: Page) => page.getByRole("region", { name: "History" });
const dialog = (page: Page) => page.getByRole("dialog");

test.beforeEach(async () => {
  await bench("reset");
  await sql("update public.khatabook set phone_number = '98765 43210' where id = $1", [asha]);
});

test("a payment lowers the balance, shows in the history and can be taken back", async ({ page }) => {
  await signIn(page, "audit", "/ledger");
  await page.getByRole("link", { name: /Asha Sample/ }).click();
  await page.getByRole("button", { name: "Record payment" }).click();
  for (const [typed, message] of [["", "Type the amount"], ["-5", "Type the amount"], ["12.345", "Type the amount"], ["1500.01", "more than they owe"]]) {
    await dialog(page).getByLabel("Amount received").fill(typed);
    await dialog(page).getByRole("button", { name: "Save payment" }).click();
    await expect(dialog(page).getByRole("alert")).toContainText(message);
  }
  await dialog(page).getByLabel("Amount received").fill("400.50");
  await dialog(page).getByRole("radio", { name: "UPI" }).click();
  await dialog(page).getByRole("button", { name: "Save payment" }).dblclick();
  await expect(page.getByText("₹400.50 received. New balance ₹1,099.50.")).toBeVisible();
  expect(await debt()).toBe(1099.5);
  await expect(history(page).getByText("Paid · UPI")).toBeVisible();
  await expect(history(page).getByText("-₹400.50")).toBeVisible();
  await expect(history(page).getByText("Balance before these entries")).toBeVisible();
  await expect(history(page).getByText("₹1,500")).toBeVisible();

  await history(page).getByRole("button", { name: "Take back", exact: true }).click();
  await history(page).getByRole("button", { name: "Yes, take back" }).click();
  await expect(history(page).getByText("Payment taken back · UPI")).toBeVisible();
  await expect(page.getByText(/received\. New balance/)).toHaveCount(0);
  expect(await debt()).toBe(1500);
  await expect(history(page).getByRole("button", { name: "Take back", exact: true })).toHaveCount(0);
});

test("a payment whose answer is lost counts once when saved again", async ({ page }) => {
  await signIn(page, "audit", `/ledger/${asha}`);
  await page.getByRole("button", { name: "Record payment" }).click();
  await dialog(page).getByRole("button", { name: "Full" }).click();
  let lost = false;
  await page.route("**/ledger/**", async (route) => {
    if (lost || route.request().method() !== "POST") return route.fallback();
    lost = true;
    await route.fetch();
    await route.abort("connectionreset");
  });
  await dialog(page).getByRole("button", { name: "Save payment" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("it can never count twice");
  await dialog(page).getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByText("₹1,500 received. New balance ₹0.")).toBeVisible();
  expect(await sql("select 1 from public.khata_payments")).toHaveLength(1);
  expect(await debt()).toBe(0);
});

test("udhaar bills and cancelled bills both show, and the balance always adds up", async ({ page }) => {
  await signIn(page, "audit", `/pos?customer=${asha}`);
  await page.getByRole("region", { name: "Products" }).getByRole("button", { name: /Soap/ }).click();
  await pay(page, "Add to Udhaar");
  await expect(page.getByText("New balance ₹1,525")).toBeVisible();
  await page.getByRole("link", { name: "Open this bill" }).click();
  await page.getByRole("button", { name: "Cancel this bill" }).click();
  await expect(dialog(page)).toContainText("₹25 comes off Asha Sample's udhaar");
  await dialog(page).getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(page.getByRole("article").getByText("Cancelled")).toBeVisible();
  await page.goto(`/ledger/${asha}`);
  await expect(history(page).getByRole("link", { name: "Bill 1", exact: true })).toBeVisible();
  await expect(history(page).getByRole("link", { name: "Bill 1 cancelled" })).toBeVisible();
  await expect(history(page).getByText("₹1,500")).toBeVisible();
  expect(await debt()).toBe(1500);
});

test("a bill the customer already paid back cannot be cancelled until the payment is taken back", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await page.getByRole("region", { name: "Products" }).getByRole("button", { name: /Soap/ }).click();
  await chooseCustomer(page, "Dev Sample");
  await pay(page, "Add to Udhaar");
  await expect(page.getByText(/Sale saved/)).toBeVisible(); // "New balance" already shows before paying
  await page.goto(`/ledger/${id("2", 4)}`);
  await page.getByRole("button", { name: "Record payment" }).click();
  await dialog(page).getByRole("button", { name: "Full" }).click();
  await dialog(page).getByRole("button", { name: "Save payment" }).click();
  await expect(page.getByText("₹25 received. New balance ₹0.")).toBeVisible();
  await history(page).getByRole("link", { name: "Bill 1" }).click();
  await page.getByRole("button", { name: "Cancel this bill" }).click();
  await dialog(page).getByRole("button", { name: "Yes, cancel it" }).click();
  await expect(dialog(page).getByRole("alert")).toContainText("already paid back");
});

test("a reminder is shown first, can be changed, and goes to the right number", async ({ page }) => {
  await signIn(page, "audit", `/ledger/${asha}`);
  await page.getByRole("button", { name: "Send reminder" }).click();
  await expect(dialog(page)).toContainText("To Asha Sample, •••• 3210");
  await expect(dialog(page).getByLabel("Message")).toHaveValue(/Hello Asha Sample, your balance at our shop is ₹1,500\./);
  await dialog(page).getByLabel("Message").fill("Kal tak de dena");
  await expect(dialog(page).getByRole("link", { name: "Open in WhatsApp" })).toHaveAttribute("href", "https://wa.me/919876543210?text=Kal%20tak%20de%20dena");
  expect(await debt()).toBe(1500); // a reminder is not a payment
});

test("the customer list never sends full phone numbers to the browser", async ({ page }) => {
  await signIn(page, "audit");
  const response = await page.goto("/ledger");
  expect(await response!.text()).not.toMatch(/98765\s?43210/);
  await expect(page.getByText("•••• 3210")).toBeVisible();
  await page.getByPlaceholder("Search name or last 4 digits").fill("3210");
  await expect(page.getByRole("link", { name: /₹/ })).toHaveCount(1);
});

test("another shop's customer cannot be opened or paid", async ({ page }) => {
  await signIn(page, "second", `/ledger/${asha}`);
  await expect(page.getByText("This customer isn't in your shop.")).toBeVisible();
});
