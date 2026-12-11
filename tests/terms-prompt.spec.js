"use strict";

const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

const SCREENSHOT = path.join(__dirname, "..", "..", "terms-prompt-390x844.png");
const SQLITE = path.join(__dirname, "..", "data", "kandi.sqlite");

async function signup(page, username, name) {
  const res = await page.request.post("/api/signup", {
    data: {
      username,
      email: username + "@example.com",
      password: "qa-pass-1234",
      name,
      age: 25,
      dateOfBirth: "2001-01-15",
      zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"],
      meetIntent: "both",
    },
  });
  expect(res.ok(), await res.text()).toBeTruthy();
  await page.request.put("/api/me", {
    data: { vibes: ["dubstep"], looking: ["dates"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] },
  });
  return (await res.json()).user;
}

function setTermsVersion(username, version) {
  const db = new DatabaseSync(SQLITE);
  if (version == null) {
    db.prepare("UPDATE users SET terms_version=NULL, terms_accepted_at=NULL WHERE username=?").run(username);
  } else {
    db.prepare("UPDATE users SET terms_version=?, terms_accepted_at=? WHERE username=?").run(version, "2026-12-03T00:00:00.000Z", username);
  }
  const row = db.prepare("SELECT terms_version FROM users WHERE username=?").get(username);
  db.close();
  expect(row, "test user should exist in the local sqlite DB").toBeTruthy();
}

test.describe("terms re-accept prompt", () => {
  test("new signups are not prompted", async ({ page }) => {
    const username = "tnew_" + Date.now() % 100000;
    await signup(page, username, "New Terms");
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("terms-accept")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "We updated our Terms" })).toHaveCount(0);
  });

  test("stale terms show a non-blocking banner at launch; the banner opens the accept screen", async ({ page }) => {
    const username = "told_" + Date.now() % 100000;
    await signup(page, username, "Old Terms");
    setTermsVersion(username, "2026-12-03");
    await page.goto("/");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(page);
    const banner = page.getByTestId("terms-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("We updated our Terms — review and agree");
    // not blocked: the app is usable behind the banner and no full gate screen is up
    await expect(page.getByTestId("terms-accept")).toHaveCount(0);
    await page.screenshot({ path: SCREENSHOT, fullPage: true });
    await banner.getByTestId("terms-banner-open").click();
    const card = page.getByTestId("terms-accept");
    await expect(card).toBeVisible();
    await expect(card.getByRole("heading", { name: "We updated our Terms" })).toBeVisible();
    await expect(card).toContainText("We added a child-safety policy to our Terms of Service. Please read the updates and agree to keep using Raveheart.");
    await expect(card.locator('a[href="/terms"]')).toHaveText("Terms of Service");
    await expect(card.locator('a[href="/privacy"]')).toHaveText("Privacy Policy");
    await expect(card.locator('a[href="/acceptable-use"]')).toHaveText("Acceptable Use Policy");
    await card.getByRole("button", { name: "I agree" }).click();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("terms-accept")).toHaveCount(0);
    await expect(page.getByTestId("terms-banner")).toHaveCount(0);
  });

  test("a blocked action shows the gate screen, and after I agree the action goes through", async ({ page }) => {
    const username = "tact_" + Date.now() % 100000;
    await signup(page, username, "Old Terms");
    const before = await (await page.request.get("/api/discover")).json();
    const target = (before.people || [])[0];
    expect(target, "Discover should have a profile (seeded demos)").toBeTruthy();
    setTermsVersion(username, "2026-12-03");
    await page.goto("/?nav=v1");
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(page);
    await expect(page.getByTestId("terms-banner")).toBeVisible();
    await page.locator('.tabbar [data-id="discover"], .tab[data-id="discover"]').first().click();
    const likeBtn = page.locator('.disco-actions [data-act="want-like"], .float-actions [data-act="want-like"]').first();
    await expect(likeBtn).toBeVisible({ timeout: 20_000 });
    await likeBtn.click();
    // the like is blocked server side (403 terms_required), so the full gate screen appears
    const card = page.getByTestId("terms-accept");
    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".tabbar")).toHaveCount(0);
    await card.getByRole("button", { name: "I agree" }).click();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("terms-accept")).toHaveCount(0);
    // the like was replayed once the member agreed
    await expect.poll(async () => {
      const d = await (await page.request.get("/api/discover")).json();
      return (d.people || []).some((x) => Number(x.id) === Number(target.id));
    }, { timeout: 20_000 }).toBeFalsy();
  });

  test("demo accounts are not prompted", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    await page.locator('[data-field="user"]').fill("vesper");
    await page.locator('[data-field="pass"]').fill("plur-demo");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("terms-accept")).toHaveCount(0);
  });
});
