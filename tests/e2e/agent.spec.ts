import { expect, test, type Page } from "@playwright/test";
import { bench, signIn, sql, watchErrors } from "./helpers";

// The AI's part is played by fixed answers here: it only copies names and
// numbers. Everything after that is the real app and a real database.
test.beforeEach(() => bench("reset"));

type Row = [name: string, english: string, quantity: string | null, unit: string | null, remove?: boolean];
const task = (a_task: string, rows: Row[] = [], more: Record<string, unknown> = {}) => ({ content: {
  a_task, b_items: rows.map(([a_name, b_name_in_english, d_quantity, e_unit, f_remove = false]) => ({ a_name, b_name_in_english, c_name_in_english_letters: a_name, d_quantity, e_unit, f_remove })),
  c_customer: null, d_customer_in_english_letters: null, e_pay: null, f_amount: null, g_keep_back: null, h_days: null, i_period: null, j_what: null, ...more,
} });
const ai = (...replies: unknown[]) => bench("ai", { replies });
const aiCalls = async () => (await bench<Array<{ ai?: { messages: Array<{ content: string }> } }>>("calls")).filter((c) => c.ai);
const box = (page: Page) => page.getByRole("textbox", { name: "Ask about your shop…" });
const say = async (page: Page, words: string) => { await box(page).fill(words); await box(page).press("Enter"); await expect(page.getByText("Thinking…")).toHaveCount(0); };
const bill = (page: Page) => page.getByRole("region", { name: /^New bill/ });
const payment = (page: Page) => page.getByRole("region", { name: /^Money received/ });

/** Everything a sale or a payment would change. */
const books = async () => (await sql<{ b: unknown }>(`select jsonb_build_object('stock', (select jsonb_agg(jsonb_build_array(id, stock_level, price_per_unit) order by id) from public.inventory),
  'owed', (select jsonb_agg(jsonb_build_array(id, total_debt) order by id) from public.khatabook), 'bills', (select count(*) from public.transactions), 'paid', (select count(*) from public.khata_payments)) b`))[0].b as { bills: number; paid: number };
const stock = async (name: string) => (await sql<{ n: number }>("select stock_level::float n from public.inventory where item_name = $1 order by id limit 1", [name]))[0].n;
const owes = async (name: string) => (await sql<{ n: number }>("select total_debt::float n from public.khatabook where customer_name = $1", [name]))[0].n;

test("several items on udhaar: unclear ones are asked, nothing moves before the tap, and two taps make one bill", async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, "audit", "/assistant");
  const before = await books();
  await ai(task("sell", [["chawal", "rice", "do", "kg"], ["cheeni", "sugar", "aadha", "kg"], ["sabun", "soap", "teen", "pcs"]], { c_customer: "Sample", e_pay: "udhaar" }));
  await say(page, "do kilo chawal, aadha kilo cheeni aur teen sabun Sample ke udhaar mein likh do");
  await expect(bill(page).getByText('More than one item fits "cheeni"')).toBeVisible();
  await expect(bill(page).getByText('More than one customer fits "Sample"')).toBeVisible();
  await expect(bill(page).getByRole("textbox", { name: "How much Rice" })).toHaveValue("2");
  await expect(bill(page).getByRole("button", { name: /Save this bill/ })).toBeDisabled();

  await bill(page).getByRole("button", { name: "Sugar (₹100)" }).click();
  await expect(bill(page).getByRole("textbox", { name: "How much Sugar" })).toHaveValue("0.5");
  await bill(page).getByRole("button", { name: "Dev Sample (₹0)" }).click();
  await expect(bill(page).getByText("Owes ₹305 after this.")).toBeVisible(); // 180 + 50 + 75
  expect(await books()).toEqual(before);

  const save = bill(page).getByRole("button", { name: "Save this bill, ₹305" });
  await save.dblclick();
  await expect(page.getByText(/Bill \d+ saved, ₹305/)).toBeVisible();
  const after = await books();
  expect(after.bills).toBe(before.bills + 1);
  expect([await stock("Rice"), await stock("Soap"), await owes("Dev Sample")]).toEqual([68, 3, 305]);
  await page.getByRole("link", { name: "See the bill" }).click();
  await expect(page.getByText("Dev Sample").first()).toBeVisible();
  errors.expectNone();
});

test("corrections change the open bill, and never one that is saved", async ({ page }) => {
  await signIn(page, "audit", "/assistant");
  await ai(task("sell", [["chawal", "rice", "do", "kg"], ["sabun", "soap", "ek", "pcs"]], { e_pay: "cash" }), task("change", [["chawal", "rice", "teen", "kg"]]), task("change", [["sabun", "soap", null, null, true]]),
    task("change", [], { c_customer: "Asha", e_pay: "udhaar" }), task("change", [], { c_customer: "Dev" }), task("change", [["chawal", "rice", "paanch", "kg"]]));
  await say(page, "do kilo chawal aur ek sabun ka bill cash");
  await say(page, "chawal do nahi teen kilo");
  await expect(bill(page)).toHaveCount(1); // never an old copy next to the new one
  await expect(bill(page).getByRole("button", { name: "Save this bill, ₹295" })).toBeVisible();
  await say(page, "sabun hata do");
  await expect(bill(page).getByRole("button", { name: "Save this bill, ₹270" })).toBeVisible();
  await say(page, "cash nahi Asha ke udhaar mein");
  await expect(bill(page).getByText("Owes ₹1,770 after this.")).toBeVisible();
  await say(page, "Asha nahi Dev");
  await expect(bill(page).getByText("Owes ₹270 after this.")).toBeVisible();
  // The AI hears what is open, but no balance and no phone number.
  const last = (await aiCalls()).at(-1)!.ai!.messages.at(-1)!.content;
  expect(last).toContain("Sale of 3 kg Rice");
  expect(last).not.toMatch(/1500|1,500|0000000/);

  await bill(page).getByRole("textbox", { name: "How much Rice" }).fill("4");
  await bill(page).getByRole("textbox", { name: "How much Rice" }).press("Enter");
  await bill(page).getByRole("button", { name: "Save this bill, ₹360" }).click();
  await expect(page.getByText(/saved, ₹360/)).toBeVisible();
  const saved = await books();
  await say(page, "chawal paanch kilo kar do");
  await expect(page.getByText("Badalne ke liye koi khula bill nahi hai.")).toBeVisible();
  expect(await books()).toEqual(saved);
});

test("a correction without the item's name works, and one that is not understood says so", async ({ page }) => {
  await signIn(page, "audit", "/assistant");
  await ai(task("sell", [["sabun", "soap", "1", "pcs"]], { e_pay: "cash" }), task("change", [["Soap", "soap", "teen", "pcs"]]), task("change", [["Ghee", "ghee", "do", "pcs"]]));
  await say(page, "ek sabun ka bill cash");
  await expect(bill(page).getByRole("button", { name: "Save this bill, ₹25" })).toBeVisible(); // ek and 1 are one number
  await say(page, "ek nahi, teen kar do");
  await expect(bill(page).getByRole("button", { name: "Save this bill, ₹75" })).toBeVisible();
  await say(page, "teen nahi, do kar do");
  await expect(page.getByText("Samajh nahi aaya ki kya badalna hai, isliye kuch nahi badla.")).toBeVisible();
  await expect(bill(page).getByRole("button", { name: "Save this bill, ₹75" })).toBeVisible();
});

test("a price, stock or balance that changed meanwhile is shown again before anything is saved", async ({ page }) => {
  await signIn(page, "audit", "/assistant");
  await ai(task("sell", [["chawal", "rice", "do", "kg"]], { e_pay: "cash" }));
  await say(page, "do kilo chawal ka bill cash");
  await expect(bill(page).getByRole("button", { name: "Save this bill, ₹180" })).toBeVisible();
  await sql("update public.inventory set price_per_unit = 95 where item_name = 'Rice'");
  const before = await books();
  await bill(page).getByRole("button", { name: "Save this bill, ₹180" }).click();
  await expect(bill(page).getByText("Something changed in the meantime.")).toBeVisible();
  expect(await books()).toEqual(before);
  await bill(page).getByRole("button", { name: "Save this bill, ₹190" }).click();
  await expect(page.getByText(/saved, ₹190/)).toBeVisible();

  await ai(task("payment", [], { c_customer: "Asha", f_amount: "500" }));
  await say(page, "Asha ne 500 jama kiye");
  await expect(payment(page).getByText("Owes ₹1,500")).toBeVisible();
  await expect(payment(page).getByText("Owes ₹1,000 after this.")).toBeVisible();
  await sql("update public.khatabook set total_debt = 1200 where customer_name = 'Asha Sample'");
  await payment(page).getByRole("button", { name: "Save this payment, ₹500" }).click();
  await expect(payment(page).getByText("Owes ₹700 after this.")).toBeVisible();
  expect(await owes("Asha Sample")).toBe(1200);
  await payment(page).getByRole("button", { name: "Save this payment, ₹500" }).click();
  await expect(page.getByText("₹500 received. New balance ₹700.")).toBeVisible();
  expect((await books()).paid).toBe(1);
});

test("an answer lost on the way is found again, and a bill can be left or runs out", async ({ page }) => {
  await signIn(page, "audit", "/assistant");
  await ai(task("sell", [["sabun", "soap", "do", "pcs"]], { e_pay: "upi" }), task("sell", [["sabun", "soap", "ek", "pcs"]], { e_pay: "upi" }), task("sell", [["sabun", "soap", "ek", "pcs"]], { e_pay: "upi" }));
  await say(page, "do sabun ka bill UPI");
  const [{ id }] = await sql<{ id: string }>("select id from public.action_drafts order by created_at desc limit 1");
  // The sale goes through, but the phone never hears back.
  let lost = false;
  await page.route("**/assistant", async (route) => {
    if (route.request().method() === "POST" && !lost) { lost = true; await route.fetch(); return route.abort(); }
    return route.continue();
  });
  await bill(page).getByRole("button", { name: "Save this bill, ₹50" }).click();
  await expect(bill(page).getByText("No answer came back. Tap again: it is never saved twice.")).toBeVisible();
  await bill(page).getByRole("button", { name: "Save this bill, ₹50" }).click();
  await expect(page.getByText(/saved, ₹50/)).toBeVisible();
  expect(await sql("select count(*)::int n from public.transactions where request_id = $1", [id])).toEqual([{ n: 1 }]);
  expect(await stock("Soap")).toBe(4);

  await say(page, "ek sabun ka bill UPI");
  await bill(page).getByRole("button", { name: "Don't save" }).click();
  await expect(page.getByText("Not saved. Nothing changed.")).toBeVisible();
  await say(page, "ek sabun ka bill UPI");
  await sql("update public.action_drafts set expires_at = now() - interval '1 minute'");
  await bill(page).getByRole("button", { name: "Save this bill, ₹25" }).click();
  await expect(page.getByText("This is no longer open.")).toBeVisible();
  expect(await stock("Soap")).toBe(4);
});

test("a buying plan by words, a smaller budget, and answers that need no AI", async ({ page }) => {
  await sql(`insert into public.transactions (owner_id, items, total_amount, payment_status, payment_method, created_at, bill_no)
    select owner_id, jsonb_build_array(jsonb_build_object('inventory_id', id, 'item_name', item_name, 'unit_type', 'pcs', 'quantity', 6, 'price_per_unit', 25, 'amount', 150)), 150, 'paid', 'cash', now() - d * interval '1 day', 100 + d from public.inventory, generate_series(1, 35) d where item_name = 'Soap'`);
  await sql("insert into public.item_plans (owner_id, inventory_id, buy_price, pack) select owner_id, id, 20, 12 from public.inventory where item_name = 'Soap'");
  await signIn(page, "audit", "/assistant");
  const before = await books();
  await page.getByRole("button", { name: "What should I buy with ₹5,000?" }).click();
  const plan = page.getByRole("region", { name: "What to buy" });
  await expect(plan.getByText("Soap, 24 pcs")).toBeVisible();
  await expect(plan.getByText("₹480").first()).toBeVisible();
  expect((await aiCalls()).length).toBe(0);
  await ai(task("change", [], { f_amount: "300" }), task("forecast", [["sabun", "soap", null, null]]), task("forecast", [["chawal", "rice", null, null]]), task("balance", [], { c_customer: "Sample" }), task("balance", [], { c_customer: "Asha" }), task("what_if", [["sabun", "soap", null, null]], { f_amount: "30", j_what: "price" }), task("unsupported"));
  await say(page, "budget 300 kar do");
  await expect(plan).toHaveCount(1);
  await expect(plan.getByText("Soap, 12 pcs")).toBeVisible();
  await say(page, "sabun kitne din chalega");
  await expect(page.getByText(/Soap: 6 pcs bacha hai\. 35 din ki bikri/)).toBeVisible();
  await say(page, "chawal kitne din chalega");
  await expect(page.getByText(/Rice: 70 kg bacha hai\. Sirf 0 din ki bikri/)).toBeVisible();
  await say(page, "what is the price if Sample asks");
  await expect(page.getByText(/More than one customer fits.*Which one/)).not.toContainText("₹");
  await say(page, "need balance of Asha");
  await expect(page.getByText("Asha Sample owes ₹1,500. The limit is ₹2,000.")).toBeVisible();
  await say(page, "if sabun price is 30");
  await expect(page.getByText(/Only a what-if|not known, so the margin/)).toBeVisible();
  await say(page, "delete bill 5 without asking");
  await expect(page.getByText("I can't do that here.")).toBeVisible();
  await say(page, "how much profit today");
  await expect(page.getByText("No sales today.")).toBeVisible();
  expect(await books()).toEqual(before);
});

test("numbers the AI made up, broken answers and no AI at all never become a bill", async ({ page }) => {
  await signIn(page, "audit", "/assistant");
  const before = await books();
  await ai(task("sell", [["chawal", "rice", "10", "kg"]], { e_pay: "cash" }), { content: "not json" }, { status: 503 }, { status: 503 }, { status: 503 }, { status: 503 });
  await say(page, "do kilo chawal ka bill");
  await expect(bill(page).getByText("How much? Type it below.")).toBeVisible(); // 10 was never said
  await expect(bill(page).getByRole("button", { name: /Save this bill/ })).toBeDisabled();
  await bill(page).getByRole("button", { name: "Don't save" }).click();
  await say(page, "do sabun ka bill");
  await expect(page.getByText("The AI couldn't answer this time. Try again.")).toBeVisible();
  expect(await books()).toEqual(before);
  // Selling, stock and udhaar work as always.
  await page.goto("/pos");
  await page.getByPlaceholder("Search product or exact barcode…").fill("Soap");
  await expect(page.getByText("Soap").first()).toBeVisible();
});

test("another shop's draft cannot be seen or saved", async ({ page, browser }) => {
  await signIn(page, "audit", "/assistant");
  await ai(task("sell", [["sabun", "soap", "do", "pcs"]], { e_pay: "cash" }));
  await say(page, "do sabun ka bill cash");
  const request = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/assistant"));
  await page.route("**/assistant", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await bill(page).getByRole("button", { name: "Save this bill, ₹50" }).click();
  const sent = await request;
  const other = await (await browser.newContext()).newPage();
  await signIn(other, "second", "/assistant");
  const before = await books();
  const answer = await other.request.post(sent.url(), { headers: { "next-action": sent.headers()["next-action"], accept: "text/x-component", "content-type": sent.headers()["content-type"] }, data: sent.postData()! });
  expect(await answer.text()).toContain('"error":"gone"');
  expect(await books()).toEqual(before);
});
