"use strict";

// Terms additions (Feedback, Beta testers) and the one-time in-app "Beta testers" notice.
// Boston approved on Exec Staff's card, Dec 8 2026, 4:07 PM MT.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const betaNotice = require("../src/beta-notice");

const FEEDBACK = "Feedback — If you send us ideas, suggestions or other feedback about Raveheart, we may use them for any purpose without owing you anything, including payment or credit. Feedback isn't confidential, so please don't send us anything you want to keep private or expect to be paid for. This doesn't change your rights in your own photos, messages and profile content.";
const BETA = "Beta testers: If you joined Raveheart during the invite-only beta, your account, profile and matches carry over when we launch. You don't need to sign up again.";

function startServer(dir, extraEnv) {
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", ...extraEnv };
  delete env.DATABASE_URL;
  if (!(extraEnv && "INVITE_ONLY" in extraEnv)) delete env.INVITE_ONLY;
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
  return async function call(method, url, body, headers) {
    const h = { "Content-Type": "application/json", ...(headers || {}) };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) h.Cookie = cookie;
    const res = await fetch(base + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    const text = await res.text();
    let data = {};
    try { data = JSON.parse(text); } catch (_) { data = { _text: text }; }
    return { status: res.status, data, text };
  };
}

const signupBody = (username, extra) => ({
  username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true,
  homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both", ...extra,
});
const rawDb = (dir, fn) => { const raw = new DatabaseSync(path.join(dir, "k.sqlite")); try { return fn(raw); } finally { raw.close(); } };
const read = (f) => fs.readFileSync(path.join(__dirname, "..", f), "utf8");

describe("Terms: Feedback and Beta testers sections", () => {
  const html = read("public/terms.html");
  test("Feedback section has the approved text exactly", () => {
    assert.ok(html.includes("<h2>Feedback</h2>\n  <p>" + FEEDBACK + "</p>"));
  });
  test("Beta testers section has the approved text exactly", () => {
    assert.ok(html.includes("<h2>Beta testers</h2>\n  <p>" + BETA + "</p>"));
  });
  test("new sections come right after 'Your content'", () => {
    const yc = html.indexOf("<h2>Your content</h2>");
    const fb = html.indexOf("<h2>Feedback</h2>");
    const bt = html.indexOf("<h2>Beta testers</h2>");
    const sv = html.indexOf("<h2>Selfie verification</h2>");
    assert.ok(yc < fb && fb < bt && bt < sv);
  });
  test("Terms 'last updated' is December 10, 2026", () => {
    assert.ok(html.includes("<p>Last updated December 10, 2026.</p>"));
    assert.ok(!html.includes("Last updated December 8, 2026"));
  });
  test("the in-app notice uses the same Beta testers text", () => {
    assert.equal(betaNotice.TEXT, BETA);
    assert.ok(read("public/app.js").includes('const BETA_NOTICE_TEXT = "' + BETA + '"'));
  });
  test("no forced re-acceptance: the re-accept gate is off unless TERMS_REACCEPT_GATE is set", () => {
    const t = require("../src/terms");
    assert.equal(t.TERMS_VERSION, "2026-12-10");
    assert.equal(t.gateEnabled({}), false);
  });
  test("service worker version is at least kandi-v93 (never the held kandi-v89)", () => {
    const m = read("public/sw.js").match(/const CACHE = "kandi-v(\d+)";/);
    assert.ok(m, "cache name");
    assert.ok(Number(m[1]) >= 93 && Number(m[1]) !== 89, "kandi-v" + m[1]);
  });
});

describe("unit: who gets the beta notice", () => {
  const approved = { id: 1, access_approved: 1, beta_notice_seen_at: null };
  test("approved tester while invite-only is on: shown", () => {
    assert.deepEqual(betaNotice.publicBetaNotice(approved, {}), { title: "Beta testers", text: BETA });
  });
  test("not approved: not shown", () => {
    assert.equal(betaNotice.publicBetaNotice({ ...approved, access_approved: 0 }, {}), null);
  });
  test("already dismissed: not shown", () => {
    assert.equal(betaNotice.publicBetaNotice({ ...approved, beta_notice_seen_at: "2026-12-08T00:00:00.000Z" }, {}), null);
  });
  test("invite-only off (after launch): not shown", () => {
    assert.equal(betaNotice.publicBetaNotice(approved, { INVITE_ONLY: "0" }), null);
  });
});

describe("server: invite-only on", () => {
  let dir, srv, adminC, testerC;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-beta-"));
    const first = startServer(dir, { INVITE_ONLY: "0" });
    await first.ready;
    for (const name of ["boston", "tester_a", "blocked_b"]) {
      const r = await client(first.base)("POST", "/api/signup", signupBody(name));
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    await first.stop();
    rawDb(dir, (raw) => raw.exec("UPDATE users SET access_approved=0 WHERE username='blocked_b'"));
    srv = startServer(dir, {});
    await srv.ready;
    adminC = client(srv.base); testerC = client(srv.base);
    assert.equal((await adminC("POST", "/api/login", { username: "boston", password: "test-pass-123" })).status, 200);
    const t = await testerC("POST", "/api/login", { username: "tester_a", password: "test-pass-123" });
    assert.equal(t.status, 200, JSON.stringify(t.data));
  });
  after(async () => { if (srv) await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

  test("/terms serves both new sections for web and native", async () => {
    const web = await fetch(srv.base + "/terms");
    const webHtml = await web.text();
    assert.equal(web.status, 200);
    assert.ok(webHtml.includes("<p>" + FEEDBACK + "</p>"));
    assert.ok(webHtml.includes("<p>" + BETA + "</p>"));
    const nat = await (await fetch(srv.base + "/terms", { headers: { "X-Kandi-Client": "ios" } })).text();
    assert.ok(nat.includes("<p>" + FEEDBACK + "</p>"));
    assert.ok(nat.includes("<p>" + BETA + "</p>"));
  });

  test("login and /api/me carry the notice for an approved tester", async () => {
    const l = await client(srv.base)("POST", "/api/login", { username: "tester_a", password: "test-pass-123" });
    assert.deepEqual(l.data.user.notices.betaNotice, { title: "Beta testers", text: BETA });
    const me = await testerC("GET", "/api/me");
    assert.equal(me.status, 200);
    assert.deepEqual(me.data.user.notices.betaNotice, { title: "Beta testers", text: BETA });
  });

  test("dismissing stores it server-side per user and it never comes back", async () => {
    const ack = await testerC("POST", "/api/me/notices", { beta: true });
    assert.equal(ack.status, 200, JSON.stringify(ack.data));
    assert.equal(ack.data.notices.betaNotice, null);
    const me = await testerC("GET", "/api/me");
    assert.equal(me.data.user.notices.betaNotice, null);
    // A fresh session (another device) also doesn't get it.
    const again = await client(srv.base)("POST", "/api/login", { username: "tester_a", password: "test-pass-123" });
    assert.equal(again.data.user.notices.betaNotice, null);
    const seen = rawDb(dir, (raw) => raw.prepare("SELECT beta_notice_seen_at AS s FROM users WHERE username='tester_a'").get().s);
    assert.ok(seen);
    // Other testers are unaffected.
    const admin = await adminC("GET", "/api/me");
    assert.deepEqual(admin.data.user.notices.betaNotice, { title: "Beta testers", text: BETA });
  });

  test("someone approved later during the beta gets the notice once", async () => {
    const list = (await adminC("GET", "/api/admin/access")).data;
    const b = list.accounts.find((a) => a.username === "blocked_b");
    assert.equal(b.approved, false);
    assert.equal((await adminC("POST", "/api/admin/access/users/" + b.id + "/approve", {})).status, 200);
    const c = client(srv.base);
    const l = await c("POST", "/api/login", { username: "blocked_b", password: "test-pass-123" });
    assert.equal(l.status, 200, JSON.stringify(l.data));
    assert.deepEqual(l.data.user.notices.betaNotice, { title: "Beta testers", text: BETA });
    await c("POST", "/api/me/notices", { beta: true });
    assert.equal((await c("GET", "/api/me")).data.user.notices.betaNotice, null);
  });

  test("a new sign-up with an invite link (approved later) also gets it", async () => {
    const inv = (await adminC("POST", "/api/admin/access/invites", { maxUses: 1 })).data.invite;
    const c = client(srv.base);
    const r = await c("POST", "/api/signup", signupBody("invitee_c", { inviteCode: inv.code }));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual((await c("GET", "/api/me")).data.user.notices.betaNotice, { title: "Beta testers", text: BETA });
  });
});

describe("server: invite-only off (after launch)", () => {
  let dir, srv;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-beta-off-"));
    srv = startServer(dir, { INVITE_ONLY: "0" });
    await srv.ready;
  });
  after(async () => { if (srv) await srv.stop(); fs.rmSync(dir, { recursive: true, force: true }); });

  test("new public accounts (auto-approved) don't get the beta notice", async () => {
    const c = client(srv.base);
    const r = await c("POST", "/api/signup", signupBody("public_user"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const me = await c("GET", "/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user.notices.betaNotice, null);
  });
});
