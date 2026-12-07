"use strict";

// Add a friend at a show: My code -> Scan -> confirmation, and the Here now opt-in + list.
const { test, expect } = require("@playwright/test");
const { clearNotices } = require("./notices");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");

const EV = "show-friends-e2e";

function seedShow() {
  const db = new DatabaseSync(path.join(__dirname, "..", "data", "kandi.sqlite"));
  db.exec("PRAGMA busy_timeout = 8000");
  try {
    const now = Date.now(), H = 3600e3;
    db.prepare(`DELETE FROM events WHERE id=?`).run(EV);
    db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key, category, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(EV, "Here now test night", "Salt Lake City", "Tonight", "The Complex", "536 W 100 S, Salt Lake City, UT 84101", new Date(now - H).toISOString(), new Date(now + 5 * H).toISOString(), "key-" + EV, "rave", "active");
    for (const u of ["riot", "jade", "pixel", "nova"]) {
      const row = db.prepare(`SELECT id FROM users WHERE username=?`).get(u);
      if (!row) throw new Error("demo user missing: " + u);
      db.prepare(`DELETE FROM event_going WHERE user_id=? AND event_id=?`).run(row.id, EV);
      db.prepare(`INSERT INTO event_going (user_id, event_id, event_key) VALUES (?,?,?)`).run(row.id, EV, "key-" + EV);
      try { db.prepare(`DELETE FROM friend_requests WHERE from_id=? OR to_id=?`).run(row.id, row.id); } catch (_) { /* table made on first use */ }
      try { db.prepare(`DELETE FROM here_now WHERE user_id=?`).run(row.id); } catch (_) { /* table made on first use */ }
    }
    const ids = ["riot", "jade", "pixel", "nova"].map((u) => db.prepare(`SELECT id FROM users WHERE username=?`).get(u).id);
    db.prepare(`DELETE FROM matches WHERE a_id IN (${ids.join(",")}) AND b_id IN (${ids.join(",")})`).run();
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

// A fake camera: a canvas stream that shows whatever QR text is in window.__fakeQr.
async function fakeCamera(page) {
  await page.addInitScript(() => {
    const md = navigator.mediaDevices || {};
    try { Object.defineProperty(navigator, "mediaDevices", { value: md, configurable: true }); } catch (_) {}
    md.getUserMedia = async () => {
      const c = document.createElement("canvas");
      c.width = 480; c.height = 640;
      const ctx = c.getContext("2d");
      const draw = () => {
        ctx.fillStyle = "#111"; ctx.fillRect(0, 0, c.width, c.height);
        const text = window.__fakeQr;
        if (text && typeof qrcode === "function") {
          const qr = qrcode(0, "M"); qr.addData(text); qr.make();
          const n = qr.getModuleCount(), s = Math.floor(300 / (n + 4)), off = (c.width - s * (n + 4)) / 2;
          ctx.fillStyle = "#fff"; ctx.fillRect(off, 170, s * (n + 4), s * (n + 4));
          ctx.fillStyle = "#000";
          for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (qr.isDark(r, k)) ctx.fillRect(off + (k + 2) * s, 170 + (r + 2) * s, s, s);
        }
        requestAnimationFrame(draw);
      };
      draw();
      return c.captureStream(15);
    };
  });
}

// Leave nothing behind for other specs (the suite shares one SQLite file).
function cleanup() {
  const db = new DatabaseSync(path.join(__dirname, "..", "data", "kandi.sqlite"));
  db.exec("PRAGMA busy_timeout = 8000");
  try {
    db.prepare(`DELETE FROM event_going WHERE event_id=?`).run(EV);
    try { db.prepare(`DELETE FROM here_now WHERE event_id=?`).run(EV); } catch (_) {}
    db.prepare(`DELETE FROM events WHERE id=?`).run(EV);
    const ids = ["riot", "jade", "pixel", "nova"].map((u) => db.prepare(`SELECT id FROM users WHERE username=?`).get(u).id);
    try { db.prepare(`DELETE FROM friend_requests WHERE from_id IN (${ids.join(",")}) AND to_id IN (${ids.join(",")})`).run(); } catch (_) {}
    db.prepare(`DELETE FROM matches WHERE a_id IN (${ids.join(",")}) AND b_id IN (${ids.join(",")}) AND match_kind='friend'`).run();
  } finally { db.close(); }
}

test.describe("Add a friend at a show (iPhone WebKit)", () => {
  test.beforeAll(() => { seedShow(); });
  test.afterAll(() => { cleanup(); });

  test("My code shows a QR, and scanning a friend's code sends a request with their name", async ({ page, playwright, baseURL }) => {
    // Jade's code, fetched as Jade.
    const jade = await playwright.request.newContext({ baseURL });
    expect((await jade.post("/api/login", { data: { username: "jade", password: "plur-demo" } })).ok()).toBeTruthy();
    const code = await (await jade.get("/api/friend-code")).json();
    expect(code.payload).toMatch(/^RAVEHEART-FRIEND:/);

    await fakeCamera(page);
    await login(page, "riot");
    await page.evaluate(() => document.querySelector('[data-act="open-invite"]') && document.querySelector('[data-act="open-invite"]').click());
    await expect(page.locator('[data-act="sf-open-code"]').first()).toBeVisible({ timeout: 20_000 });
    await page.locator('[data-act="sf-open-code"]').first().click();
    await expect(page.locator("#sf-qr")).toBeVisible();
    await expect(page.getByText("Friends scan this in Raveheart to add you.")).toBeVisible();

    // Reset asks first.
    await page.getByRole("button", { name: "Reset my code" }).click();
    await expect(page.getByText("Your old code stops working right away.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();

    await page.evaluate((p) => { window.__fakeQr = p; }, code.payload);
    await page.getByRole("button", { name: "Scan a code" }).click();
    await expect(page.getByRole("heading", { name: "Friend request sent" })).toBeVisible({ timeout: 20_000 });
    await expect(page.locator(".sf-result-name")).toContainText("Jade");

    const reqs = await (await jade.get("/api/friends/requests")).json();
    expect((reqs.incoming || []).some((r) => r.from && r.from.username === "riot")).toBeTruthy();
    await jade.dispose();
  });

  test("Here now asks first, then lists only people who opted in, and you can add them", async ({ page, playwright, baseURL }) => {
    const jade = await playwright.request.newContext({ baseURL });
    await jade.post("/api/login", { data: { username: "jade", password: "plur-demo" } });
    // Clear any request from the first test so Jade shows as addable.
    const riotId = await (async () => {
      const ctx = await playwright.request.newContext({ baseURL });
      await ctx.post("/api/login", { data: { username: "riot", password: "plur-demo" } });
      const me = await (await ctx.get("/api/me")).json();
      const jadeMe = await (await jade.get("/api/me")).json();
      await ctx.delete("/api/friends/request/" + jadeMe.user.id);
      await ctx.dispose();
      return me.user.id;
    })();
    await jade.post("/api/friends/requests/" + riotId + "/respond", { data: { accept: false } }).catch(() => {});
    const on = await jade.post(`/api/events/${EV}/here-now`, { data: { visible: true } });
    expect(on.ok()).toBeTruthy();
    const nova = await playwright.request.newContext({ baseURL });
    await nova.post("/api/login", { data: { username: "nova", password: "plur-demo" } });
    expect((await nova.post(`/api/events/${EV}/here-now`, { data: { visible: true } })).ok()).toBeTruthy();
    await nova.dispose();

    await login(page, "riot");
    await page.evaluate((id) => {
      const b = document.createElement("button");
      b.setAttribute("data-act", "event"); b.setAttribute("data-id", id); b.textContent = "go";
      document.querySelector("#app").appendChild(b);
      b.click();
    }, EV);
    // One section: Who's going, with the Here now prompt inside it (off until turned on).
    const sec = page.locator(".sf-section");
    await expect(sec).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Show me in Here now" })).toBeVisible();
    await expect(page.getByText("We never share your exact location.", { exact: false })).toBeVisible();
    await expect(page.locator(".sf-person")).toHaveCount(0);
    await expect(sec.locator(".goer", { hasText: "Jade" })).toBeVisible(); // still in the normal going list
    await page.getByRole("button", { name: "Show me in Here now" }).click();

    await expect(page.getByText("You're visible in Here now")).toBeVisible();
    const row = page.locator(".sf-person", { hasText: "Jade" });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Here at this show");
    await expect(page.locator(".sf-person", { hasText: "Nova" })).toHaveCount(1); // dating-only member who opted in
    await expect(page.locator(".sf-person", { hasText: "Pixel" })).toHaveCount(0); // going but not opted in
    await expect(sec.locator(".goer", { hasText: "Pixel" })).toBeVisible();
    await expect(sec.locator(".goer", { hasText: "Jade" })).toHaveCount(0); // not repeated below
    await row.getByRole("button", { name: /Add friend|Accept/ }).click();
    await expect(row.locator(".sf-pill")).toBeVisible();
    await jade.dispose();
  });
});
