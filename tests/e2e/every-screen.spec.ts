import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { bench, signIn, sql, tapBar } from "./helpers";

const SHOP = "aaaaaaaa-0000-4000-8000-000000000001";
const axe = readFileSync("node_modules/axe-core/axe.min.js", "utf8");
// The colours of the theme are the owner's choice, so rules about colour are not checked.
const ABOUT_COLOUR = ["color-contrast", "link-in-text-block"];
// Names of products and services, units, and the test shop's own data.
const NOT_WORDS = /^(KiranaGPT|GPT|AI|UPI|PDF|WhatsApp|ID|QR|JPG|PNG|WebP|English|kg|ml|pcs|am|pm|name|bank|gupta|Hoga|Digital|Kirana|Ab|Sample|Asha|Bilal|Chitra|Dev|Sugar|Rice|Salt|Soap|SD|BAG)$/i;

const line = (a_item: string, b_quantity: string, f_amount: string, more = {}) => ({ a_item, b_quantity, c_free: null, d_in_one_case: null, e_rate: null, f_amount, g_mrp: null, ...more });
const bill = {
  a_supplier: "शर्मा एजेंसी", b_bill_no: "SD-1042", c_date: "24-12-2026", e_total: "1531.00",
  d_items: [line("ग्लूको बिस्कुट 100 ग्राम", "10", "90.00", { c_free: "2" }), line("नीम साबुन 125 ग्राम", "12", "?70.00"), line("चीनी", "2 BAG", "2100.00")],
};

test.beforeEach(() => bench("reset"));
test.use({ bypassCSP: true, locale: "hi-IN" });

/** Text on the page, and what a screen reader says for buttons, boxes and pictures. */
const everyText = (page: Page) => page.evaluate(() => {
  const found: string[] = [];
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const { parentElement: parent, textContent } = texts.currentNode;
    if (parent && !["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE"].includes(parent.tagName) && !parent.closest(".welcome") && (parent.checkVisibility() || parent.closest(".sr-only"))) found.push(textContent ?? "");
  }
  for (const name of ["aria-label", "placeholder", "alt", "title"]) for (const el of document.querySelectorAll(`[${name}]`)) found.push(el.getAttribute(name) ?? "");
  for (const el of document.querySelectorAll("textarea")) found.push(el.value);
  return found;
});

test("@phone every screen and window: all in Hindi, nothing too wide, and usable with a screen reader", async ({ page, context }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 740 });
  await context.addCookies([{ name: "locale", value: "hi", url: "http://127.0.0.1:3100" }]);
  await sql("insert into public.shops (owner_id, name, upi_id) values ($1, 'गुप्ता किराना स्टोर', 'gupta@upi')", [SHOP]);
  await sql("update public.inventory set stock_level = 0 where item_name = 'Soap'");
  await sql("update public.inventory set stock_level = 3 where item_name = 'Salt 1 kg'");
  await sql("update public.khatabook set last_transaction_at = now() - interval '12 days' where customer_name = 'Asha Sample'");

  const problems = new Set<string>();
  const check = async (screen: string) => {
    await page.locator(".welcome").waitFor({ state: "hidden" });
    await page.waitForTimeout(900); // things fade in, and half-faded text confuses the scan
    for (const text of await everyText(page)) {
      const english = (text.match(/[A-Za-z]{2,}/g) ?? []).filter((word) => !NOT_WORDS.test(word));
      if (english.length) problems.add(`${screen}: still in English: ${text.trim().slice(0, 100)}`);
    }
    const tooWide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (tooWide > 0) problems.add(`${screen}: ${tooWide}px too wide`);
    await page.evaluate(axe);
    const { violations } = await page.evaluate((off) => (window as unknown as { axe: typeof import("axe-core") }).axe.run(document, {
      resultTypes: ["violations"], rules: Object.fromEntries(off.map((rule) => [rule, { enabled: false }])),
    }), ABOUT_COLOUR);
    for (const { id, help, nodes } of violations) problems.add(`${screen}: ${id}, ${help}: ${nodes[0].target.join(" ").slice(-90)}`);
  };
  const open = async (path: string) => { await page.goto(path); await check(path); };
  const close = async () => { await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0); };

  for (const path of ["/", "/demo", "/demo?error=closed", "/sign-up", "/sign-in", "/sign-in?error=invalid_credentials", "/nowhere"]) await open(path);

  await signIn(page, "audit");
  await check("dashboard");
  await page.locator("header button").first().click();
  await check("menu");
  await close();
  await page.getByRole("button", { name: "विकल्प खोलें" }).click();
  await check("quick actions");

  await open("/pos");
  await page.getByRole("button", { name: /Salt/ }).first().click();
  await tapBar(page, "नकद");
  await check("paying from the bar");
  await page.getByRole("button", { name: /Rice/ }).first().click();
  await check("how much");
  await page.getByRole("dialog").getByRole("button", { name: /250 g/ }).click();
  await page.getByRole("button", { name: "उधार", exact: true }).click();
  await page.getByPlaceholder(/ग्राहक/).click();
  await check("cart");
  await page.getByRole("button", { name: "नया ग्राहक जोड़ें" }).click();
  await check("new customer in the cart");
  await page.getByRole("button", { name: "बंद करें" }).last().click();
  await page.getByRole("region", { name: "कार्ट" }).getByRole("button", { name: "UPI", exact: true }).click();
  await check("UPI QR");
  await close();
  await page.getByPlaceholder(/ग्राहक/).click();
  await page.getByRole("button", { name: /Asha/ }).click();
  await page.getByRole("button", { name: "उधार में जोड़ें" }).click();
  await expect(page.getByText("बिक्री सेव हो गई")).toBeVisible();
  await check("sale saved");
  await page.getByRole("button", { name: /बारकोड/ }).first().click();
  await check("scanner");
  await close();

  await open("/bills");
  await page.locator("main ul a").first().click();
  await page.waitForURL("**/bills/**");
  await check("bill");
  await page.getByRole("button", { name: /रद्द/ }).first().click();
  await check("cancel bill");
  await close();

  await open("/inventory");
  await page.getByRole("button", { name: "सामान जोड़ें" }).click();
  await check("add item");
  await close();
  await page.locator("main button:has(svg.lucide-pencil)").first().click();
  await check("edit item");
  await close();

  await open("/ledger");
  await page.getByRole("button", { name: "ग्राहक जोड़ें" }).first().click();
  await check("add customer");
  await close();
  await page.locator("main ul a").first().click();
  await page.waitForURL("**/ledger/**");
  await check("customer");
  await page.getByRole("button", { name: /पैसे मिले|भुगतान/ }).first().click();
  await check("payment");
  await close();

  await sql("insert into public.item_plans (owner_id, inventory_id, buy_price, typical_daily) select owner_id, id, 20, 9 from public.inventory where item_name in ('Soap', 'Salt 1 kg')");
  await open("/plan");
  await page.locator("main input").first().fill("2000");
  await page.locator("main form button").first().click();
  await expect(page.locator("main").getByText(/₹\d/).first()).toBeVisible();
  await check("plan");
  await open("/plan/item/10000000-0000-4000-8000-000000000006");
  await open("/money");
  await open("/inventory/setup");
  await sql("update public.khatabook set offers_since = now() where customer_name = 'Asha Sample'");
  await open("/ledger/offers");
  await open("/assistant");
  const said = (b_items: unknown[], more = {}) => ({ content: { a_task: "sell", b_items, c_customer: "Sample", d_customer_in_english_letters: null, e_pay: "udhaar", f_amount: null, g_keep_back: null, h_days: null, i_period: null, j_what: null, ...more } });
  const spoken = (a_name: string, b_name_in_english: string, d_quantity: string | null) => ({ a_name, b_name_in_english, c_name_in_english_letters: a_name, d_quantity, e_unit: "kg", f_remove: false });
  await bench("ai", { replies: [said([spoken("चावल", "rice", "दो"), spoken("चीनी", "sugar", null)])] });
  await page.locator("textarea").fill("दो किलो चावल और चीनी Sample के उधार में लिख दो");
  await page.locator("textarea").press("Enter");
  await expect(page.getByText("अभी सेव नहीं हुआ")).toBeVisible();
  await check("bill by words");

  await bench("ai", { replies: [{ content: { a_first: { a_id: 1, b_reason: "नमक जल्दी ख़त्म होगा।" } } }] });
  for (const path of ["/insights", "/assistant", "/settings", "/receive"]) await open(path);

  await bench("ai", { replies: [{ content: bill }, { content: { matches: [] } }] });
  await open("/receive/new");
  await page.locator("summary").click();
  await page.locator("details button").first().click();
  await expect(page.getByRole("button", { name: "स्टॉक में जोड़ें" })).toBeVisible();
  await check("check the delivery");
  await page.getByRole("button", { name: "स्टॉक में जोड़ें" }).click();
  await check("delivery not complete");

  expect([...problems]).toEqual([]);
});
