"use strict";
// R. Report reasons: danger/self-harm (top of the queue, 911/988 line) and behavior at or after a meetup. Dec 10 2026.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-rr-"));
  const dbFile = path.join(dir, "k.sqlite");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbFile, SEED_ON_BOOT: "0", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", ...extraEnv };
  delete env.DATABASE_URL;
  if (!extraEnv || !("AFTER_DATE_CHECKIN" in extraEnv)) delete env.AFTER_DATE_CHECKIN;
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src/server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
  return { base, ready, dbFile, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const line of res.headers.getSetCookie()) {
      const pair = String(line).split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

function signupBody(username, name) {
  return { username, password: "test-pass-123", name: name || "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com" };
}

function sql(file, q, ...args) {
  const db = new DatabaseSync(file);
  try { return /^\s*select/i.test(q) ? db.prepare(q).all(...args) : db.prepare(q).run(...args); } finally { db.close(); }
}

describe("R. report reasons", () => {
  const moderation = require("../src/moderation");
  test("danger/self-harm is high priority; meetup reason is normal", () => {
    assert.equal(moderation.isHighPriorityReason("Someone may be in danger or hurting themselves"), true);
    assert.equal(moderation.isHighPriorityReason("Behavior at or after a meetup"), false);
    assert.equal(moderation.isHighPriorityReason("Spam"), false);
  });
  test("both reasons are offered in the misconduct form and the person report sheet; danger shows the 911/988 line", () => {
    const js = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    assert.match(js, /const REPORT_REASONS = \[[^\]]*"Someone may be in danger or hurting themselves"[^\]]*"Behavior at or after a meetup"/);
    assert.match(js, /"Sexual or dating violence", "Nudity or sexual content", "Someone may be in danger or hurting themselves", "Under 18"/);
    assert.ok(js.includes("If someone is in immediate danger, call <a href=\"tel:911\">911</a>. For suicide or crisis support, call or text <a href=\"tel:988\">988</a> (U.S.). We'll review your report within 24 hours, but this inbox is not monitored around the clock."));
    assert.match(js, /\$\{dangerLineHtml\(o\.reason\)\}/);
    assert.match(js, /\$\{o\.context === "photo" \? "" : dangerLineHtml\(o\.reason\)\}/);
    assert.match(js, /data-act="confirm-block">Block and report<\/button>/);
  });

  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());
  test("a danger report is stored high priority; a meetup report isn't", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("rr_reporter"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    let x = await call("POST", "/api/report/misconduct", { details: "My friend said she wants to hurt herself after the show.", reason: "Someone may be in danger or hurting themselves" });
    assert.equal(x.status, 200, JSON.stringify(x.data));
    const hi = sql(srv.dbFile, "SELECT priority, reason FROM reports WHERE id=?", x.data.reportId)[0];
    assert.equal(Number(hi.priority), 1);
    x = await call("POST", "/api/report/misconduct", { details: "He kept grabbing me at the meetup.", reason: "Behavior at or after a meetup" });
    const lo = sql(srv.dbFile, "SELECT priority, reason FROM reports WHERE id=?", x.data.reportId)[0];
    assert.equal(lo.reason, "Behavior at or after a meetup");
    assert.equal(Number(lo.priority), 0);
  });
});
