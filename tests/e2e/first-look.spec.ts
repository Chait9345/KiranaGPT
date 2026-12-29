import { expect, test } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

// What someone sees before signing in, and the words on the browser tab.
const AUDIT = "aaaaaaaa-0000-4000-8000-000000000001", CUSTOMER = "20000000-0000-4000-8000-000000000001", SOAP = "10000000-0000-4000-8000-000000000006";
const speak = (locale: string) => [{ name: "locale", value: locale, url: "http://127.0.0.1:3100" }];
test.beforeEach(() => bench("reset"));

for (const width of [320, 360, 390]) for (const locale of ["en", "hi"])
  test(`@phone the landing page at ${width} pixels in ${locale}: one line at the top, the demo first, one way to sign in`, async ({ page, context }) => {
    await context.addCookies(speak(locale));
    await page.setViewportSize({ width, height: 740 });
    await page.goto("/");
    const top = page.locator("header");
    let end = 0;
    for (const part of [top.getByRole("img", { name: "KiranaGPT" }), top.getByRole("button"), top.locator('a[href="/sign-in"]')]) {
      const box = (await part.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(end - 9); // the logo has an empty edge
      expect(Math.abs(box.y + box.height / 2 - 32), "on one line").toBeLessThanOrEqual(2);
      end = box.x + box.width;
    }
    expect(end).toBeLessThanOrEqual(width);
    await expect(page.locator('a[href="/sign-in"]')).toHaveCount(1);
    await expect(page.locator('a[href="/sign-up"]')).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(locale === "en" ? "Bills, stock and udhaar in one app" : "बिल, स्टॉक और उधार, एक ही ऐप में");
    const demo = page.getByRole("button", { name: locale === "en" ? "Try the demo shop" : "डेमो दुकान देखें" });
    await expect(demo).toBeInViewport({ ratio: 1 });
    expect((await demo.boundingBox())!.y).toBeLessThan((await page.locator('a[href="/sign-up"]').boundingBox())!.y);
  });

test("@both the language can be changed on sign-in, sign-up and the demo page", async ({ page, context }) => {
  for (const [path, english, hindi] of [["/sign-in", "Sign in", "साइन इन"], ["/sign-up", "Create account", "खाता बनाएँ"], ["/demo", "Try it with a demo shop", "डेमो दुकान में आज़माएँ"]]) {
    await context.addCookies(speak("en"));
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(english);
    await page.getByRole("button", { name: "हिंदी" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(hindi);
    await expect(page).toHaveTitle(`${hindi} · KiranaGPT`);
    await page.getByRole("button", { name: "English" }).click();
    await expect(page).toHaveTitle(`${english} · KiranaGPT`);
  }
});

test("every page has its own tab title in both languages, and none names a customer", async ({ page, context }) => {
  test.setTimeout(90_000);
  const [{ id: bill }] = await sql<{ id: string }>("insert into public.transactions (owner_id, customer_id, customer_name, items, total_amount, payment_status, bill_no) values ($1, $2, 'Asha Sample', '[]', 10, 'pending', 1) returning id", [AUDIT, CUSTOMER]);
  const pages: Array<[string, string, string]> = [
    ["/dashboard", "Home", "होम"], ["/pos", "Sell", "बेचें"], ["/bills", "Bills", "बिल"], [`/bills/${bill}`, "Bill", "बिल"], ["/inventory", "Stock", "स्टॉक"], ["/inventory/setup", "Fill in what the app needs", "ऐप को जो चाहिए वह भरें"],
    ["/receive", "Receive goods", "माल लें"], ["/receive/new", "Check a delivery", "आया हुआ माल जाँचें"], ["/plan", "What to buy", "क्या मँगाना है"], [`/plan/item/${SOAP}`, "Buying one item", "एक सामान की ख़रीद"],
    ["/ledger", "Udhaar", "उधार"], [`/ledger/${CUSTOMER}`, "One customer", "एक ग्राहक"], ["/ledger/offers", "Send an offer", "ऑफ़र भेजें"], ["/money", "Profit and money", "मुनाफ़ा और पैसा"],
    ["/insights", "Dimaag AI", "दिमाग़ AI"], ["/assistant", "Ask AI", "AI से पूछें"], ["/settings", "Shop details", "दुकान की जानकारी"], ["/no-such-page", "This page isn't here", "यह पेज यहाँ नहीं है"],
  ];
  await page.goto("/");
  await expect(page).toHaveTitle("Bills, stock and udhaar in one app · KiranaGPT");
  await signIn(page, "audit");
  for (const [i, locale] of ["en", "hi"].entries()) {
    await context.addCookies(speak(locale));
    for (const names of pages) {
      await page.goto(names[0], { waitUntil: "domcontentloaded" });
      await expect(page, names[0]).toHaveTitle(`${names[i + 1]} · KiranaGPT`);
    }
  }
});
