import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { bench, signIn } from "./helpers";

// The app's own recording with a made-up microphone: a second of quiet, a voice-like
// tone, then quiet. The browser is Chromium that calls itself an iPhone.
function wav(loud: number) {
  const rate = 16_000, samples = new Int16Array(rate * 14);
  for (let i = rate; i < rate * 2.5; i++) samples[i] = Math.sin(i / 8) * loud * (1 + Math.sin(i / 900)) * 8000;
  const head = Buffer.alloc(44);
  head.write("RIFF", 0); head.writeUInt32LE(36 + samples.byteLength, 4); head.write("WAVEfmt ", 8); head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22); head.writeUInt32LE(rate, 24); head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34); head.write("data", 36); head.writeUInt32LE(samples.byteLength, 40);
  const file = join(mkdtempSync(join(tmpdir(), "voice-")), "voice.wav");
  writeFileSync(file, Buffer.concat([head, Buffer.from(samples.buffer)]));
  return file;
}

test.use({
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/149.0.0.0 Mobile/15E148 Safari/604.1",
  launchOptions: {
    ...(process.env.CHROME_BIN ? { executablePath: process.env.CHROME_BIN } : {}),
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-audio-capture=${wav(1)}`],
  },
});
test.beforeEach(async ({ page }) => {
  await bench("reset");
  await page.addInitScript(() => {
    // As in Chrome on an iPhone: it is there, and it refuses.
    Object.assign(window, { webkitSpeechRecognition: class { onerror?: (e: unknown) => void; start() { this.onerror?.({ error: "service-not-allowed" }); } stop() {} abort() {} } });
    const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (what) => {
      const refused = (window as unknown as { refuse?: string }).refuse;
      if (refused) throw new DOMException("no", refused);
      const stream = await real(what);
      Object.assign(window, { mic: stream.getTracks()[0] });
      return stream;
    };
  });
});

const speak = (page: Page) => page.getByRole("button", { name: "Speak", exact: true });
const toast = (page: Page) => page.locator("header").getByRole("status");
const micOff = (page: Page) => expect.poll(() => page.evaluate(() => (window as unknown as { mic: MediaStreamTrack }).mic.readyState)).toBe("ended");
const heard = async () => (await bench<Array<{ speech?: { name: string; language: string | null; bytes: number; model: string } }>>("calls")).flatMap((c) => c.speech ?? []);

test("@both one tap records, stops by itself when it is quiet, and does what was said", async ({ page }) => {
  await signIn(page, "audit");
  await bench("speech", { replies: [{ text: " स्टॉक दिखाओ", language: "Hindi", segments: [{ text: " स्टॉक दिखाओ", no_speech_prob: 0.01 }] }] });
  await speak(page).click();
  await expect(toast(page)).toContainText("tap Speak again when you finish");
  await page.waitForURL("**/inventory", { timeout: 12_000 });
  await micOff(page);
  await expect(speak(page)).toHaveAttribute("aria-pressed", "false");
  const [call] = await heard();
  expect(call.name).toMatch(/^sound\.(mp4|webm)$/); // the service refuses a file without a known ending
  expect(call.bytes).toBeGreaterThan(1000);
  expect(call.bytes).toBeLessThan(200_000);

  // Again, on the new screen, ended by a second tap.
  await bench("speech", { replies: [{ text: "udhaar kholo", language: "English" }] });
  await speak(page).click();
  await expect(toast(page)).toContainText("tap Speak again");
  await page.waitForTimeout(1500);
  await speak(page).click();
  await page.waitForURL("**/ledger");
  await micOff(page);
});

test("Hindi that is taken for Urdu is heard again as Hindi, and noise without words does nothing", async ({ page }) => {
  await signIn(page, "audit");
  await bench("speech", { replies: [{ text: "اسٹاک دکھاؤ", language: "Urdu" }, { text: "स्टॉक दिखाओ", language: "Hindi" }] });
  await speak(page).click();
  await page.waitForURL("**/inventory", { timeout: 12_000 });
  expect((await heard()).map((c) => c.language)).toEqual([null, "hi"]);

  await bench("speech", { replies: [{ text: "Thank you.", language: "English", segments: [{ text: "Thank you.", no_speech_prob: 0.9 }] }] });
  await speak(page).click();
  await expect(toast(page)).toContainText("Didn't hear anything", { timeout: 12_000 });
  await expect(page).toHaveURL(/\/inventory$/);
});

test("a blocked microphone, a busy service and leaving the page are handled", async ({ page }) => {
  await signIn(page, "audit");
  await page.evaluate(() => { Object.assign(window, { refuse: "NotAllowedError" }); });
  await speak(page).click();
  await expect(toast(page)).toContainText("The microphone is blocked.");
  await expect(speak(page)).toHaveAttribute("aria-pressed", "false");
  await page.evaluate(() => { Object.assign(window, { refuse: undefined }); });
  await bench("speech", { replies: [{ status: 429 }] });
  await speak(page).click();
  await expect(toast(page)).toContainText("The AI is busy", { timeout: 12_000 });
  expect(await heard()).toHaveLength(2); // both models were tried
  await speak(page).click();
  await expect(toast(page)).toContainText("tap Speak again");
  await page.getByRole("button", { name: "Sign Out" }).click();
  await page.waitForURL("**/sign-in");
  await micOff(page);
});

test("nobody can use the speech service after signing out", async ({ page }) => {
  await signIn(page, "audit");
  await speak(page).click();
  await expect(toast(page)).toContainText("tap Speak again");
  await page.context().clearCookies();
  await speak(page).click();
  await page.waitForTimeout(2500);
  expect(await heard()).toHaveLength(0);
});
