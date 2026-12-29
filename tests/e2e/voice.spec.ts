import { expect, test, type Page } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

// Chrome cannot listen in a test, so this stands in for the phone's speech
// recognition. What happens with the words is the real app.
type Fake = { words?: string; micError?: string };
test.beforeEach(async ({ page }) => {
  await bench("reset");
  await page.addInitScript(() => {
    const w = window as unknown as Fake & { SpeechRecognition: unknown };
    w.SpeechRecognition = class {
      onstart?: () => void; onend?: () => void; onerror?: (e: unknown) => void; onresult?: (e: unknown) => void;
      stopped = false;
      start() { this.onstart?.(); this.finish(60); }
      stop() { this.finish(0); }
      finish(wait: number) {
        const { words, micError } = w;
        setTimeout(() => {
          if (this.stopped) return;
          this.stopped = true;
          if (micError) this.onerror?.({ error: micError });
          else if (words) this.onresult?.({ results: [[{ transcript: words }]] });
          this.onend?.();
        }, wait);
      }
      abort() { this.stopped = true; this.onend?.(); }
    };
  });
});

async function say(page: Page, words: string) {
  await page.evaluate((text) => { (window as unknown as Fake).words = text; }, words);
  await page.getByRole("button", { name: "Speak", exact: true }).click(); // one tap, and the phone hears when it is over
}
const meant = (a_action: string, b_item: string | null = null, english: string | null = null, quantity: number | null = null, unit: string | null = null) =>
  bench("ai", { replies: [{ content: { a_action, b_item, c_item_in_english: english, d_item_in_english_letters: null, e_quantity: quantity, f_unit: unit } }] });
const aiCalls = async () => (await bench<Array<{ ai?: unknown }>>("calls")).filter((c) => c.ai).length;
const toast = (page: Page) => page.locator("header").getByRole("status");

test("a screen opens by voice at once, without the AI", async ({ page }) => {
  await signIn(page, "audit");
  for (const [words, path] of [["स्टॉक दिखाओ", "/inventory"], ["udhaar kholo", "/ledger"], ["माल आया है", "/receive/new"], ["dashboard", "/dashboard"]]) {
    await say(page, words);
    await expect(toast(page)).toHaveText(`“${words}”`); // what was heard is always shown
    await page.waitForURL(`**${path}`);
  }
  expect(await aiCalls()).toBe(0);
});

test("selling by voice types the amount in and waits, the same words work twice, and nothing is billed", async ({ page }) => {
  await signIn(page, "audit");
  for (let i = 0; i < 2; i++) {
    await meant("sell", "चावल", "rice", 500, "g");
    await say(page, "500 ग्राम चावल बेचो");
    const window = page.getByRole("dialog", { name: "Rice" });
    await expect(window.getByRole("textbox")).toHaveValue("500");
    await expect(window.getByRole("button", { name: /500 g · ₹45/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Cart" }).getByText("Rice")).toHaveCount(0);
    await page.keyboard.press("Escape");
  }
  expect(await sql("select 1 from public.transactions where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'")).toHaveLength(0);
});

test("adding stock by voice opens the item with the new total, and saves only when asked", async ({ page }) => {
  const rice = async () => (await sql<{ n: number }>("select stock_level::float as n from public.inventory where item_name = 'Rice'"))[0].n;
  await signIn(page, "audit", "/inventory");
  await meant("add_stock", "चावल", "rice", 500, "g");
  await say(page, "500 ग्राम चावल जोड़ो");
  await expect(page.getByRole("dialog").getByLabel("Stock Level")).toHaveValue("70.5");
  await expect(page.getByText("500 g added to the 70 kg you had. Check it, then save.")).toBeVisible();
  expect(await rice()).toBe(70);
  await page.getByRole("button", { name: "Save Changes" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(rice).toBe(70.5);

  await meant("add_stock", "मोमबत्ती", "candle", 12, "pcs");
  await say(page, "एक दर्जन मोमबत्ती जोड़ो");
  await expect(page.getByRole("dialog").getByLabel("Item Name")).toHaveValue("मोमबत्ती"); // not sold yet: a new item, in the owner's words
  await expect(page.getByRole("dialog").getByLabel("Stock Level")).toHaveValue("12");
});

test("when several items fit, all are shown and none is picked", async ({ page }) => {
  await signIn(page, "audit");
  await meant("check_stock", "चीनी", "sugar");
  await say(page, "चीनी कितनी बची है");
  await expect(toast(page)).toContainText("Sugar (₹100): 50 kg in stock");
  await expect(toast(page)).toContainText("Sugar (₹50): 10 kg in stock");
  await meant("add_stock", "चीनी", "sugar", 5, "kg");
  await say(page, "5 किलो चीनी जोड़ो");
  await expect(toast(page)).toContainText("3 items fit");
  await expect(page.getByPlaceholder("Search stock")).toHaveValue("sugar");
  await expect(page.getByRole("row", { name: /Sugar/ })).toHaveCount(3);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await meant("check_stock", "मोमबत्ती", "candle");
  await say(page, "मोमबत्ती है क्या");
  await expect(toast(page)).toContainText('No item called "मोमबत्ती" in your stock.');
});

test("a spoken question goes to the assistant and is answered, also when it is already open", async ({ page }) => {
  await signIn(page, "audit");
  await bench("ai", { replies: [{ content: { a_action: "ask", b_item: null, c_item_in_english: null, d_item_in_english_letters: null, e_quantity: null, f_unit: null } }, { content: "Asha Sample owes the most." }] });
  await say(page, "sabse zyada udhaar kiska hai");
  await page.waitForURL("**/assistant");
  await expect(page.getByText("sabse zyada udhaar kiska hai")).toBeVisible();
  await expect(page.getByText("Asha Sample owes the most.")).toBeVisible();
  await bench("ai", { replies: [{ content: { a_action: "ask", b_item: null, c_item_in_english: null, d_item_in_english_letters: null, e_quantity: null, f_unit: null } }, { content: "Nothing sold yet." }] });
  await say(page, "aaj kitni bikri hui");
  await expect(page.getByText("Nothing sold yet.")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "What's low in stock?" })).toBeVisible(); // an empty chat: not asked again
});

test("a blocked microphone, a busy AI and unclear words are explained", async ({ page }) => {
  await signIn(page, "audit");
  await page.evaluate(() => { (window as unknown as Fake).micError = "not-allowed"; });
  await say(page, "");
  await expect(toast(page)).toContainText("Microphone access is blocked.");
  await page.evaluate(() => { (window as unknown as Fake).micError = undefined; });
  await bench("ai", { replies: [{ status: 429 }] });
  await say(page, "do kilo chawal becho");
  await expect(toast(page)).toContainText("The AI is busy");
  await meant("unknown");
  await say(page, "hello hello");
  await expect(toast(page)).toContainText("Didn't catch that.");
  await expect(page).toHaveURL(/\/dashboard$/);

  await page.addInitScript(() => { Object.assign(window, { SpeechRecognition: undefined, webkitSpeechRecognition: undefined }); });
  await page.reload();
  await say(page, "stock");
  await expect(toast(page)).toContainText("Voice isn't supported in this browser.");
});

test("an answer that comes after signing out does nothing", async ({ page }) => {
  await signIn(page, "audit");
  await bench("ai", { replies: [{ delay: 2500, content: { a_action: "check_stock", b_item: "rice", c_item_in_english: "rice", d_item_in_english_letters: "rice", e_quantity: null, f_unit: null } }] });
  await say(page, "chawal kitna hai");
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/sign-in");
  await page.waitForTimeout(3000);
  await expect(page.getByText(/Rice|in stock/)).toHaveCount(0);
  await expect(page).toHaveURL(/\/sign-in$/);
});

test("a tap, a second tap and silence are all answered, and a question asked too early is not lost", async ({ page }) => {
  await signIn(page, "audit");
  const mic = page.getByRole("button", { name: "Speak", exact: true });
  await page.evaluate(() => { (window as unknown as Fake).words = ""; });
  await mic.click();
  await expect(toast(page)).toContainText("Didn't hear anything"); // never silence without a word
  await expect(mic).toHaveAttribute("aria-pressed", "false");

  await page.goto("/assistant");
  await page.route("**/assistant", async (route) => {
    if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await say(page, "kitna paisa phansa hai");
  await expect(page.getByText("kitna paisa phansa hai")).toBeVisible();
  await say(page, "aaj ka munafa"); // while the first one is still being answered
  await expect(page.locator("[data-message]")).toHaveCount(4);
});
