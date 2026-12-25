import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { bench, pay, signIn, sql, watchErrors } from "./helpers";

// Chrome plays this video as its camera: a pack of Soap held still.
const video = path.resolve("tests/fixtures/barcode-soap.mjpeg");
test.use({
  launchOptions: {
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {}),
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${video}`],
  },
});

test.beforeEach(async ({ page }) => {
  await bench("reset");
  // Remembers every camera stream, so a test can prove none is left running.
  await page.addInitScript(() => {
    const w = window as unknown as { streams: MediaStream[]; cameraFault?: string; cameraDelay?: number };
    w.streams = [];
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (w.cameraFault) throw new DOMException("test", w.cameraFault);
      if (w.cameraDelay) await new Promise((r) => setTimeout(r, w.cameraDelay));
      const stream = await real(constraints);
      w.streams.push(stream);
      return stream;
    };
  });
});

const liveCameras = (page: Page) => page.evaluate(() =>
  (window as unknown as { streams: MediaStream[] }).streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === "live").length);
const openScanner = (page: Page) => page.getByRole("button", { name: "Scan Barcode" }).click();
const scanner = (page: Page) => page.getByRole("dialog", { name: "Scan barcode" });
const cart = (page: Page) => page.getByRole("region", { name: "Cart" });
const noCamera = (page: Page) => page.evaluate(() => { (window as unknown as { cameraFault: string }).cameraFault = "NotFoundError"; });
const NEW_CODE = "4006381333931"; // a valid barcode that no test product has

async function typeCode(page: Page, code: string) {
  await scanner(page).getByLabel("Type the barcode number").fill(code);
  await scanner(page).getByRole("button", { name: "Use code" }).click();
}

test("a pack held still is added once, and again only when asked", async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, "audit", "/pos");
  await openScanner(page);
  await expect(scanner(page).getByText("Added Soap")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  await expect(scanner(page).getByText("1 in the cart")).toBeVisible(); // one piece, not many

  await scanner(page).getByRole("button", { name: "Add one more" }).click();
  await expect(scanner(page).getByText("2 in the cart")).toBeVisible();

  // The same pack is still in view. It gets a moment to be moved away, then counts.
  await scanner(page).getByRole("button", { name: "Scan next" }).click();
  await page.waitForTimeout(900);
  await expect(scanner(page).getByText("Added Soap")).toHaveCount(0);
  await expect(scanner(page).getByText("3 in the cart")).toBeVisible({ timeout: 10_000 });

  await scanner(page).getByRole("button", { name: "Done" }).click();
  await expect(cart(page).getByText("₹75").first()).toBeVisible();
  await expect.poll(() => liveCameras(page)).toBe(0);
  errors.expectNone();
});

for (const [fault, message] of [["NotAllowedError", /Camera access is blocked/], ["NotFoundError", /No camera found/], ["NotReadableError", /Another app is using the camera/], ["AbortError", /The camera didn't start/]] as const) {
  test(`camera problem ${fault}: explained, typed code still works, closing never crashes`, async ({ page }) => {
    const errors = watchErrors(page);
    await signIn(page, "audit", "/pos");
    await page.evaluate((name) => { (window as unknown as { cameraFault: string }).cameraFault = name; }, fault);
    await openScanner(page);
    await expect(scanner(page).getByRole("alert")).toContainText(message);
    await page.keyboard.press("Escape");
    await expect(scanner(page)).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Quick Sell" })).toBeVisible(); // not the error page

    await openScanner(page);
    await typeCode(page, "8901030865275");
    await expect(page.getByText("Added Soap")).toBeVisible();
    errors.expectNone();
  });
}

test("trying again after a denied camera works", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await page.evaluate(() => { (window as unknown as { cameraFault?: string }).cameraFault = "NotAllowedError"; });
  await openScanner(page);
  await expect(scanner(page).getByRole("alert")).toBeVisible();
  await page.evaluate(() => { (window as unknown as { cameraFault?: string }).cameraFault = undefined; });
  await scanner(page).getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Added Soap")).toBeVisible({ timeout: 15_000 });
});

test("closing while the camera is still opening leaves nothing running", async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, "audit", "/pos");
  await page.evaluate(() => { (window as unknown as { cameraDelay: number }).cameraDelay = 700; });
  for (let i = 0; i < 4; i++) {
    await openScanner(page);
    await expect(scanner(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(scanner(page)).toHaveCount(0);
  }
  await page.waitForTimeout(3500);
  expect(await liveCameras(page)).toBe(0);
  await expect(cart(page).getByText("Tap items to add to cart.")).toBeVisible(); // no late scan sneaks in
  errors.expectNone();
});

test("the phone's back button closes the scanner and keeps the cart", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await page.getByRole("button", { name: /Soap/ }).click();
  await page.evaluate(() => { (window as unknown as { cameraFault: string }).cameraFault = "NotFoundError"; });
  await openScanner(page);
  await expect(scanner(page)).toBeVisible();
  await page.goBack();
  await expect(scanner(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/pos$/);
  await expect(cart(page).getByText("Soap")).toBeVisible();
});

test("leading zeros are kept, and the 12-digit spelling finds the same pack", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await noCamera(page);
  await openScanner(page);
  await typeCode(page, "0012345678905");
  await expect(scanner(page).getByText("1 in the cart")).toBeVisible();
  await scanner(page).getByRole("button", { name: "Scan next" }).click();
  await typeCode(page, "012345678905");
  await expect(scanner(page).getByText("2 in the cart")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cart(page).getByText("₹48").first()).toBeVisible();
});

test("a slip in a typed code is pointed out first", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await page.evaluate(() => { (window as unknown as { cameraFault: string }).cameraFault = "NotFoundError"; });
  await openScanner(page);
  await scanner(page).getByLabel("Type the barcode number").fill("8901030865276");
  await scanner(page).getByRole("button", { name: "Use code" }).click();
  await expect(scanner(page).getByText(/One digit looks wrong/)).toBeVisible();
  await scanner(page).getByRole("button", { name: "Use code" }).click();
  await expect(page.getByText("New barcode: 8901030865276")).toBeVisible();
});

test("a new barcode can be linked to a product I have, and stays linked", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await noCamera(page);
  await page.getByRole("button", { name: /^Soap/ }).click();
  await openScanner(page);
  await typeCode(page, NEW_CODE);
  await scanner(page).getByRole("button", { name: "Link to a product I have" }).click();

  // A product that already has a barcode is never overwritten without asking.
  await scanner(page).getByRole("searchbox").fill("salt");
  await scanner(page).getByRole("button", { name: /Salt 1 kg/ }).click();
  await expect(scanner(page).getByText(/already has barcode 0012345678905/)).toBeVisible();
  await scanner(page).getByRole("button", { name: "Back" }).click();

  await scanner(page).getByRole("searchbox").fill("rice");
  await scanner(page).getByRole("button", { name: /Rice/ }).click();
  // Rice is sold by weight, so the shop is asked how much instead of adding a kilo.
  await page.getByRole("dialog", { name: "Rice" }).getByRole("button", { name: /500 g/ }).click();
  await expect(cart(page).getByText("Soap")).toBeVisible(); // the cart was kept
  await expect(cart(page).getByText("Rice")).toBeVisible();
  expect(await sql("select item_name, barcode from public.inventory where barcode in ($1, '0012345678905') order by 1", [NEW_CODE]))
    .toEqual([{ item_name: "Rice", barcode: NEW_CODE }, { item_name: "Salt 1 kg", barcode: "0012345678905" }]);

  await page.reload();
  await noCamera(page);
  await openScanner(page);
  await typeCode(page, NEW_CODE);
  await expect(page.getByRole("dialog", { name: "Rice" })).toBeVisible();
});

test("a new pack can be added while selling, with every number typed by the owner", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await noCamera(page);
  await openScanner(page);
  await typeCode(page, NEW_CODE);
  await scanner(page).getByRole("button", { name: "Add as a new product" }).click();
  await scanner(page).getByLabel("Item Name").fill("Pencil box");
  await scanner(page).getByLabel("Stock Level").fill("4");
  await scanner(page).getByRole("button", { name: "Save and add to cart" }).click();
  await expect(scanner(page).getByRole("alert")).toHaveText("Enter the selling price.");
  await expect(scanner(page).getByLabel("Item Name")).toHaveValue("Pencil box");
  await scanner(page).getByLabel("Price").fill("45.50");
  await scanner(page).getByRole("button", { name: "Save and add to cart" }).click();
  await expect(scanner(page).getByText("Added Pencil box")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(cart(page).getByText("₹45.50").first()).toBeVisible();
  await pay(page, "Cash");
  await expect(cart(page).getByText(/Sale saved/)).toBeVisible();
  expect(await sql("select barcode, stock_level::float as stock_level from public.inventory where item_name = 'Pencil box'")).toEqual([{ barcode: NEW_CODE, stock_level: 3 }]);
});

test("two products with one barcode: the owner picks, nothing is guessed", async ({ page }) => {
  await sql("insert into public.inventory (owner_id, item_name, stock_level, price_per_unit, unit_type, barcode) values ($1, 'Biscuit old price', 5, 10, 'pcs', $2), ($1, 'Biscuit new price', 5, 12, 'pcs', $2)", ["aaaaaaaa-0000-4000-8000-000000000001", NEW_CODE]);
  await signIn(page, "audit", "/pos");
  await noCamera(page);
  await openScanner(page);
  await typeCode(page, NEW_CODE);
  await expect(scanner(page).getByText("Which one is in your hand?", { exact: false })).toBeVisible();
  await expect(page.getByText("Tap items to add to cart.")).toBeAttached(); // nothing added yet
  await scanner(page).getByRole("button", { name: /Biscuit new price/ }).click();
  await expect(scanner(page).getByText("Added Biscuit new price")).toBeVisible();
});

test("a barcode another shop uses is new for this shop", async ({ page }) => {
  await signIn(page, "second", "/pos");
  await noCamera(page);
  await openScanner(page);
  await typeCode(page, "8901030865275"); // the first shop's soap
  await expect(scanner(page).getByText("New barcode: 8901030865275")).toBeVisible();
  await expect(page.getByText("Soap")).toHaveCount(0);
});

test("a failed check says so and can be repeated, and a late answer after closing adds nothing", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await noCamera(page);
  await openScanner(page);
  await bench("fail", { match: "GET /rest/v1/inventory", times: 1 });
  await typeCode(page, "8901030865275");
  await expect(scanner(page).getByText(/Could not look up that barcode/)).toBeVisible();
  await scanner(page).getByRole("button", { name: "Try again" }).click();
  await expect(scanner(page).getByText("Added Soap")).toBeVisible();

  await scanner(page).getByRole("button", { name: "Scan next" }).click();
  await bench("fail", { match: "GET /rest/v1/inventory", times: 1, delay: 1500, status: 0 });
  await typeCode(page, "0012345678905");
  await expect(scanner(page).getByText(/Checking 0012345678905/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(2500);
  await expect(cart(page).getByText("Soap")).toBeVisible();
  await expect(cart(page).getByText("Salt 1 kg")).toHaveCount(0);
});

test("Quick Add warns when the shop already sells that barcode", async ({ page }) => {
  await signIn(page, "audit", "/inventory");
  await page.getByRole("button", { name: "Quick Add" }).click();
  await page.getByLabel("Barcode (optional)").fill("8901030865275");
  await page.getByLabel("Item Name").click();
  await expect(page.getByText("You already sell this barcode: Soap, 6 in stock.", { exact: false })).toBeVisible();
});

test("scanning inside Quick Add fills the barcode and keeps the typed form", async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, "audit", "/inventory");
  await page.getByRole("button", { name: "Quick Add" }).click();
  await page.getByLabel("Item Name").fill("Neem soap");
  await page.getByLabel("Stock Level").fill("7");
  await page.getByLabel("Price per Unit").fill("31.50");
  await page.getByRole("button", { name: "Scan", exact: true }).click();
  await expect(page.getByLabel("Barcode (optional)")).toHaveValue("8901030865275", { timeout: 15_000 });
  await expect(scanner(page)).toHaveCount(0);
  await expect(page.getByLabel("Item Name")).toHaveValue("Neem soap");
  await expect(page.getByLabel("Stock Level")).toHaveValue("7");
  await page.getByRole("button", { name: "Save Item" }).click();
  await expect(page.getByRole("cell", { name: "Neem soap", exact: true })).toBeVisible();
  expect((await sql("select barcode, stock_level::float as stock_level from public.inventory where item_name = 'Neem soap'"))[0]).toEqual({ barcode: "8901030865275", stock_level: 7 });
  errors.expectNone();
});

test("the Stock page does not touch the camera until asked", async ({ page }) => {
  await signIn(page, "audit", "/inventory");
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as { streams: MediaStream[] }).streams.length)).toBe(0);
});

test("a photo taken with the Smart Scan camera is read on the Receive screen, and the camera is off again", async ({ page }) => {
  const row = { a_item: "GLUCO BISCUIT 100G", b_quantity: "10", c_free: null, d_in_one_case: null, e_rate: null, f_amount: "90.00", g_mrp: null };
  await bench("ai", { replies: [{ content: { a_supplier: "SAMPLE DISTRIBUTORS", b_bill_no: "SD-1", c_date: null, d_items: [row], e_total: "90.00" } }, { content: { matches: [] } }] });
  await signIn(page, "audit", "/inventory");
  await page.getByRole("button", { name: "Open camera" }).click();
  await page.getByRole("button", { name: "Take photo" }).click();
  await page.waitForURL("**/receive/new");
  await expect(page.getByRole("list", { name: "Items" }).getByRole("listitem").filter({ hasText: "GLUCO" })).toBeVisible();
  await expect.poll(() => liveCameras(page)).toBe(0);
});
