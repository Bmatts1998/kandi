"use strict";
// H. After-date check-in behind AFTER_DATE_CHECKIN (off by default). Boston approved Dec 10 2026.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const adc = require("../src/after-date-checkin");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-adc-"));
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

describe("H. flag helper", () => {
  test("off unless AFTER_DATE_CHECKIN is exactly 1", () => {
    assert.equal(adc.enabled({}), false);
    assert.equal(adc.enabled({ AFTER_DATE_CHECKIN: "0" }), false);
    assert.equal(adc.enabled({ AFTER_DATE_CHECKIN: "true" }), false);
    assert.equal(adc.enabled({ AFTER_DATE_CHECKIN: "1" }), true);
    assert.equal(adc.PROMPT, "How did it go? Report anything that felt off.");
  });
  test("render.yaml does not turn it on", () => {
    assert.doesNotMatch(fs.readFileSync(path.join(__dirname, "..", "render.yaml"), "utf8"), /AFTER_DATE_CHECKIN/);
  });
});

describe("H. flag off (default)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());
  test("no prompt, routes 404, no table", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("adc_off"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const uid = r.data.user.id;
    await call("GET", "/api/safety"); // creates the Safety Buddy tables
    sql(srv.dbFile, "INSERT INTO safety_checks (user_id, event_label, schedule_kind, due_at, ends_at, status, ended_at, ended_reason) VALUES (?,?,?,?,?,?,?,?)", uid, "Test Show", "once", new Date().toISOString(), new Date().toISOString(), "ended", new Date(Date.now() - 3600e3).toISOString(), "home");
    const me = await call("GET", "/api/me");
    assert.equal(me.data.afterDateCheckin, null);
    assert.equal((await call("GET", "/api/after-date-checkin")).status, 404);
    assert.equal((await call("POST", "/api/after-date-checkin/safety/1", { action: "dismiss" })).status, 404);
    assert.equal(sql(srv.dbFile, "SELECT name FROM sqlite_master WHERE name='after_date_checkins'").length, 0);
  });
});

describe("H. flag on", () => {
  let srv;
  before(async () => { srv = startServer({ AFTER_DATE_CHECKIN: "1" }); await srv.ready; });
  after(() => srv && srv.stop());

  test("after a Safety Buddy night ends: prompt once, answer clears it; old nights don't prompt", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("adc_safe"));
    const uid = r.data.user.id;
    await call("GET", "/api/safety");
    const now = new Date().toISOString();
    sql(srv.dbFile, "INSERT INTO safety_checks (user_id, event_label, schedule_kind, due_at, ends_at, status, ended_at, ended_reason) VALUES (?,?,?,?,?,?,?,?)", uid, "Old Show", "once", now, now, "ended", new Date(Date.now() - 72 * 3600e3).toISOString(), "morning");
    assert.equal((await call("GET", "/api/me")).data.afterDateCheckin, null, "older than 48 hours");
    sql(srv.dbFile, "INSERT INTO safety_checks (user_id, event_label, schedule_kind, due_at, ends_at, status, ended_at, ended_reason) VALUES (?,?,?,?,?,?,?,?)", uid, "Bass Night", "once", now, now, "ended", new Date(Date.now() - 2 * 3600e3).toISOString(), "home");
    const c = (await call("GET", "/api/me")).data.afterDateCheckin;
    assert.equal(c.type, "safety");
    assert.equal(c.label, "Bass Night");
    assert.equal(c.prompt, "How did it go? Report anything that felt off.");
    // Someone else can't answer it.
    const other = client(srv.base);
    await other("POST", "/api/signup", signupBody("adc_other"));
    assert.equal((await other("POST", "/api/after-date-checkin/safety/" + c.id, { action: "dismiss" })).status, 404);
    assert.equal((await call("POST", "/api/after-date-checkin/safety/" + c.id, { action: "nope" })).status, 400);
    assert.equal((await call("POST", "/api/after-date-checkin/safety/" + c.id, { action: "report" })).status, 200);
    assert.equal((await call("GET", "/api/me")).data.afterDateCheckin, null);
  });

  test("an active Safety Buddy night doesn't prompt", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("adc_active"));
    await call("GET", "/api/safety");
    const now = new Date().toISOString();
    sql(srv.dbFile, "INSERT INTO safety_checks (user_id, event_label, schedule_kind, due_at, ends_at, status) VALUES (?,?,?,?,?,?)", r.data.user.id, "Live", "once", now, now, "active");
    assert.equal((await call("GET", "/api/after-date-checkin")).data.checkin, null);
  });

  test("after a show meetup with a match: prompt names the match and the show, for both people", async () => {
    const a = client(srv.base);
    const b = client(srv.base);
    const ra = await a("POST", "/api/signup", signupBody("adc_a", "Ava"));
    const rb = await b("POST", "/api/signup", signupBody("adc_b", "Bo"));
    const over = new Date(Date.now() - 10 * 3600e3).toISOString();
    const ends = new Date(Date.now() - 3 * 3600e3).toISOString();
    sql(srv.dbFile, "INSERT INTO events (id, name, city, date_label, venue, starts_at, ends_at, event_key) VALUES (?,?,?,?,?,?,?,?)", "ev-adc", "Night Bloom", "Provo", "Dec 9", "The Venue", over, ends, "key-adc");
    const lo = Math.min(ra.data.user.id, rb.data.user.id), hi = Math.max(ra.data.user.id, rb.data.user.id);
    sql(srv.dbFile, "INSERT INTO matches (a_id, b_id, meet_event_key, meet_spot) VALUES (?,?,?,?)", lo, hi, "key-adc", "Front left");
    const ca = (await a("GET", "/api/me")).data.afterDateCheckin;
    assert.equal(ca.type, "meetup");
    assert.equal(ca.label, "Night Bloom");
    assert.equal(ca.otherName, "Bo");
    assert.equal(ca.otherUsername, "adc_b");
    assert.equal((await a("POST", "/api/after-date-checkin/meetup/" + ca.id, { action: "dismiss" })).status, 200);
    assert.equal((await a("GET", "/api/me")).data.afterDateCheckin, null);
    const cb = (await b("GET", "/api/me")).data.afterDateCheckin;
    assert.equal(cb.otherName, "Ava");
  });

  test("a meetup at a show that isn't over yet doesn't prompt", async () => {
    const a = client(srv.base);
    const b = client(srv.base);
    const ra = await a("POST", "/api/signup", signupBody("adc_c"));
    const rb = await b("POST", "/api/signup", signupBody("adc_d"));
    sql(srv.dbFile, "INSERT INTO events (id, name, city, date_label, venue, starts_at, ends_at, event_key) VALUES (?,?,?,?,?,?,?,?)", "ev-adc2", "Later", "Provo", "Dec 20", "V", new Date(Date.now() + 24 * 3600e3).toISOString(), new Date(Date.now() + 30 * 3600e3).toISOString(), "key-adc2");
    sql(srv.dbFile, "INSERT INTO matches (a_id, b_id, meet_event_key) VALUES (?,?,?)", Math.min(ra.data.user.id, rb.data.user.id), Math.max(ra.data.user.id, rb.data.user.id), "key-adc2");
    assert.equal((await a("GET", "/api/me")).data.afterDateCheckin, null);
  });
});

describe("H. client wiring", () => {
  const js = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  test("prompt overlay links to the existing report flow", () => {
    assert.match(js, /function viewAfterDateCheckin\(o\)/);
    assert.match(js, /data-act="after-date-report">Report something<\/button>/);
    assert.match(js, /if \(act === "after-date-report"\) \{[\s\S]{0,400}handle\("open-misconduct"/);
    assert.match(js, /maybeShowPrefsCard\(\) \|\| maybeShowAfterDateCheckin\(\)/);
  });
});
