"use strict";

// Utah/California compliance flows on a phone viewport (iPhone 13, 390x844):
//  - Utah 13-67 safety awareness at signup with a link to /safety
//  - fraud-ban notice content (federal 45g superset)
//  - Raveheart+ terms next to the buy button + unchecked consent box (checkout stays off
//    on this server; the plans/billing responses are stubbed only to render the screen)
//  - online cancellation with confirmation
//  - CAN-SPAM unsubscribe page; policy text
// Screenshots go to COMPLIANCE_SHOTS when set.

const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { test, expect } = require("@playwright/test");

const SQLITE = process.env.KANDI_SQLITE_PATH || path.join(__dirname, "..", "data", "kandi.sqlite");
const SHOTS = process.env.COMPLIANCE_SHOTS || "";
function shot(page, name) {
  if (!SHOTS) return Promise.resolve();
  fs.mkdirSync(SHOTS, { recursive: true });
  return page.screenshot({ path: path.join(SHOTS, name), fullPage: false });
}
function exec(q, ...args) {
  const db = new DatabaseSync(SQLITE);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(q).run(...args); } finally { db.close(); }
}

async function signup(ctxLike, username, { ackSafety = true } = {}) {
  const res = await ctxLike.request.post("/api/signup", { data: {
    username, email: username + "@example.com", password: "qa-pass-1234", name: "QA " + username, age: 26, dateOfBirth: "2000-01-15",
    zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both",
  } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await ctxLike.request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] } });
  if (ackSafety) await ctxLike.request.post("/api/me/notices", { data: { safety: true } });
  return (await (await ctxLike.request.get("/api/me")).json()).user;
}

test.describe.configure({ mode: "serial" });
// Route stubs must see the app's fetches, so keep the service worker out of the way.
test.use({ serviceWorkers: "block" });

test("signup shows the Utah safety awareness notice with all three headings and a /safety link", async ({ page }) => {
  const tag = String(Date.now() % 100000);
  await signup(page, "safe" + tag, { ackSafety: false });
  await page.goto("/");
  await expect(page.getByText("Safety awareness", { exact: true })).toBeVisible({ timeout: 30_000 });
  for (const h of ["Online Dating Safety Awareness", "Protecting Yourself from Sexual Assault and Dating Violence", "Protecting Yourself from Financial Crimes"]) {
    await expect(page.getByRole("heading", { name: h })).toBeVisible();
  }
  await expect(page.getByText("Raveheart does not conduct criminal background screening of its members.").first()).toBeVisible();
  const link = page.getByTestId("safety-link");
  await expect(link).toHaveAttribute("href", "/safety");
  await shot(page, "01-signup-safety-notice.png");
  await page.locator('[data-act="ack-safety-notice"]').click();
  await expect(page.locator(".tabbar")).toBeVisible();
});

test("fraud-ban notice shows the banned username, ID, last message time, and how to reach support", async ({ page }) => {
  const tag = String(Date.now() % 100000);
  const me = await signup(page, "victim" + tag);
  exec(`INSERT INTO fraud_notices (user_id, banned_id, banned_username, channels, created_at, last_message_at, deadline_at, source) VALUES (?,?,?,?,?,?,?,?)`,
    me.id, 999999, "scammer" + tag, "in_app,email", new Date().toISOString(), "2026-12-07 03:15:00", new Date(Date.now() + 86400000).toISOString(), "chat");
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Safety notice about someone you messaged on Raveheart" })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("@scammer" + tag)).toBeVisible();
  await expect(page.getByText(/\(profile ID 999999\)/)).toBeVisible();
  await expect(page.getByText(/You last exchanged messages with them on Dec 6, 2026, 8:15 PM MT\./)).toBeVisible();
  await expect(page.getByText(/may have been using a false identity/)).toBeVisible();
  await expect(page.getByText(/contact us at raveheart\.app@gmail\.com and consider reporting it to the FTC at reportfraud\.ftc\.gov/)).toBeVisible();
  await expect(page.getByText(/— Raveheart LLC, 227 N 250 E, Salem, UT 84653/)).toBeVisible();
  await shot(page, "02-fraud-notice.png");
  await page.locator('[data-act="ack-fraud-notice"]').click();
});

test("Raveheart+ terms sit next to the buy button and checkout needs the unchecked consent box", async ({ page }) => {
  const tag = String(Date.now() % 100000);
  await signup(page, "buyer" + tag);
  // Checkout is off on this server. Stub only the "payments enabled" flags so the screen renders.
  await page.route(/\/api\/plans(\?|$)/, async (route) => {
    const res = await route.fetch(); const j = await res.json();
    j.paymentsEnabled = true; if (j.catalog && j.catalog.payments) j.catalog.payments.websiteReady = true;
    await route.fulfill({ response: res, json: j });
  });
  let checkoutBody = null;
  await page.route("**/api/billing/checkout", async (route) => { checkoutBody = route.request().postDataJSON(); await route.fulfill({ json: { url: "/?billing=cancel", id: "cs_test" } }); });
  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await page.locator(".tabbar button", { hasText: "You" }).first().click();
  await page.locator('[data-act="open-settings"]').first().click();
  await page.locator('.overlay [data-act="upgrade"]').first().click();
  await page.locator('.plan[data-id="yearly"]').click();
  const terms = page.getByTestId("sub-terms");
  await expect(terms).toContainText("You, the buyer, may cancel this agreement, without any penalty or obligation");
  await expect(terms).toContainText("$69.99 charged today, then $69.99 every year.");
  await expect(terms).toContainText("renews automatically every year at $69.99");
  await expect(terms).toContainText("Cancel anytime online");
  const box = page.getByTestId("sub-consent");
  await expect(box).not.toBeChecked();
  await expect(page.getByTestId("buy")).toBeDisabled();
  await terms.scrollIntoViewIfNeeded();
  await shot(page, "03-terms-before-consent.png");
  await box.click();
  await expect(page.getByTestId("sub-consent")).toBeChecked();
  await expect(page.getByTestId("buy")).toBeEnabled();
  await shot(page, "04-terms-consent-ticked.png");
  await page.getByTestId("buy").click();
  await expect.poll(() => checkoutBody).not.toBeNull();
  expect(checkoutBody).toMatchObject({ plan: "plus", interval: "yearly", consent: true });
  // Server refuses checkout without consent (no Stripe needed to see the gate order? Stripe is off here, so expect billing_disabled or consent_required).
  const r = await page.request.post("/api/billing/checkout", { data: { plan: "plus", interval: "yearly" } });
  expect([400, 503]).toContain(r.status());
});

test("online cancellation: Settings > Membership > Cancel membership > confirm, with a confirmation", async ({ page }) => {
  const tag = String(Date.now() % 100000);
  await signup(page, "member" + tag);
  const periodEnd = new Date(Date.now() + 20 * 86400000).toISOString();
  await page.route(/\/api\/me(\?|$)/, async (route) => {
    const res = await route.fetch(); const j = await res.json();
    if (j.user) { j.user.subscription = "plus"; j.user.billing = Object.assign({}, j.user.billing, { paymentsEnabled: true, managed: true, status: "active", cancelable: true, periodEnd, priceKey: "plus_monthly", inRefundWindow: false }); }
    await route.fulfill({ response: res, json: j });
  });
  let cancelled = false;
  await page.route("**/api/billing/cancel", async (route) => { cancelled = true; await route.fulfill({ json: { ok: true, immediate: false, endsAt: periodEnd, refunded: false } }); });
  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await page.locator(".tabbar button", { hasText: "You" }).first().click();
  await page.locator('[data-act="open-settings"]').first().click();
  await page.getByTestId("membership-row").click();
  await page.getByTestId("cancel-membership").click();
  await expect(page.getByRole("heading", { name: "Cancel Raveheart+?" })).toBeVisible();
  await shot(page, "05-cancel-confirm.png");
  await page.getByTestId("cancel-confirm").click();
  await expect(page.getByTestId("cancel-done")).toContainText("You won't be charged again. You keep Raveheart+ until");
  expect(cancelled).toBe(true);
  await shot(page, "06-cancel-done.png");
});

test("unsubscribe link works by visiting one page; bad tokens are refused", async ({ page }) => {
  const prefs = require("../src/email-prefs");
  const email = "unsub" + Date.now() + "@example.com";
  const token = prefs.unsubscribeToken(email, {});
  await page.goto("/unsubscribe?e=" + encodeURIComponent(email) + "&t=" + token);
  await expect(page.getByRole("heading", { name: "You're unsubscribed" })).toBeVisible();
  await shot(page, "07-unsubscribe.png");
  const bad = await page.request.get("/unsubscribe?e=" + encodeURIComponent(email) + "&t=" + "0".repeat(32));
  expect(bad.status()).toBe(400);
});

test("policy pages: cancellation statement first, no conflicting refund wording, age-data rule", async ({ page }) => {
  await page.goto("/terms");
  const first = page.locator("#cancellation-right");
  await expect(first).toContainText("You, the buyer, may cancel this agreement, without any penalty or obligation, at any time prior to midnight of the original contract seller’s third business day");
  await expect(first).toContainText("Raveheart LLC");
  await expect(page.locator("#subscriptions")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Subscriptions" })).toBeVisible();
  await expect(page.getByText(/we email you 7 to 30 days before the new price takes effect/i)).toBeVisible();
  await shot(page, "08-terms-top.png");
  await page.goto("/refund-policy");
  await expect(page.getByText(/refunded within 10 days of your cancellation notice/)).toBeVisible();
  expect(await page.content()).not.toMatch(/do not automatically refund/i);
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { name: "Age data" })).toBeVisible();
  await expect(page.getByText(/We never sell age data or share it with third parties/)).toBeVisible();
});

test("STRIPE_CHECKOUT=off: /api/plans says payments are off and checkout is refused even with consent", async ({ playwright, baseURL }) => {
  const { spawn } = require("child_process");
  const port = 8857;
  const dbPath = path.join(require("os").tmpdir(), "kandi-checkout-off-" + Date.now() + ".sqlite");
  const srv = spawn(process.execPath, ["src/server.js"], {
    cwd: path.join(__dirname, ".."),
    env: Object.assign({}, process.env, { PORT: String(port), DATABASE_URL: "", KANDI_SQLITE_PATH: dbPath, SEED_ON_BOOT: "0", EMAIL_VERIFICATION: "off",
      STRIPE_SECRET_KEY: "sk_test_dummy_not_real", STRIPE_PRICE_IDS: "plus_monthly:price_dummy", STRIPE_CHECKOUT: "off" }),
    stdio: "ignore",
  });
  const ctx = await playwright.request.newContext({ baseURL: "http://127.0.0.1:" + port });
  try {
    let plans = null;
    for (let i = 0; i < 60 && !plans; i++) {
      try { const r = await ctx.get("/api/plans"); if (r.ok()) plans = await r.json(); } catch (_) {}
      if (!plans) await new Promise((r) => setTimeout(r, 500));
    }
    expect(plans, "server started").toBeTruthy();
    expect(plans.paymentsEnabled).toBe(false);
    expect(plans.store).toBe("disabled");
    const tag = String(Date.now() % 100000);
    const s = await ctx.post("/api/signup", { data: {
      username: "offck" + tag, email: "offck" + tag + "@example.com", password: "qa-pass-1234", name: "QA", age: 26, dateOfBirth: "2000-01-15",
      zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both",
    } });
    expect(s.ok(), await s.text()).toBeTruthy();
    const c = await ctx.post("/api/billing/checkout", { data: { plan: "plus", interval: "monthly", consent: true } });
    expect(c.status()).toBe(503);
    expect((await c.json()).code).toBe("billing_disabled");
  } finally {
    await ctx.dispose();
    srv.kill();
  }
});
