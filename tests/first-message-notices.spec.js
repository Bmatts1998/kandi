"use strict";

// First-message flow on a phone viewport (config uses iPhone 13):
// 1) "Before you message" (Utah 13-67-103) opens ON TOP of the chat, is tappable, and sending resumes.
// 2) A send that needs the updated Terms shows a box over the chat and sends after "I agree".

const fs = require("fs");
const path = require("path");
const { DatabaseSync } = require("node:sqlite");
const { test, expect } = require("@playwright/test");

const SQLITE = process.env.KANDI_SQLITE_PATH || path.join(__dirname, "..", "data", "kandi.sqlite");
const SHOTS = process.env.FIRST_MESSAGE_SHOTS || "";

function shot(page, name) {
  if (!SHOTS) return Promise.resolve();
  fs.mkdirSync(SHOTS, { recursive: true });
  return page.screenshot({ path: path.join(SHOTS, name) });
}
function sql(q, ...args) {
  const db = new DatabaseSync(SQLITE);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(q).all(...args); } finally { db.close(); }
}
function exec(q, ...args) {
  const db = new DatabaseSync(SQLITE);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(q).run(...args); } finally { db.close(); }
}

async function signup(ctxLike, username, name) {
  const res = await ctxLike.request.post("/api/signup", { data: {
    username, email: username + "@example.com", password: "qa-pass-1234", name, age: 26, dateOfBirth: "2000-01-15",
    zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both",
  } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await ctxLike.request.put("/api/me", { data: { vibes: ["house"], looking: ["friends"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] } });
  await ctxLike.request.post("/api/me/notices", { data: { safety: true } });
  return (await (await ctxLike.request.get("/api/me")).json()).user;
}

async function makeFriends(page, browser, tag) {
  const sally = await signup(page, "sally" + tag, "Sally Sue");
  const fctx = await browser.newContext();
  const friend = await signup(fctx, "boston" + tag, "Boston");
  const r1 = await page.request.post("/api/friends/request", { data: { userId: friend.id } });
  expect(r1.ok(), await r1.text()).toBeTruthy();
  const r2 = await fctx.request.post("/api/friends/requests/" + sally.id + "/respond", { data: { accept: true } });
  expect(r2.ok(), await r2.text()).toBeTruthy();
  await fctx.close();
  return { sally, friend };
}

async function openChat(page, friendId) {
  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await page.locator(".tabbar button", { hasText: "Chats" }).first().click();
  const btn = page.locator(`[data-act="chat"][data-id="${friendId}"]`).first();
  await expect(btn).toBeVisible({ timeout: 15_000 });
  await btn.click();
  await expect(page.locator('[data-field="chat"]')).toBeVisible({ timeout: 15_000 });
}

test.describe.configure({ mode: "serial" });

test("Before you message opens on top of the chat, is tappable, and sends the typed message", async ({ page, browser }) => {
  const tag = String(Date.now() % 100000);
  const { sally, friend } = await makeFriends(page, browser, "n" + tag);
  await openChat(page, friend.id);
  await shot(page, "01-chat-open.png");

  const msg = "Hey! Are you going to the show Friday? " + tag;
  await page.locator('[data-field="chat"]').fill(msg);
  await page.locator('[data-act="send-chat"]').click();

  const notice = page.getByTestId("before-you-message");
  await expect(notice).toBeVisible();
  await expect(notice.getByRole("heading", { name: "Before you message" })).toBeVisible();
  await expect(notice).toContainText("Raveheart does not conduct criminal background screening of its members. We don’t routinely run criminal record or sex offender registry checks on members, so a selfie badge or a verified email is not a background check. Raveheart may check public records and sex offender registries at any time, including after a report.");
  await expect(notice).toContainText("Keep personal details private at first, never send money, and meet in public. Block and report anyone who makes you uncomfortable.");
  // Nothing sent yet.
  expect(sql("SELECT id FROM messages WHERE text=?", msg).length).toBe(0);
  // It is truly on top: the button at its center is the button itself (not the chat underneath).
  const btn = notice.getByRole("button", { name: "I understand" });
  await expect(btn).toBeVisible();
  const onTop = await btn.evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit === el || el.contains(hit); });
  expect(onTop).toBe(true);
  await shot(page, "02-before-you-message-over-chat.png");

  // Tapping the dimmed backdrop must not dismiss it or close the chat.
  await page.mouse.click(195, 60);
  await expect(notice).toBeVisible();
  await expect(page.locator('[data-field="chat"]')).toBeVisible();

  await btn.click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator(".chat-log")).toContainText(msg, { timeout: 15_000 });
  await expect(page.locator(".toast.show")).toContainText("Sent. Thanks for reading.");
  expect(sql("SELECT id FROM messages WHERE text=?", msg).length).toBe(1);
  expect(sql("SELECT screening_notice_at FROM users WHERE id=?", sally.id)[0].screening_notice_at).toBeTruthy();
  await expect(page.locator('[data-field="chat"]')).toHaveValue("");
  await shot(page, "03-sent-after-notice.png");

  // Second message sends straight away with no notice.
  await page.locator('[data-field="chat"]').fill("See you there");
  await page.locator('[data-act="send-chat"]').click();
  await expect(page.locator(".chat-log")).toContainText("See you there", { timeout: 15_000 });
  await expect(page.getByTestId("before-you-message")).toHaveCount(0);
});

test("A send that needs the updated Terms shows a box over the chat and sends after I agree", async ({ page, browser }) => {
  const tag = String(Date.now() % 100000);
  const { sally, friend } = await makeFriends(page, browser, "t" + tag);
  await page.request.post("/api/me/notices", { data: { screening: true, screeningVersion: "v2" } });
  await openChat(page, friend.id);

  // Terms version goes stale while she is in the chat.
  exec("UPDATE users SET terms_version='2026-12-03' WHERE id=?", sally.id);
  const msg = "Terms test message " + tag;
  await page.locator('[data-field="chat"]').fill(msg);
  await page.locator('[data-act="send-chat"]').click();

  const box = page.getByTestId("terms-send-box");
  await expect(box).toBeVisible();
  await expect(box.getByRole("heading", { name: "Agree to our updated Terms to send this message" })).toBeVisible();
  await expect(box).toContainText("We added a child-safety policy to our Terms of Service. Please read the updates and agree to keep using Raveheart.");
  await expect(box.locator('a[href="/terms"]')).toHaveText("Terms of Service");
  await expect(box.locator('a[href="/privacy"]')).toHaveText("Privacy Policy");
  await expect(box.locator('a[href="/acceptable-use"]')).toHaveText("Acceptable Use Policy");
  await expect(box).toContainText("Your message is saved and will send when you agree.");
  await expect(box.getByRole("button", { name: "I agree" })).toBeVisible();
  // No red line, no full-page takeover, chat is still there.
  await expect(box.locator(".err")).toHaveCount(0);
  await expect(page.locator(".err", { hasText: "Please agree to the updated Terms of Service" })).toHaveCount(0);
  await expect(page.getByTestId("terms-accept")).toHaveCount(0);
  await expect(page.locator(".chat-overlay")).toBeVisible();
  await expect(page.locator('[data-field="chat"]')).toHaveValue(msg);
  expect(sql("SELECT id FROM messages WHERE text=?", msg).length).toBe(0);
  const onTop = await box.getByRole("button", { name: "I agree" }).evaluate((el) => { const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit === el || el.contains(hit); });
  expect(onTop).toBe(true);
  await shot(page, "04-terms-box-over-chat.png");

  await box.getByRole("button", { name: "I agree" }).click();
  await expect(box).toHaveCount(0);
  await expect(page.locator(".chat-overlay")).toBeVisible();
  await expect(page.locator(".chat-log")).toContainText(msg, { timeout: 15_000 });
  expect(sql("SELECT id FROM messages WHERE text=?", msg).length).toBe(1);
  expect(sql("SELECT terms_version FROM users WHERE id=?", sally.id)[0].terms_version).toBe("2026-12-10");
  await expect(page.locator('[data-field="chat"]')).toHaveValue("");
  await shot(page, "05-sent-after-terms.png");
});

test("App open shows the non-blocking Terms banner; the full re-accept screen opens from it", async ({ page }) => {
  const tag = String(Date.now() % 100000);
  const me = await signup(page, "reacc" + tag, "Re Accept");
  exec("UPDATE users SET terms_version='2026-12-03' WHERE id=?", me.id);
  await page.goto("/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("terms-accept")).toHaveCount(0);
  const banner = page.getByTestId("terms-banner");
  await expect(banner).toContainText("We updated our Terms — review and agree");
  await banner.getByRole("button", { name: "Review" }).click();
  const card = page.getByTestId("terms-accept");
  await expect(card).toBeVisible({ timeout: 30_000 });
  await expect(card.getByRole("heading", { name: "We updated our Terms" })).toBeVisible();
  await card.getByRole("button", { name: "I agree" }).click();
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("terms-banner")).toHaveCount(0);
});

test("First message with both notices: Before you message, then the terms box, then the message sends", async ({ page, browser }) => {
  const tag = String(Date.now() % 100000);
  const { sally, friend } = await makeFriends(page, browser, "b" + tag);
  await openChat(page, friend.id);
  exec("UPDATE users SET terms_version='2026-12-03' WHERE id=?", sally.id);

  const msg = "Both notices " + tag;
  await page.locator('[data-field="chat"]').fill(msg);
  await page.locator('[data-act="send-chat"]').click();
  const notice = page.getByTestId("before-you-message");
  await expect(notice).toBeVisible();
  await notice.getByRole("button", { name: "I understand" }).click();

  const box = page.getByTestId("terms-send-box");
  await expect(box).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("terms-accept")).toHaveCount(0);
  await expect(page.locator(".chat-overlay")).toBeVisible();
  await expect(page.locator('[data-field="chat"]')).toHaveValue(msg);
  expect(sql("SELECT id FROM messages WHERE text=?", msg).length).toBe(0);

  await box.getByRole("button", { name: "I agree" }).click();
  await expect(box).toHaveCount(0);
  await expect(page.locator(".chat-log")).toContainText(msg, { timeout: 15_000 });
  expect(sql("SELECT id FROM messages WHERE text=?", msg).length).toBe(1);
  expect(sql("SELECT screening_notice_at, terms_version FROM users WHERE id=?", sally.id)[0].screening_notice_at).toBeTruthy();
  await expect(page.locator('[data-field="chat"]')).toHaveValue("");
});
