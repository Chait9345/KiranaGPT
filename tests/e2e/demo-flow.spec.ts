import { expect, test, type Page } from "@playwright/test";
import { bench, pay, sql, watchErrors } from "./helpers";

// The whole demonstration in one go, in a made-up shop: a photo of a bill, a
// sale, a Hindi sentence, the profit and a buying plan. The AI's answers are
// fixed here. Every number that is checked comes from the app's own records.
test("the full demo: 13 steps, and the records are right after each one", async ({ page }) => {
  test.setTimeout(120_000);
  await bench("reset");
  const errors = watchErrors(page);
  await page.addInitScript(() => {
    const w = window as unknown as { words?: string; SpeechRecognition: unknown };
    w.SpeechRecognition = class {
      onstart?: () => void; onend?: () => void; onresult?: (e: unknown) => void;
      start() { this.onstart?.(); }
      stop() { setTimeout(() => { this.onresult?.({ results: [[{ transcript: w.words }]] }); this.onend?.(); }, 20); }
      abort() { this.onend?.(); }
    };
  });
  await page.goto("/demo");
  await page.getByRole("button", { name: "Try the demo shop" }).click();
  await page.waitForURL("**/dashboard");
  const [{ id: owner }] = await sql<{ id: string }>("select id from auth.users where is_anonymous");
  const stock = async (name: string) => (await sql<{ n: number }>("select stock_level::float n from public.inventory where owner_id = $1 and item_name = $2", [owner, name]))[0].n;
  const count = async (table: string) => (await sql<{ n: number }>(`select count(*)::int n from public.${table} where owner_id = $1`, [owner]))[0].n;
  const owed = async () => (await sql<{ n: number }>("select total_debt::float n from public.khatabook where owner_id = $1 and customer_name like 'Ramesh%'", [owner]))[0].n;
  const everything = () => sql("select id, stock_level, costed_value from public.inventory where owner_id = $1 order by id", [owner]);

  // 1. A product that is known by its barcode.
  await sql("update public.inventory set barcode = '8901030865275' where owner_id = $1 and item_name = 'Gluco Biscuit 100 g'", [owner]);
  await page.goto("/pos");
  await page.getByPlaceholder("Search product or exact barcode…").fill("8901030865275");
  await expect(page.getByRole("button", { name: /Gluco Biscuit 100 g/ })).toBeVisible();
  expect(await stock("Gluco Biscuit 100 g")).toBe(0);

  // 2 and 3. A supplier's bill with 10 paid and 2 free packs. Only 10 are there.
  await bench("ai", { replies: [{ content: { a_supplier: "SAMPLE DISTRIBUTORS", b_bill_no: "SD-1042", c_date: null, e_total: "90.00", d_items: [
    { a_item: "GLUCO BISCUIT 100G", b_quantity: "10", c_free: "2", d_in_one_case: null, e_rate: null, f_amount: "90.00", g_mrp: null }] } }, { content: { matches: [] } }] });
  await page.goto("/receive/new");
  await page.getByText("Try a sample bill").click();
  await page.getByRole("button", { name: "Printed bill" }).click();
  const line = page.getByRole("list", { name: "Items" }).getByRole("listitem");
  await line.getByRole("button", { name: /Gluco Biscuit/ }).first().click();
  await line.getByRole("textbox", { name: /You counted/ }).fill("10");
  await expect(line.getByText("2 pcs missing. Count once more.")).toBeVisible();
  await page.getByRole("button", { name: "Add to stock", exact: true }).click();
  await expect(page.getByText("Saved. Your stock is updated.")).toBeVisible();
  expect(await stock("Gluco Biscuit 100 g")).toBe(10);

  // 4. A cash sale.
  await page.goto("/pos");
  await page.getByRole("button", { name: /Gluco Biscuit/ }).click();
  await pay(page, "Cash");
  await expect(page.getByText(/Sale saved/)).toBeVisible();
  expect(await stock("Gluco Biscuit 100 g")).toBe(9);

  // 5. A sale on udhaar, spoken in Hindi. Nothing happens yet.
  const [bills, debt] = [await count("transactions"), await owed()];
  const speak = async (words: string) => {
    await page.evaluate((text) => { (window as unknown as { words: string }).words = text; }, words);
    await page.getByRole("button", { name: "Hold to speak" }).hover();
    await page.mouse.down();
    await page.mouse.up();
  };
  const item = (a_name: string, b: string, d_quantity: string, e_unit: string) => ({ a_name, b_name_in_english: b, c_name_in_english_letters: a_name, d_quantity, e_unit, f_remove: false });
  await bench("ai", { replies: [
    { content: { a_action: "ask", b_item: null, c_item_in_english: null, d_item_in_english_letters: null, e_quantity: null, f_unit: null } },
    { content: { a_task: "sell", b_items: [item("बिस्कुट", "biscuit", "दो", "pcs"), item("चीनी", "sugar", "आधा", "kg")], c_customer: "रमेश", d_customer_in_english_letters: "Ramesh", e_pay: "udhaar", f_amount: null, g_keep_back: null, h_days: null, i_period: null, j_what: null } },
  ] });
  await speak("रमेश जी को दो पैकेट बिस्कुट और आधा किलो चीनी उधार में दे दो");
  const bill = page.getByRole("region", { name: /^New bill/ });
  await expect(bill.getByRole("button", { name: "Save this bill, ₹43" })).toBeVisible(); // 2 × 10 + 0.5 × 46
  expect([await count("transactions"), await owed(), await stock("Gluco Biscuit 100 g")]).toEqual([bills, debt, 9]);

  // 6 and 7. The tap saves it, once.
  const sugar = await stock("Sugar");
  await bill.getByRole("button", { name: "Save this bill, ₹43" }).click();
  await expect(page.getByText(/saved, ₹43/)).toBeVisible();
  expect([await count("transactions"), await owed(), await stock("Gluco Biscuit 100 g"), await stock("Sugar")]).toEqual([bills + 1, debt + 43, 7, sugar - 0.5]);

  // 8. The profit, from what the goods cost. The same number in the assistant and on the screen.
  await page.getByRole("textbox", { name: "Ask about your shop…" }).fill("aaj kitna munafa hua?");
  await page.getByRole("textbox", { name: "Ask about your shop…" }).press("Enter");
  const answer = page.getByText(/^Aaj ka kul munafa|^aaj ka kul munafa/);
  await expect(answer).toBeVisible();
  const profit = /munafa: (₹[\d,.]*\d)/.exec((await answer.textContent())!)![1];
  const [{ facts }] = await sql<{ facts: { gross: number } }>(`select jsonb_build_object('gross', round(sum((line->>'amount')::numeric - (line->>'cost')::numeric) filter (where line->>'cost' is not null), 2)::float) facts
    from public.transactions t cross join jsonb_array_elements(t.items) line where owner_id = $1 and (created_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date`, [owner]);
  expect(Number(profit.replace(/[₹,]/g, ""))).toBe(facts.gross);
  await page.goto("/money");
  await expect(page.getByRole("heading", { name: "Gross profit" }).locator("..").getByText(profit, { exact: true })).toBeVisible();

  // 9. Money that stands still.
  await expect(page.getByText("Assam Tea 250 g").first()).toBeVisible();

  // 10 and 11. What to buy with ₹5,000, and why.
  const before = await everything();
  const plan = page.getByRole("region", { name: "What to buy" });
  await page.goto("/plan");
  await make(page, "5000");
  await expect(plan.getByText(/^Version 1,/)).toBeVisible();
  const reasons = plan.getByText(/About .* sell in a day, from \d+ days of sales/);
  expect(await reasons.count()).toBeGreaterThan(2);
  expect(await reasons.count()).toBe(await plan.getByRole("textbox", { name: /^How much/ }).count());

  // 12. Less money: worked out again, and never over it.
  await make(page, "2000");
  await expect(plan.getByText(/^Version 2,/)).toBeVisible();
  const saved = await sql<{ budget: number; spent: number }>("select budget::float budget, spent::float spent from public.purchase_plans where owner_id = $1 order by version", [owner]);
  expect(saved.map((p) => p.budget)).toEqual([5000, 2000]);
  for (const p of saved) expect(p.spent).toBeLessThanOrEqual(p.budget);
  await plan.getByRole("button", { name: "This is my list" }).click();
  await expect(plan.getByText(/^Approved/)).toBeVisible();

  // 13. A plan is only a plan.
  expect(await everything()).toEqual(before);
  errors.expectNone();
});

const make = async (page: Page, budget: string) => {
  await page.getByLabel("Money you have (₹)").fill(budget);
  await page.getByRole("button", { name: /Make the plan|Work it out again/ }).click();
};
