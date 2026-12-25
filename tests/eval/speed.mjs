// How fast is it with a big shop? Fills the private test database with made-up
// data and opens the real app in a browser. Needs the test setup running:
//   npm run eval:speed -- 500 2000 10000
import { chromium } from "@playwright/test";
import { GATEWAY_PORT, PASSWORD } from "../bench/env.mjs";
import { users } from "../bench/seed.mjs";

const bench = async (action, body = {}) => { const r = await fetch(`http://127.0.0.1:${GATEWAY_PORT}/bench/${action}`, { method: "POST", body: JSON.stringify(body) }); if (!r.ok) throw new Error(await r.text()); return r.json(); };
const sql = (text, values = []) => bench("sql", { text, values });
const app = "http://127.0.0.1:3100", owner = users.empty.id, BILLS_A_DAY = 60, CUSTOMERS = 3000;
const middle = (list, q = 0.5) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.ceil(list.length * q) - 1)]);
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN });

console.log("| Items | Bills in 90 days | Type a name to search | Find by barcode | Save a bill | What to buy (whole shop) | Make a ₹20,000 plan | Profit and money | Dashboard | Requests to the database for a plan |\n|---|---|---|---|---|---|---|---|---|---|");
for (const products of process.argv.slice(2).map(Number)) {
  await bench("reset");
  await sql(`insert into public.inventory (owner_id, item_name, stock_level, price_per_unit, unit_type, barcode)
    select $1, (array['Atta','Rice','Biscuit','Soap','Tea','Oil','Masala','Namkeen','Shampoo','Dal'])[1 + n % 10] || ' Brand ' || lpad(n::text, 5, '0') || ' ' || (50 * (1 + n % 9)) || 'g', 5 + n % 40, 10 + n % 200, 'pcs', '89' || lpad(n::text, 11, '0') from generate_series(1, $2::int) n`, [owner, products]);
  await sql("insert into public.khatabook (owner_id, customer_name, phone_number, total_debt, credit_limit) select $1, 'Buyer ' || n, '', n % 900, 2000 from generate_series(1, $2::int) n", [owner, CUSTOMERS]);
  await sql(`insert into public.transactions (owner_id, items, total_amount, payment_status, payment_method, bill_no, created_at)
    select $1, l.items, l.total, 'paid', 'cash', b, now() - (b / ${BILLS_A_DAY}.0) * interval '1 day' from generate_series(1, $2::int) b
    cross join lateral (select jsonb_agg(jsonb_build_object('inventory_id', i.id, 'item_name', i.item_name, 'unit_type', 'pcs', 'quantity', 1 + (b + k) % 3, 'price_per_unit', i.price_per_unit, 'amount', (1 + (b + k) % 3) * i.price_per_unit)) items, sum((1 + (b + k) % 3) * i.price_per_unit) total
      from generate_series(1, 5) k join public.inventory i on i.owner_id = $1 and i.barcode = '89' || lpad((1 + ((b * 7919 + k * 104729)::bigint % least($3::int, 1500)))::text, 11, '0')) l`, [owner, 90 * BILLS_A_DAY, products]);
  await sql("insert into public.item_plans (owner_id, inventory_id, buy_price, pack) select owner_id, id, round(price_per_unit * 0.85, 2), case when random() < 0.3 then 12 end from public.inventory where owner_id = $1", [owner]);
  await sql("analyze");

  const page = await (await browser.newContext()).newPage();
  await page.goto(`${app}/sign-in`);
  await page.fill("#email", users.empty.email); await page.fill("#password", PASSWORD); await page.click("form button[type=submit]");
  await page.waitForURL("**/dashboard");
  const timed = async (work, times = 5) => { const all = []; for (let i = 0; i < times; i++) { const at = performance.now(); await work(i); all.push(performance.now() - at); } return `${middle(all)} ms (slowest ${Math.round(Math.max(...all))})`; };
  const load = (path, text) => timed(async () => { await page.goto(app + path, { waitUntil: "domcontentloaded" }); await page.getByText(text).first().waitFor(); });

  await page.goto(`${app}/pos`);
  const box = page.getByPlaceholder("Search product or exact barcode…");
  const name = (n) => `Brand ${String(n).padStart(5, "0")}`;
  const search = await timed(async (i) => { await box.fill(name(products - i)); await page.getByRole("button", { name: new RegExp(name(products - i)) }).first().waitFor(); });
  const scan = await timed(async (i) => { await box.fill(`89${String(products - 7 - i).padStart(11, "0")}`); await page.getByRole("button", { name: new RegExp(name(products - 7 - i)) }).first().waitFor(); });
  await page.getByRole("button", { name: new RegExp(name(products - 11)) }).first().click();
  const save = await timed(async () => { await page.getByRole("region", { name: "Cart" }).getByRole("button", { name: "Cash", exact: true }).click(); await page.getByText("Sale saved").first().waitFor(); }, 1);
  const buy = await load("/plan", "How long the stock will last");
  const before = (await bench("calls")).length;
  await page.getByLabel("Money you have (₹)").fill("20000");
  let version = 0;
  const plan = await timed(async () => { version++; await page.getByRole("button", { name: /Make the plan|Work it out again/ }).click(); await page.getByText(new RegExp(`^Version ${version},`)).waitFor(); }, 3);
  const requests = Math.round(((await bench("calls")).length - before) / 3);
  const money = await load("/money", "Gross profit");
  const home = await load("/dashboard", "Dashboard");
  console.log(`| ${products.toLocaleString("en-IN")} | ${(90 * BILLS_A_DAY).toLocaleString("en-IN")} | ${search} | ${scan} | ${save} | ${buy} | ${plan} | ${money} | ${home} | ${requests} |`);
  await page.context().close();
}
await browser.close();
