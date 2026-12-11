"use strict";

// Web Push for the website / Home Screen web app.
// Chromium (has PushManager): prompt rules + subscribe. WebKit iPhone tab (no PushManager):
// no prompt, Settings shows the Add to Home Screen hint. Tapped notification routing via /?push=.
const path = require("path");
const fs = require("fs");
const { test, expect, chromium } = require("@playwright/test");

const shotDir = process.env.KANDI_PUSH_SHOTS || path.join(__dirname, "..", "..", "..", "push-prompt-shots");
fs.mkdirSync(shotDir, { recursive: true });
const CHROME = process.env.KANDI_CHROMIUM || "/home/box/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome";
// A real VAPID public key shape (65-byte P-256 point); the browser only needs the public half.
const TEST_PUB = "BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U";

async function signup(request, username, name) {
  const res = await request.post("/api/signup", { data: { username, email: username + "@example.com", password: "qa-pass-1234", name, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"] } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const put = await request.put("/api/me", { data: { vibes: ["dubstep"], looking: ["friends"], meetIntent: "both", prompts: [{ id: "p1", q: "My go-to set is...", a: "Loud." }] } });
  expect(put.ok(), await put.text()).toBeTruthy();
  return (await put.json()).user;
}
async function clearSafety(page) {
  const ack = page.locator('[data-act="ack-safety-notice"]');
  for (let i = 0; i < 6; i++) {
    if (await ack.first().isVisible().catch(() => false)) { await ack.first().click(); await page.waitForTimeout(300); } else await page.waitForTimeout(400);
  }
}

test.describe("Web push (Chromium, Home Screen web app equivalent)", () => {
  test.skip(!fs.existsSync(CHROME), "Chromium binary not installed");
  let ctx;
  test.afterEach(async () => { if (ctx) await ctx.close(); ctx = null; });

  async function launch(baseURL) {
    ctx = await chromium.launchPersistentContext(fs.mkdtempSync("/tmp/rh-webpush-"), { executablePath: CHROME, headless: true, baseURL, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    // Server in tests has no VAPID keys; pretend it does so the prompt has something to offer.
    await ctx.route("**/api/push/web/key", (r) => r.fulfill({ json: { enabled: true, publicKey: TEST_PUB } }));
    return ctx.pages()[0] || ctx.newPage();
  }

  test("first launch prompt; outside tap isn't 'asked'; Not now is remembered", async ({ baseURL }) => {
    const page = await launch(baseURL);
    await signup(page.request, "wp_n_" + (Date.now() % 100000), "Nia Web");
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearSafety(page);
    const sheet = page.getByTestId("push-ask");
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shotDir, "web-push-ask.png") });
    await page.mouse.click(200, 60);
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("rh_push_asked_v2"))).toBeNull();
    await page.reload();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    await sheet.getByRole("button", { name: "Not now" }).click();
    expect(await page.evaluate(() => Boolean(localStorage.getItem("rh_push_asked_v2")))).toBe(true);
    await page.reload();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(4000);
    await expect(sheet).toHaveCount(0);
  });

  test("Turn on notifications subscribes this browser with the server", async ({ baseURL }) => {
    const page = await launch(baseURL);
    await signup(page.request, "wp_s_" + (Date.now() % 100000), "Sol Web");
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearSafety(page);
    const sheet = page.getByTestId("push-ask");
    await expect(sheet).toBeVisible({ timeout: 10_000 });
    const cdp = await ctx.newCDPSession(page);
    const origin = new URL(baseURL).origin;
    await cdp.send("Browser.setPermission", { permission: { name: "notifications" }, setting: "granted", origin });
    await cdp.send("Browser.setPermission", { permission: { name: "push", userVisibleOnly: true }, setting: "granted", origin });
    const sub = page.waitForRequest((r) => r.url().includes("/api/push/web/subscribe") && r.method() === "POST", { timeout: 30_000 });
    await sheet.getByRole("button", { name: "Turn on notifications" }).click();
    const req = await sub;
    const body = JSON.parse(req.postData() || "{}");
    expect(body.subscription && body.subscription.endpoint).toMatch(/^https:\/\//);
    expect(body.subscription.keys.p256dh.length).toBeGreaterThan(40);
    const res = await req.response();
    expect(res.status()).toBe(200);
  });
});

test.describe("Web push on an iPhone Safari tab (WebKit, no PushManager)", () => {
  test("no prompt; Settings shows the Add to Home Screen hint", async ({ page }) => {
    await signup(page.request, "wp_i_" + (Date.now() % 100000), "Ivy Tab");
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearSafety(page);
    await page.waitForTimeout(3500);
    await expect(page.getByTestId("push-ask")).toHaveCount(0);
    await page.locator('[data-act="tab"][data-id="you"]').click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const hint = page.getByTestId("a2hs-hint");
    await expect(hint).toBeVisible({ timeout: 10_000 });
    await expect(hint).toContainText("Add Raveheart to your Home Screen");
    await hint.scrollIntoViewIfNeeded();
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(shotDir, "ios-tab-a2hs-hint.png") });
  });

  test("tapped notification link (/?push=) opens that chat", async ({ page, browser }) => {
    const tag = String(Date.now() % 100000);
    const a = await signup(page.request, "wp_ra_" + tag, "Ari Route");
    const other = await browser.newContext();
    const b = await signup(other.request, "wp_rb_" + tag, "Bea Route");
    expect((await other.request.post("/api/friends/request", { data: { userId: a.id } })).ok()).toBeTruthy();
    expect((await page.request.post(`/api/friends/requests/${b.id}/respond`, { data: { accept: true } })).ok()).toBeTruthy();
    expect((await other.request.post(`/api/chats/${a.id}`, { data: { text: "see you at the show" } })).ok()).toBeTruthy();
    await page.goto("/?push=" + encodeURIComponent(JSON.stringify({ type: "message", userId: String(b.id) })));
    await expect(page.getByText("see you at the show")).toBeVisible({ timeout: 30_000 });
    expect(page.url()).not.toContain("push=");
    await other.close();
  });
});
