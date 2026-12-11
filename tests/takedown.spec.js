"use strict";

// TAKE IT DOWN Act screens on a phone (iPhone 13, 390x844, webkit): the public
// /report-image page and form, the entry point on a profile, a photo and a chat
// message, and the admin takedown queue with its 48-hour countdown.
// Needs a server with KANDI_ADMINS including the admin user below (see the run notes
// in the commit). Demo data only. Screenshots go to TAKEDOWN_SHOTS when set.

const fs = require("fs");
const path = require("path");
const sharp = require("sharp");
const { test, expect } = require("@playwright/test");

const SHOTS = process.env.TAKEDOWN_SHOTS || "";
const ADMIN = process.env.TAKEDOWN_ADMIN || "tdqaadmin";
function shot(page, name, opts) {
  if (!SHOTS) return Promise.resolve();
  fs.mkdirSync(SHOTS, { recursive: true });
  return page.screenshot(Object.assign({ path: path.join(SHOTS, name), fullPage: false }, opts || {}));
}

async function demoImage(seed) {
  const cells = 4;
  const px = Buffer.alloc(cells * cells * 3);
  let x = seed * 9301 + 49297;
  for (let i = 0; i < px.length; i++) { x = (x * 9301 + 49297) % 233280; px[i] = 40 + Math.floor((x / 233280) * 215); }
  return sharp(px, { raw: { width: cells, height: cells, channels: 3 } }).resize(720, 900, { kernel: "cubic" }).blur(10).jpeg({ quality: 88 }).toBuffer();
}

async function signup(ctx, username, name) {
  const res = await ctx.request.post("/api/signup", { data: {
    username, email: username + "@example.com", password: "qa-pass-1234", name, age: 26, dateOfBirth: "2000-01-15",
    zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both",
  } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await ctx.request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], bio: "Bass in my bones", prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] } });
  await ctx.request.post("/api/me/notices", { data: { safety: true, screening: true, screeningVersion: "v2" } });
  return (await (await ctx.request.get("/api/me")).json()).user;
}
async function upload(ctx, buf) {
  const r = await ctx.request.post("/api/me/photo", { multipart: { photo: { name: "p.jpg", mimeType: "image/jpeg", buffer: buf } } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const u = (await r.json()).user;
  return u.photos[u.photos.length - 1].url;
}
async function clickAct(page, act, id) {
  await page.evaluate(([a, i]) => {
    const b = document.createElement("button");
    b.setAttribute("data-act", a); b.setAttribute("data-id", String(i)); b.style.display = "none";
    (document.getElementById("app") || document.body).appendChild(b); b.click(); b.remove();
  }, [act, id]);
}

test.describe.configure({ mode: "serial" });
test.use({ serviceWorkers: "block" });

const tag = String(Date.now() % 100000);
let me, other;

test("setup demo members, a match with a chat photo", async ({ browser }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  me = await signup(a, "tdme" + tag, "Riley");
  other = await signup(b, "tdother" + tag, "Jordan");
  await upload(a, await demoImage(11));
  await upload(b, await demoImage(12));
  await upload(b, await demoImage(13));
  await a.request.post("/api/like", { data: { userId: other.id, type: "photo", targetId: "0", mode: "friends" } });
  await b.request.post("/api/like", { data: { userId: me.id, type: "photo", targetId: "0", mode: "friends" } });
  const r = await b.request.post("/api/chats/" + me.id, { multipart: { type: "photo", media: { name: "c.jpg", mimeType: "image/jpeg", buffer: await demoImage(14) } } });
  expect(r.ok(), await r.text()).toBeTruthy();
  const r2 = await b.request.post("/api/chats/" + me.id, { data: { text: "great set last night" } });
  expect(r2.ok(), await r2.text()).toBeTruthy();
  await a.close(); await b.close();
});

test("public /report-image page and form (no account)", async ({ page }) => {
  await page.goto("/report-image");
  await expect(page.getByRole("heading", { name: "Report an intimate image shared without consent" })).toBeVisible();
  await expect(page.getByText("We remove valid requests within 48 hours.")).toBeVisible();
  await shot(page, "01-report-page.png");
  await page.locator("#td-ref").fill("raveheart.app/u/example_user");
  await page.locator("#td-statement").fill("This is an intimate image of me that was shared without my consent.");
  await page.locator("#td-email").fill("reporter@example.com");
  await page.locator("#td-name").fill("Jamie Doe");
  await page.locator("#td-attest").check();
  await page.locator("#request").scrollIntoViewIfNeeded();
  await page.evaluate(() => document.getElementById("request").scrollIntoView({ block: "start" }));
  await shot(page, "02-report-form.png");
  await page.evaluate(() => document.getElementById("td-name").scrollIntoView({ block: "center" }));
  await shot(page, "02b-report-form-signature.png");
  // Missing attestation is refused in plain words.
  await page.locator("#td-attest").uncheck();
  await page.locator("#td-submit").click();
  await expect(page.locator("#td-err")).toContainText("Check the box to sign your request.");
  // The page has no horizontal overflow at 390px.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

async function login(page, username, password) {
  await page.goto("/");
  await page.locator('[data-field="user"]').fill(username);
  await page.locator('[data-field="pass"]').fill(password || "qa-pass-1234");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
}

test("entry point on a profile, a photo and a chat message", async ({ page }) => {
  await login(page, "tdme" + tag);
  // Profile
  await clickAct(page, "open-profile", other.id);
  const more = page.locator('[data-act="report"][data-id="' + other.id + '"]').first();
  await expect(more).toBeVisible({ timeout: 15_000 });
  await more.click();
  const link = page.locator('[data-testid="nc-image-link"]');
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", "/report-image?ref=" + encodeURIComponent("profile:" + other.id));
  await shot(page, "03-entry-profile.png");
  await page.locator(".sheet .btn.ghost", { hasText: "Cancel" }).click();
  // Photo (on the same profile)
  await clickAct(page, "open-profile", other.id);
  const ph = page.locator('[data-act="photo-view"]').first();
  await expect(ph).toBeVisible({ timeout: 15_000 });
  await ph.click();
  await page.locator('[data-act="report-photo"]').click();
  await expect(link).toBeVisible();
  expect(decodeURIComponent((await link.getAttribute("href")) || "")).toMatch(/ref=\/uploads\//);
  await shot(page, "04-entry-photo.png");
  // Chat message
  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await page.locator(".tabbar button", { hasText: "Chats" }).first().click();
  const chatBtn = page.locator(`[data-act="chat"][data-id="${other.id}"]`).first();
  await expect(chatBtn).toBeVisible({ timeout: 15_000 });
  await chatBtn.click();
  const flag = page.locator(".bubble.photo .bubble-flag").first();
  await expect(flag).toBeVisible({ timeout: 15_000 });
  await flag.click();
  await expect(link).toBeVisible();
  expect(decodeURIComponent((await link.getAttribute("href")) || "")).toMatch(/ref=message:\d+/);
  await shot(page, "05-entry-chat-message.png");
  // Settings row (Safety & privacy)
  // and the link opens the form with the reference filled in
  await link.click();
  await expect(page.locator("#td-ref")).toHaveValue(/^message:\d+$/, { timeout: 15_000 });
});

test("admin queue shows the takedown request first with its countdown", async ({ page, browser }) => {
  // A demo request: Jordan's photo, plus an identical copy re-posted by a third demo member.
  const third = await browser.newContext();
  await signup(third, "tdcopy" + tag, "Casey");
  const prof = await (await page.request.get("/api/users/" + other.id).catch(() => null));
  const img = await demoImage(13);
  const copyUrl = await upload(third, img);
  await third.close();
  const anon = await browser.newContext();
  const r = await anon.request.post("/api/takedown", { headers: { "X-Forwarded-For": "10.9.9." + (Number(tag) % 200) }, multipart: {
    fullName: "Jamie Doe", email: "reporter@example.com", statement: "This is an intimate image of me that was shared without my consent.", attest: "1", reference: "raveheart.app" + copyUrl,
  } });
  expect(r.ok(), await r.text()).toBeTruthy();
  await anon.close();
  const li = await page.request.post("/api/login", { data: { username: ADMIN, password: process.env.TAKEDOWN_ADMIN_PASS || "qa-pass-1234" } });
  expect(li.ok(), await li.text()).toBeTruthy();
  await page.request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] } });
  await page.request.post("/api/me/notices", { data: { safety: true, screening: true, screeningVersion: "v2" } });
  const me0 = await (await page.request.get("/api/me")).json();
  if (!(me0.user.photos || []).length) await upload(page, await demoImage(21));
  await page.goto("/admin/reports");
  const q = page.locator('[data-testid="takedown-queue"]');
  await expect(q).toBeVisible({ timeout: 30_000 });
  const card = q.locator('[data-testid="takedown-card"]').first();
  await expect(card).toBeVisible();
  await expect(card.locator('[data-testid="td-clock"]')).toContainText(/4[78]h \d\dm left/);
  await q.scrollIntoViewIfNeeded();
  await shot(page, "06-admin-queue.png");
  // Closed requests show the keep-until date and the police hold toggle.
  const reqId = (await (await page.request.get("/api/admin/takedowns?status=open")).json()).requests[0].id;
  const rem = await page.request.post("/api/admin/takedowns/" + reqId, { data: { action: "remove" } });
  expect(rem.ok(), await rem.text()).toBeTruthy();
  await page.goto("/admin/reports");
  await page.locator('[data-act="admin-reports-filter"][data-id="resolved"]').click();
  const ret = page.locator('[data-testid="td-retention"]').first();
  await expect(ret).toContainText("Keep evidence copy until", { timeout: 15_000 });
  await ret.scrollIntoViewIfNeeded();
  await shot(page, "08-admin-retention.png", { fullPage: true });
  page.once("dialog", (d) => d.accept());
  await page.locator('[data-act="admin-takedown"][data-action="police-hold"]').first().click();
  await expect(page.locator('[data-testid="td-retention"]').first()).toContainText("Police hold", { timeout: 15_000 });
  await shot(page, "09-admin-police-hold.png", { fullPage: true });
  void prof;
});
