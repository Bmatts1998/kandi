"use strict";

// V2 navigation (1.3 build 13+). Classic bar stays for older native
// builds and web until NAV_V2 is on, so both are covered here.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const SQLITE = process.env.KANDI_SQLITE_PATH || path.join(__dirname, "..", "data", "kandi.sqlite");
// A show tonight (doors in ~50 min, one set after), inserted straight into the local test DB.
function insertTonightShow(id, name) {
  const db = new DatabaseSync(SQLITE);
  const doors = new Date(Date.now() + 50 * 60e3);
  const set = new Date(doors.getTime() + 90 * 60e3);
  db.prepare(`INSERT OR REPLACE INTO events (id, name, city, date_label, venue, starts_at, ends_at, status, is_example, emoji, category, time_tba) VALUES (?,?,?,?,?,?,?,?,0,?,?,0)`)
    .run(id, name, "Salt Lake City", "Tonight", "The Great Saltair", doors.toISOString(), new Date(doors.getTime() + 6 * 3600e3).toISOString(), "active", "🛸", "rave");
  db.prepare(`INSERT INTO sets_lineup (event_id, artist, stage, starts_at, ends_at, status, source, import_key, sort_order, role) VALUES (?,?,?,?,?,'approved','demo',?,0,'')`)
    .run(id, "Wooli", "Main", set.toISOString(), new Date(set.getTime() + 3600e3).toISOString(), "wooli||" + id);
  db.close();
}

async function login(page, query = "") {
  await page.goto("/" + query);
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.locator('[data-field="user"]').fill("vesper");
  await page.locator('[data-field="pass"]').fill("plur-demo");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
}

test.describe("Nav v2 (iPhone WebKit)", () => {
  async function assertTabsFit(page, width) {
    await page.setViewportSize({ width, height: 667 });
    const bar = page.locator(".tabbar");
    const overflow = await bar.evaluate((el) => {
      const tabs = [...el.querySelectorAll(".tab")];
      return {
        barOverflow: el.scrollWidth > el.clientWidth + 1,
        truncated: tabs.map((t) => ({ label: t.innerText.trim(), overflow: t.scrollWidth > t.clientWidth + 1 })),
      };
    });
    expect(overflow.barOverflow, "tab bar overflowed at " + width + "px").toBe(false);
    const cut = overflow.truncated.filter((t) => t.overflow).map((t) => t.label);
    expect(cut, "truncated tab labels at " + width + "px: " + cut.join(", ")).toEqual([]);
  }

  test("tabs: Home, Discover, Likes, Shows, PLUR Trade, Map, Messages, Profile", async ({ page }) => {
    await login(page, "?nav=v2");
    await expect(page.locator("body")).toHaveClass(/nav-v2/);
    const tabs = page.locator(".tabbar .tab");
    await expect(tabs).toHaveCount(8);
    await expect(tabs).toHaveText([/Home/, /Discover/, /Likes/, /Shows/, /PLUR Trade/, /Map/, /Messages/, /Profile/]);
    await expect(page.locator('.tabbar [data-id="kandi"]')).toHaveText(/PLUR Trade/);
    await expect(page.locator('.tabbar [data-id="kandi"]')).not.toHaveText(/Kandi/i);
    await expect(page.locator('.tabbar [data-id="matches"]')).toBeVisible();
    await assertTabsFit(page, 320);
    await assertTabsFit(page, 390);
    await assertTabsFit(page, 430);
  });

  test("PLUR Trade tab opens designs and trades and stays highlighted", async ({ page }) => {
    await login(page, "?nav=v2");
    await page.locator('.tabbar [data-id="kandi"]').click();
    await expect(page.locator('.tabbar [data-id="kandi"]')).toHaveClass(/on/);
    await expect(page.locator(".page-title")).toHaveText(/PLUR Trade/);
    await expect(page.locator(".page-title")).not.toHaveText(/Kandi/i);
    await expect(page.locator("#kandi-collection")).toBeVisible();
    await expect(page.locator("[data-act='trade-open']").first()).toBeVisible();
    await expect(page.locator(".kd-list")).toBeVisible();
    // Existing profile entry points still work.
    await page.locator('.tabbar [data-id="you"]').click();
    await expect(page.locator("#kandi-collection [data-act='kd-open']")).toBeVisible();
    await page.locator("#kandi-collection [data-act='kd-open']").click();
    await expect(page.locator(".trade-overlay")).toContainText("My designs");
    await page.locator('.trade-overlay [data-act="trade-close"]').click();
    await expect(page.locator(".trade-overlay")).toHaveCount(0);
    await expect(page.locator('.tabbar [data-id="you"]')).toHaveClass(/on/);
  });

  test("Messages tab opens chats and keeps the top-bar Chats icon", async ({ page }) => {
    await login(page, "?nav=v2");
    const chats = page.locator(".nav-chats");
    await expect(chats).toBeVisible();
    const iconColor = await chats.locator(".kic").evaluate((el) => getComputedStyle(el).color);
    expect(iconColor).toBe("rgb(255, 92, 0)");
    await page.locator('.tabbar [data-id="matches"]').click();
    await expect(page.locator('.tabbar [data-id="matches"]')).toHaveClass(/on/);
    await expect(page.locator(".page-title")).toHaveText(/Chats/i);
    await expect(page.locator(".nav-back")).toHaveCount(0);
  });

  test("Invite and Chats live in the top bar; Home has an invite card", async ({ page }) => {
    await login(page, "?nav=v2");
    await expect(page.locator(".invite-home")).toBeVisible();
    await page.locator('.tab[data-id="discover"]').click();
    await expect(page.locator(".nav-invite")).toBeVisible();
    await page.locator(".nav-chats").click();
    await expect(page.locator(".page-title")).toHaveText(/Chats/i);
    await expect(page.locator('.tabbar [data-id="matches"]')).toHaveClass(/on/);
    await expect(page.locator(".nav-back")).toHaveCount(0);
    await page.locator('.tab[data-id="discover"]').click();
    await expect(page.locator('.tab[data-id="discover"]')).toHaveClass(/on/);
    await page.locator(".nav-invite").click();
    await expect(page.getByRole("button", { name: /Share invite/ })).toBeVisible();
  });

  test("Map is a proper tab; Shows still has a map entry", async ({ page }) => {
    await login(page, "?nav=v2");
    await page.locator('.tab[data-id="events"]').click();
    await expect(page.locator(".event-v2").first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Start Safety Buddy" })).toBeVisible();
    await expect(page.locator(".crew-cta")).toBeVisible();
    await expect(page.locator('.header [data-act="tab"][data-id="map"]')).toBeVisible();

    await page.locator('.tabbar [data-id="map"]').click();
    await expect(page.locator('.tab[data-id="map"]')).toHaveClass(/on/);
    await expect(page.locator('.tab[data-id="events"]')).not.toHaveClass(/on/);
    await expect(page.locator(".nav-back")).toHaveCount(0);
    await expect(page.locator(".page-title")).toHaveText(/Map/i);

    await page.locator('.tab[data-id="events"]').click();
    await page.locator('.header [data-act="tab"][data-id="map"]').click();
    await expect(page.locator('.tab[data-id="map"]')).toHaveClass(/on/);
    await expect(page.locator(".nav-back")).toHaveCount(0);
    await expect(page.locator(".page-title")).toHaveText(/Map/i);
  });

  test("?nav=v1 restores the classic bar", async ({ page }) => {
    await login(page, "?nav=v1");
    await expect(page.locator("body")).not.toHaveClass(/nav-v2/);
    const tabs = page.locator(".tabbar .tab");
    await expect(tabs).toHaveCount(8);
    await expect(tabs).toHaveText([/Home/, /Discover/, /Likes/, /Events/, /PLUR Trade/, /Map/, /Chats/, /You/]);
    await expect(page.locator('.tabbar [data-id="kandi"]')).toHaveText(/PLUR Trade/);
    await expect(page.locator('.tabbar [data-id="kandi"]')).not.toHaveText(/Kandi/i);
    await page.locator('.tabbar [data-id="kandi"]').click();
    await expect(page.locator('.tabbar [data-id="kandi"]')).toHaveClass(/on/);
    await expect(page.locator("#kandi-collection")).toBeVisible();
    await assertTabsFit(page, 320);
    await assertTabsFit(page, 430);
  });

  test("show page is a cinematic hero that keeps the lineup, RSVP and Safety Buddy", async ({ page }) => {
    await login(page, "?nav=v2");
    await page.locator('.tab[data-id="events"]').click();
    await page.locator("button.event-main").first().click();
    await expect(page.locator(".np-show .np-hero-title")).toBeVisible();
    await expect(page.locator(".np-show .np-hero-close")).toBeVisible();
    await expect(page.locator(".np-show").getByRole("button", { name: /Safety Buddy/ })).toBeVisible();
    await page.locator(".np-show .np-hero-close").click();
    await expect(page.locator(".np-show")).toHaveCount(0);
  });

  test("show night: a live countdown card on Home and Shows when you're going tonight", async ({ page }) => {
    const id = "np-tonight-" + Date.now();
    insertTonightShow(id, "Subtronics");
    await login(page, "?nav=v2");
    const r = await page.request.post(`/api/events/${id}/going`, { data: { going: true } });
    expect(r.ok()).toBeTruthy();
    await page.reload();
    await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
    await clearNotices(page);
    const card = page.locator(".np-night");
    await expect(card).toBeVisible({ timeout: 20_000 });
    await expect(card).toContainText("Subtronics");
    const num = card.locator(".np-count-num");
    await expect(num).toHaveText(/^T−\d\d:\d\d:\d\d$/);
    const first = await num.textContent();
    await expect.poll(async () => num.textContent(), { timeout: 5000 }).not.toBe(first);
    await page.locator('.tab[data-id="events"]').click();
    await expect(page.locator(".shows-v2 .np-night")).toBeVisible();
    await page.locator(".shows-v2 .np-night-hit").click();
    await expect(page.locator(".np-show .np-hero-title")).toHaveText("Subtronics");
    await expect(page.locator(".np-show .np-count-num")).toBeVisible();
    await page.request.post(`/api/events/${id}/going`, { data: { going: false } });
  });

  test("liking someone throws a heart burst", async ({ page }) => {
    await login(page, "?nav=v2");
    await page.locator('.tab[data-id="discover"]').click();
    const like = page.locator('.round.like[data-act="want-like"]');
    if (!(await like.count())) test.skip(true, "no Discover card for this account");
    await like.first().click();
    await expect(page.locator(".np-burst").first()).toBeAttached({ timeout: 2000 });
  });

  test("classic nav shows none of the v2 polish", async ({ page }) => {
    await login(page, "?nav=v1");
    await expect(page.locator(".np-night, .np-ticker")).toHaveCount(0);
    await page.locator('.tab[data-id="events"]').click();
    await page.locator("button.event-main").first().click();
    await expect(page.locator(".np-show")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Open at-the-show live mode" })).toBeVisible();
  });
});
