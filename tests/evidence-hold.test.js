"use strict";

// CSAM evidence hold (NCMEC): one-click quarantine of each content type (hidden from everyone but
// admins, nothing sent to the member), silent suspension, held rows survive account deletion, story
// expiry and cleanup, admin delete refused while held, AES-256-GCM round trip, missing-key fail safe,
// blurred review, every audit event, append-only audit log, report-filed hold extension, LE hold,
// expiry destruction, LE destroy and release. Local sqlite only; demo images, never real content.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");
const { DatabaseSync } = require("node:sqlite");
const ev = require("../src/evidence-hold");

const KEY_HEX = crypto.randomBytes(32).toString("hex"); // test-only key

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ev-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const sqlite = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: sqlite, SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "console", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "MEDIA_SCAN_PROVIDER", "SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "HIVE_API_KEY", "CHAT_MEDIA_SCAN", "KANDI_S3_ENDPOINT", "KANDI_S3_BUCKET", "KANDI_S3_ACCESS_KEY_ID", "KANDI_S3_SECRET_ACCESS_KEY", "S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "EVIDENCE_ENCRYPTION_KEY"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { child, base, sqlite, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  async function raw(method, url, { json, form } = {}) {
    const headers = {};
    if (json) headers["Content-Type"] = "application/json";
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: json ? JSON.stringify(json) : form, redirect: "manual" });
    const sc = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const line of sc) { const pair = String(line || "").split(";")[0]; const i = pair.indexOf("="); if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    return res;
  }
  async function call(method, url, body) {
    const res = await raw(method, url, { json: body });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }
  call.raw = raw;
  call.form = async (method, url, fd) => { const res = await raw(method, url, { form: fd }); return { status: res.status, data: await res.json().catch(() => ({})) }; };
  return call;
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}

async function demoImage(seed, size = 480) {
  const cells = 4;
  const px = Buffer.alloc(cells * cells * 3);
  let x = seed * 9301 + 49297;
  for (let i = 0; i < px.length; i++) { x = (x * 9301 + 49297) % 233280; px[i] = Math.floor((x / 233280) * 255); }
  return sharp(px, { raw: { width: cells, height: cells, channels: 3 } }).resize(size, size, { kernel: "cubic" }).blur(8).jpeg({ quality: 90 }).toBuffer();
}
function form(field, buf, extra) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(extra || {})) fd.append(k, v);
  fd.append(field, new Blob([buf], { type: "image/jpeg" }), "p.jpg");
  return fd;
}
async function uploadPhoto(u, buf) {
  const r = await u.c.form("POST", "/api/me/photo", form("photo", buf));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const list = r.data.user.photos || [];
  return list[list.length - 1].url;
}
const fileId = (url) => String(url).split("/").pop().split("?")[0];

function q(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
}
function run(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).run(...args); } finally { db.close(); }
}
const status = async (c, url) => (await c.raw("GET", url)).status;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(300); }
}
const actions = (sqlite, caseId) => q(sqlite, "SELECT action FROM evidence_audit WHERE case_id=? ORDER BY id", caseId).map((r) => r.action);

describe("unit: encryption and hold dates", () => {
  test("AES-256-GCM round trip; wrong key or tampering fails", () => {
    const key = Buffer.from(KEY_HEX, "hex");
    const plain = crypto.randomBytes(5000);
    const blob = ev.encrypt(plain, key, "evidence:1:2");
    assert.ok(!blob.includes(plain.subarray(0, 64)), "ciphertext doesn't contain the plaintext");
    assert.deepEqual(ev.decrypt(blob, key, "evidence:1:2"), plain);
    assert.throws(() => ev.decrypt(blob, crypto.randomBytes(32), "evidence:1:2"));
    assert.throws(() => ev.decrypt(blob, key, "evidence:1:3"), "bound to its case and item");
    const bad = Buffer.from(blob); bad[bad.length - 1] ^= 1;
    assert.throws(() => ev.decrypt(bad, key, "evidence:1:2"));
  });
  test("key accepts 64 hex chars or base64 of 32 bytes; anything else is no key", () => {
    assert.equal(ev.loadKey({ EVIDENCE_ENCRYPTION_KEY: KEY_HEX }).length, 32);
    assert.equal(ev.loadKey({ EVIDENCE_ENCRYPTION_KEY: Buffer.from(KEY_HEX, "hex").toString("base64") }).length, 32);
    assert.equal(ev.loadKey({ EVIDENCE_ENCRYPTION_KEY: "short" }), null);
    assert.equal(ev.loadKey({}), null);
  });
  test("hold runs 1 year from the later of the quarantine and report dates", () => {
    assert.equal(ev.holdUntilFor({ quarantined_at: "2026-12-09T00:00:00.000Z" }).slice(0, 10), "2027-12-09");
    assert.equal(ev.holdUntilFor({ quarantined_at: "2026-12-09T00:00:00.000Z", report_filed_at: "2026-12-20T00:00:00.000Z" }).slice(0, 10), "2027-12-20");
    assert.equal(ev.holdUntilFor({ quarantined_at: "2026-12-09T00:00:00.000Z", report_filed_at: "2026-12-01T00:00:00.000Z" }).slice(0, 10), "2027-12-09");
  });
});

describe("CSAM evidence hold (key set)", () => {
  let srv, admin, alice, bob, carol, dave;
  const ids = {};
  const cases = {};
  before(async () => {
    srv = startServer({ KANDI_ADMINS: "evadmin", EVIDENCE_ENCRYPTION_KEY: KEY_HEX, EVIDENCE_SWEEP_MS: "1500", TAKEDOWN_BACKFILL_DELAY_MS: "600000" });
    await srv.ready;
    admin = await signup(srv.base, "evadmin");
    alice = await signup(srv.base, "evalice");
    bob = await signup(srv.base, "evbob");
    carol = await signup(srv.base, "evcarol");
    dave = await signup(srv.base, "evdave");
    ids.profile = fileId(await uploadPhoto(alice, await demoImage(1)));
    ids.daveProfile = fileId(await uploadPhoto(dave, await demoImage(9)));
    // alice and bob match and chat; carol follows alice to see her story and posts.
    await alice.c("POST", "/api/like", { userId: bob.id, type: "photo", targetId: "0", mode: "friends" });
    await bob.c("POST", "/api/like", { userId: alice.id, type: "photo", targetId: "0", mode: "friends" });
    for (let i = 0; i < 4; i++) {
      assert.equal((await bob.c("POST", "/api/chats/" + alice.id, { text: "hey " + i })).status, 200);
      assert.equal((await alice.c("POST", "/api/chats/" + bob.id, { text: "yo " + i })).status, 200);
    }
    const t = await alice.c("POST", "/api/chats/" + bob.id, { text: "the flagged text" });
    ids.textMsg = t.data.message.id;
    const cp = await alice.c.form("POST", "/api/chats/" + bob.id, form("media", await demoImage(2), { type: "photo" }));
    assert.equal(cp.status, 200, JSON.stringify(cp.data));
    ids.chatMsg = cp.data.message.id;
    ids.chatFile = q(srv.sqlite, "SELECT media_id FROM messages WHERE id=?", ids.chatMsg)[0].media_id;
    for (let i = 0; i < 3; i++) await bob.c("POST", "/api/chats/" + alice.id, { text: "after " + i });
    const p = await alice.c.form("POST", "/api/posts", form("photos", await demoImage(3), { caption: "post" }));
    assert.equal(p.status, 200, JSON.stringify(p.data));
    ids.post = q(srv.sqlite, "SELECT id FROM posts WHERE user_id=? ORDER BY id DESC", alice.id)[0].id;
    const s = await alice.c.form("POST", "/api/stories", form("media", await demoImage(4)));
    assert.equal(s.status, 200, JSON.stringify(s.data));
    const st = q(srv.sqlite, "SELECT id, media_id FROM stories WHERE user_id=?", alice.id)[0];
    ids.story = st.id; ids.storyMedia = st.media_id;
    const cs = await carol.c.form("POST", "/api/stories", form("media", await demoImage(5)));
    assert.equal(cs.status, 200, JSON.stringify(cs.data));
    ids.carolStory = q(srv.sqlite, "SELECT id FROM stories WHERE user_id=?", carol.id)[0].id;
    // A profile video row (demo bytes) for the video path.
    ids.video = Date.now() + "-abcdef123456.mp4";
    run(srv.sqlite, "INSERT INTO photo_files (id, user_id, mime, data, ready) VALUES (?,?,?,?,1)", ids.video, alice.id, "video/mp4", crypto.randomBytes(2048).toString("base64"));
    await carol.c("POST", "/api/follow/" + alice.id).catch(() => {});
  });
  after(() => srv && srv.stop());

  const quarantine = async (kind, id) => {
    const r = await admin.c("POST", "/api/admin/evidence/quarantine", { kind, id: String(id) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.case;
  };

  test("only admins can quarantine or open evidence", async () => {
    assert.equal((await carol.c("POST", "/api/admin/evidence/quarantine", { kind: "member", id: String(alice.id) })).status, 404);
    assert.equal((await carol.c("GET", "/api/admin/evidence/cases")).status, 404);
    assert.equal((await client(srv.base)("GET", "/api/admin/evidence/cases")).status, 401);
  });

  test("photo quarantine: hidden from everyone but admins, owner silently suspended, encrypted copy with hashes", async () => {
    assert.equal(await status(carol.c, "/uploads/" + ids.profile), 200, "visible before");
    const stored = Buffer.from(q(srv.sqlite, "SELECT data FROM photo_files WHERE id=?", ids.profile)[0].data, "base64");
    const logBefore = srv.log().length;
    const c = await quarantine("photo", ids.profile);
    cases.photo = c.id;
    assert.equal(c.status, "active");
    assert.equal(c.owner_suspended, 1);
    assert.equal(await status(carol.c, "/uploads/" + ids.profile), 404, "hidden from members");
    assert.equal(await status(admin.c, "/uploads/" + ids.profile), 200, "admins can still see it");
    // Silent suspension: signed out, generic sign-in failure, nothing about a report or ban.
    const me = await alice.c("GET", "/api/me");
    assert.equal(me.status, 401);
    assert.equal(me.data.error, "Sign in required");
    const login = await client(srv.base)("POST", "/api/login", { username: "evalice", password: "test-pass-123" });
    assert.equal(login.status, 401);
    assert.equal(login.data.error, ev.NEUTRAL_SIGNIN_ERROR);
    assert.ok(!login.data.code, "no banned code");
    assert.doesNotMatch(JSON.stringify(login.data), /report|ban|suspend|removed|review/i);
    await sleep(500);
    const newLog = srv.log().slice(logBefore);
    assert.doesNotMatch(newLog, /to=evalice@example\.com/, "no email to the member");
    const u = q(srv.sqlite, "SELECT banned_at, evidence_suspended_at, evidence_case_id, warned_at FROM users WHERE id=?", alice.id)[0];
    assert.ok(u.banned_at && u.evidence_suspended_at);
    assert.equal(u.evidence_case_id, c.id);
    assert.equal(u.warned_at, null);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM sessions WHERE user_id=?", alice.id)[0].c, 0);
    // Evidence copy: encrypted, hashes match the stored original, account + IP/device + chat context.
    const items = q(srv.sqlite, "SELECT * FROM evidence_items WHERE case_id=? ORDER BY id", c.id);
    const photo = items.find((i) => i.kind === "photo");
    assert.equal(photo.encrypted, 1);
    assert.equal(photo.sha256, crypto.createHash("sha256").update(stored).digest("hex"));
    assert.match(photo.dhash, /^[0-9a-f]{16}$/);
    const blob = Buffer.from(photo.data, "base64");
    assert.ok(!blob.includes(stored.subarray(0, 64)), "not plaintext at rest");
    assert.deepEqual(ev.decrypt(blob, Buffer.from(KEY_HEX, "hex"), "evidence:" + c.id + ":" + photo.id), stored);
    for (const k of ["account", "ip_device", "chat_context"]) assert.ok(items.find((i) => i.kind === k), k);
    assert.deepEqual(actions(srv.sqlite, c.id), ["quarantine"]);
    const pf = q(srv.sqlite, "SELECT held, evidence_case_id, takedown_at FROM photo_files WHERE id=?", ids.profile)[0];
    assert.equal(pf.held, 1); assert.equal(pf.evidence_case_id, c.id); assert.ok(pf.takedown_at);
    // A scan or report hold being cleared (held=0) doesn't unhide it.
    run(srv.sqlite, "UPDATE photo_files SET held=0 WHERE id=?", ids.profile);
    assert.equal(await status(carol.c, "/uploads/" + ids.profile), 404);
  });

  test("account snapshot and IP/device records are captured and held", async () => {
    const r = await admin.c.raw("GET", "/api/admin/evidence/cases/" + cases.photo + "/export");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-disposition") || "", /attachment/);
    const bundle = await r.json();
    const acct = bundle.items.find((i) => i.kind === "account").content;
    assert.equal(acct.username, "evalice");
    assert.equal(acct.email, "evalice@example.com");
    assert.ok(acct.createdAt);
    const ipd = bundle.items.find((i) => i.kind === "ip_device").content;
    assert.ok(Array.isArray(ipd.devices));
    for (const d of q(srv.sqlite, "SELECT held, evidence_case_id FROM user_devices WHERE user_id=?", alice.id)) { assert.equal(d.held, 1); assert.ok(d.evidence_case_id); }
    const ctx = bundle.items.find((i) => i.kind === "chat_context").content;
    assert.ok(ctx.chats.length >= 1 && ctx.chats[0].messages.length >= 10, "recent conversation captured");
  });

  test("message quarantine: flagged text hidden, 25 before / 25 after kept as context", async () => {
    const c = await quarantine("message", ids.textMsg);
    cases.message = c.id;
    const m = q(srv.sqlite, "SELECT takedown_at, held, evidence_case_id FROM messages WHERE id=?", ids.textMsg)[0];
    assert.ok(m.takedown_at); assert.equal(m.held, 1); assert.equal(m.evidence_case_id, c.id);
    assert.equal((await bob.c("GET", "/api/chats/" + alice.id)).status, 403, "chat hidden from the other member");
    assert.match(c.context_window, /25 messages before and 25 after/);
    const bundle = (await admin.c("GET", "/api/admin/evidence/cases/" + c.id + "/export")).data;
    const ctx = bundle.items.find((i) => i.kind === "chat_context").content;
    const msgIds = ctx.chats[0].messages.map((x) => x.id);
    assert.ok(msgIds.includes(ids.textMsg));
    assert.ok(msgIds.length >= 12 && msgIds.length <= 51);
    assert.equal(bundle.items.find((i) => i.kind === "message").content.text, "the flagged text");
  });

  test("chat photo quarantine: media refused to the recipient, message hidden", async () => {
    const c = await quarantine("photo", ids.chatFile);
    cases.chat = c.id;
    assert.equal(await status(bob.c, "/api/chats/media/" + ids.chatFile), 404);
    const f = q(srv.sqlite, "SELECT takedown_at, evidence_case_id FROM chat_files WHERE id=?", ids.chatFile)[0];
    assert.ok(f.takedown_at); assert.equal(f.evidence_case_id, c.id);
    assert.ok(q(srv.sqlite, "SELECT takedown_at FROM messages WHERE id=?", ids.chatMsg)[0].takedown_at);
    const items = q(srv.sqlite, "SELECT kind, sha256 FROM evidence_items WHERE case_id=?", c.id);
    assert.ok(items.find((i) => i.kind === "chat_photo" && /^[0-9a-f]{64}$/.test(i.sha256)));
  });

  test("video quarantine: hidden and copied", async () => {
    const c = await quarantine("video", ids.video);
    cases.video = c.id;
    assert.equal(await status(carol.c, "/uploads/" + ids.video), 404);
    const it = q(srv.sqlite, "SELECT * FROM evidence_items WHERE case_id=? AND kind='video'", c.id)[0];
    assert.equal(it.mime, "video/mp4");
    assert.equal(it.dhash, null);
    const orig = Buffer.from(q(srv.sqlite, "SELECT data FROM photo_files WHERE id=?", ids.video)[0].data, "base64");
    const r = await admin.c.raw("GET", "/api/admin/evidence/cases/" + c.id + "/items/" + it.id);
    assert.deepEqual(Buffer.from(await r.arrayBuffer()), orig);
  });

  test("story and post quarantine: rows held, media hidden", async () => {
    const s = await quarantine("story", ids.story);
    cases.story = s.id;
    assert.equal(q(srv.sqlite, "SELECT evidence_case_id FROM stories WHERE id=?", ids.story)[0].evidence_case_id, s.id);
    assert.equal(await status(carol.c, "/uploads/" + ids.storyMedia), 404);
    assert.equal((await carol.c("GET", "/api/stories/user/" + alice.id)).status, 404);
    const p = await quarantine("post", ids.post);
    cases.post = p.id;
    assert.equal(q(srv.sqlite, "SELECT evidence_case_id FROM posts WHERE id=?", ids.post)[0].evidence_case_id, p.id);
    assert.equal((await carol.c("GET", "/api/posts/" + ids.post)).status, 404);
    const media = q(srv.sqlite, "SELECT photo_id, photo_ids FROM posts WHERE id=?", ids.post)[0];
    const pid = media.photo_id || JSON.parse(media.photo_ids || "[]").map((x) => (typeof x === "string" ? x : x.id))[0];
    assert.equal(await status(carol.c, "/uploads/" + pid), 404);
    // quarantining the same thing again returns the open case
    const again = await admin.c("POST", "/api/admin/evidence/quarantine", { kind: "post", id: String(ids.post) });
    assert.equal(again.data.existing, true);
    assert.equal(again.data.case.id, p.id);
  });

  test("member quarantine: profile hidden, account snapshotted, signed out", async () => {
    assert.equal((await carol.c("GET", "/api/users/" + dave.id)).status, 200);
    const c = await quarantine("member", "@evdave");
    cases.member = c.id;
    assert.equal(c.subject_user_id, dave.id);
    assert.equal((await carol.c("GET", "/api/users/" + dave.id)).status, 404);
    assert.equal(await status(carol.c, "/uploads/" + ids.daveProfile), 404);
    assert.equal((await dave.c("GET", "/api/me")).status, 401);
    assert.match(c.context_window, /most recent chats/);
  });

  test("held rows survive account deletion, story expiry and chat cleanup", async () => {
    // admin delete is refused while held (before billing or a ban record changes anything)
    const del = await admin.c("DELETE", "/api/admin/users/" + alice.id, { confirm: "evalice", fraudRisk: false });
    assert.equal(del.status, 409);
    assert.equal(del.data.code, "evidence_hold");
    // bob's chat with alice holds evidence: bob can't self-delete (generic message), nothing is lost
    const bdel = await bob.c("DELETE", "/api/account", { username: "evbob", confirm: "DELETE" });
    assert.equal(bdel.status, 403);
    assert.equal(bdel.data.code, "deletion_blocked");
    // bob blocks alice: unheld messages go, held ones and the match row stay
    const heldBefore = q(srv.sqlite, "SELECT COUNT(*) c FROM messages WHERE evidence_case_id IS NOT NULL")[0].c;
    assert.ok(heldBefore > 0);
    assert.equal((await bob.c("POST", "/api/block", { userId: alice.id })).status, 200);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM messages WHERE evidence_case_id IS NOT NULL")[0].c, heldBefore);
    // disappearing-message cleanup skips held messages
    run(srv.sqlite, "UPDATE messages SET disappear=1, read_at=? WHERE id=?", "2020-01-01T00:00:00.000Z", ids.textMsg);
    await sleep(4000);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM messages WHERE id=?", ids.textMsg)[0].c, 1);
    // 24h story expiry skips the held story but removes carol's ordinary one
    const old = new Date(Date.now() - 3 * 86400000).toISOString();
    run(srv.sqlite, "UPDATE stories SET created_at=? WHERE id IN (?,?)", old, ids.story, ids.carolStory);
    assert.equal((await carol.c("GET", "/api/stories")).status, 200);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM stories WHERE id=?", ids.carolStory)[0].c, 0);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM stories WHERE id=?", ids.story)[0].c, 1);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM photo_files WHERE id=?", ids.storyMedia)[0].c, 1);
    // unban and warn/ban are refused while held (they would tip the member off or lift the hold)
    assert.equal((await admin.c("POST", "/api/admin/users/" + alice.id + "/unban", { note: "test" })).status, 409);
  });

  test("review view is blurred by default; reveal and preview are logged", async () => {
    const r = await admin.c("GET", "/api/admin/evidence/cases/" + cases.photo);
    assert.equal(r.status, 200);
    assert.equal(r.data.case.blurred, true);
    assert.ok(!JSON.stringify(r.data).includes("\"data\""), "no media bytes in the case view");
    const photo = r.data.case.items.find((i) => i.kind === "photo");
    const pv = await admin.c.raw("GET", "/api/admin/evidence/cases/" + cases.photo + "/items/" + photo.id + "/preview");
    assert.equal(pv.status, 200);
    const meta = await sharp(Buffer.from(await pv.arrayBuffer())).metadata();
    assert.ok(meta.width <= 48 && meta.height <= 48, "preview is a tiny blurred thumbnail");
    const rv = await admin.c.raw("GET", "/api/admin/evidence/cases/" + cases.photo + "/items/" + photo.id);
    assert.equal(rv.status, 200);
    assert.equal(crypto.createHash("sha256").update(Buffer.from(await rv.arrayBuffer())).digest("hex"), photo.sha256);
    assert.equal((await carol.c.raw("GET", "/api/admin/evidence/cases/" + cases.photo + "/items/" + photo.id)).status, 404);
    const acts = actions(srv.sqlite, cases.photo);
    assert.ok(acts.includes("view") && acts.includes("reveal") && acts.includes("export"));
  });

  test("report filed extends the hold to 1 year after the report date", async () => {
    const c0 = q(srv.sqlite, "SELECT * FROM evidence_cases WHERE id=?", cases.photo)[0];
    const filed = new Date(Date.parse(c0.quarantined_at) + 5 * 86400000);
    const fut = await admin.c("POST", "/api/admin/evidence/cases/" + cases.photo + "/report", { reportId: "123", reportedAt: new Date(Date.now() + 9 * 86400000).toISOString() });
    assert.equal(fut.status, 400, "no future dates");
    // A report date a few days later (within the allowed window: up to a day ahead)
    const ok = await admin.c("POST", "/api/admin/evidence/cases/" + cases.photo + "/report", { reportId: "CT-998877", reportedAt: new Date(Math.min(filed.getTime(), Date.now() + 3600000)).toISOString() });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    const c1 = q(srv.sqlite, "SELECT * FROM evidence_cases WHERE id=?", cases.photo)[0];
    assert.equal(c1.report_id, "CT-998877");
    assert.ok(Date.parse(c1.hold_until) >= Date.parse(c0.hold_until));
    assert.equal(Date.parse(c1.hold_until), Date.parse(c1.report_filed_at) + 365 * 86400000);
    assert.ok(actions(srv.sqlite, cases.photo).includes("report_filed"));
  });

  test("audit log is append-only (DB trigger, no edit routes)", async () => {
    assert.throws(() => run(srv.sqlite, "UPDATE evidence_audit SET action='x'"), /append-only/);
    assert.throws(() => run(srv.sqlite, "DELETE FROM evidence_audit"), /append-only/);
    for (const m of ["PATCH", "DELETE", "PUT"]) {
      assert.equal((await admin.c(m, "/api/admin/evidence/cases/" + cases.photo + "/audit")).status === 200, false);
      assert.equal((await admin.c(m, "/api/admin/evidence/cases/" + cases.photo)).status === 200, false);
    }
    assert.ok(q(srv.sqlite, "SELECT COUNT(*) c FROM evidence_audit")[0].c >= 8);
  });

  test("law enforcement hold keeps evidence past the hold date until it's cleared", async () => {
    assert.equal((await admin.c("POST", "/api/admin/evidence/cases/" + cases.video + "/le-hold", { on: true, note: "" })).status, 400, "note required");
    assert.equal((await admin.c("POST", "/api/admin/evidence/cases/" + cases.video + "/le-hold", { on: true, note: "Provo PD case 26-1234 preservation request" })).status, 200);
    run(srv.sqlite, "UPDATE evidence_cases SET hold_until=? WHERE id=?", "2020-01-01T00:00:00.000Z", cases.video);
    await sleep(3500);
    assert.equal(q(srv.sqlite, "SELECT status FROM evidence_cases WHERE id=?", cases.video)[0].status, "active");
    assert.ok(q(srv.sqlite, "SELECT data FROM evidence_items WHERE case_id=? AND kind='video'", cases.video)[0].data);
    assert.equal((await admin.c("POST", "/api/admin/evidence/cases/" + cases.video + "/le-hold", { on: false, note: "Provo PD released the request" })).status, 200);
    const done = await waitFor(() => q(srv.sqlite, "SELECT status FROM evidence_cases WHERE id=?", cases.video)[0].status === "destroyed");
    assert.ok(done, "destroyed once the LE hold was cleared and the date had passed");
    const acts = actions(srv.sqlite, cases.video);
    assert.ok(acts.includes("le_hold_on") && acts.includes("le_hold_off") && acts.includes("destroy"));
  });

  test("expiry destroys copies, hashes and the quarantined content; audit and stub stay", async () => {
    run(srv.sqlite, "UPDATE evidence_cases SET hold_until=? WHERE id=?", "2020-01-01T00:00:00.000Z", cases.photo);
    const done = await waitFor(() => q(srv.sqlite, "SELECT status FROM evidence_cases WHERE id=?", cases.photo)[0].status === "destroyed");
    assert.ok(done);
    const c = q(srv.sqlite, "SELECT * FROM evidence_cases WHERE id=?", cases.photo)[0];
    assert.equal(c.end_reason, "expired");
    assert.equal(c.report_id, "CT-998877", "stub keeps the report ID");
    assert.equal(c.subject_username, null);
    for (const it of q(srv.sqlite, "SELECT * FROM evidence_items WHERE case_id=?", cases.photo)) {
      assert.equal(it.data, null); assert.equal(it.sha256, null); assert.equal(it.dhash, null); assert.ok(it.destroyed_at);
    }
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM photo_files WHERE id=?", ids.profile)[0].c, 0, "quarantined photo deleted");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM evidence_links WHERE case_id=? AND released_at IS NULL", cases.photo)[0].c, 0);
    const acts = actions(srv.sqlite, cases.photo);
    assert.equal(acts[0], "quarantine");
    assert.equal(acts[acts.length - 1], "destroy");
  });

  test("destroy on law enforcement request needs a confirm and a note, and is logged", async () => {
    const url = "/api/admin/evidence/cases/" + cases.chat + "/destroy";
    assert.equal((await admin.c("POST", url, { confirm: "yes", note: "FBI request" })).status, 400);
    assert.equal((await admin.c("POST", url, { confirm: "DESTROY", note: "" })).status, 400);
    const r = await admin.c("POST", url, { confirm: "DESTROY", note: "FBI SLC request 2026-77 to destroy" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.case.status, "destroyed");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM chat_files WHERE id=?", ids.chatFile)[0].c, 0);
    assert.ok(actions(srv.sqlite, cases.chat).includes("destroy_le_request"));
    assert.equal((await admin.c("POST", url, { confirm: "DESTROY", note: "again please" })).status, 409);
  });

  test("release ends the hold: normal deletion rules apply again, copies destroyed by the job", async () => {
    const url = "/api/admin/evidence/cases/" + cases.member + "/release";
    assert.equal((await admin.c("POST", url, { confirm: "release", note: "mistake" })).status, 400);
    const r = await admin.c("POST", url, { confirm: "RELEASE", note: "Reviewed: not CSAM" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM photo_files WHERE user_id=? AND evidence_case_id IS NOT NULL", dave.id)[0].c, 0);
    assert.equal(q(srv.sqlite, "SELECT evidence_case_id FROM users WHERE id=?", dave.id)[0].evidence_case_id, null);
    const done = await waitFor(() => q(srv.sqlite, "SELECT status FROM evidence_cases WHERE id=?", cases.member)[0].status === "destroyed");
    assert.ok(done);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM photo_files WHERE id=?", ids.daveProfile)[0].c, 1, "release doesn't delete live content");
    const acts = actions(srv.sqlite, cases.member);
    assert.ok(acts.includes("release") && acts.includes("destroy"));
    // now an admin can delete the account again
    const del = await admin.c("DELETE", "/api/admin/users/" + dave.id, { confirm: "evdave", fraudRisk: false });
    assert.equal(del.status, 200, JSON.stringify(del.data));
  });
});

describe("CSAM evidence hold without EVIDENCE_ENCRYPTION_KEY (fail safe)", () => {
  let srv, admin, mallory, viewer, photo;
  before(async () => {
    srv = startServer({ KANDI_ADMINS: "evadmin2", EVIDENCE_SWEEP_MS: "600000", TAKEDOWN_BACKFILL_DELAY_MS: "600000" });
    await srv.ready;
    admin = await signup(srv.base, "evadmin2");
    mallory = await signup(srv.base, "evmallory");
    viewer = await signup(srv.base, "evviewer");
    photo = fileId(await uploadPhoto(mallory, await demoImage(7)));
  });
  after(() => srv && srv.stop());

  test("still hides and suspends, keeps plaintext in private storage, flags the case and alerts admin", async () => {
    const stored = Buffer.from(q(srv.sqlite, "SELECT data FROM photo_files WHERE id=?", photo)[0].data, "base64");
    const r = await admin.c("POST", "/api/admin/evidence/quarantine", { kind: "photo", id: "/uploads/" + photo });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.case.unencrypted, 1);
    assert.equal(await status(viewer.c, "/uploads/" + photo), 404);
    assert.equal((await mallory.c("GET", "/api/me")).status, 401);
    const it = q(srv.sqlite, "SELECT * FROM evidence_items WHERE case_id=? AND kind='photo'", r.data.case.id)[0];
    assert.equal(it.encrypted, 0);
    assert.deepEqual(Buffer.from(it.data, "base64"), stored, "evidence kept, not lost");
    await sleep(300);
    assert.match(srv.log(), /Evidence case #\d+ saved without encryption/);
    assert.ok(actions(srv.sqlite, r.data.case.id).includes("alert_unencrypted"));
    const view = await admin.c("GET", "/api/admin/evidence/cases/" + r.data.case.id);
    assert.equal(view.data.case.unencrypted, true);
  });
});
