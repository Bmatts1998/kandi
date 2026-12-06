"use strict";

// Runs against the Playwright webServer (LAUNCH_BANNER unset, FIND_MY_CREW_V2=1).
const { test, expect } = require("@playwright/test");

const TEXT = "New in Raveheart: live shows now glow on the map, and the PLUR Trade tab is here. Founding members: first 3,000 get 3 months of Plus free.";

async function openLanding(page, query = "") {
  await page.goto("/" + query);
  await page.locator('[data-field="user"]').waitFor({ timeout: 20000 });
  await page.locator('[data-act="login"]').waitFor({ timeout: 20000 });
  await page.waitForLoadState("networkidle");
}

async function login(page, query = "") {
  await openLanding(page, query);
  await page.locator('[data-field="user"]').fill("vesper");
  await page.locator('[data-field="pass"]').fill("plur-demo");
  await page.locator('[data-act="login"]').click();
  await page.locator("nav.tabbar").waitFor({ timeout: 20000 });
}

test.describe("launch banner", () => {
  test("flag off means the banner is hidden on the landing page and in the app", async ({ page }) => {
    await openLanding(page);
    await expect(page.locator(".launch-banner")).toHaveCount(0);
    await page.locator('[data-field="user"]').fill("vesper");
    await page.locator('[data-field="pass"]').fill("plur-demo");
    await page.locator('[data-act="login"]').click();
    await page.locator("nav.tabbar").waitFor({ timeout: 20000 });
    await expect(page.locator(".launch-banner")).toHaveCount(0);
  });

  test("preview shows the banner on the website landing page", async ({ page }) => {
    await openLanding(page, "?banner_preview=1");
    await expect(page.locator(".launch-banner")).toBeVisible({ timeout: 20000 });
    await expect(page.locator(".launch-banner-hit")).toHaveText(TEXT);
    await expect(page.locator("h1.wordmark")).toBeVisible();
  });

  test("dismiss hides the banner and persists without preview", async ({ page }) => {
    await openLanding(page, "?banner_preview=1");
    await expect(page.locator(".launch-banner")).toBeVisible({ timeout: 20000 });
    await page.locator('[data-act="dismiss-launch-banner"]').evaluate((el) => el.click());
    await expect(page.locator(".launch-banner")).toHaveCount(0);
    await openLanding(page);
    await expect(page.locator(".launch-banner")).toHaveCount(0);
    // Preview still forces it back on for screenshots.
    await openLanding(page, "?banner_preview=1");
    await expect(page.locator(".launch-banner")).toBeVisible({ timeout: 20000 });
  });

  test("tapping the banner in the app opens the Map tab", async ({ page }) => {
    await login(page, "?banner_preview=1");
    await expect(page.locator(".launch-banner")).toBeVisible({ timeout: 20000 });
    await page.locator(".scroll .launch-banner-hit").click({ force: true });
    await expect(page.locator('.tab[data-id="map"][aria-current="page"]')).toBeVisible({ timeout: 20000 });
    await expect(page.locator("#cm-slot")).toBeVisible();
  });

  test("tapping the banner on the landing page signs you in and then opens the Map tab", async ({ page }) => {
    await openLanding(page, "?banner_preview=1");
    await expect(page.locator(".launch-banner")).toBeVisible({ timeout: 20000 });
    await page.locator('[data-act="launch-banner-open"]').evaluate((el) => el.click());
    await page.locator('[data-field="user"]').fill("vesper");
    await page.locator('[data-field="pass"]').fill("plur-demo");
    await page.locator('[data-act="login"]').click();
    await page.locator("nav.tabbar").waitFor({ timeout: 20000 });
    await expect(page.locator("h1")).toHaveText("Map", { timeout: 20000 });
    await expect(page.locator('.tab[data-id="map"]')).toHaveAttribute("aria-current", "page");
  });
});
