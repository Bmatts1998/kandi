"use strict";

// Tap your spot on the venue map from anywhere, and choose who can see it (Find My Crew v2).
// Demo accounts only: nova (me), hex (a match), riot (a stranger who is also going).
// Runs in both navs (classic and Nav v2) against the same show.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");

const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const EV = "spot-anywhere-e2e";

// The app server (see playwright.config.js) runs on data/kandi.sqlite. Other test files in this run can leave
// KANDI_SQLITE_PATH pointing at a deleted temp dir, so open the server's file by path, not through the env.
function seedShowDay() {
  const db = new DatabaseSync(path.join(__dirname, "..", "data", "kandi.sqlite"));
  db.exec("PRAGMA busy_timeout = 8000");
  try {
    const id = (u) => db.prepare(`SELECT id FROM users WHERE username=?`).get(u).id;
    const U = { nova: id("nova"), hex: id("hex"), riot: id("riot") };
    const now = Date.now(), H = 3600e3;
    db.prepare(`DELETE FROM events WHERE id=?`).run(EV);
    db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key, category, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(EV, "Spot test night", "Magna", "Tonight", "Saltair", "12408 W Saltair Dr, Magna, UT 84044", new Date(now - 2 * H).toISOString(), new Date(now + 4 * H).toISOString(), "key-" + EV, "rave", "active");
    for (const n of Object.keys(U)) {
      db.prepare(`DELETE FROM event_going WHERE user_id=? AND event_id=?`).run(U[n], EV);
      db.prepare(`INSERT INTO event_going (user_id, event_id, event_key) VALUES (?,?,?)`).run(U[n], EV, "key-" + EV);
    }
    for (const t of ["crew_show_status", "crew_show_pins", "crew_show_audience"]) db.prepare(`DELETE FROM ${t} WHERE event_id=?`).run(EV);
    db.prepare(`DELETE FROM blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)`).run(U.nova, U.riot, U.riot, U.nova);
    const [a, b] = U.nova < U.hex ? [U.nova, U.hex] : [U.hex, U.nova];
    if (!db.prepare(`SELECT id FROM matches WHERE a_id=? AND b_id=?`).get(a, b)) db.prepare(`INSERT INTO matches (a_id, b_id) VALUES (?,?)`).run(a, b);
    // nova and riot are strangers
    for (const [x, y] of [[U.nova, U.riot], [U.riot, U.nova]]) db.prepare(`DELETE FROM follows WHERE follower_id=? AND following_id=?`).run(x, y);
    const [c, d] = U.nova < U.riot ? [U.nova, U.riot] : [U.riot, U.nova];
    db.prepare(`DELETE FROM matches WHERE a_id=? AND b_id=?`).run(c, d);
  } finally { db.close(); }
}

async function login(page, user, query) {
  await page.goto("/" + query);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.locator('[data-field="user"]').fill(user);
  await page.locator('[data-field="pass"]').fill("plur-demo");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
}
async function openZones(page) {
  await page.locator('.tabbar [data-id="map"]').click();
  await expect(page.locator(".cm-host")).toBeVisible();
  await expect.poll(() => page.evaluate(() => Boolean(window.KandiCrewMap && window.KandiCrewMap._debug().places)), { timeout: 30_000 }).toBeTruthy();
  // The test hook keeps one event per venue, so if another show at the same venue is listed first,
  // open that row's floor plan (same venue map) instead of failing to open anything.
  await page.evaluate(async (id) => {
    const CM = window.KandiCrewMap;
    CM._openZones(id);
    if (document.querySelector(".cm-vz")) return;
    const d = await (await fetch("/api/show-crew/map")).json();
    const ev = (d.shows || []).find((s) => s.event && s.event.id === id);
    const vid = ev && ev.venue && ev.venue.id;
    const other = vid && (d.shows || []).find((s) => s.venue && s.venue.id === vid);
    if (other) CM._openZones(other.event.id);
  }, EV);
  await expect(page.locator(".cm-vz .vz-z").first()).toBeVisible({ timeout: 20_000 });
}
const zone = (page, label) => page.locator(".cm-vz g.vz-z", { hasText: label }).first();

for (const [mode, query] of [["classic nav", ""], ["Nav v2", "?nav=v2"]]) {
  test.describe(`Tap your spot (${mode}, iPhone WebKit)`, () => {
    test.beforeAll(() => { seedShowDay(); });

    test("tapping a zone asks who can see it, shows my pin, moves in one tap, and stops", async ({ page }) => {
      await login(page, "nova", query);
      await openZones(page);
      // Before: nothing selected, and the zones are real buttons.
      await expect(page.locator(".vz-z.mine")).toHaveCount(0);
      await expect(zone(page, "Rail")).toHaveAttribute("role", "button");

      await zone(page, "Rail").click();
      const sheet = page.locator(".sc-sheet");
      await expect(sheet).toContainText("Who can see where you are?");
      await expect(sheet.locator(".sc-spot-at")).toContainText("Rail");
      for (const label of [/Anyone at this show/, /Friends & matches/, /Matches/, /Friends \(/, /Only people I pick/]) await expect(sheet.getByRole("button", { name: label })).toBeVisible();
      await sheet.getByRole("button", { name: /Anyone at this show/ }).click();
      await expect(sheet.locator(".sc-public")).toContainText("Never your exact location");
      await expect(sheet.getByRole("button", { name: "Until the show ends" })).toHaveCount(0); // public always has a timer
      await sheet.getByRole("button", { name: "Share my spot" }).click();

      await expect(page.locator(".vz-z.mine")).toContainText("Rail");
      await expect(page.locator(".vz-you")).toBeVisible();
      await expect(page.locator(".vz-status")).toContainText("Everyone going to this show can see this");

      // Moving it is one tap, no sheet, and keeps who can see it.
      await zone(page, "Bar").click();
      await expect(page.locator(".vz-z.mine")).toContainText("Bar");
      await expect(page.locator(".sc-sheet")).toHaveCount(0);
      await expect(page.locator(".vz-status")).toContainText("Everyone going to this show can see this");

      // A stranger going to the same show sees nova on the Bar, by first name and zone only.
      const other = await page.context().browser().newContext({ ...test.info().project.use });
      const rp = await other.newPage();
      await login(rp, "riot", query);
      await openZones(rp);
      await expect(rp.locator(".cm-vz")).toContainText("1 sharing with everyone");
      await expect(rp.locator(".vz-av").filter({ hasText: "Nova" })).toBeVisible();
      const snap = await rp.evaluate(async (id) => JSON.stringify((await (await fetch("/api/show-crew/" + id)).json()).here), EV);
      expect(snap).not.toMatch(/"(lat|lng|username|accuracy)"/);

      // Change who: only matches. The stranger no longer sees nova.
      await page.locator('[data-cm="vz-who"]').click();
      await page.locator(".sc-sheet").getByRole("button", { name: /^Matches/ }).click();
      await page.locator(".sc-sheet").getByRole("button", { name: "Share my spot" }).click();
      await expect(page.locator(".vz-status")).toContainText("Your matches here can see this");
      await rp.reload();
      await expect(rp.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
      const after = await rp.evaluate(async (id) => (await (await fetch("/api/show-crew/" + id)).json()).here.length, EV);
      expect(after).toBe(0);

      // Stop clears it right away.
      await page.locator('[data-cm="vz-stop"]').click();
      await expect(page.locator(".vz-z.mine")).toHaveCount(0);
      await expect(page.locator(".vz-status")).toHaveCount(0);
      await other.close();
    });

    test("the Find My Crew screen and the spot pill use the same step, from any page", async ({ page }) => {
      seedShowDay();
      await login(page, "nova", query);
      // Any page: Discover. The pill asks where you are.
      await page.locator('.tabbar [data-id="discover"]').click();
      const pill = page.locator(".sc-pill-ask");
      await expect(pill).toContainText("Where are you?", { timeout: 20_000 });
      await pill.locator(".sc-pill-main").click();
      await expect(page.locator(".sp-plan")).toBeVisible();
      await page.locator(".sp-z", { hasText: "Dance floor" }).first().click();
      const sheet = page.locator(".sc-sheet");
      await expect(sheet).toContainText("Who can see where you are?");
      await sheet.getByRole("button", { name: /Only people I pick/ }).click();
      await expect(sheet.getByRole("button", { name: "Share my spot" })).toBeDisabled();
      await expect(sheet.getByRole("button", { name: "Invite friends to add them" })).toBeVisible();
      // Invite opens the normal invite screen, and the sheet comes back where it was.
      await sheet.getByRole("button", { name: "Invite friends to add them" }).click();
      await expect(page.getByRole("button", { name: /Share invite/ })).toBeVisible();
      await expect(page.locator(".sc-sheet")).toHaveCount(0);
      await page.locator('.overlay [data-act="close"]').first().click();
      await expect(page.locator(".sc-sheet")).toContainText("Who can see where you are?");
      await expect(page.locator(".sc-sheet .sc-pick").first()).toBeVisible();
      await page.locator(".sc-sheet .sc-pick").first().click();
      await page.locator(".sc-sheet").getByRole("button", { name: "Share my spot" }).click();
      await expect(page.locator(".sp-status")).toContainText("Dance floor");
      await expect(page.locator(".sp-status")).toContainText("Only 1 person you picked");
      // Back on another page, the pill shows the spot with a one-tap Stop.
      await page.locator('.header [data-act="close"]').first().click();
      await page.locator('.tabbar [data-id="discover"]').click();
      const spotPill = page.locator(".sc-pill-spot");
      await expect(spotPill).toContainText("You're at Dance floor");
      await spotPill.getByRole("button", { name: /Stop/ }).click();
      await expect(page.locator(".sc-pill-ask")).toBeVisible();
    });

    test("Back to map and the Map tab leave the venue floor plan for the city map", async ({ page }) => {
      seedShowDay();
      await login(page, "nova", query);
      await openZones(page);
      const back = page.getByRole("button", { name: "Back to map" });
      await expect(back).toBeVisible();
      await expect(back).toHaveText("← Back to map");
      await back.click();
      await expect(page.locator(".cm-vz")).toHaveCount(0);
      await expect(page.locator(".cm-host")).toBeVisible();
      expect(await page.evaluate(() => window.KandiCrewMap._debug().zones)).toBeFalsy();

      await openZones(page);
      await expect(page.locator(".cm-vz")).toBeVisible();
      await page.locator('.tabbar [data-id="map"]').click();
      await expect(page.locator(".cm-vz")).toHaveCount(0);
      await expect(page.locator(".cm-host")).toBeVisible();
      expect(await page.evaluate(() => window.KandiCrewMap._debug().zones)).toBeFalsy();
    });
  });
}
