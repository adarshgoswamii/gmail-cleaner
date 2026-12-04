const assert = require("node:assert/strict");
const { test } = require("node:test");
const { chromium } = require("playwright");

test("mock OAuth redirects, confirms a trash action, and disconnects", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const url = process.env.GMAIL_MOCK_URL || "http://127.0.0.1:3108/";
    let intercepted = false;
    await page.route("https://accounts.google.com/**", route => {
      intercepted = true;
      const state = new URL(route.request().url()).searchParams.get("state");
      const callback = new URL("oauth/callback", url);
      callback.search = new URLSearchParams({ state, code: "mock" });
      return route.fulfill({ status: 302, headers: { location: callback.href } });
    });
    assert.equal((await page.goto(url)).status(), 200);
    await page.getByRole("button", { name: "Connect Gmail" }).click();
    await page.getByRole("checkbox", { name: "Select Sample invoice" }).check({ timeout: 3000 });
    assert.ok(intercepted);
    assert.ok(await page.evaluate(() => document.styleSheets[0].cssRules.length > 0));
    await page.getByRole("button", { name: "Review move to Trash" }).click();
    await page.getByRole("list", { name: "Selected messages" }).getByText("Sample invoice", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Confirm move to Trash" }).click();
    await page.getByText("1 of 1 messages updated.").waitFor();
    if (process.env.MOCK_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.MOCK_SCREENSHOT_DIR}/live-preview-desktop.png` });
    }
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.MOCK_SCREENSHOT_DIR) {
      await page.screenshot({ path: `${process.env.MOCK_SCREENSHOT_DIR}/live-preview-mobile.png` });
    }
    await page.getByRole("button", { name: "Disconnect" }).click();
    await page.getByRole("button", { name: "Connect Gmail" }).waitFor();
  } finally {
    await browser.close();
  }
});
