"use strict";

// Map tab venue card (e.g. Delta Center): the three buttons "Inside the venue", "Open crew" and "Directions"
// must each keep their label on one line, inside the button, and all three must be the same height,
// on a 390px-wide phone and a 360px-wide phone. Local demo accounts only (nova).
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const EV = "venue-card-buttons-e2e";

function seedDeltaShow() {
  const db = new DatabaseSync(path.join(__dirname, "..", "data", "kandi.sqlite"));
  db.exec("PRAGMA busy_timeout = 8000");
  try {
    const nova = db.prepare(`SELECT id FROM users WHERE username=?`).get("nova").id;
    const now = Date.now(), H = 3600e3;
    db.prepare(`DELETE FROM events WHERE id=?`).run(EV);
    db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key, category, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(EV, "Venue card test night", "Salt Lake City", "Tonight", "Delta Center", "301 W South Temple, Salt Lake City, UT 84101", new Date(now - 2 * H).toISOString(), new Date(now + 4 * H).toISOString(), "key-" + EV, "concert", "active");
    db.prepare(`DELETE FROM event_going WHERE user_id=? AND event_id=?`).run(nova, EV);
    db.prepare(`INSERT INTO event_going (user_id, event_id, event_key) VALUES (?,?,?)`).run(nova, EV, "key-" + EV);
  } finally { db.close(); }
}

async function login(page, user) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.locator('[data-field="user"]').fill(user);
  await page.locator('[data-field="pass"]').fill("plur-demo");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
}

async function openVenueCard(page) {
  await page.locator('.tabbar [data-id="map"]').click();
  await expect(page.locator(".cm-host")).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.KandiCrewMap && window.KandiCrewMap._debug().places)), { timeout: 30_000 }).toBeTruthy();
  // Zoom in on Delta Center with the map's test hook, then tap its venue pin, which opens the venue card.
  await expect(page.locator('.cm-host[data-ready="1"]')).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => window.KandiCrewMap._jump(-111.9011, 40.7683, 15));
  const delta = page.locator(".cm-venue-mk", { hasText: "Delta Center" }).first();
  await expect(delta).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1200);
  // Map markers are positioned by MapLibre transforms; a DOM click opens the card reliably.
  await delta.dispatchEvent("click");
  await expect(page.locator('.cm-card .cm-actions [data-cm="zones"]')).toBeVisible({ timeout: 15_000 });
  await expect(page.locator(".cm-card")).toHaveAttribute("aria-label", "Delta Center");
  await page.waitForTimeout(800);
}

// Per button: label line count, whether the text sticks out of the button (sides or top/bottom), height.
async function buttonChecks(page) {
  return page.evaluate(() => {
    const btns = [...document.querySelectorAll(".cm-card .cm-actions .btn")];
    return btns.map((b) => {
      const r = b.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(b);
      const rects = [...range.getClientRects()].filter((x) => x.width > 0 && x.height > 0);
      const lines = new Set(rects.map((x) => Math.round(x.top))).size;
      const left = Math.min(...rects.map((x) => x.left)), right = Math.max(...rects.map((x) => x.right));
      const top = Math.min(...rects.map((x) => x.top)), bottom = Math.max(...rects.map((x) => x.bottom));
      const inside = left >= r.left - 0.5 && right <= r.right + 0.5 && top >= r.top - 0.5 && bottom <= r.bottom + 0.5;
      const clipped = b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1;
      return { label: b.innerText.trim().replace(/\s+/g, " "), lines, inside, clipped, h: +r.height.toFixed(1) };
    });
  });
}

for (const [w, h] of [[390, 844], [360, 780]]) {
  test.describe(`Map venue card buttons at ${w}x${h}`, () => {
    test.use({ viewport: { width: w, height: h } });
    test.beforeAll(() => { seedDeltaShow(); });

    test("Inside the venue, Open crew and Directions each fit on one line inside their button, same height", async ({ page }) => {
      await login(page, "nova");
      await openVenueCard(page);
      const checks = await buttonChecks(page);
      expect(checks.map((c) => c.label)).toEqual(["Inside the venue", "Open crew", "Directions"]);
      for (const c of checks) {
        expect(c.lines, `${c.label}: label is on one line`).toBe(1);
        expect(c.inside, `${c.label}: label is inside the button`).toBe(true);
        expect(c.clipped, `${c.label}: label is not clipped`).toBe(false);
      }
      expect(new Set(checks.map((c) => c.h)).size, "all three buttons are the same height").toBe(1);
    });
  });
}
