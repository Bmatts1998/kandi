"use strict";

// Invite-only gate: until launch, only approved accounts get data. Blocked accounts and logged-out visitors
// get 403 invite_only, but log in, log out, delete account, legal pages, health and webhooks keep working.
// INVITE_ONLY=0 turns it off.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const inviteOnly = require("../src/invite-only");

function startServer(dir, extraEnv) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", ...extraEnv };
  delete env.DATABASE_URL;
  if (extraEnv && extraEnv.INVITE_ONLY === undefined) delete env.INVITE_ONLY;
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
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch (_) { data = { _text: text }; }
    return { status: res.status, data };
  };
}

const signupBody = (username, extra) => ({
  username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true,
  homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both", ...extra,
});
const rawDb = (dir, fn) => { const raw = new DatabaseSync(path.join(dir, "k.sqlite")); try { return fn(raw); } finally { raw.close(); } };

describe("unit: helpers", () => {
  test("the gate is on by default and INVITE_ONLY=0/off/false/no turns it off", () => {
    assert.equal(inviteOnly.isOn({}), true);
    assert.equal(inviteOnly.isOn({ INVITE_ONLY: "1" }), true);
    assert.equal(inviteOnly.isOn({ INVITE_ONLY: "" }), true);
    for (const v of ["0", "off", "OFF", "false", "no", " 0 "]) assert.equal(inviteOnly.isOn({ INVITE_ONLY: v }), false, v);
  });
  test("codes are unambiguous and normalized", () => {
    const c = inviteOnly.newCode();
    assert.match(c, /^[A-HJ-NP-Z2-9]{10}$/);
    assert.equal(inviteOnly.normalizeCode(" abc-def 12 "), "ABCDEF12");
  });
  test("invite usability: revoked, expired and used-up invites are refused", () => {
    const ok = { uses: 0, max_uses: 1, revoked_at: null, expires_at: null };
    assert.equal(inviteOnly.inviteUsable(ok), true);
    assert.equal(inviteOnly.inviteUsable({ ...ok, uses: 1 }), false);
    assert.equal(inviteOnly.inviteUsable({ ...ok, revoked_at: "x" }), false);
    assert.equal(inviteOnly.inviteUsable({ ...ok, expires_at: new Date(Date.now() - 1000).toISOString() }), false);
    assert.equal(inviteOnly.inviteUsable({ ...ok, expires_at: new Date(Date.now() + 100000).toISOString() }), true);
    assert.equal(inviteOnly.inviteUsable(null), false);
  });
  test("always-allowed and blocked-allowed paths", () => {
    for (const [m, p] of [["GET", "/api/health"], ["GET", "/healthz"], ["POST", "/api/stripe/webhook"], ["POST", "/api/login"], ["POST", "/api/signup"], ["POST", "/api/takedown"], ["GET", "/api/safety-link/abc"]]) {
      assert.equal(inviteOnly.isAlwaysAllowed(m, p), true, m + " " + p);
    }
    for (const [m, p] of [["GET", "/api/discover"], ["GET", "/api/share/x"], ["GET", "/api/plans"], ["POST", "/api/claim"], ["GET", "/api/admin/access"]]) {
      assert.equal(inviteOnly.isAlwaysAllowed(m, p), false, m + " " + p);
    }
    assert.equal(inviteOnly.isAllowedWhileBlocked("POST", "/api/logout"), true);
    assert.equal(inviteOnly.isAllowedWhileBlocked("DELETE", "/api/account"), true);
    assert.equal(inviteOnly.isAllowedWhileBlocked("GET", "/api/me"), false);
    assert.equal(inviteOnly.isAllowedWhileBlocked("PUT", "/api/me"), false);
  });
  test("migration approves the three starting accounts once, matched by id and username, and never again", async () => {
    const raw = new DatabaseSync(":memory:");
    raw.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT)");
    for (const [id, u] of [[11, "boston"], [12, "someone"], [27, "AppReview"], [84, "not_the_reviewer"]]) raw.prepare("INSERT INTO users VALUES (?,?)").run(id, u);
    const db = {
      exec: async (sql) => raw.exec(sql),
      prepare: (sql) => ({
        get: async (...a) => raw.prepare(sql).get(...a),
        all: async (...a) => raw.prepare(sql).all(...a),
        run: async (...a) => { const r = raw.prepare(sql).run(...a); return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }; },
      }),
    };
    await inviteOnly.migrateInviteOnly(db);
    const approved = () => raw.prepare("SELECT id FROM users WHERE access_approved=1 ORDER BY id").all().map((r) => r.id);
    assert.deepEqual(approved(), [11, 27]);
    raw.prepare("UPDATE users SET access_approved=0 WHERE id=11").run(); // a later revoke
    await inviteOnly.migrateInviteOnly(db);
    assert.deepEqual(approved(), [27]);
    raw.close();
  });
});

describe("server: invite-only on (default)", () => {
  let dir, srv, adminC, blockedC, vipC;
  const logged = () => client(srv.base);

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-invite-only-"));
    // First boot with the gate off, like the site before this change: three accounts exist.
    const first = startServer(dir, { INVITE_ONLY: "0" });
    await first.ready;
    for (const name of ["boston", "blocked_one", "vip_two"]) {
      const r = await client(first.base)("POST", "/api/signup", signupBody(name));
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    await first.stop();
    // Make it look like prod: only boston and vip_two approved; blocked_one is not.
    rawDb(dir, (raw) => raw.exec("UPDATE users SET access_approved=0 WHERE username='blocked_one'"));
    srv = startServer(dir, {}); // INVITE_ONLY unset = default ON
    await srv.ready;
    adminC = client(srv.base); blockedC = client(srv.base); vipC = client(srv.base);
    assert.equal((await adminC("POST", "/api/login", { username: "boston", password: "test-pass-123" })).status, 200);
    assert.equal((await vipC("POST", "/api/login", { username: "vip_two", password: "test-pass-123" })).status, 200);
  });
  after(async () => { if (srv) await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

  test("approved accounts keep working", async () => {
    const me = await adminC("GET", "/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user.username, "boston");
    assert.equal((await vipC("GET", "/api/matches")).status, 200);
  });

  test("logged-out visitors: no data, 401 on /api/me, public pages and health still work", async () => {
    const c = logged();
    assert.equal((await c("GET", "/api/me")).status, 401);
    for (const url of ["/api/plans", "/api/share/someone?k=abc", "/api/plus/founding", "/api/referral/preview/ABC", "/api/genres", "/api/claim/xyz"]) {
      const r = await c("GET", url);
      assert.equal(r.status, 403, url);
      assert.equal(r.data.error, "invite_only", url);
    }
    assert.equal((await c("GET", "/uploads/whatever.jpg")).status, 404);
    assert.equal((await c("GET", "/api/health")).status, 200);
    assert.equal((await c("GET", "/healthz")).status, 200);
    const cfg = await c("GET", "/api/auth/config");
    assert.equal(cfg.status, 200);
    assert.equal(cfg.data.inviteOnly, true);
    for (const page of ["/", "/privacy", "/terms", "/support", "/contact", "/report-image"]) {
      const res = await fetch(srv.base + page);
      assert.equal(res.status, 200, page);
    }
    // Stripe webhook is not blocked by the gate (it fails its own signature check instead).
    const hook = await c("POST", "/api/stripe/webhook", {});
    assert.notEqual(hook.data.error, "invite_only");
    // TAKE IT DOWN requests are not blocked by the gate (they fail their own validation instead).
    const td = await c("POST", "/api/takedown", {});
    assert.notEqual(td.data.error, "invite_only");
  });

  test("sign-up needs a valid invite; nothing is created without one", async () => {
    const c = logged();
    const before = rawDb(dir, (raw) => raw.prepare("SELECT COUNT(*) AS n FROM users").get().n);
    for (const body of [signupBody("nocode_user"), signupBody("badcode_user", { inviteCode: "ZZZZZZZZZZ" })]) {
      const r = await c("POST", "/api/signup", body);
      assert.equal(r.status, 403);
      assert.equal(r.data.error, "invite_only");
    }
    assert.equal(rawDb(dir, (raw) => raw.prepare("SELECT COUNT(*) AS n FROM users").get().n), before);
  });

  test("blocked account: can log in, gets only the invite-only response, can log out and delete itself", async () => {
    const login = await blockedC("POST", "/api/login", { username: "blocked_one", password: "test-pass-123" });
    assert.equal(login.status, 403);
    assert.equal(login.data.error, "invite_only");
    assert.equal(login.data.signedIn, true);
    assert.equal(login.data.user, undefined);
    for (const [m, url] of [["GET", "/api/me"], ["GET", "/api/discover"], ["GET", "/api/matches"], ["GET", "/api/events"], ["PUT", "/api/me"], ["GET", "/api/plans"]]) {
      const r = await blockedC(m, url, m === "PUT" ? {} : undefined);
      assert.equal(r.status, 403, url);
      assert.equal(r.data.error, "invite_only", url);
      assert.equal(r.data.signedIn, true);
    }
    assert.equal((await blockedC("POST", "/api/logout", {})).status, 200);
    assert.equal((await blockedC("GET", "/api/me")).status, 401);
    // Wrong confirmation reaches the delete handler (not the gate); the right one deletes the account.
    assert.equal((await blockedC("POST", "/api/login", { username: "blocked_one", password: "test-pass-123" })).status, 403);
    assert.equal((await blockedC("DELETE", "/api/account", { username: "blocked_one", confirm: "nope" })).status, 400);
    assert.equal((await blockedC("DELETE", "/api/account", { username: "blocked_one", confirm: "DELETE" })).status, 200);
    assert.equal(rawDb(dir, (raw) => raw.prepare("SELECT COUNT(*) AS n FROM users WHERE username='blocked_one'").get().n), 0);
  });

  test("admin tools are admin only", async () => {
    assert.equal((await vipC("GET", "/api/admin/access")).status, 404);
    assert.equal((await vipC("POST", "/api/admin/access/invites", {})).status, 404);
    assert.equal((await vipC("POST", "/api/admin/access/users/1/approve", {})).status, 404);
    const r = await adminC("GET", "/api/admin/access");
    assert.equal(r.status, 200);
    assert.equal(r.data.gateOn, true);
  });

  test("invite link: signs up an approved account once; revoke, approve and revoke work", async () => {
    const made = await adminC("POST", "/api/admin/access/invites", { label: "for Sam", maxUses: 1 });
    assert.equal(made.status, 200);
    const inv = made.data.invite;
    assert.match(inv.url, /\/invite\/[A-Z0-9]{10}$/);
    assert.equal(inv.state, "open");
    // Lowercase / spaced code still works.
    const sam = logged();
    const ok = await sam("POST", "/api/signup", signupBody("sam_invited", { inviteCode: inv.code.toLowerCase() }));
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    assert.equal((await sam("GET", "/api/me")).status, 200);
    assert.equal(rawDb(dir, (raw) => raw.prepare("SELECT access_approved AS a FROM users WHERE username='sam_invited'").get().a), 1);
    // One use only.
    const again = await logged()("POST", "/api/signup", signupBody("sam_again", { inviteCode: inv.code }));
    assert.equal(again.status, 403);
    // Revoked invite is refused.
    const second = (await adminC("POST", "/api/admin/access/invites", { maxUses: 3 })).data.invite;
    assert.equal((await adminC("POST", "/api/admin/access/invites/" + second.id + "/revoke", {})).status, 200);
    assert.equal((await logged()("POST", "/api/signup", signupBody("late_user", { inviteCode: second.code }))).status, 403);
    // List shows it all; counts are right.
    const list = (await adminC("GET", "/api/admin/access")).data;
    assert.ok(list.invites.some((i) => i.id === inv.id && i.state === "used"));
    assert.ok(list.invites.some((i) => i.id === second.id && i.state === "revoked"));
    // Approve / revoke a person.
    const samRow = list.accounts.find((a) => a.username === "sam_invited");
    assert.equal(samRow.approved, true);
    assert.equal((await adminC("POST", "/api/admin/access/users/" + samRow.id + "/revoke", {})).status, 200);
    assert.equal((await sam("GET", "/api/me")).status, 403);
    assert.equal((await adminC("POST", "/api/admin/access/users/" + samRow.id + "/approve", {})).status, 200);
    assert.equal((await sam("GET", "/api/me")).status, 200);
    // Boston can't lock himself out.
    const bostonId = list.accounts.find((a) => a.username === "boston").id;
    assert.equal((await adminC("POST", "/api/admin/access/users/" + bostonId + "/revoke", {})).status, 400);
  });
});

describe("server: INVITE_ONLY=0 turns the gate off", () => {
  let dir, srv;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-invite-off-"));
    srv = startServer(dir, { INVITE_ONLY: "0" });
    await srv.ready;
  });
  after(async () => { if (srv) await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

  test("anyone can sign up and use the app; new accounts are marked approved", async () => {
    const c = client(srv.base);
    const r = await c("POST", "/api/signup", signupBody("open_user"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await c("GET", "/api/matches")).status, 200);
    assert.equal((await client(srv.base)("GET", "/api/genres")).status, 200);
    assert.equal((await client(srv.base)("GET", "/api/auth/config")).data.inviteOnly, false);
    assert.equal(rawDb(dir, (raw) => raw.prepare("SELECT access_approved AS a FROM users WHERE username='open_user'").get().a), 1);
  });
});
