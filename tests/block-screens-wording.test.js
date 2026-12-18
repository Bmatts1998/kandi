"use strict";

// Blocked / removed screen wording (Boston approved, Dec 17 2026):
// - the signed-in invite-only gate screen uses the private invite-only beta wording, separate from BANNED_ERROR
// - out-of-region / non-member removals (stored reason "Outside Utah: Raveheart is Utah-only for now.")
//   use the approved removal wording, separate from BANNED_ERROR
// - real misconduct bans (rules, fraud, no/unknown reason) still use BANNED_ERROR
// Local sqlite only.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const bcrypt = require("bcryptjs");
const banMessage = require("../src/ban-message");

const ROOT = path.join(__dirname, "..");
const RULES = "This account was removed for breaking the Raveheart community rules. If you think this is a mistake, email safety@raveheart.app.";
const INVITE_GATE = "Raveheart is in a private, invite-only beta for Utah members right now. Your account is safe, and we'll let you know when we open up. You can log out, or delete your account and data.";
const REMOVED = "Your Raveheart profile was removed because the app is currently limited to invited Utah members for private testing. This isn't because of anything you did. Questions? Email raveheart.app@gmail.com.";

function viewInviteOnlySrc() {
  const app = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
  const start = app.indexOf("function viewInviteOnly()");
  assert.ok(start > 0, "viewInviteOnly exists");
  const end = app.indexOf("function viewBanned()", start);
  return app.slice(start, end);
}

describe("invite-only gate screen wording", () => {
  test("signed-in invite-only screen shows the approved beta wording", () => {
    const v = viewInviteOnlySrc();
    assert.ok(v.includes(INVITE_GATE), "approved invite-only wording present");
    assert.ok(!v.includes("This account isn't approved yet."), "old note removed");
    assert.ok(!v.includes(">Raveheart is invite-only right now.<"), "old heading removed");
  });
  test("invite-only screen never shows the misconduct ban wording", () => {
    const v = viewInviteOnlySrc();
    assert.ok(!v.includes("breaking the Raveheart community rules"));
    assert.ok(!v.includes(RULES));
    assert.notEqual(INVITE_GATE, banMessage.BANNED_ERROR);
  });
  test("invite-only screen keeps log out and delete account", () => {
    const v = viewInviteOnlySrc();
    assert.ok(v.includes('data-act="logout"'));
    assert.ok(v.includes('data-act="invite-delete-open"'));
  });
  test("logged-out auth screen heading is unchanged", () => {
    const app = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
    assert.ok(app.includes('<h2 class="h2" style="margin-top:18px">Raveheart is invite-only right now.</h2>'));
  });
});

describe("out-of-region / non-member removal wording", () => {
  test("approved text is exported and differs from BANNED_ERROR", () => {
    assert.equal(banMessage.OUT_OF_REGION_REMOVED, REMOVED);
    assert.equal(banMessage.BANNED_ERROR, RULES);
    assert.notEqual(REMOVED, RULES);
  });
  test("Utah-only / outside-Utah stored reasons show the approved removal wording", () => {
    for (const reason of ["Outside Utah: Raveheart is Utah-only for now.", "  outside utah :  Raveheart is Utah-only for now ", "Raveheart is Utah-only for now."]) {
      const msg = banMessage.bannedError({ banned_at: "x", ban_reason: reason, ban_fraud: 0 });
      assert.equal(msg, REMOVED);
      assert.ok(!/community rules/.test(msg));
    }
  });
  test("real misconduct bans still use BANNED_ERROR", () => {
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Outside Utah: Raveheart is Utah-only for now.", ban_fraud: 1 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Harassment or threats", ban_fraud: 0 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Romance scam", ban_fraud: 1 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "", ban_fraud: 0 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Outside Utah: lives in Denver, called her twice", ban_fraud: 0 }), RULES);
  });
  test("client ban screen shows the server message", () => {
    const app = fs.readFileSync(path.join(ROOT, "public", "app.js"), "utf8");
    assert.ok(app.includes('state.bannedMessage = data.error || "";'));
  });
});

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-blockword-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const sqlite = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: sqlite, SEED_ON_BOOT: "0", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL", "MEDIA_SCAN_PROVIDER", "SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "S3_BUCKET", "OBJECT_STORE_BUCKET"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(ROOT, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", () => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited:\n" + out)); });
  });
  return { child, base: "http://127.0.0.1:" + port, sqlite, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const sc = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const line of sc) { const pair = String(line || "").split(";")[0]; const i = pair.indexOf("="); if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

const TEST_HASH = bcrypt.hashSync("test-pass-123", 4);
function withDb(srv, fn) {
  const db = new DatabaseSync(srv.sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return fn(db); } finally { db.close(); }
}
function insertUser(srv, username, approved) {
  return withDb(srv, (db) => {
    db.prepare("INSERT INTO users (username, password_hash, name, age, access_approved) VALUES (?,?,?,?,?)").run(username, TEST_HASH, username, 25, approved ? 1 : 0);
    return db.prepare("SELECT id FROM users WHERE username=?").get(username).id;
  });
}
function banDirect(srv, id, reason, fraud = 0) {
  withDb(srv, (db) => db.prepare("UPDATE users SET banned_at=?, ban_reason=?, ban_fraud=? WHERE id=?").run(new Date().toISOString(), reason, fraud, id));
}

describe("HTTP: invite-only gate vs out-of-region removal vs misconduct ban", () => {
  let srv;
  before(async () => { srv = startServer({ INVITE_ONLY: "1" }); await srv.ready; });
  after(() => srv && srv.stop());

  test("unapproved signed-in account gets invite_only, not a ban", async () => {
    insertUser(srv, "bw_unapproved", false);
    const c = client(srv.base);
    const li = await c("POST", "/api/login", { username: "bw_unapproved", password: "test-pass-123" });
    assert.equal(li.status, 403);
    assert.equal(li.data.code, "invite_only");
    assert.notEqual(li.data.code, "banned");
    assert.ok(!JSON.stringify(li.data).includes("community rules"));
  });

  test("approved account banned as out-of-region sees the removal wording, not BANNED_ERROR", async () => {
    const id = insertUser(srv, "bw_region", true);
    banDirect(srv, id, "Outside Utah: Raveheart is Utah-only for now.");
    const r = await client(srv.base)("POST", "/api/login", { username: "bw_region", password: "test-pass-123" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "banned");
    assert.equal(r.data.error, REMOVED);
  });

  test("approved account with a rules ban still sees BANNED_ERROR", async () => {
    const id = insertUser(srv, "bw_rules", true);
    banDirect(srv, id, "Harassment or threats");
    const r = await client(srv.base)("POST", "/api/login", { username: "bw_rules", password: "test-pass-123" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "banned");
    assert.equal(r.data.error, RULES);
  });

  test("approved account with a fraud ban still sees BANNED_ERROR", async () => {
    const id = insertUser(srv, "bw_fraud", true);
    banDirect(srv, id, "Romance scam", 1);
    const r = await client(srv.base)("POST", "/api/login", { username: "bw_fraud", password: "test-pass-123" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "banned");
    assert.equal(r.data.error, RULES);
  });
});
