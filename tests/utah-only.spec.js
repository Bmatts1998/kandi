"use strict";

// Utah-only rule (Boston, Dec 7 2026) on a phone (390x844, WebKit):
//  - signup: a non-Utah city can't be picked / can't finish signup; a Utah city works
//  - profile edit: a member can't change their home city to somewhere outside Utah
//  - an existing member outside Utah still uses the app and can save their profile, but can't pick another non-Utah place
// Screenshots go to UTAH_SHOTS when it is set.

const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { test, expect } = require("@playwright/test");

test.use({ viewport: { width: 390, height: 844 } });

const MSG = "Raveheart is only open in Utah right now. We'll let you know when we expand.";
const SQLITE = process.env.KANDI_SQLITE_PATH || path.join(__dirname, "..", "data", "kandi.sqlite");
const SHOTS = process.env.UTAH_SHOTS || "";

function shot(page, name) {
  if (!SHOTS) return Promise.resolve();
  fs.mkdirSync(SHOTS, { recursive: true });
  return page.screenshot({ path: path.join(SHOTS, name + ".png") });
}
function setLocation(username, loc) {
  const db = new DatabaseSync(SQLITE);
  db.exec("PRAGMA busy_timeout=15000");
  try { db.prepare("UPDATE users SET home_location=? WHERE lower(username)=?").run(loc, username.toLowerCase()); } finally { db.close(); }
}

async function openSignup(page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Create an account" }).first().click();
  await expect(page.locator("#f-name")).toBeVisible({ timeout: 30_000 });
}
async function fillSignupExceptCity(page, u) {
  await page.locator("#f-name").fill("Utah Tester");
  await page.locator("#f-dob").fill("2000-01-15");
  await page.locator('[data-act="pick-iam"]').first().click();
  await page.locator('[data-act="pick-showme"]').first().click();
  await page.locator("#f-zip").fill("84601");
  await page.locator("#f-email").fill(u + "@example.com");
  await page.locator("#f-user").fill(u);
  await page.locator("#f-pass").fill("test-pass-123");
  await page.locator('[data-act="set-signup-intent"]').first().click();
  await page.locator('[data-act="toggle-agree-terms"]').check();
}
async function apiSignup(page, username, loc) {
  const res = await page.request.post("/api/signup", { data: {
    username, email: username + "@example.com", password: "qa-pass-1234", name: "Utah QA", age: 26, dateOfBirth: "2000-01-15",
    zip: "84601", acceptedTerms: true, homeLocation: loc || "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both",
  } });
  expect(res.ok(), await res.text()).toBeTruthy();
  const put = await page.request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] } });
  expect(put.ok(), await put.text()).toBeTruthy();
  await page.request.post("/api/me/notices", { data: { safety: true } });
}
async function openEditProfile(page) {
  await page.goto("/");
  await page.locator('.tabbar [data-act="tab"][data-id="you"], .tabbar [data-act="tab"][data-id="profile"], .tabbar [data-act="tab"][data-id="me"]').first().click();
  await page.locator('[data-act="edit-profile"]').first().click();
  await expect(page.locator('[data-city-input="edit"]')).toBeVisible({ timeout: 30_000 });
}
async function typeEditCity(page, q) {
  const inp = page.locator('[data-city-input="edit"]');
  await inp.fill(q);
  await inp.dispatchEvent("input");
}

test("signup: a non-Utah city is refused with the Utah message, nothing is created", async ({ page }) => {
  await openSignup(page);
  const u = "ut_out_" + (Date.now() % 100000);
  await fillSignupExceptCity(page, u);
  // The small "Utah only" hint sits next to the "Where do you live?" label.
  await expect(page.locator('.label', { hasText: "Where do you live?" }).locator('[data-testid="utah-hint"]')).toHaveText("Utah only");
  const inp = page.locator('[data-city-input="signup"]');
  await inp.fill("austin, tx");
  await page.locator('[data-city-results="signup"] [data-act="city-pick"][data-label="Austin, TX"]').first().click();
  await expect(page.locator('[data-city-err="signup"]')).toContainText(MSG);
  await expect(page.locator('[data-testid="signup-city"]')).toHaveCount(0);
  await page.locator('[data-city-err="signup"]').evaluate((e) => e.scrollIntoView({ block: "center" }));
  await shot(page, "signup-block");
  // An unlisted town outside Utah ("Use ...") is refused the same way.
  await inp.fill("Tinyville, CA");
  await page.locator('[data-city-results="signup"] [data-act="city-pick"][data-label="Tinyville, CA"]').first().click();
  await expect(page.locator('[data-city-err="signup"]')).toContainText(MSG);
  let sent = 0;
  page.on("request", (r) => { if (r.url().includes("/api/signup")) sent++; });
  await page.locator('[data-act="signup"]').click();
  await expect(page.locator(".err", { hasText: "Pick the city you live in." })).toBeVisible();
  expect(sent).toBe(0);
  expect((await page.request.post("/api/login", { data: { username: u, password: "test-pass-123" } })).status()).toBe(401);
});

test("signup: the server refuses a non-Utah location even if the app is bypassed", async ({ page }) => {
  const u = "ut_api_" + (Date.now() % 100000);
  const res = await page.request.post("/api/signup", { data: { username: u, email: u + "@example.com", password: "test-pass-123", name: "Utah QA", age: 26, dateOfBirth: "2000-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Los Angeles, CA", gender: "female", interestedIn: ["everyone"], meetIntent: "both" } });
  expect(res.status(), await res.text()).toBe(403);
  const body = await res.json();
  expect(body.error).toBe(MSG);
  expect(body.code).toBe("utah_only");
  expect((await page.request.post("/api/login", { data: { username: u, password: "test-pass-123" } })).status()).toBe(401);
});

test("signup: a Utah city (listed or unlisted town) finishes signup", async ({ page }) => {
  await openSignup(page);
  const u = "ut_in_" + (Date.now() % 100000);
  await fillSignupExceptCity(page, u);
  const inp = page.locator('[data-city-input="signup"]');
  await inp.fill("Kamas, Utah");
  await page.locator('[data-city-results="signup"] [data-act="city-pick"][data-label="Kamas, UT"]').first().click();
  await expect(page.locator('[data-testid="signup-city"]')).toContainText("Kamas, UT");
  const resp = page.waitForResponse((r) => r.url().includes("/api/signup"));
  await page.locator('[data-act="signup"]').click();
  expect((await resp).status()).toBe(200);
  await expect(page.locator('[data-act="onboard-next"]')).toBeVisible({ timeout: 30_000 });
  const me = await (await page.request.get("/api/me")).json();
  expect(me.user.homeLocation).toBe("Kamas, UT");
});

test("profile edit: changing the home city to somewhere outside Utah is blocked", async ({ page }) => {
  const u = "ut_edit_" + (Date.now() % 100000);
  await apiSignup(page, u, "Provo, UT");
  await openEditProfile(page);
  await expect(page.locator('[data-city-input="edit"]')).toHaveValue("Provo, UT");
  // The small "Utah only" hint sits next to the "Home city" label.
  await expect(page.locator('.label', { hasText: "Home city" }).locator('[data-testid="utah-hint"]')).toHaveText("Utah only");
  await typeEditCity(page, "los angeles");
  await page.locator('[data-city-results="edit"] [data-act="city-pick"][data-label="Los Angeles, CA"]').first().click();
  await expect(page.locator('[data-city-err="edit"]')).toContainText(MSG);
  await page.locator('[data-city-err="edit"]').evaluate((e) => e.scrollIntoView({ block: "center" }));
  await shot(page, "profile-edit-block");
  // Typing a non-Utah place by hand and saving is refused too (the app says why; the server enforces it).
  await page.locator('[data-city-input="edit"]').fill("Reno, NV");
  const put = page.waitForResponse((r) => r.url().includes("/api/me") && r.request().method() === "PUT", { timeout: 5000 }).catch(() => null);
  await page.locator('[data-act="save-profile"]').first().click();
  await expect(page.locator(".err", { hasText: MSG }).first()).toBeVisible();
  expect(await put).toBeNull(); // the app refused before sending
  await page.locator(".err", { hasText: MSG }).first().evaluate((e) => e.scrollIntoView({ block: "center" }));
  await shot(page, "profile-edit-save-block");
  const me = await (await page.request.get("/api/me")).json();
  expect(me.user.homeLocation).toBe("Provo, UT");
  // The server refuses it as well.
  const r = await page.request.put("/api/me", { data: { homeLocation: "Reno, NV" } });
  expect(r.status()).toBe(403);
  expect((await r.json()).code).toBe("utah_only");
  // A Utah city still works.
  await openEditProfile(page);
  await typeEditCity(page, "orem");
  await page.locator('[data-city-results="edit"] [data-act="city-pick"][data-label="Orem, UT"]').first().click();
  await expect(page.locator('[data-city-input="edit"]')).toHaveValue("Orem, UT");
  const ok = page.waitForResponse((r) => r.url().includes("/api/me") && r.request().method() === "PUT");
  await page.locator('[data-act="save-profile"]').first().click();
  expect((await ok).status()).toBe(200);
  expect((await (await page.request.get("/api/me")).json()).user.homeLocation).toBe("Orem, UT");
});

test("existing member outside Utah: still uses the app and saves the profile, can't pick another non-Utah place", async ({ page }) => {
  const u = "ut_legacy_" + (Date.now() % 100000);
  await apiSignup(page, u, "Provo, UT");
  setLocation(u, "Beaumont, CA");
  // Log in fresh, like a returning member.
  await page.context().clearCookies();
  await page.goto("/");
  const login = await page.request.post("/api/login", { data: { username: u, password: "qa-pass-1234" } });
  expect(login.status()).toBe(200);
  await openEditProfile(page);
  await expect(page.locator('[data-city-input="edit"]')).toHaveValue("Beaumont, CA");
  // Saving other changes with their existing location works.
  await page.locator('[data-field="editBio"]').fill("Still raving from SoCal.");
  const saved = page.waitForResponse((r) => r.url().includes("/api/me") && r.request().method() === "PUT");
  await page.locator('[data-act="save-profile"]').first().click();
  expect((await saved).status()).toBe(200);
  let me = (await (await page.request.get("/api/me")).json()).user;
  expect(me.bio).toBe("Still raving from SoCal.");
  expect(me.homeLocation).toBe("Beaumont, CA");
  // Another non-Utah place is refused.
  await openEditProfile(page);
  await typeEditCity(page, "san diego");
  await page.locator('[data-city-results="edit"] [data-act="city-pick"][data-label="San Diego, CA"]').first().click();
  await expect(page.locator('[data-city-err="edit"]')).toContainText(MSG);
  await shot(page, "profile-edit-block-existing-member");
  const r = await page.request.put("/api/me", { data: { homeLocation: "San Diego, CA" } });
  expect(r.status()).toBe(403);
  me = (await (await page.request.get("/api/me")).json()).user;
  expect(me.homeLocation).toBe("Beaumont, CA");
  // The rest of the app still opens for them.
  expect((await page.request.get("/api/discover")).status()).toBeLessThan(500);
});
