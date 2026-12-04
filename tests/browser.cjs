const { test } = require("node:test");
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const url = process.env.INBOX_URL || "http://127.0.0.1:3001/";

test("sample inbox preserves, reverses, and resets changes", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    assert.equal((await page.goto(url)).status(), 200);
    await page.getByRole("checkbox", { name: "Select November invoice" }).waitFor();
    await page.keyboard.press("Tab");
    assert.equal(await page.locator(":focus").textContent(), "Skip to inbox");
    await page.keyboard.press("Enter");
    assert.equal(await page.locator(":focus").getAttribute("id"), "workspace");

    const row = page.getByRole("checkbox", { name: "Select November invoice" });
    await page.getByLabel("Category").selectOption("Finance");
    assert.equal(await page.locator("#messages li.message").count(), 2);
    await page.getByLabel("Search messages").fill("November");
    assert.equal(await page.locator("#results").textContent(), "1 message shown");
    await page.getByRole("checkbox", { name: "Select visible" }).check();
    assert.equal(await row.isChecked(), true);
    await page.getByRole("button", { name: "Mark unread", exact: true }).click();
    await page.getByRole("button", { name: /^Unread/ }).click();
    await row.check();
    await page.getByRole("button", { name: "Move to trash", exact: true }).click();
    const confirm = page.getByRole("dialog");
    await confirm.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent), "Cancel");
    await page.keyboard.press("Escape");
    await confirm.waitFor({ state: "hidden" });
    assert.equal(await row.isChecked(), true);
    await page.getByRole("button", { name: "Move to trash", exact: true }).click();
    await confirm.getByRole("button", { name: "Move to trash" }).click();
    await page.getByText("1 message moved to Trash.", { exact: true }).waitFor();
    await page.reload();
    await page.getByRole("button", { name: /^Trash/ }).click();
    await row.check();
    await page.getByRole("button", { name: "Restore selected" }).click();
    assert.equal(await page.locator("#status").textContent(), "1 message restored to Inbox.");
    await page.getByText("Your trash is empty.").waitFor();
    await page.getByRole("button", { name: "Reset sample inbox", exact: true }).click();
    await confirm.getByRole("button", { name: "Reset sample inbox" }).click();
    await page.getByText("Sample inbox reset.", { exact: true }).waitFor();
    assert.equal(await page.locator("#inbox-count").textContent(), "12");
    assert.equal(await page.locator("#unread-count").textContent(), "6");

    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
    await page.evaluate(() => localStorage.setItem("inbox-cleaner.sample.v1", "invalid"));
    await page.reload();
    await page.getByText("Saved changes could not be loaded.", { exact: false }).waitFor();
    assert.equal(await page.locator("#inbox-count").textContent(), "12");

    await page.route("**/app.mjs", route => route.abort());
    await page.reload();
    await page.getByRole("alert").getByText("The sample inbox could not load.", { exact: false }).waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
});
