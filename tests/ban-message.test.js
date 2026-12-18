"use strict";

// Banned-member message (Boston approved, Dec 8 2026): a banned member sees the ban's real stored
// reason when it is a known non-rules reason (e.g. user 85 "Outside Utah: Raveheart is Utah-only
// for now."), and keeps the community-rules wording for rules/fraud bans, takedown suspensions and
// bans with no stored or unknown (possibly internal admin note) reason. Local sqlite only.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const banMessage = require("../src/ban-message");
const takedownLib = require("../src/takedown");

const RULES = "This account was removed for breaking the Raveheart community rules. If you think this is a mistake, email safety@raveheart.app.";
const UTAH = "Your Raveheart profile was removed because the app is currently limited to invited Utah members for private testing. This isn't because of anything you did. Questions? Email raveheart.app@gmail.com.";
const SUSPENDED = takedownLib.SUSPENDED_ERROR + "safety@raveheart.app.";

describe("unit: banned message", () => {
  test("existing wording is unchanged", () => {
    assert.equal(banMessage.BANNED_ERROR, RULES);
  });
  test("Julia's stored reason shows the member-facing part, without the internal 'Outside Utah:' label", () => {
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Outside Utah: Raveheart is Utah-only for now.", ban_fraud: 0 }), UTAH);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "  outside utah :  Raveheart is Utah-only for now ", ban_fraud: 0 }), UTAH);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Raveheart is Utah-only for now.", ban_fraud: 0 }), UTAH);
  });
  test("fraud bans keep the community-rules wording even with a known reason", () => {
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Outside Utah: Raveheart is Utah-only for now.", ban_fraud: 1 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Romance scam", ban_fraud: 1 }), RULES);
  });
  test("rules bans, no reason, and unknown (possibly internal) notes keep the community-rules wording", () => {
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Harassment or threats", ban_fraud: 0 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "", ban_fraud: 0 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: null, ban_fraud: 0 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "internal: reported by 3 people, talked to lawyer", ban_fraud: 0 }), RULES);
    assert.equal(banMessage.bannedError({ banned_at: "x", ban_reason: "Outside Utah: lives in Denver, called her twice", ban_fraud: 0 }), RULES);
    assert.equal(banMessage.bannedError(null), RULES);
  });
  test("takedown suspensions keep their neutral message", () => {
    assert.equal(banMessage.bannedError({ banned_at: "x", takedown_suspended_id: 3, ban_reason: takedownLib.SUSPEND_REASON }, { takedownSuspendedError: SUSPENDED }), SUSPENDED);
  });
});

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-banmsg-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const sqlite = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: sqlite, SEED_ON_BOOT: "0", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL", "MEDIA_SCAN_PROVIDER", "SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "S3_BUCKET", "OBJECT_STORE_BUCKET"]) {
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
  return { child, base, sqlite, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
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

const bcrypt = require("bcryptjs");
const TEST_HASH = bcrypt.hashSync("test-pass-123", 4);
// With INVITE_ONLY=1 sign-up needs an invite, so create the (unapproved) test account directly in local sqlite.
function insertUser(srv, username) {
  const db = new DatabaseSync(srv.sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try {
    const info = db.prepare("INSERT INTO users (username,password_hash,name,age,access_approved) VALUES (?,?,?,?,0)").run(username, TEST_HASH, username, 25);
    return { c: client(srv.base), id: Number(info.lastInsertRowid), username };
  } finally { db.close(); }
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}

function run(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).run(...args); } finally { db.close(); }
}

// Mirrors a ban set outside the moderation queue (as with user 85): stored reason, no report.
function banDirect(srv, id, reason, fraud = 0) {
  run(srv.sqlite, "UPDATE users SET banned_at=?, ban_reason=?, ban_fraud=? WHERE id=?", new Date().toISOString(), reason, fraud, id);
}

for (const inviteOnly of ["0", "1"]) {
  describe("banned login message (INVITE_ONLY=" + inviteOnly + ")", () => {
    let srv;
    before(async () => {
      srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", INVITE_ONLY: inviteOnly });
      await srv.ready;
    });
    after(() => srv && srv.stop());

    const login = (username) => client(srv.base)("POST", "/api/login", { username, password: "test-pass-123" });
    const mk = (username) => (inviteOnly === "1" ? Promise.resolve(insertUser(srv, username)) : signup(srv.base, username));

    test("Utah-only ban: login shows the real reason", async () => {
      const u = await mk("bm_utah" + inviteOnly);
      banDirect(srv, u.id, "Outside Utah: Raveheart is Utah-only for now.");
      const r = await login(u.username);
      assert.equal(r.status, 403);
      assert.equal(r.data.code, "banned");
      assert.equal(r.data.error, UTAH);
      assert.ok(!/Outside Utah/.test(r.data.error), "internal label not shown");
      assert.ok(!/community rules/.test(r.data.error));
    });

    test("existing session on /api/me: banned message when invite-only is off; unchanged invite-only screen when it is on and the account isn't approved", async () => {
      const u = await mk("bm_session" + inviteOnly);
      const c = client(srv.base);
      const li = await c("POST", "/api/login", { username: u.username, password: "test-pass-123" });
      assert.ok(li.status === 200 || (inviteOnly === "1" && li.status === 403 && li.data.code === "invite_only"), JSON.stringify(li.data));
      banDirect(srv, u.id, "Outside Utah: Raveheart is Utah-only for now.");
      const r = await c("GET", "/api/me");
      assert.equal(r.status, 403);
      if (inviteOnly === "1") {
        // The invite-only gate runs before the ban check for signed-in requests. Left as is.
        assert.equal(r.data.code, "invite_only");
      } else {
        assert.equal(r.data.code, "banned");
        assert.equal(r.data.error, UTAH);
      }
    });

    test("fraud ban keeps the community-rules wording", async () => {
      const u = await mk("bm_fraud" + inviteOnly);
      banDirect(srv, u.id, "Romance scam", 1);
      const r = await login(u.username);
      assert.equal(r.status, 403);
      assert.equal(r.data.code, "banned");
      assert.equal(r.data.error, RULES);
    });

    test("rules ban with an admin note, and a ban with no reason, keep the community-rules wording", async () => {
      const a = await mk("bm_rules" + inviteOnly);
      banDirect(srv, a.id, "Harassment: internal note about the reporter");
      let r = await login(a.username);
      assert.equal(r.data.code, "banned");
      assert.equal(r.data.error, RULES);
      assert.ok(!/internal note/.test(JSON.stringify(r.data)), "admin note not exposed");
      const b = await mk("bm_none" + inviteOnly);
      banDirect(srv, b.id, "");
      r = await login(b.username);
      assert.equal(r.data.code, "banned");
      assert.equal(r.data.error, RULES);
    });

    test("takedown suspension keeps its neutral message", async () => {
      const u = await mk("bm_td" + inviteOnly);
      run(srv.sqlite, "UPDATE users SET banned_at=?, ban_reason=?, ban_fraud=0, takedown_suspended_id=1 WHERE id=?", new Date().toISOString(), takedownLib.SUSPEND_REASON, u.id);
      const r = await login(u.username);
      assert.equal(r.data.code, "banned");
      assert.equal(r.data.error, SUSPENDED);
    });
  });
}

describe("client ban screen shows the server's message", () => {
  test("viewBanned uses state.bannedMessage (set from the 403 banned error)", () => {
    const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    assert.ok(app.includes("state.bannedMessage = data.error || \"\";"));
    assert.match(app, /esc\(state\.bannedMessage \|\| "This account was removed for breaking the Raveheart community rules\."\)/);
  });
});
