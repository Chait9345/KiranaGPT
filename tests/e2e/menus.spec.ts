import { expect, test } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

test.beforeEach(() => bench("reset"));

test("a tap goes through the welcome logo, even if a phone never takes it away", async ({ page }) => {
  await page.goto("/sign-in", { waitUntil: "commit" });
  await page.addStyleTag({ content: ".welcome { animation: none !important; opacity: 0; }" });
  await page.locator("#email").click({ timeout: 3000 });
  await page.keyboard.type("a@b.c");
  await expect(page.locator("#email")).toHaveValue("a@b.c");
});

test("the welcome logo greets, then fades out by itself, even when the page's scripts never load", async ({ page }) => {
  await page.route(/_next\/static\/.*\.js/, (route) => route.abort());
  await page.goto("/sign-in");
  await expect(page.locator(".welcome")).toBeVisible();
  await expect(page.locator(".welcome")).toBeHidden();
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("nothing slides in for people who asked their phone for less motion", async ({ page }) => {
  // Watches every frame for something that can be seen while it is still on its way.
  await page.addInitScript(() => {
    const seen = window as unknown as { sliding: number };
    seen.sliding = 0;
    const look = () => {
      for (const el of document.querySelectorAll("main *")) {
        const { transform, opacity } = getComputedStyle(el);
        const { m41, m42 } = new DOMMatrixReadOnly(transform);
        if (Number(opacity) > 0 && Math.abs(m41) + Math.abs(m42) > 0.1) seen.sliding += 1;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await signIn(page, "audit");
  for (const reducedMotion of ["no-preference", "reduce"] as const) {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/dashboard");
    await expect(page.locator("main").getByText("Recent bills")).toBeVisible();
    await page.waitForTimeout(1200);
    const slid = () => page.evaluate(() => (window as unknown as { sliding: number }).sliding > 0);
    expect(await slid(), "Home stands still for everybody").toBe(false);

    await page.goto("/inventory"); // here the rows that come back slide in
    const search = page.getByPlaceholder("Search stock");
    await search.fill("soap");
    await expect(page.locator("main").getByText("Salt").filter({ visible: true })).toHaveCount(0);
    await page.waitForTimeout(600); // the rows that left have faded out
    await page.evaluate(() => { (window as unknown as { sliding: number }).sliding = 0; });
    await search.fill("");
    await expect(page.locator("main").getByText("Salt").filter({ visible: true }).first()).toBeVisible();
    await page.waitForTimeout(600);
    expect(await slid(), reducedMotion).toBe(reducedMotion === "no-preference");
  }
});

test("@phone the menu holds the keyboard, closes with Escape and reaches every screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 });
  await signIn(page, "audit");
  const open = page.getByRole("button", { name: "Open menu" });
  await open.click();
  const menu = page.getByRole("dialog", { name: "Main menu" });
  await expect(menu).toBeVisible();
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("Tab");
    expect(await menu.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(open).toBeFocused();

  for (const [name, path] of [["Home", "/dashboard"], ["Sell", "/pos"], ["Bills", "/bills"], ["Stock", "/inventory"], ["Receive goods", "/receive"], ["What to buy", "/plan"], ["Udhaar", "/ledger"], ["Profit and money", "/money"], ["Dimaag AI", "/insights"], ["Ask AI", "/assistant"], ["Shop details", "/settings"]]) {
    await open.click();
    await menu.getByRole("link", { name, exact: true }).click();
    await page.waitForURL(`**${path}`);
    await expect(menu).toHaveCount(0);
  }
  await open.click();
  await menu.getByRole("button", { name: "Sign out" }).click(); // on a small phone too, not hidden behind the bottom menu
  await page.waitForURL("**/sign-in");
});

test("@phone the + button leads to selling, a new item, a delivery and a new customer, also from the busiest screens", async ({ page }) => {
  await signIn(page, "audit");
  for (const [from, name, path] of [["/dashboard", "Sell", "/pos"], ["/pos", "Add item", "/inventory?addItem=1"], ["/assistant", "Check a delivery", "/receive/new"], ["/receive/new", "Add customer", "/ledger?addCustomer=1"]]) {
    await page.goto(from);
    await page.getByRole("button", { name: "Open actions" }).click();
    const chosen = page.getByRole("dialog", { name: "What do you want to do?" });
    await chosen.getByRole("link", { name, exact: true }).click();
    await page.waitForURL(`**${path}`);
    await expect(chosen).toHaveCount(0);
  }
});

for (const locale of ["en", "hi"])
  test(`@phone the + button fits a 320 pixel phone in ${locale}, and closes with Escape or a tap outside`, async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await context.addCookies([{ name: "locale", value: locale, url: "http://127.0.0.1:3100" }]);
    await signIn(page, "audit");
    let end = 0;
    const buttons = await page.locator("header button").all();
    expect(buttons).toHaveLength(4); // menu, language, + and the microphone
    for (const button of buttons) {
      const box = (await button.boundingBox())!;
      expect(box.x, "beside the one before it").toBeGreaterThanOrEqual(end);
      end = box.x + box.width;
    }
    expect(end).toBeLessThanOrEqual(320);

    const plus = page.locator("header button").nth(2);
    for (const close of [() => page.keyboard.press("Escape"), () => page.mouse.click(160, 20)]) {
      await plus.click();
      const actions = page.getByRole("dialog");
      await expect(actions.getByRole("link")).toHaveCount(4);
      for (const link of await actions.getByRole("link").all()) await expect(link).toBeInViewport({ ratio: 1 });
      await close();
      await expect(actions).toHaveCount(0);
      await expect(plus).toBeFocused();
    }
  });

test("the menu says which group a screen belongs to, also when only the icons show", async ({ page }) => {
  await signIn(page, "audit");
  const menu = page.locator("aside");
  for (const width of [900, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    for (const [group, names] of [["Sell", ["Sell", "Bills"]], ["Stock", ["Stock", "Receive goods", "What to buy"]], ["Money", ["Udhaar", "Profit and money"]], ["AI", ["Dimaag AI", "Ask AI"]], ["Shop", ["Shop details"]]] as const) {
      const part = menu.getByRole("group", { name: group, exact: true });
      await expect(part.getByRole("heading", { name: group, exact: true })).toHaveCount(1);
      await expect(part.getByRole("link")).toHaveText([...names]);
    }
    const word = (await menu.getByText("Profit and money").boundingBox())!;
    expect(word.width > 20, `words at ${width}`).toBe(width === 1366);
  }
  await page.setViewportSize({ width: 900, height: 800 });
  await menu.getByRole("link", { name: "Profit and money" }).click();
  await page.waitForURL("**/money");
  await expect(menu.getByRole("link", { name: "Profit and money" })).toHaveAttribute("aria-current", "page");
});

test("@phone every screen starts with the same header, right under the top bar", async ({ page }) => {
  await signIn(page, "audit");
  const [{ id }] = await sql<{ id: string }>("select id from public.khatabook where customer_name = 'Asha Sample'");
  for (const [path, name] of [["/dashboard", "Home"], ["/pos", "Sell"], ["/bills", "Bills"], ["/inventory", "Stock"], ["/inventory/setup", "Fill in what the app needs"], ["/receive", "Receive goods"], ["/receive/new", "Check a delivery"], [`/receive/${id}`, "Receive goods"],
    ["/plan", "What to buy"], ["/ledger", "Udhaar"], [`/ledger/${id}`, "Asha Sample"], ["/ledger/offers", "Send an offer"], ["/money", "Profit and money"], ["/insights", "Dimaag AI"], ["/assistant", "Ask AI"], ["/settings", "Shop details"]]) {
    await page.goto(path);
    const title = page.getByRole("heading", { level: 1 });
    await expect(title, path).toHaveText(name);
    const gap = await title.evaluate((h1) => h1.closest(".bg-primary")!.getBoundingClientRect().top - document.querySelector("header")!.getBoundingClientRect().bottom);
    expect(Math.abs(gap), `${path}: the header touches the top bar`).toBeLessThan(1);
  }
});

test("every item is listed in a shop with more than 1000, and a link can open one for editing", async ({ page }) => {
  await sql("insert into public.inventory (id, owner_id, item_name, stock_level, price_per_unit, unit_type) select ('77777777-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'aaaaaaaa-0000-4000-8000-000000000001', 'Bulk ' || lpad(n::text, 4, '0'), 50, 5, 'pcs' from generate_series(1, 1200) n");
  await signIn(page, "audit", "/inventory");
  await page.getByPlaceholder("Search stock").fill("Bulk 1200");
  await expect(page.getByRole("cell", { name: "Bulk 1200", exact: true })).toBeVisible();
  await page.goto("/inventory?edit=77777777-0000-4000-8000-000000001200");
  await expect(page.getByRole("dialog").getByLabel("Item Name")).toHaveValue("Bulk 1200");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/\/inventory$/);
});
