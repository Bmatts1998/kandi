"use strict";

// Nav v2 Shows: consecutive same-day shows share one orange outline; single days get none.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const SQLITE = process.env.KANDI_SQLITE_PATH || path.join(__dirname, "..", "data", "kandi.sqlite");
function insertShow(id, name, label, iso, category) {
  const db = new DatabaseSync(SQLITE);
  db.prepare(`INSERT OR REPLACE INTO events (id, name, city, date_label, venue, starts_at, ends_at, status, is_example, emoji, category, time_tba) VALUES (?,?,?,?,?,?,?,?,0,?,?,0)`)
    .run(id, name, "Salt Lake City", label, "The Depot", iso, new Date(new Date(iso).getTime() + 4 * 3600e3).toISOString(), "active", "🎶", category);
  db.close();
}

async function login(page, query = "") {
  await page.goto("/" + query);
  await page.locator('[data-field="user"]').fill("vesper");
  await page.locator('[data-field="pass"]').fill("plur-demo");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
}

test.describe("Shows same-day outline", () => {
  test.beforeAll(() => {
    insertShow("sdo-a", "Outline Test A", "Thu, Dec 30 · 7:30 PM", "2027-12-31T02:30:00Z", "concert");
    insertShow("sdo-b", "Outline Test B", "Thu, Dec 30 · 9:00 PM", "2027-12-31T04:00:00Z", "rave");
    insertShow("sdo-c", "Outline Test C", "Thu, Dec 30 · 9:30 PM", "2027-12-31T04:30:00Z", "rave");
  });

  test("v2 groups same-day rows in one orange outline", async ({ page }) => {
    await login(page, "?nav=v2");
    await page.locator('.tabbar [data-id="events"]').click();
    const group = page.locator(".show-day-group").filter({ hasText: "Outline Test A" });
    await expect(group).toHaveCount(1, { timeout: 20_000 });
    await expect(group.locator(".event-v2")).toHaveCount(3);
    const color = await group.evaluate((el) => getComputedStyle(el).borderTopColor);
    expect(color).toBe("rgb(255, 92, 0)");
    // Every group holds 2+ rows; single-day rows stay unwrapped.
    for (const n of await page.locator(".show-day-group").evaluateAll((els) => els.map((el) => el.querySelectorAll(".event-v2").length))) {
      expect(n).toBeGreaterThanOrEqual(2);
    }
    // Concerts filter: only A on that day is visible, so no outline around it.
    await page.locator('[data-act="event-cat"][data-id="concert"]').click();
    await expect(page.locator(".event-v2").filter({ hasText: "Outline Test A" })).toBeVisible();
    await expect(page.locator(".show-day-group").filter({ hasText: "Outline Test A" })).toHaveCount(0);
    // Raves filter: B and C still grouped.
    await page.locator('[data-act="event-cat"][data-id="rave"]').click();
    await expect(page.locator(".show-day-group").filter({ hasText: "Outline Test B" }).locator(".event-v2")).toHaveCount(2);
  });

  test("classic layout has no outline", async ({ page }) => {
    await login(page);
    await page.locator('.tabbar [data-id="events"]').click();
    await expect(page.locator(".event").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".show-day-group")).toHaveCount(0);
  });
});
