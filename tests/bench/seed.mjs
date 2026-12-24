// Made-up shops and people. "audit" copies the numbers in the December audit
// screenshots: six rows worth ₹13,400 and three balances worth ₹3,000.
export const users = {
  audit: { id: "aaaaaaaa-0000-4000-8000-000000000001", email: "audit@example.test" },
  second: { id: "bbbbbbbb-0000-4000-8000-000000000002", email: "second@example.test" },
  empty: { id: "cccccccc-0000-4000-8000-000000000003", email: "empty@example.test" },
  large: { id: "dddddddd-0000-4000-8000-000000000004", email: "large@example.test" },
  shortSession: { id: "eeeeeeee-0000-4000-8000-000000000005", email: "short-session@example.test" },
};
export const id = (prefix, n) => `${prefix}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export async function seed(db) {
  for (const u of Object.values(users)) await db.query("insert into auth.users (id, email) values ($1, $2)", [u.id, u.email]);

  const item = (n, owner, name, stock, price, unit, barcode = null) => db.query(
    "insert into public.inventory (id, owner_id, item_name, stock_level, price_per_unit, unit_type, barcode) values ($1,$2,$3,$4,$5,$6,$7)",
    [id("1", n), owner, name, stock, price, unit, barcode]);
  const customer = (n, owner, name, phone, debt, limit = 2000) => db.query(
    "insert into public.khatabook (id, owner_id, customer_name, phone_number, total_debt, credit_limit) values ($1,$2,$3,$4,$5,$6)",
    [id("2", n), owner, name, phone, debt, limit]);

  const a = users.audit.id;
  await item(1, a, "Sugar", 50, 100, "kg");
  await item(2, a, "Sugar", 10, 50, "kg");
  await item(3, a, "Sugar", 5, 50, "kg");
  await item(4, a, "Salt 1 kg", 50, 24, "pcs", "0012345678905");
  await item(5, a, "Rice", 70, 90, "kg");
  await item(6, a, "Soap", 6, 25, "pcs", "8901030865275");
  await customer(1, a, "Asha Sample", "0000000001", 1500);
  await customer(2, a, "Bilal Sample", "0000000002", 1000);
  await customer(3, a, "Chitra Sample", "0000000003", 500);
  await customer(4, a, "Dev Sample", "", 0);

  const b = users.second.id;
  await item(20, b, "Second shop tea", 8, 60, "pcs");
  await customer(20, b, "Second shop buyer", "0000000020", 250);

  const big = users.large.id;
  for (let n = 1; n <= 201; n++) await item(1000 + n, big, `Item ${String(n).padStart(3, "0")}`, 20, 10, "pcs", n === 201 ? "00000201" : null);
  for (let n = 1; n <= 51; n++) await customer(1000 + n, big, `Buyer ${String(n).padStart(3, "0")}`, "", 0);
}
