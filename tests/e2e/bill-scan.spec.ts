import { expect, test } from "@playwright/test";
import { bench, signIn, sql } from "./helpers";

type AiCall = { ai?: { model: string; response_format: { json_schema?: { strict: boolean } }; reasoning_effort?: string; messages: Array<{ content: unknown }> } };
const aiCalls = async () => (await bench<AiCall[]>("calls")).flatMap((c) => (c.ai ? [c.ai] : []));

test.beforeEach(() => bench("reset"));

test("reads the sample bill, leaves unclear numbers empty and saves only after they are filled", async ({ page }) => {
  await bench("ai", { replies: [{ content: { items: [
    { item_name: "GLUCO BISCUIT 100G", stock_level: 10, price_per_unit: 9, unit_type: "pcs" },
    { item_name: "NEEM SOAP 125G", stock_level: 12, price_per_unit: null, unit_type: null },
  ] } }] });
  await signIn(page, "audit", "/inventory");
  await page.getByRole("button", { name: "Try a sample bill" }).click();
  await expect(page.getByRole("textbox", { name: "Item Name" }).nth(1)).toHaveValue("NEEM SOAP 125G");
  await expect(page.getByRole("textbox", { name: "Price per Unit" }).nth(1)).toHaveValue("");

  const [call] = await aiCalls();
  expect(call.model).toBe("qwen/qwen3.8-27b");
  expect(call.reasoning_effort).toBe("none");
  expect(call.response_format.json_schema?.strict).toBe(true);
  expect(JSON.stringify(call.messages)).toContain("data:image/jpeg;base64,");

  await page.getByRole("button", { name: "Add to stock" }).click();
  await expect(page.getByText("Fill in the empty boxes first.")).toBeVisible();
  expect(await sql("select 1 from public.inventory where item_name like 'GLUCO%'")).toHaveLength(0);

  await page.getByRole("textbox", { name: "Price per Unit" }).nth(1).fill("28");
  await page.getByRole("button", { name: "Add to stock" }).click();
  await expect(page.getByText("Added to your stock: 2")).toBeVisible();
  const saved = await sql("select item_name, stock_level::float as stock_level, price_per_unit::float as price from public.inventory where item_name in ('GLUCO BISCUIT 100G','NEEM SOAP 125G') order by 1");
  expect(saved).toEqual([{ item_name: "GLUCO BISCUIT 100G", stock_level: 10, price: 9 }, { item_name: "NEEM SOAP 125G", stock_level: 12, price: 28 }]);
});

test("a busy or broken AI is explained and changes nothing", async ({ page }) => {
  await signIn(page, "audit", "/inventory");
  for (const [reply, message] of [
    [{ status: 429 }, "The AI is busy"], [{ status: 500 }, "The AI couldn't answer"], [{ content: "sorry, no" }, "The AI couldn't answer"],
  ] as const) {
    await bench("ai", { replies: [reply] });
    await page.getByRole("button", { name: "Try a sample bill" }).click();
    await expect(page.getByRole("alert").filter({ hasText: message })).toBeVisible();
  }
  expect(await sql("select 1 from public.inventory where owner_id = 'aaaaaaaa-0000-4000-8000-000000000001'")).toHaveLength(6);
});

test("nobody can use the AI after signing out", async ({ page }) => {
  await signIn(page, "audit", "/inventory");
  await page.context().clearCookies();
  await page.getByRole("button", { name: "Try a sample bill" }).click();
  await expect(page.getByText("Please sign in again.")).toBeVisible();
  expect(await aiCalls()).toHaveLength(0);
});

test("a file that is not a photo is refused before the AI is called", async ({ page }) => {
  await signIn(page, "audit", "/inventory");
  await page.locator('input[type="file"]').setInputFiles({ name: "bill.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
  await expect(page.getByText("Use a JPG, PNG or WebP photo.")).toBeVisible();
  expect(await aiCalls()).toHaveLength(0);
});
