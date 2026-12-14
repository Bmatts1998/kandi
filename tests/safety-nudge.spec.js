"use strict";

// In-chat safety nudges (CHAT_SAFETY_NUDGES). The flag is off by default and stays off in production, so this spec
// starts its own server with the flag on (temp SQLite, own port) and drives it on a phone viewport.

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { test, expect } = require("@playwright/test");

let srv;
let base;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-nudge-pw-"));
  const port = 21000 + Math.floor(Math.random() * 9000);
  base = "http://127.0.0.1:" + port;
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), DATABASE_URL: "", SEED_ON_BOOT: "0", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off", EMAIL_VERIFICATION: "off", CHAT_SAFETY_NUDGES: "1" };
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RESEND_API_KEY", "EMAIL_PROVIDER", "TERMS_REACCEPT_GATE", "SELFIE_BEFORE_MESSAGING"]) delete env[k];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  srv = { child, dir };
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
});

test.afterAll(() => {
  if (srv) { srv.child.kill(); fs.rmSync(srv.dir, { recursive: true, force: true }); }
});

async function signup(ctx, username, name) {
  const res = await ctx.request.post(base + "/api/signup", { data: {
    username, email: username + "@example.com", password: "qa-pass-1234", name, age: 26, dateOfBirth: "2000-01-15",
    zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", gender: "female", interestedIn: ["everyone"], meetIntent: "both",
  } });
  expect(res.ok(), await res.text()).toBeTruthy();
  await ctx.request.put(base + "/api/me", { data: { vibes: ["house"], looking: ["friends"], prompts: [{ id: "p1", q: "My go-to set is...", a: "Warehouse nights" }] } });
  await ctx.request.post(base + "/api/me/notices", { data: { safety: true } });
  return (await (await ctx.request.get(base + "/api/me")).json()).user;
}

async function openChat(page, friendId) {
  await page.goto(base + "/");
  await expect(page.locator(".tabbar")).toBeVisible({ timeout: 30_000 });
  await page.locator(".tabbar button", { hasText: "Chats" }).first().click();
  const btn = page.locator('[data-act="chat"][data-id="' + friendId + '"]').first();
  await expect(btn).toBeVisible({ timeout: 15_000 });
  await btn.click();
  await expect(page.locator('[data-field="chat"]')).toBeVisible({ timeout: 15_000 });
}

test("the money nudge shows for the recipient only, with Report, Safety tips and It's fine", async ({ browser }) => {
  const tag = String(Date.now() % 100000);
  const rctx = await browser.newContext();
  const sctx = await browser.newContext();
  const page = await rctx.newPage();
  const spage = await sctx.newPage();
  const recipient = await signup(rctx, "nudger" + tag, "Rae");
  const sender = await signup(sctx, "nudges" + tag, "Sam");
  expect((await rctx.request.post(base + "/api/friends/request", { data: { userId: sender.id } })).ok()).toBeTruthy();
  expect((await sctx.request.post(base + "/api/friends/requests/" + recipient.id + "/respond", { data: { accept: true } })).ok()).toBeTruthy();
  const sent = await sctx.request.post(base + "/api/chats/" + recipient.id, { data: { text: "can you venmo me $40" } });
  expect(sent.ok(), await sent.text()).toBeTruthy();
  const msgId = (await sent.json()).message.id;

  // Sender: no nudge on their own message.
  await openChat(spage, recipient.id);
  await expect(spage.locator('[data-msg="' + msgId + '"]')).toBeVisible();
  await expect(spage.locator(".nudge-prompt")).toHaveCount(0);

  // Recipient: the nudge, with the exact copy.
  await openChat(page, sender.id);
  const card = page.locator('[data-msg="' + msgId + '"] .nudge-prompt');
  await expect(card).toBeVisible();
  await expect(card).toContainText("This message mentions money.");
  await expect(card).toContainText("Never send money, gift cards or crypto to someone you haven't met in person, even if they have a good reason.");

  // Safety tips opens the in-app overlay.
  await card.getByRole("button", { name: "Safety tips" }).click();
  await expect(page.getByText("Safety awareness")).toBeVisible();
  await page.locator('.overlay [data-act="close"]').first().click();

  // Report opens the report sheet with the reason preselected and the message attached.
  await openChat(page, sender.id);
  await page.locator('[data-msg="' + msgId + '"] .nudge-prompt').getByRole("button", { name: "Report" }).click();
  await expect(page.getByRole("heading", { name: "Report this message" })).toBeVisible();
  await expect(page.locator(".chip.on", { hasText: "Scam or asking for money" })).toBeVisible();
  const [req] = await Promise.all([
    page.waitForRequest((r) => r.method() === "POST" && /\/api\/.*report/.test(r.url())),
    page.locator('[data-act="confirm-block"]').click(),
  ]);
  expect(JSON.stringify(req.postDataJSON() || {})).toContain(String(msgId));
  await rctx.close();
  await sctx.close();
});

test("It's fine hides the nudge and it stays hidden after reload", async ({ browser }) => {
  const tag = String(Date.now() % 100000);
  const rctx = await browser.newContext();
  const sctx = await browser.newContext();
  const page = await rctx.newPage();
  const recipient = await signup(rctx, "nudgefr" + tag, "Rae");
  const sender = await signup(sctx, "nudgefs" + tag, "Sam");
  expect((await rctx.request.post(base + "/api/friends/request", { data: { userId: sender.id } })).ok()).toBeTruthy();
  expect((await sctx.request.post(base + "/api/friends/requests/" + recipient.id + "/respond", { data: { accept: true } })).ok()).toBeTruthy();
  const sent = await sctx.request.post(base + "/api/chats/" + recipient.id, { data: { text: "add me on snapchat" } });
  expect(sent.ok(), await sent.text()).toBeTruthy();
  const msgId = (await sent.json()).message.id;
  await openChat(page, sender.id);
  const card = page.locator('[data-msg="' + msgId + '"] .nudge-prompt');
  await expect(card).toContainText("This message moves the chat off Raveheart.");
  await card.getByRole("button", { name: "It's fine" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await openChat(page, sender.id);
  await expect(page.locator('[data-msg="' + msgId + '"]')).toBeVisible();
  await expect(page.locator('[data-msg="' + msgId + '"] .nudge-prompt')).toHaveCount(0);
  await rctx.close();
  await sctx.close();
});
