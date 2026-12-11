"use strict";

// Native push prompt (Capacitor iOS shell, mocked): first launch, asked only after "Not now",
// waits for other sheets, and "Turn on notifications" asks iOS and registers the token.
const path = require("path");
const fs = require("fs");
const { test, expect } = require("@playwright/test");

const shotDir = process.env.KANDI_PUSH_SHOTS || path.join(__dirname, "..", "..", "..", "push-prompt-shots");
fs.mkdirSync(shotDir, { recursive: true });

function nativeMock(perm) {
  return (p) => {
    const listeners = {};
    window.__pushCalls = { request: 0, register: 0 };
    window.Capacitor = {
      getPlatform: () => "ios",
      isNativePlatform: () => true,
      Plugins: {
        PushNotifications: {
          checkPermissions: async () => ({ receive: window.__perm || p }),
          requestPermissions: async () => { window.__pushCalls.request++; window.__perm = "granted"; return { receive: "granted" }; },
          register: async () => {
            window.__pushCalls.register++;
            setTimeout(() => (listeners.registration || []).forEach((f) => f({ value: "A1B2C3D4E5F60718293A4B5C6D7E8F90A1B2C3D4E5F60718293A4B5C6D7E8F90" })), 50);
          },
          addListener: (ev, fn) => { (listeners[ev] = listeners[ev] || []).push(fn); return { remove() {} }; },
        },
      },
    };
  };
}

async function signup(page, username) {
  const res = await page.request.post("/api/signup", { data: { username, email: username + "@example.com", password: "qa-pass-1234", name: "Pia Push", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"] } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const put = await page.request.put("/api/me", { data: { vibes: ["dubstep"], looking: ["date"], meetIntent: "both", prompts: [{ id: "p1", q: "My go-to set is...", a: "Anything loud." }] } });
  expect(put.ok(), await put.text()).toBeTruthy();
}

test.describe("Native push prompt (iPhone WebKit, mocked shell)", () => {
  test("first launch, waits for the safety notice, Not now is remembered", async ({ browser }) => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(nativeMock("prompt"), "prompt");
    const page = await ctx.newPage();
    await signup(page, "pp_a_" + (Date.now() % 100000));
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    // The one-time safety notice opens first; the push sheet must wait for it.
    const ack = page.locator('[data-act="ack-safety-notice"]');
    await expect(ack.first()).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(3500);
    await expect(page.getByTestId("push-ask")).toHaveCount(0);
    while (await ack.first().isVisible().catch(() => false)) { await ack.first().click(); await page.waitForTimeout(300); }
    const sheet = page.getByTestId("push-ask");
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await expect(sheet).toContainText("Get notified?");
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shotDir, "native-push-ask.png") });
    await sheet.getByRole("button", { name: "Not now" }).click();
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => Boolean(localStorage.getItem("rh_push_asked_v2")))).toBe(true);
    await page.reload();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(4000);
    await expect(page.getByTestId("push-ask")).toHaveCount(0);
    await ctx.close();
  });

  test("tapping outside does not count as asked; Turn on asks iOS and registers the token", async ({ browser }) => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(nativeMock("prompt"), "prompt");
    const page = await ctx.newPage();
    await signup(page, "pp_b_" + (Date.now() % 100000));
    await page.request.post("/api/me/notices", { data: { safetyNotice: true } }).catch(() => {});
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    const ack = page.locator('[data-act="ack-safety-notice"]');
    if (await ack.first().isVisible({ timeout: 3000 }).catch(() => false)) { while (await ack.first().isVisible().catch(() => false)) { await ack.first().click(); await page.waitForTimeout(300); } }
    const sheet = page.getByTestId("push-ask");
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await page.mouse.click(200, 60); // backdrop, above the sheet
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("rh_push_asked_v2"))).toBeNull();
    await page.reload();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    const reg = page.waitForRequest((r) => r.url().includes("/api/push/register") && r.method() === "POST");
    await sheet.getByRole("button", { name: "Turn on notifications" }).click();
    const req = await reg;
    expect(JSON.parse(req.postData() || "{}").platform).toBe("ios");
    const calls = await page.evaluate(() => window.__pushCalls);
    expect(calls.request).toBe(1);
    expect(calls.register).toBeGreaterThanOrEqual(1);
    await ctx.close();
  });
  async function openSettings(page) {
    const ack = page.locator('[data-act="ack-safety-notice"]');
    for (let i = 0; i < 6; i++) { if (await ack.first().isVisible().catch(() => false)) { await ack.first().click(); await page.waitForTimeout(300); } else await page.waitForTimeout(300); }
    const sheet = page.getByTestId("push-ask");
    if (await sheet.isVisible().catch(() => false)) await sheet.getByRole("button", { name: "Not now" }).click();
    await page.locator('[data-act="tab"][data-id="you"]').click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const toggle = page.locator('[data-act="toggle-push"]');
    await expect(toggle).toBeVisible({ timeout: 10_000 });
    await toggle.scrollIntoViewIfNeeded();
    return toggle;
  }

  test("a flag saved by the old prompt code is ignored: the sheet shows once", async ({ browser }) => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(nativeMock("prompt"), "prompt");
    await ctx.addInitScript(() => { try { localStorage.setItem("rh_push_asked", "1700000000000"); } catch (_) {} });
    const page = await ctx.newPage();
    await signup(page, "pp_c_" + (Date.now() % 100000));
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    const ack = page.locator('[data-act="ack-safety-notice"]');
    while (await ack.first().isVisible({ timeout: 2000 }).catch(() => false)) { await ack.first().click(); await page.waitForTimeout(300); }
    await expect(page.getByTestId("push-ask")).toBeVisible({ timeout: 10_000 });
    await ctx.close();
  });

  test("Settings toggle that shows On asks iOS when notifications aren't allowed, and stays On", async ({ browser }) => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(nativeMock("prompt"), "prompt");
    await ctx.addInitScript(() => { try { localStorage.setItem("rh_push_asked_v2", "1"); } catch (_) {} });
    const page = await ctx.newPage();
    await signup(page, "pp_d_" + (Date.now() % 100000));
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    const toggle = await openSettings(page);
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    const reg = page.waitForRequest((r) => r.url().includes("/api/push/register") && r.method() === "POST");
    await toggle.click();
    await reg;
    expect(await page.evaluate(() => window.__pushCalls.request)).toBe(1);
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    // Now allowed: tapping again turns it Off as before, without asking again.
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false", { timeout: 10_000 });
    expect(await page.evaluate(() => window.__pushCalls.request)).toBe(1);
    await ctx.close();
  });

  test("Settings toggle when iOS says denied: shows the go-to-Settings message and stays On", async ({ browser }) => {
    const ctx = await browser.newContext();
    await ctx.addInitScript(nativeMock("denied"), "denied");
    await ctx.addInitScript(() => { try { localStorage.setItem("rh_push_asked_v2", "1"); } catch (_) {} });
    const page = await ctx.newPage();
    await signup(page, "pp_e_" + (Date.now() % 100000));
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    const toggle = await openSettings(page);
    await toggle.click();
    await expect(page.getByText("Turn on notifications for Raveheart in your phone's Settings first.")).toBeVisible({ timeout: 10_000 });
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(await page.evaluate(() => window.__pushCalls.request)).toBe(0);
    await ctx.close();
  });
});
