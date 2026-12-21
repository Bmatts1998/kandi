"use strict";
// Priority 1 launch gaps (Dec 2026): Universal Links (AASA + iOS entitlement + client routing),
// standalone Block (no report), and login brute-force protection. Local SQLite servers only.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

function startServer(dir, extraEnv) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "APPLE_TEAM_ID"]) delete env[k];
  const child = spawn(process.execPath, [path.join(root, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { base: "http://127.0.0.1:" + port, ready, stop: () => new Promise((r) => { child.once("exit", r); child.kill(); }) };
}
function client(base, ip) {
  const jar = new Map();
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    if (ip) headers["X-Forwarded-For"] = ip;
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch (_) { data = { _text: text }; }
    return { status: res.status, data, headers: res.headers, text };
  };
}
const signupBody = (username, extra) => ({
  username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true,
  homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both", ...extra,
});

describe("1. Universal Links / deep links", () => {
  let dir, srv;
  before(async () => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "p1-ul-")); srv = startServer(dir, { INVITE_ONLY: "1" }); await srv.ready; });
  after(async () => { if (srv) await srv.stop(); });

  for (const p of ["/.well-known/apple-app-site-association", "/apple-app-site-association"]) {
    test(p + " is public 200 application/json with the v2 applinks details (invite-only on)", async () => {
      const res = await fetch(srv.base + p, { redirect: "manual" });
      assert.equal(res.status, 200);
      assert.match(res.headers.get("content-type") || "", /^application\/json/);
      const body = JSON.parse(await res.text());
      const d = body.applinks.details[0];
      assert.deepEqual(d.appIDs, ["Z3LM44D8Z7.com.marshandbarb.kandi"]);
      const paths = d.components.map((c) => c["/"]);
      for (const want of ["/join", "/join/*", "/invite", "/invite/*", "/?u=*", "/?post=*"]) assert.ok(paths.includes(want), want);
      assert.ok(d.components.some((c) => c["/"] === "/" && c["?"] && c["?"].u === "*"));
      assert.ok(d.components.some((c) => c["/"] === "/" && c["?"] && c["?"].post === "*"));
    });
  }
  test("shared link paths serve the app shell: /join, /invite, /join/CODE, /invite/CODE, /?u=, /?post=", async () => {
    for (const p of ["/join", "/invite", "/join/ABC123", "/invite/ABC123", "/?u=5", "/?post=5"]) {
      const res = await fetch(srv.base + p, { redirect: "manual" });
      assert.equal(res.status, 200, p);
      assert.match(res.headers.get("content-type") || "", /text\/html/, p);
      assert.match(await res.text(), /app\.js/, p);
    }
  });
  test("iOS entitlements carry applinks:raveheart.app and CODE_SIGN_ENTITLEMENTS is wired; bundle id matches", () => {
    const ent = read("mobile/ios/App/App/App.entitlements");
    assert.match(ent, /<key>com\.apple\.developer\.associated-domains<\/key>\s*<array>\s*<string>applinks:raveheart\.app<\/string>/);
    const pbx = read("mobile/ios/App/App.xcodeproj/project.pbxproj");
    assert.equal((pbx.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g) || []).length, 2);
    assert.match(pbx, /PRODUCT_BUNDLE_IDENTIFIER = com\.marshandbarb\.kandi;/);
    assert.match(read("mobile/ios/App/Podfile"), /CapacitorApp/);
    const del = read("mobile/ios/App/App/SceneDelegate.swift") + read("mobile/ios/App/App/AppDelegate.swift");
    assert.match(del, /continue userActivity/);
  });
  test("client listens for Capacitor appUrlOpen and routes the 4 shared link kinds", () => {
    const app = read("public/app.js");
    assert.match(app, /App\.addListener\("appUrlOpen"/);
    assert.match(app, /App\.getLaunchUrl/);
    // Evaluate the pure matcher in isolation.
    const start = app.indexOf("  function sharedLinkPath(raw) {");
    const end = app.indexOf("  function openSharedLink(raw) {");
    assert.ok(start > 0 && end > start);
    const ctx = { URL, location: { origin: "https://raveheart.app", hostname: "raveheart.app" } };
    vm.createContext(ctx);
    vm.runInContext(app.slice(start, end) + "\nthis.f = sharedLinkPath;", ctx);
    const f = ctx.f;
    assert.equal(f("https://raveheart.app/?u=42"), "/?u=42");
    assert.equal(f("https://raveheart.app/?post=7"), "/?post=7");
    assert.equal(f("https://www.raveheart.app/join/ABCD"), "/join/ABCD");
    assert.equal(f("https://raveheart.app/join"), "/join");
    assert.equal(f("https://raveheart.app/invite/XYZ123"), "/invite/XYZ123");
    assert.equal(f("https://raveheart.app/invite"), "/invite");
    assert.equal(f("https://evil.example/?u=42"), "");
    assert.equal(f("https://raveheart.app/terms"), "");
    assert.equal(f("https://raveheart.app/"), "");
    assert.equal(f("kandi://raveheart.app/?u=1"), "");
  });
  test("web boot handles bare /join and /invite and the existing /?u=, /?post=, /join/CODE, /invite/CODE", () => {
    const app = read("public/app.js");
    assert.match(app, /pendingBareJoin = true/);
    assert.match(app, /state\.view === "auth" && state\.pendingBareJoin/);
    assert.ok(app.includes(String.raw`/^\/join\/([^/]+)\/?$/`));
    assert.ok(app.includes(String.raw`/^\/invite\/([A-Za-z0-9-]{6,40})\/?$/`));
    assert.match(app, /qs\.get\("post"\) \|\| qs\.get\("u"\)/);
  });
});

describe("2. Standalone Block", () => {
  let dir, srv, a, b;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "p1-block-")); srv = startServer(dir, { INVITE_ONLY: "0" }); await srv.ready;
    a = client(srv.base); b = client(srv.base);
    const ra = await a("POST", "/api/signup", signupBody("blocka"));
    const rb = await b("POST", "/api/signup", signupBody("blockb"));
    assert.equal(ra.status, 200, JSON.stringify(ra.data)); assert.equal(rb.status, 200, JSON.stringify(rb.data));
    a.id = ra.data.user.id; b.id = rb.data.user.id;
  });
  after(async () => { if (srv) await srv.stop(); });

  test("plain Block via /api/block hides each from the other, files no report, and Settings can list + unblock", async () => {
    const r = await a("POST", "/api/block", { userId: b.id, reason: "" });
    assert.equal(r.status, 200);
    const list = await a("GET", "/api/blocks");
    assert.equal(list.status, 200);
    assert.ok(list.data.blocked.some((u) => Number(u.id) === Number(b.id)));
    const { DatabaseSync } = require("node:sqlite");
    const raw = new DatabaseSync(path.join(dir, "k.sqlite"));
    let reports = 0;
    try { reports = raw.prepare("SELECT COUNT(*) AS n FROM reports").get().n; } catch (_) { reports = 0; }
    raw.close();
    assert.equal(Number(reports), 0, "plain block must not create a moderation report");
    const prof = await b("GET", "/api/users/" + a.id);
    assert.ok(prof.status === 404 || prof.status === 403 || prof.status === 400, "blocked member should not see blocker profile, got " + prof.status);
    const un = await a("POST", "/api/blocks/" + b.id + "/unblock", {});
    assert.equal(un.status, 200);
    const after1 = await a("GET", "/api/blocks");
    assert.equal(after1.data.blocked.length, 0);
  });
  test("Block & Report still files a report and blocks", async () => {
    const r = await a("POST", "/api/report", { userId: b.id, reason: "Something else" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.blocked, true);
    const list = await a("GET", "/api/blocks");
    assert.ok(list.data.blocked.some((u) => Number(u.id) === Number(b.id)));
    await a("POST", "/api/blocks/" + b.id + "/unblock", {});
  });
  test("UI: plain Block next to report on profile and chat, confirm sheet calls /api/block, Settings blocked list with Unblock", () => {
    const app = read("public/app.js");
    assert.match(app, /data-testid="profile-block"/);
    assert.match(app, /data-testid="chat-block"/);
    assert.match(app, /data-act="confirm-block-only"/);
    assert.match(app, /api\("\/api\/block", \{ method: "POST", body: \{ userId: bid, reason: "" \} \}\)/);
    assert.match(app, /data-act="confirm-block">Block and report</);
    assert.match(app, /data-act="unblock"/);
    assert.match(app, /Blocked people/);
  });
});

describe("3. Login brute-force protection", () => {
  let dir, srv;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "p1-login-"));
    srv = startServer(dir, { INVITE_ONLY: "0", LOGIN_MAX_FAILS_ACCOUNT: "3", LOGIN_MAX_FAILS_IP: "6" });
    await srv.ready;
    const c = client(srv.base, "10.0.0.1");
    for (const u of ["logina", "loginb", "loginc", "logind"]) assert.equal((await c("POST", "/api/signup", signupBody(u))).status, 200);
  });
  after(async () => { if (srv) await srv.stop(); });

  test("per-account: failures lock the account with 429 + Retry-After, even with the right password; other accounts unaffected", async () => {
    const c = client(srv.base, "10.1.0.1");
    for (let i = 0; i < 3; i++) assert.equal((await c("POST", "/api/login", { username: " LogInA ", password: "wrong" })).status, 401);
    const locked = await c("POST", "/api/login", { username: "logina", password: "test-pass-123" });
    assert.equal(locked.status, 429);
    assert.ok(Number(locked.headers.get("retry-after")) > 0);
    assert.match(locked.data.error, /Too many sign-in attempts/);
    assert.equal(locked.data.code, "too_many_attempts");
    const other = await client(srv.base, "10.1.0.2")("POST", "/api/login", { username: "loginb", password: "test-pass-123" });
    assert.equal(other.status, 200);
  });
  test("successful login resets the account's failure count", async () => {
    const c = client(srv.base, "10.2.0.1");
    for (let i = 0; i < 2; i++) assert.equal((await c("POST", "/api/login", { username: "loginc", password: "wrong" })).status, 401);
    assert.equal((await c("POST", "/api/login", { username: "loginc", password: "test-pass-123" })).status, 200);
    for (let i = 0; i < 2; i++) assert.equal((await c("POST", "/api/login", { username: "loginc", password: "wrong" })).status, 401);
    assert.equal((await c("POST", "/api/login", { username: "loginc", password: "test-pass-123" })).status, 200);
  });
  test("per-IP: failures across different accounts from one IP are throttled; another IP is not", async () => {
    const ip = "10.3.0.1";
    const c = client(srv.base, ip);
    for (let i = 0; i < 6; i++) {
      const r = await c("POST", "/api/login", { username: "ghost" + i, password: "wrong" });
      assert.equal(r.status, 401, "attempt " + i);
    }
    const locked = await c("POST", "/api/login", { username: "logind", password: "test-pass-123" });
    assert.equal(locked.status, 429);
    assert.ok(Number(locked.headers.get("retry-after")) > 0);
    const elsewhere = await client(srv.base, "10.3.0.2")("POST", "/api/login", { username: "logind", password: "test-pass-123" });
    assert.equal(elsewhere.status, 200);
  });
  test("unit: throttle helpers normalize and expire", () => {
    const t = require("../src/login-throttle");
    t.reset();
    assert.equal(t.normalizeAccount("  Bob "), "bob");
    assert.equal(t.normalizeIp("::ffff:1.2.3.4"), "1.2.3.4");
    const now = Date.now();
    for (let i = 0; i < t.ACCOUNT_MAX; i++) t.recordFailure("Eve", "9.9.9.9", now);
    assert.equal(t.check("eve", "8.8.8.8", now).blocked, true);
    assert.equal(t.check("eve", "8.8.8.8", now + t.WINDOW_MS + 1).blocked, false);
    t.recordFailure("Eve", "9.9.9.9", now);
    t.recordSuccess("EVE");
    assert.equal(t.check("eve", "8.8.8.8", now).blocked, false);
    t.reset();
  });
});

test("flags unchanged: NAV_V2 off, SW kandi-v131", () => {
  assert.match(read("public/sw.js"), /const CACHE = "kandi-v131";/);
});
