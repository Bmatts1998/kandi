"use strict";

// "I am" / "Show me": signup, profile setup, one-time card, Discover line. 390px iPhone viewport, real API read-backs.
const fs = require("fs");
const path = require("path");
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

const SHOTS = process.env.GENDER_SHOTS_DIR || path.join(__dirname, "..", "..", "shots-gender-prefs");
fs.mkdirSync(SHOTS, { recursive: true });
const PW = "qa-pass-1234";
const uniq = () => Math.random().toString(36).slice(2, 8);

async function apiUser(page, username, extra = {}, profile = true) {
  const res = await page.request.post("/api/signup", {
    data: { username, email: username + "@example.com", password: PW, name: username, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", meetIntent: "dating", ...extra },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  if (profile) {
    const put = await page.request.put("/api/me", {
      data: { vibes: ["dubstep"], looking: ["date"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] },
    });
    expect(put.ok()).toBeTruthy();
  }
}
async function me(page) { return (await (await page.request.get("/api/me")).json()).user; }
async function logout(page) { await page.request.post("/api/logout", { data: {} }); }
async function loginUi(page, username, password = PW) {
  await page.goto("/");
  await page.locator('[data-field="user"]').fill(username);
  await page.locator('[data-field="pass"]').fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

test("signup: nothing preselected, Create account waits for both, saves exact values", async ({ page }) => {
  await page.goto("/");
  await page.locator('[data-act="show-signup"]').click();
  await expect(page.locator('[data-act="pick-iam"]').first()).toBeVisible();
  await expect(page.locator(".pick-btn.on")).toHaveCount(0);
  await expect(page.locator('[data-act="pick-iam"]')).toHaveCount(3);
  await expect(page.locator('[data-act="pick-showme"]')).toHaveCount(3);
  const labels = await page.locator(".pick-btn").allTextContents();
  expect(labels).toEqual(["Man", "Woman", "Non-binary", "Men", "Women", "Everyone"]);
  await expect(page.locator('[data-act="signup"]')).toBeDisabled();
  await page.locator('[data-act="pick-iam"][data-id="male"]').click();
  await expect(page.locator('[data-act="signup"]')).toBeDisabled();
  await page.locator('[data-act="pick-showme"][data-id="women"]').click();
  await expect(page.locator('[data-act="signup"]')).toBeEnabled();
  await page.locator(".pick-block").first().evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({ path: path.join(SHOTS, "signup-step-390.png") });
  // More options keeps the extra values available
  await page.locator('[data-act="iam-more"]').click();
  await expect(page.locator('.pick-more [data-act="pick-iam"]')).toHaveCount(4);
  // Finish a real signup through the UI
  const u = "gp" + uniq();
  await page.locator('[data-field="name"]').fill("GP Test");
  await page.locator('[data-field="dateOfBirth"]').fill("2001-01-15");
  await page.locator('[data-field="email"]').fill(u + "@example.com");
  await page.locator('[data-field="user"]').fill(u);
  await page.locator('[data-field="pass"]').fill(PW);
  await page.locator('[data-act="set-signup-intent"][data-id="dating"]').click();
  await page.locator('[data-act="toggle-agree-terms"]').check();
  // Home city is required on the Create account form.
  await page.locator('[data-city-input="signup"]').fill("provo");
  await page.locator('[data-city-results="signup"] [data-act="city-pick"][data-label="Provo, UT"]').first().click();
  await expect(page.locator('[data-testid="signup-city"]')).toContainText("Provo, UT");
  await page.locator('[data-act="signup"]').click();
  await expect(page.locator(".h2")).toBeVisible({ timeout: 20_000 });
  const saved = await me(page);
  expect(saved.gender).toBe("male");
  expect(saved.interestedIn).toEqual(["women"]);
});

test("signup answers never leak to the next person on the same device", async ({ page }) => {
  const u = "gl" + uniq();
  await apiUser(page, u, { gender: "female", interestedIn: ["men"] });
  await logout(page);
  await page.goto("/");
  await page.locator('[data-act="show-signup"]').click();
  await page.locator('[data-act="pick-iam"][data-id="female"]').click();
  await page.locator('[data-act="pick-showme"][data-id="men"]').click();
  await page.locator('[data-act="show-login"]').click();
  await page.locator('[data-field="user"]').fill(u);
  await page.locator('[data-field="pass"]').fill(PW);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  await page.locator('[data-act="tab"][data-id="you"]').click();
  await page.locator('[data-act="open-settings"]').first().click();
  await page.locator('[data-act="ask-logout"]').click();
  await page.locator('[data-act="confirm-ok"]').click();
  await page.locator('[data-act="show-signup"]').click();
  await expect(page.locator('[data-act="pick-iam"]').first()).toBeVisible();
  await expect(page.locator(".pick-btn.on")).toHaveCount(0);
  await expect(page.locator('[data-act="signup"]')).toBeDisabled();
});

test("profile setup: Continue waits for I am and Show me; picks save exactly", async ({ page }) => {
  const u = "go" + uniq();
  await apiUser(page, u, { homeLocation: "Salt Lake City, UT" }, false);
  await page.request.put("/api/me", { data: { vibes: ["dubstep"] } });
  await logout(page);
  await loginUi(page, u);
  await expect(page.locator('[data-act="onboard-next"]')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('[data-act="pick-iam"]').first()).toBeVisible();
  await expect(page.locator(".pick-btn.on")).toHaveCount(0);
  await page.locator('[data-act="toggle-look"]').first().click();
  await expect(page.locator('[data-act="onboard-next"]')).toBeDisabled();
  await page.locator('[data-act="pick-iam"][data-id="nonbinary"]').click();
  await expect(page.locator('[data-act="onboard-next"]')).toBeDisabled();
  await page.locator('[data-act="pick-showme"][data-id="everyone"]').click();
  await expect(page.locator('[data-act="onboard-next"]')).toBeEnabled();
  const saved = await me(page);
  expect(saved.gender).toBe("nonbinary");
  expect(saved.interestedIn).toEqual(["everyone"]);
});

test("one-time card: two taps save; Not now reappears next open; demo users never see it", async ({ page }) => {
  const a = "gc" + uniq();
  await apiUser(page, a);
  await logout(page);
  await loginUi(page, a);
  const card = page.locator('[data-testid="prefs-card"]');
  await clearNotices(page); // the one-time safety notice comes first; the card follows it
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.locator(".pick-btn.on")).toHaveCount(0);
  await expect(card.locator('[data-act="save-prefs"]')).toBeDisabled();
  await page.screenshot({ path: path.join(SHOTS, "one-time-card-390.png") });
  // dismiss: reappears next open while still blank
  await card.locator('[data-act="close"]').last().click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await clearNotices(page);
  await expect(page.locator('[data-testid="prefs-card"]')).toBeVisible({ timeout: 30_000 });
  // two taps + Save
  await page.locator('[data-testid="prefs-card"] [data-act="pick-iam"][data-id="female"]').click();
  await page.locator('[data-testid="prefs-card"] [data-act="pick-showme"][data-id="men"]').click();
  await expect(page.locator('[data-act="save-prefs"]')).toBeEnabled();
  await page.locator('[data-act="save-prefs"]').click();
  await expect(page.locator('[data-testid="prefs-card"]')).toHaveCount(0);
  const saved = await me(page);
  expect(saved.gender).toBe("female");
  expect(saved.interestedIn).toEqual(["men"]);
  await page.reload();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  await expect(page.locator('[data-testid="prefs-card"]')).toHaveCount(0);
  await logout(page);
  // demo example user: no card even though they are never asked
  await loginUi(page, "vesper", "plur-demo");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  await expect(page.locator('[data-testid="prefs-card"]')).toHaveCount(0);
});

test("Discover shows 'Showing you' and Change opens the Show me picker", async ({ page }) => {
  const u = "gd" + uniq();
  await apiUser(page, u, { gender: "female", interestedIn: ["men"] });
  await logout(page);
  await loginUi(page, u);
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  await expect(page.locator('[data-testid="prefs-card"]')).toHaveCount(0);
  await page.locator('[data-act="tab"][data-id="discover"]').click();
  const line = page.locator('[data-testid="showing-line"]');
  await expect(line).toContainText("Showing you: Men");
  await page.screenshot({ path: path.join(SHOTS, "discover-line-390.png") });
  await line.locator('[data-act="open-showme"]').click();
  await expect(page.locator('[data-testid="prefs-card"]')).toBeVisible();
  await expect(page.locator('[data-testid="prefs-card"] .pick-btn.on')).toHaveText("Men");
  await page.locator('[data-testid="prefs-card"] [data-act="pick-showme"][data-id="women"]').click();
  await expect(page.locator('[data-testid="prefs-card"]')).toHaveCount(0);
  await expect(page.locator('[data-testid="showing-line"]')).toContainText("Showing you: Women");
  expect((await me(page)).interestedIn).toEqual(["women"]);
  expect((await me(page)).gender).toBe("female");
});

test("profile edit: every gender option saves and reads back unchanged", async ({ page }) => {
  const u = "ge" + uniq();
  await apiUser(page, u, { gender: "male", interestedIn: ["women"] });
  for (const g of ["female", "male", "nonbinary", "trans", "agender", "intersex", "other"]) {
    const put = await page.request.put("/api/me", { data: { gender: g } });
    expect(put.ok()).toBeTruthy();
    expect((await me(page)).gender).toBe(g);
  }
});
