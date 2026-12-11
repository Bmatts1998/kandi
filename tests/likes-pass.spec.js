"use strict";

// Likes You: "Pass" removes the card, persists on the server, and updates the badge.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

test("Likes You: Pass removes the card, drops the badge, and stays gone after reload", async ({ page }) => {
  const username = "pass_t_" + (Date.now() % 1000000);
  const res = await page.request.post("/api/signup", { data: { username, email: username + "@example.com", password: "qa-pass-1234", name: "Pass Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "male", interestedIn: ["everyone"] } });
  expect(res.ok()).toBeTruthy();
  await page.request.put("/api/me", { data: { vibes: ["dubstep"], looking: ["dates"], homeLocation: "Provo, UT", prompts: [{ id: "p1", q: "My go-to set is...", a: "bass" }] } });

  const before = await (await page.request.get("/api/likes-received")).json();
  expect(before.locked).toBeFalsy();
  expect(before.count).toBe(2); // two seeded demo likers

  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  await page.locator('.tabbar [data-id="likes"], .tabbar [data-act="tab"][data-id="likes"]').first().click();
  const passBtns = page.locator('button[data-act="pass"]');
  await expect(passBtns).toHaveCount(2);
  await expect(page.locator(".tabbar .badge")).toHaveText("2");

  await passBtns.first().click();
  await expect(passBtns).toHaveCount(1);
  await expect(page.locator(".tabbar .badge")).toHaveText("1");
  const mid = await (await page.request.get("/api/likes-received")).json();
  expect(mid.count).toBe(1);

  await page.reload();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
  await page.locator('.tabbar [data-id="likes"]').first().click();
  await expect(page.locator('button[data-act="pass"]')).toHaveCount(1);

  await page.locator('button[data-act="pass"]').first().click();
  await expect(page.locator('button[data-act="pass"]')).toHaveCount(0);
  expect((await (await page.request.get("/api/likes-received")).json()).count).toBe(0);

  // Clean up the throwaway account.
  const del = await page.request.delete("/api/account", { data: { username, confirm: "DELETE" } });
  expect(del.ok()).toBeTruthy();
});
