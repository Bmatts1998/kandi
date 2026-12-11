"use strict";

// Report alerts and Utah fraud-ban notices go out through Resend when it is
// configured (RESEND_API_KEY + EMAIL_FROM). Uses a local fake Resend API.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-mod-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL"]) {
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
  return { child, base, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}

async function matchAndChat(a, b) {
  let r = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await b.c("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0", mode: "friends" });
  assert.equal(r.data.matched, true, JSON.stringify(r.data));
}


function fakeResend(failFirst) {
  const calls = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => { body += d; });
    req.on("end", () => {
      let json = {};
      try { json = JSON.parse(body); } catch (_) {}
      calls.push({ url: req.url, auth: req.headers.authorization, json });
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ id: "fake_" + calls.length }));
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ calls, server, base: "http://127.0.0.1:" + server.address().port })));
}

describe("email alerts via Resend", () => {
  let srv, fake;
  before(async () => {
    fake = await fakeResend();
    srv = startServer({
      NODE_ENV: "production", EMAIL_VERIFICATION: "off", KANDI_ADMINS: "modadmin",
      RESEND_API_KEY: "re_test_fake_key", RESEND_API_BASE: fake.base, EMAIL_FROM: "Raveheart <noreply@raveheart.app>",
    });
    await srv.ready;
  });
  after(() => { srv && srv.stop(); fake && fake.server.close(); });

  test("a report emails raveheart.app@gmail.com; a fraud ban emails members who replied", async () => {
    const admin = client(srv.base);
    await signup(srv.base, "modadmin");
    await admin("POST", "/api/login", { username: "modadmin", password: "test-pass-123" });
    const scam = await signup(srv.base, "scammermail");
    const replied = await signup(srv.base, "repliermail");
    await matchAndChat(scam, replied);
    await scam.c("POST", "/api/chats/" + replied.id, { text: "hey cutie" });
    await replied.c("POST", "/api/chats/" + scam.id, { text: "hi!" });
    const other = await signup(srv.base, "othermail");
    await matchAndChat(scam, other);
    const r = await other.c("POST", "/api/report", { userId: scam.id, reason: "Scam or asking for money" });
    assert.equal(r.status, 200);
    await new Promise((ok) => setTimeout(ok, 500));
    const alert = fake.calls.find((c) => /report #/.test(c.json.subject || ""));
    assert.ok(alert, "alert email sent: " + JSON.stringify(fake.calls.map((c) => c.json.subject)));
    assert.equal(alert.url, "/emails");
    assert.equal(alert.auth, "Bearer re_test_fake_key");
    assert.deepEqual(alert.json.to, ["raveheart.app@gmail.com"]);
    assert.equal(alert.json.from, "Raveheart <noreply@raveheart.app>");
    const b = await admin("POST", "/api/admin/reports/" + r.data.reportId, { action: "ban", fraudRisk: true, note: "Romance scam" });
    assert.equal(b.status, 200, JSON.stringify(b.data));
    const notice = fake.calls.find((c) => (c.json.to || [])[0] === "repliermail@example.com");
    assert.ok(notice, "fraud notice emailed to the member who replied");
    assert.ok(/scammermail/.test(notice.json.text));
    assert.ok(/false identity|defraud/i.test(notice.json.text));
    const me = await replied.c("GET", "/api/me");
    assert.equal(me.data.user.notices.fraudNotices.length, 1, "in-app notice too");
    assert.ok(!JSON.stringify(srv.log()).includes("re_test_fake_key"), "key is never logged");
  });
});
