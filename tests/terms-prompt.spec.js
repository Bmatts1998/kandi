"use strict";

const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { test, expect } = require("@playwright/test");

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
      acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"],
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

  test("stale terms show a blocking prompt that hides after I agree", async ({ page }) => {
    const username = "told_" + Date.now() % 100000;
    await signup(page, username, "Old Terms");
    setTermsVersion(username, "2026-12-03");
    await page.goto("/");
    const card = page.getByTestId("terms-accept");
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card.getByRole("heading", { name: "We updated our Terms" })).toBeVisible();
    await expect(card).toContainText("We added a child-safety policy to our Terms of Service. Please read the updates and agree to keep using Raveheart.");
    await expect(card.locator('a[href="/terms"]')).toHaveText("Terms of Service");
    await expect(card.locator('a[href="/privacy"]')).toHaveText("Privacy Policy");
    await expect(card.locator('a[href="/acceptable-use"]')).toHaveText("Acceptable Use Policy");
    await expect(page.locator(".tabbar")).toHaveCount(0);
    await page.screenshot({ path: SCREENSHOT, fullPage: true });
    await card.getByRole("button", { name: "I agree" }).click();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("terms-accept")).toHaveCount(0);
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
