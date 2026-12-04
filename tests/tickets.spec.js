"use strict";

const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");
const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const SHOTS = process.env.TICKET_SHOTS || path.join(__dirname, "ticket-shots");
fs.mkdirSync(SHOTS, { recursive: true });

const IDS = ["tix-good", "tix-bad", "tix-priced"];
const GOOD = "https://www.axs.com/events/1622826/night-lovell-tickets";
const PRICED = "https://www.tickettailor.com/events/blaqvoid/2564163";

function dbFile() {
  return process.env.KANDI_SQLITE_PATH || path.join(__dirname, "..", "data", "kandi.sqlite");
}

function seedShows() {
  const raw = new DatabaseSync(dbFile());
  const start = new Date(Date.now() + 6 * 86400000);
  start.setUTCHours(3, 0, 0, 0);
  const ins = raw.prepare(`INSERT OR REPLACE INTO events (id, event_key, name, city, date_label, venue, genres, artists, emoji, color, is_example, category, starts_at, status, time_tba, ticket_url, source_url, ticket_seller, ticket_info, address)
    VALUES (?,?,?,?,?,?,?,?,?,?,0,'rave',?,'active',0,?,?,?,?,'')`);
  const rows = [
    ["tix-good", "Ticket Check Good Night", GOOD + "?utm_source=ig&fbclid=abc", "https://electronicslc.com/events/x/", "", ""],
    ["tix-bad", "Ticket Check Instagram Night", "https://www.instagram.com/bardoof/p/DgYkJ9ZSuY9/", "https://electronicslc.com/events/y/", "Instagram", ""],
    ["tix-priced", "Ticket Check Priced Night", PRICED, "", "Ticket Tailor", JSON.stringify({ url: PRICED, dead: false, status: 200, cents: 1500, currency: "USD", checkedAt: new Date().toISOString() })],
  ];
  rows.forEach(([id, name, url, src, seller, info], i) => {
    const t = new Date(start.getTime() + i * 3600000).toISOString();
    ins.run(id, id, name, "Salt Lake City", "Soon", "Sky SLC", "[]", "[]", "🎧", "", t, url, src, seller, info);
  });
  raw.close();
}

function cleanup() {
  const raw = new DatabaseSync(dbFile());
  raw.prepare(`DELETE FROM events WHERE id IN (${IDS.map(() => "?").join(",")})`).run(...IDS);
  raw.close();
}

async function login(page, username, password) {
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Log in" })).toBeVisible();
  await page.locator('[data-field="user"]').fill(username);
  await page.locator('[data-field="pass"]').fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await clearNotices(page);
}

test.describe("Show ticket links (iPhone WebKit)", () => {
  test.skip(!!process.env.KANDI_TEST_URL, "needs direct access to the test database");
  test.beforeAll(seedShows);
  test.afterAll(cleanup);

  test("Tickets buttons only go to clean links from approved sellers", async ({ page }) => {
    await login(page, "vesper", "plur-demo");
    await page.locator('.tab[data-id="events"]').click();

    const good = page.locator("div.event").filter({ hasText: "Ticket Check Good Night" }).last();
    await expect(good).toBeVisible({ timeout: 20_000 });
    const goodLink = good.locator("a.event-tix");
    await expect(goodLink).toHaveAttribute("href", GOOD);
    await expect(goodLink).toHaveAttribute("rel", /noopener/);
    await expect(good.locator(".event-tix-line")).toHaveText("Tickets via AXS");

    const bad = page.locator("div.event").filter({ hasText: "Ticket Check Instagram Night" }).last();
    await expect(bad).toBeVisible();
    await expect(bad.locator("a.event-tix")).toHaveCount(0);
    await expect(bad.locator(".event-tix-line")).toHaveText("Tickets TBA");

    const priced = page.locator("div.event").filter({ hasText: "Ticket Check Priced Night" }).last();
    await expect(priced.locator("a.event-tix")).toHaveAttribute("href", PRICED);
    await expect(priced.locator(".event-tix-line")).toHaveText("Tickets via Ticket Tailor · from $15");

    // No Tickets button anywhere on the page points off the allowlist.
    const hrefs = await page.locator("a.event-tix").evaluateAll((as) => as.map((a) => a.href));
    for (const h of hrefs) assert_ok(/^https:\/\/(www\.)?(axs|tickettailor)\.com\//.test(h), h);
    await page.screenshot({ path: path.join(SHOTS, "shows-ticket-links.png") });
  });

  test("show page: the Tickets row and button match the card", async ({ page }) => {
    await login(page, "vesper", "plur-demo");
    await page.locator('.tab[data-id="events"]').click();
    await page.locator("button.event-main").filter({ hasText: "Ticket Check Priced Night" }).click();
    const overlay = page.locator(".overlay");
    await expect(overlay.locator(".event-tix-line")).toHaveText("Tickets via Ticket Tailor · from $15", { timeout: 20_000 });
    await expect(overlay.locator("a.event-tix")).toHaveAttribute("href", PRICED);
    await page.screenshot({ path: path.join(SHOTS, "show-page-tickets.png") });
  });
});

function assert_ok(cond, msg) { if (!cond) throw new Error("unexpected ticket link: " + msg); }
