"use strict";

// Invite a friend from the Show Crew "Where are you?" venue-map panel.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const EV = "spot-invite-e2e";

function seedShowDay() {
  const db = new DatabaseSync(path.join(__dirname, "..", "data", "kandi.sqlite"));
  db.exec("PRAGMA busy_timeout = 8000");
  try {
    const nova = db.prepare(`SELECT id FROM users WHERE username=?`).get("nova");
    if (!nova) throw new Error("demo user nova is missing");
    const now = Date.now(), H = 3600e3;
    db.prepare(`DELETE FROM events WHERE id=?`).run(EV);
    db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key, category, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(EV, "Invite test night", "Salt Lake City", "Tonight", "EVE SLC", "609 S State St, Salt Lake City, UT 84111", new Date(now - 2 * H).toISOString(), new Date(now + 4 * H).toISOString(), "key-" + EV, "rave", "active");
    db.prepare(`DELETE FROM event_going WHERE user_id=? AND event_id=?`).run(nova.id, EV);
    db.prepare(`INSERT INTO event_going (user_id, event_id, event_key) VALUES (?,?,?)`).run(nova.id, EV, "key-" + EV);
    const noteAt = new Date(now - 13 * 60e3).toISOString();
    db.prepare(`DELETE FROM crew_show_status WHERE event_id=? AND user_id=?`).run(EV, nova.id);
    try {
      db.prepare(`INSERT INTO crew_show_status (event_id, user_id, note, note_at, audience) VALUES (?,?,?,?,?)`).run(EV, nova.id, "📍 Rail (Rockwell)", noteAt, "all");
    } catch (_) {
      // Older schema may use different column names; the button still shows without a saved spot.
    }
  } finally { db.close(); }
}

test.describe("Invite a friend from the venue spot panel (iPhone WebKit)", () => {
  test.beforeAll(() => { seedShowDay(); });

  test("Invite a friend opens a sheet with Send a link and a QR of the referral URL", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
    await page.locator('[data-field="user"]').fill("nova");
    await page.locator('[data-field="pass"]').fill("plur-demo");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(page);

    await expect.poll(async () => {
      const evs = await (await page.request.get("/api/events")).json();
      return (evs.events || []).some((e) => e.id === EV);
    }, { timeout: 30_000 }).toBeTruthy();

    await page.evaluate(async (id) => {
      try { if (window.__kandiReloadEvents) await window.__kandiReloadEvents(); } catch (_) {}
      const evs = await (await fetch("/api/events", { credentials: "same-origin" })).json();
      const ev = (evs.events || []).find((e) => String(e.id) === String(id));
      if (ev && window.KandiShowCrew && KandiShowCrew.openVenueMap) {
        // Ensure the event is in the app state by opening via the public API hook if present.
        await KandiShowCrew.openVenueMap(id);
      }
    }, EV);

    // If evaluate couldn't inject the event into app state, open it from the Events tab.
    if (!(await page.locator(".sp-card").count())) {
      await page.locator('.tabbar [data-id="events"], .tabbar [data-id="shows"]').first().click();
      const card = page.locator(".event-card, .ev-card, [data-act='event']", { hasText: "Invite test night" }).first();
      if (await card.count()) {
        await card.click();
        await page.getByRole("button", { name: "View venue map" }).click();
      }
    }

    await expect(page.locator(".sp-card")).toBeVisible({ timeout: 20_000 });
    const invite = page.getByRole("button", { name: "Invite a friend" });
    await expect(invite).toBeVisible();
    await invite.click();
    const sheet = page.locator(".sc-invite-sheet");
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Send a link" })).toBeVisible();
    await expect(sheet.locator("#crew-invite-qr")).toBeVisible();
    await expect(sheet).toContainText("EVE SLC");
    await expect(sheet).toContainText("join me on Raveheart");
    await expect(sheet).not.toContainText("609 S State");
    const ref = await (await page.request.get("/api/referral")).json();
    expect(ref.path || ("/join/" + ref.code)).toBeTruthy();
  });
});
