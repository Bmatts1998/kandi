"use strict";

// App-open intro (lasers, smoke, bass drop, wordmark). Nav v2 gate only, every open, about 2s, no skip.
const { test, expect } = require("@playwright/test");

const INTRO = "#rh-intro";

// Time (ms since navigation start) at which the intro is gone, measured in the page.
async function watchIntro(page) {
  await page.addInitScript(() => {
    window.__intro = { shown: null, gone: null };
    const t0 = performance.now();
    const tick = () => {
      const here = Boolean(document.getElementById("rh-intro"));
      if (here && window.__intro.shown === null) window.__intro.shown = performance.now() - t0;
      if (!here && window.__intro.shown !== null && window.__intro.gone === null) window.__intro.gone = performance.now() - t0;
      if (window.__intro.gone === null) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

test.describe("App-open intro", () => {
  test("plays under the v2 gate, shows the orange wordmark, and removes itself after about 2s", async ({ page }) => {
    await watchIntro(page);
    await page.goto("/?nav=v2");
    await expect(page.locator(INTRO)).toBeVisible();
    await expect(page.locator(`${INTRO} .ri-mark span`)).toHaveText("Raveheart");
    const color = await page.locator(`${INTRO} .ri-mark span`).evaluate((el) => getComputedStyle(el).color);
    expect(color).toBe("rgb(255, 92, 0)");
    expect(await page.locator(`${INTRO} .ri-beam`).count()).toBeGreaterThanOrEqual(8);
    // It covers the screen and lives outside the app root (no layout shift when it leaves).
    const box = await page.locator(INTRO).boundingBox();
    const vp = page.viewportSize();
    expect(box.width).toBe(vp.width);
    expect(box.height).toBe(vp.height);
    expect(await page.locator(`#app ${INTRO}`).count()).toBe(0);
    await expect(page.locator(INTRO)).toHaveCount(0, { timeout: 4000 });
    const t = await page.evaluate(() => window.__intro);
    expect(t.shown).not.toBeNull();
    expect(t.gone - t.shown).toBeGreaterThan(1800);
    expect(t.gone - t.shown).toBeLessThan(2500);
    // The app is right there afterwards.
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  });

  test("does not play without the v2 gate", async ({ page }) => {
    await page.goto("/?nav=v1");
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    await page.waitForTimeout(1200);
    await expect(page.locator(INTRO)).toHaveCount(0);
    expect(await page.evaluate(() => Boolean(window.__kandiIntroPlayed))).toBe(false);
    await page.waitForTimeout(1500);
    await expect(page.locator(INTRO)).toHaveCount(0);
  });

  test("plays on every fresh open, and can't be skipped by tapping", async ({ page }) => {
    await page.goto("/?nav=v2");
    await expect(page.locator(INTRO)).toBeVisible();
    // Tapping the screen does nothing: the intro is still there a moment later.
    await page.mouse.click(195, 420);
    await page.waitForTimeout(500);
    await expect(page.locator(INTRO)).toBeVisible();
    await expect(page.locator(INTRO)).toHaveCount(0, { timeout: 4000 });
    // A fresh load (the preview stays on through localStorage) plays it again.
    await page.goto("/");
    await expect(page.locator(INTRO)).toBeVisible();
    await expect(page.locator(INTRO)).toHaveCount(0, { timeout: 4000 });
  });

  test("plays for iOS build 13 and later, not for older builds", async ({ browser }) => {
    for (const [build, expected] of [["13", true], ["12", false]]) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
      const page = await ctx.newPage();
      await page.addInitScript((b) => {
        window.Capacitor = {
          getPlatform: () => "ios", isNativePlatform: () => true,
          Plugins: { App: { getInfo: async () => ({ version: "1.3", build: b }) } },
        };
      }, build);
      await page.goto("/");
      if (expected) {
        await expect(page.locator(INTRO)).toBeVisible();
        await expect(page.locator(INTRO)).toHaveCount(0, { timeout: 4000 });
      } else {
        await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
        await page.waitForTimeout(1200);
        await expect(page.locator(INTRO)).toHaveCount(0);
        expect(await page.evaluate(() => Boolean(window.__kandiIntroPlayed))).toBe(false);
      }
      await ctx.close();
    }
  });

  test("sound is synthesized (no audio files) and stays quiet", async ({ page }) => {
    await page.goto("/?nav=v1");
    const stats = await page.evaluate(async () => {
      const sr = 22050;
      const oc = new OfflineAudioContext(1, sr * 2, sr);
      window.KandiIntro.buildSound(oc, oc.destination, 0);
      const d = (await oc.startRendering()).getChannelData(0);
      let peak = 0; let late = 0;
      for (let i = 0; i < d.length; i++) { peak = Math.max(peak, Math.abs(d[i])); if (i < sr * 0.95) late = Math.max(late, Math.abs(d[i])); }
      return { peak, beforeDrop: late, atDrop: Math.max(...Array.from(d.slice(Math.floor(sr * 1.0), Math.floor(sr * 1.2))).map(Math.abs)) };
    });
    expect(stats.peak).toBeGreaterThan(0.2); // audible
    expect(stats.peak).toBeLessThan(0.6);    // not ear-splitting (about -4.4 dBFS or lower)
    expect(stats.atDrop).toBeGreaterThan(stats.beforeDrop); // the drop is the loudest part
  });
});
