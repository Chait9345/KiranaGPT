import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { bench, signIn, sql, watchErrors } from "./helpers";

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

test("a known pack held in front of the camera is added once", async ({ page }) => {
  const errors = watchErrors(page);
  await signIn(page, "audit", "/pos");
  await openScanner(page);
  await expect(page.getByText("Added Soap")).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await expect(cart(page).getByText("₹25 / pcs · ₹25")).toBeVisible(); // one piece, not many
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
    await scanner(page).getByLabel("Type the barcode number").fill("8901030865275");
    await scanner(page).getByRole("button", { name: "Use code" }).click();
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
  await page.getByRole("button", { name: /Rice/ }).click();
  await page.evaluate(() => { (window as unknown as { cameraFault: string }).cameraFault = "NotFoundError"; });
  await openScanner(page);
  await expect(scanner(page)).toBeVisible();
  await page.goBack();
  await expect(scanner(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/pos$/);
  await expect(cart(page).getByText("Rice")).toBeVisible();
});

test("leading zeros are kept, and the 12-digit spelling finds the same pack", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await page.evaluate(() => { (window as unknown as { cameraFault: string }).cameraFault = "NotFoundError"; });
  for (const code of ["0012345678905", "012345678905"]) {
    await openScanner(page);
    await scanner(page).getByLabel("Type the barcode number").fill(code);
    await scanner(page).getByRole("button", { name: "Use code" }).click();
    await expect(page.getByText("Added Salt 1 kg")).toBeVisible();
    await page.waitForTimeout(200);
  }
  await expect(cart(page).getByText("₹24 / pcs · ₹48")).toBeVisible();
});

test("a slip in a typed code is pointed out first", async ({ page }) => {
  await signIn(page, "audit", "/pos");
  await page.evaluate(() => { (window as unknown as { cameraFault: string }).cameraFault = "NotFoundError"; });
  await openScanner(page);
  await scanner(page).getByLabel("Type the barcode number").fill("8901030865276");
  await scanner(page).getByRole("button", { name: "Use code" }).click();
  await expect(scanner(page).getByText(/One digit looks wrong/)).toBeVisible();
  await scanner(page).getByRole("button", { name: "Use code" }).click();
  await expect(page.getByText("This barcode isn't in your stock yet.")).toBeVisible();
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
  expect((await sql("select barcode, stock_level from public.inventory where item_name = 'Neem soap'"))[0]).toEqual({ barcode: "8901030865275", stock_level: 7 });
  errors.expectNone();
});

test("the Stock page does not touch the camera until asked", async ({ page }) => {
  await signIn(page, "audit", "/inventory");
  await page.waitForTimeout(1000);
  expect(await page.evaluate(() => (window as unknown as { streams: MediaStream[] }).streams.length)).toBe(0);
});
