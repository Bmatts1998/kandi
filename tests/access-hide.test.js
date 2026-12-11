"use strict";

// Invite-only follow-ups (Boston, Dec 8 2026):
//  1. no push notifications to accounts that aren't access-approved while INVITE_ONLY is on;
//  2. blocked (not approved) real accounts are hidden from approved accounts everywhere profiles show.
// Sample (demo) profiles keep the demo-hide behavior; with INVITE_ONLY=0 nothing changes.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const accessHide = require("../src/access-hide");
const { open } = require("../src/db");
const push = require("../src/push");

function startServer(dir, extraEnv) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL"]) delete env[k];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { base: "http://127.0.0.1:" + port, ready, stop: () => new Promise((r) => { child.once("exit", r); child.kill(); }) };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

const signupBody = (username) => ({
  username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true,
  homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both",
});
const rawDb = (dir, fn) => { const raw = new DatabaseSync(path.join(dir, "k.sqlite")); raw.exec("PRAGMA foreign_keys = ON;"); try { return fn(raw); } finally { raw.close(); } };
const ids = (list) => (list || []).map((p) => Number(p.id));

describe("access-hide helpers", () => {
  test("hidden only while INVITE_ONLY is on, only real (non-demo) unapproved accounts, never yourself", async () => {
    const row = (o) => Object.assign({ id: 5, is_demo: 0, access_approved: 0 }, o);
    assert.equal(accessHide.accessHiddenFrom({ id: 1 }, row(), { INVITE_ONLY: "1" }), true);
    assert.equal(accessHide.accessHiddenFrom({ id: 1 }, row({ access_approved: 1 }), { INVITE_ONLY: "1" }), false);
    assert.equal(accessHide.accessHiddenFrom({ id: 1 }, row({ is_demo: 1 }), { INVITE_ONLY: "1" }), false);
    assert.equal(accessHide.accessHiddenFrom({ id: 5 }, row(), { INVITE_ONLY: "1" }), false);
    assert.equal(accessHide.accessHiddenFrom({ id: 1 }, row(), { INVITE_ONLY: "0" }), false);
    const db = await open();
    const tag = Math.random().toString(36).slice(2, 8);
    const mk = async (n, o) => Number((await db.prepare(`INSERT INTO users (username,password_hash,name,age,is_demo,access_approved) VALUES (?,?,?,?,?,?)`).run(n + tag, "x", n, 25, o.demo || 0, o.approved || 0)).lastInsertRowid);
    const viewer = await mk("viewer", { approved: 1 });
    const blocked = await mk("blockedreal", {});
    const demo = await mk("demodemo", { demo: 1 });
    const ok = await mk("approvedtwo", { approved: 1 });
    const on = await accessHide.hiddenBlockedIds(db, viewer, { INVITE_ONLY: "1" });
    const mine = new Set([viewer, blocked, demo, ok]);
    assert.deepEqual([...on].filter((x) => mine.has(x)), [blocked]); // the shared test DB may hold other accounts
    assert.ok(!on.has(demo) && !on.has(ok) && !on.has(viewer));
    assert.equal((await accessHide.hiddenBlockedIds(db, viewer, { INVITE_ONLY: "0" })).size, 0);
  });
});

describe("push: no pushes to blocked accounts while INVITE_ONLY is on", () => {
  async function setup() {
    const db = await open();
    const tag = Math.random().toString(36).slice(2, 8);
    const mk = async (n, approved) => Number((await db.prepare(`INSERT INTO users (username,password_hash,name,age,access_approved) VALUES (?,?,?,?,?)`).run(n + tag, "x", n, 25, approved)).lastInsertRowid);
    const approved = await mk("approvedp", 1);
    const blocked = await mk("blockedp", 0);
    const calls = [];
    const sender = { send: async (token) => { calls.push(token); return { ok: true }; } };
    const inviteOnly = require("../src/invite-only");
    const p = push.createPush({
      getDb: () => db, env: { PUSH_ENABLED: "1" }, senders: { ios: sender, android: sender, web: { publicKey: "P", send: async (s) => { calls.push(s); return { ok: true }; } } },
      accessAllowed: async (userId) => {
        if (!inviteOnly.isOn()) return true;
        const u = await db.prepare(`SELECT id, access_approved FROM users WHERE id=?`).get(Number(userId));
        return inviteOnly.isApproved(u);
      },
      log: () => {},
    });
    return { db, p, approved, blocked, calls, restore: () => {} };
  }

  test("gate on: blocked recipient gets nothing; approved recipient does. Gate off: both do", async () => {
    const prevEnv = process.env.INVITE_ONLY;
    const s = await setup();
    try {
      const TOK = "a".repeat(64); const TOK2 = "b".repeat(64);
      await s.p.register(s.approved, TOK, "ios");
      await s.p.register(s.blocked, TOK2, "ios");
      process.env.INVITE_ONLY = "1";
      const r1 = await s.p.notify(s.blocked, { type: "match", matchId: 1, user: { id: s.approved, name: "A" } }, {});
      assert.equal(r1.skipped, "invite_only");
      assert.equal(s.calls.length, 0);
      const r2 = await s.p.notify(s.approved, { type: "match", matchId: 1, user: { id: s.blocked, name: "B" } }, {});
      assert.equal(r2.sent, 1);
      assert.equal(s.calls.length, 1);
      process.env.INVITE_ONLY = "0";
      const r3 = await s.p.notify(s.blocked, { type: "match", matchId: 2, user: { id: s.approved, name: "A" } }, {});
      assert.equal(r3.sent, 1);
    } finally {
      if (prevEnv === undefined) delete process.env.INVITE_ONLY; else process.env.INVITE_ONLY = prevEnv;
      s.restore();
    }
  });
});

// ---- server-level: approved viewer vs blocked real account ----
function scenario(gateOn) {
  const ctx = {};
  before(async () => {
    ctx.dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ahs-"));
    const first = startServer(ctx.dir, { INVITE_ONLY: "0" });
    await first.ready;
    for (const name of ["ah_boston", "ah_friend", "ah_blocked", "ah_demo"]) {
      const r = await client(first.base)("POST", "/api/signup", signupBody(name));
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    await first.stop();
    const id = {};
    rawDb(ctx.dir, (raw) => {
      for (const n of ["ah_boston", "ah_friend", "ah_blocked", "ah_demo"]) id[n] = Number(raw.prepare("SELECT id FROM users WHERE username=?").get(n).id);
      raw.exec("UPDATE users SET access_approved=1");
      raw.exec("UPDATE users SET access_approved=0 WHERE username='ah_blocked'");
      raw.prepare("UPDATE users SET is_demo=1 WHERE username='ah_demo'").run();
      const blocked = id.ah_blocked; const boston = id.ah_boston;
      // blocked account liked boston, is matched with boston, posted, is going to a show.
      raw.prepare("INSERT INTO likes (from_id,to_id,target_type,target_id,comment) VALUES (?,?,?,?,?)").run(blocked, boston, "photo", "0", "hi");
      const [a, b] = boston < blocked ? [boston, blocked] : [blocked, boston];
      const m = raw.prepare("INSERT INTO matches (a_id,b_id) VALUES (?,?)").run(a, b);
      raw.prepare("INSERT INTO messages (match_id,from_id,text) VALUES (?,?,?)").run(Number(m.lastInsertRowid), blocked, "hello");
      ctx.postId = Number(raw.prepare("INSERT INTO posts (user_id, caption) VALUES (?,?)").run(blocked, "blocked post").lastInsertRowid);
      const starts = new Date(Date.now() + 86400000).toISOString(); const ends = new Date(Date.now() + 2 * 86400000).toISOString();
      raw.prepare(`INSERT INTO events (id, event_key, name, city, date_label, venue, genres, artists, emoji, color, is_example, category, starts_at, ends_at, status, time_tba)
        VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,'active',0)`).run("ah-show", "ah-show", "Access Show", "Salt Lake City", "Tomorrow", "Venue", "[]", "[]", "", "", "rave", starts, ends);
      for (const uid of [boston, blocked, id.ah_friend]) raw.prepare("INSERT INTO event_going (user_id, event_id, event_key) VALUES (?,?,?)").run(uid, "ah-show", "ah-show");
      raw.prepare("UPDATE users SET share_token='ah-share-token-1' WHERE id=?").run(blocked);
      // separate blocked account that only LIKED boston (not matched), plus an approved one that liked boston
      for (const [n, ap] of [["ah_liker_blocked", 0], ["ah_liker_ok", 1]]) {
        const info = raw.prepare("INSERT INTO users (username,password_hash,name,age,access_approved) SELECT ?, password_hash, ?, 25, ? FROM users WHERE username='ah_friend'").run(n, n, ap);
        id[n] = Number(info.lastInsertRowid);
        raw.prepare("INSERT INTO likes (from_id,to_id,target_type,target_id,comment) VALUES (?,?,?,?,?)").run(id[n], boston, "photo", "0", "hi");
      }
    });
    ctx.id = id;
    ctx.srv = startServer(ctx.dir, { INVITE_ONLY: gateOn ? "1" : "0" });
    await ctx.srv.ready;
    ctx.boston = client(ctx.srv.base);
    assert.equal((await ctx.boston("POST", "/api/login", { username: "ah_boston", password: "test-pass-123" })).status, 200);
  });
  after(async () => { if (ctx.srv) await ctx.srv.stop(); fs.rmSync(ctx.dir, { recursive: true, force: true }); });
  return ctx;
}

describe("gate ON: blocked real accounts hidden from approved accounts", () => {
  const ctx = scenario(true);
  test("Discover", async () => {
    const d = await ctx.boston("GET", "/api/discover");
    assert.equal(d.status, 200);
    assert.ok(!ids(d.data.people).includes(ctx.id.ah_blocked), "blocked account in Discover");
    assert.ok(ids(d.data.people).includes(ctx.id.ah_friend), "other approved account still shows");
  });
  test("likes received, matches/chats, notifications", async () => {
    const l = await ctx.boston("GET", "/api/likes-received");
    assert.equal(l.data.count, 1, "only the approved liker counts: " + JSON.stringify(l.data));
    const n2 = await ctx.boston("GET", "/api/notifications");
    assert.equal((n2.data.notifications || []).filter((x) => x.user && Number(x.user.id) === ctx.id.ah_liker_blocked).length, 0);
    const m = await ctx.boston("GET", "/api/matches");
    assert.equal((m.data.matches || []).filter((x) => Number(x.user.id) === ctx.id.ah_blocked).length, 0);
    assert.notEqual((await ctx.boston("GET", "/api/chats/" + ctx.id.ah_blocked)).status, 200);
    const n = await ctx.boston("GET", "/api/notifications");
    assert.equal((n.data.notifications || []).filter((x) => x.user && Number(x.user.id) === ctx.id.ah_blocked).length, 0);
  });
  test("profile page, share link, follow, pass, report, friends search", async () => {
    const b = ctx.id.ah_blocked;
    assert.equal((await ctx.boston("GET", "/api/users/" + b)).status, 404);
    assert.equal((await ctx.boston("GET", "/api/share/ah_blocked?k=ah-share-token-1")).status, 404);
    assert.equal((await ctx.boston("POST", "/api/users/" + b + "/follow", {})).status, 404);
    assert.equal((await ctx.boston("POST", "/api/pass", { userId: b })).status, 404);
    assert.equal((await ctx.boston("POST", "/api/report", { userId: b, reason: "x" })).status, 404);
    const s = await ctx.boston("GET", "/api/friends/search?q=ah_blocked");
    assert.equal((s.data.people || []).length, 0);
  });
  test("shows: going lists", async () => {
    const e = await ctx.boston("GET", "/api/events/ah-show");
    assert.equal(e.status, 200);
    assert.ok(!ids(e.data.event.going).includes(ctx.id.ah_blocked));
    assert.ok(ids(e.data.event.going).includes(ctx.id.ah_friend));
  });
  test("posts and feed", async () => {
    assert.equal((await ctx.boston("GET", "/api/posts/" + ctx.postId)).status, 404);
    const f = await ctx.boston("GET", "/api/feed/popular");
    assert.ok(!(f.data.posts || []).some((p) => Number(p.id) === ctx.postId));
  });
  test("blocked account still gets the invite-only answer (login behavior unchanged), and rows are untouched", async () => {
    const c = client(ctx.srv.base);
    const r = await c("POST", "/api/login", { username: "ah_blocked", password: "test-pass-123" });
    assert.equal(r.status, 403);
    assert.equal(r.data.error, "invite_only");
    const row = rawDb(ctx.dir, (raw) => raw.prepare("SELECT name, access_approved FROM users WHERE username='ah_blocked'").get());
    assert.equal(row.name, "ah_blocked");
    assert.equal(row.access_approved, 0);
  });
});

describe("gate OFF: blocked accounts are visible again, exactly as before", () => {
  const ctx = scenario(false);
  test("Discover, likes, matches, profile, shows", async () => {
    const b = ctx.id.ah_blocked;
    // Discover never lists people you're already matched with, so check it from a third approved account.
    const friend = client(ctx.srv.base);
    assert.equal((await friend("POST", "/api/login", { username: "ah_friend", password: "test-pass-123" })).status, 200);
    const d = await friend("GET", "/api/discover");
    assert.ok(ids(d.data.people).includes(b));
    assert.equal((await ctx.boston("GET", "/api/likes-received")).data.count, 2, "both likers count when the gate is off");
    const m = await ctx.boston("GET", "/api/matches");
    assert.equal((m.data.matches || []).filter((x) => Number(x.user.id) === b).length, 1);
    assert.equal((await ctx.boston("GET", "/api/users/" + b)).status, 200);
    const e = await ctx.boston("GET", "/api/events/ah-show");
    assert.ok(ids(e.data.event.going).includes(b));
    assert.equal((await ctx.boston("GET", "/api/share/ah_blocked?k=ah-share-token-1")).status, 200);
  });
});
