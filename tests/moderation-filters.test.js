"use strict";

// Nudity + harassment filters (Boston, Dec 9 2026). Sightengine is never called: every
// server here runs MEDIA_SCAN_PROVIDER=mock, and the unit tests use the mock provider too.
//
// Covers: chat photo/video block (CHAT_MEDIA_SCAN=1), CHAT_MEDIA_SCAN off = unchanged,
// post/story/crew rejection, direct-upload profile video poster scan, full-size variant,
// quota alerts at 80% and cap (once per month), fail safe on error and quota, the 500/day
// cap, word-list prompt + confirm, recipient flag, username/name/bio slur block, and the
// repeat-offender queue rule.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn, execFileSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const http = require("node:http");
const sharp = require("sharp");
const { DatabaseSync } = require("node:sqlite");
const scan = require("../src/media-scan");
const abuse = require("../src/abuse-filter");

// ---------- helpers ----------
function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-modf-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const sqlite = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: sqlite, SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "console", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off", MEDIA_SCAN_PROVIDER: "mock", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "HIVE_API_KEY", "CHAT_MEDIA_SCAN", "KANDI_S3_ENDPOINT", "KANDI_S3_BUCKET", "KANDI_S3_ACCESS_KEY_ID", "KANDI_S3_SECRET_ACCESS_KEY", "S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY"]) {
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
  async function form(method, url, fd) {
    const res = await raw(method, url, { form: fd });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }
  call.raw = raw;
  call.form = form;
  return call;
}

async function signup(base, username, extra) {
  const c = client(base);
  const r = await c("POST", "/api/signup", Object.assign({ username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" }, extra || {}));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}

async function match(a, b) {
  await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" });
  await b.c("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0", mode: "friends" });
}

function q(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
}

async function jpeg(size = 400, seed = 1) {
  const px = Buffer.alloc(4 * 4 * 3);
  let x = seed * 9301 + 49297;
  for (let i = 0; i < px.length; i++) { x = (x * 9301 + 49297) % 233280; px[i] = Math.floor((x / 233280) * 255); }
  return sharp(px, { raw: { width: 4, height: 4, channels: 3 } }).resize(size, size).jpeg({ quality: 85 }).toBuffer();
}

function photoForm(field, buf, extra) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(extra || {})) fd.append(k, v);
  fd.append(field, new Blob([buf], { type: "image/jpeg" }), "p.jpg");
  return fd;
}

let tinyMp4 = null;
function makeMp4() {
  if (tinyMp4) return tinyMp4;
  const ffmpeg = require("ffmpeg-static");
  const out = path.join(os.tmpdir(), "kandi-modf-" + process.pid + ".mp4");
  execFileSync(ffmpeg, ["-y", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=red:s=64x64:d=1", "-pix_fmt", "yuv420p", "-c:v", "libx264", out]);
  tinyMp4 = fs.readFileSync(out);
  try { fs.unlinkSync(out); } catch (_) {}
  return tinyMp4;
}

// A minimal in-process sqlite wrapper with the app's async prepare/run/get/all shape.
function memDb() {
  const raw = new DatabaseSync(":memory:");
  return {
    driver: "sqlite",
    raw,
    async exec(sql) { raw.exec(sql); },
    prepare(sql) {
      const st = raw.prepare(sql);
      return {
        async run(...a) { const r = st.run(...a); return { changes: Number(r.changes), lastInsertRowid: Number(r.lastInsertRowid) }; },
        async get(...a) { return st.get(...a); },
        async all(...a) { return st.all(...a); },
      };
    },
  };
}

// Fake S3-compatible bucket (path style) for the direct-upload profile video path.
function fakeS3() {
  const objects = new Map();
  const server = http.createServer((req, res) => {
    const key = decodeURIComponent(req.url.split("?")[0]);
    if (req.method === "PUT") {
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => { if (!/\?cors/.test(req.url)) objects.set(key, { body: Buffer.concat(chunks), type: req.headers["content-type"] || "application/octet-stream" }); res.writeHead(200); res.end(); });
      return;
    }
    const obj = objects.get(key);
    if (req.method === "HEAD" || req.method === "GET") {
      if (!obj) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "content-type": obj.type, "content-length": String(obj.body.length) });
      return res.end(req.method === "GET" ? obj.body : undefined);
    }
    if (req.method === "DELETE") { objects.delete(key); res.writeHead(204); return res.end(); }
    res.writeHead(200); res.end();
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve({ server, objects, endpoint: "http://127.0.0.1:" + server.address().port })));
}

// ---------- unit: word list ----------
describe("unit: abuse-filter word list", () => {
  test("flags slurs, threats (incl. kys) and sexual harassment", () => {
    for (const t of ["kys", "k y s", "go kill yourself", "I'll kill you", "i know where you live", "send nudes", "show me your tits", "you f4gg0t", "shut up n1gga", "youre such a slut"]) {
      assert.equal(abuse.checkAbuse(t).flag, true, t);
    }
    assert.deepEqual(abuse.checkAbuse("kys").categories, ["threat"]);
    assert.deepEqual(abuse.checkAbuse("send nudes").categories, ["sexual_harassment"]);
  });
  test("leaves ordinary profanity and rave banter alone", () => {
    for (const t of ["that set killed it", "fuck yeah this drop slaps", "im dead lol", "shoot your shot", "kill it tonight babe", "this bass is sick af", "Niger and Nigeria tour dates", "spicy food after the show", "what a cocky dj", "damn that was a shit show"]) {
      assert.equal(abuse.checkAbuse(t).flag, false, t);
    }
  });
  test("hard-block helper catches slurs in usernames, names and bios", () => {
    assert.equal(abuse.hasSlur("cool_faggot_99"), true);
    assert.equal(abuse.hasSlur("xniggerx"), true);
    assert.equal(abuse.hasSlur("raver_kid"), false);
    assert.equal(abuse.hasSlur("Nigel"), false);
  });
});

// ---------- unit: quota, alerts, fail safe, repeat rule, full-size variant ----------
describe("unit: Sightengine quota tracking and alerts", () => {
  test("one alert at 80% and one at the cap per month; then fail safe; new month resets", async () => {
    const db = memDb();
    await scan.migrateMediaScan(db);
    const alerts = [];
    scan.setAlertHook(async (info) => { alerts.push(info); });
    const env = { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: "clear" };
    const limits = { monthly: 10, daily: 100 }; // 80% = 8
    const now = new Date("2026-12-10T12:00:00Z");
    const img = await jpeg(64);
    for (let i = 0; i < 7; i++) await scan.scanBuffer(img, "image/jpeg", env, { db, limits, now });
    assert.equal(alerts.length, 0, "no alert below 80%");
    await scan.scanBuffer(img, "image/jpeg", env, { db, limits, now }); // 8th = 80%
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].threshold, "warn");
    assert.match(alerts[0].text, /free Sightengine limit is nearly reached/i);
    assert.match(alerts[0].text, /Boston needs to approve the Sightengine Starter plan/);
    await scan.scanBuffer(img, "image/jpeg", env, { db, limits, now }); // 9th: no repeat warn
    assert.equal(alerts.length, 1, "80% alert only once a month");
    await scan.scanBuffer(img, "image/jpeg", env, { db, limits, now }); // 10th = cap
    assert.equal(alerts.length, 2);
    assert.equal(alerts[1].threshold, "cap");
    assert.match(alerts[1].subject, /limit reached/);
    await assert.rejects(() => scan.scanBuffer(img, "image/jpeg", env, { db, limits, now }), (e) => e.quota === true);
    await assert.rejects(() => scan.scanBuffer(img, "image/jpeg", env, { db, limits, now }), (e) => e.quota === true);
    assert.equal(alerts.length, 2, "cap alert only once a month");
    const u = await scan.usage(db, { limits, now });
    assert.equal(u.monthOps, 10, "calls past the cap are not sent or counted");
    // Next calendar month starts fresh and can alert again.
    const jan = new Date("2027-01-02T12:00:00Z");
    for (let i = 0; i < 8; i++) await scan.scanBuffer(img, "image/jpeg", env, { db, limits, now: jan });
    assert.equal(alerts.length, 3);
    assert.equal(alerts[2].threshold, "warn");
    assert.equal(alerts[2].month, "2027-01");
    scan.setAlertHook(null);
  });

  test("default limits are the free plan: 2,000 a month (alert at 1,600) and 500 a day", async () => {
    assert.equal(scan.FREE_MONTHLY_OPS, 2000);
    assert.equal(scan.FREE_DAILY_OPS, 500);
    const db = memDb();
    await scan.migrateMediaScan(db);
    const u = await scan.usage(db, {});
    assert.equal(u.warn, 1600);
    assert.equal(u.daily, 500);
  });

  test("the daily cap is respected", async () => {
    const db = memDb();
    await scan.migrateMediaScan(db);
    const env = { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: "clear" };
    const limits = { monthly: 100, daily: 2 };
    const img = await jpeg(64);
    await scan.scanBuffer(img, "image/jpeg", env, { db, limits });
    await scan.scanBuffer(img, "image/jpeg", env, { db, limits });
    await assert.rejects(() => scan.scanBuffer(img, "image/jpeg", env, { db, limits }), (e) => e.quota === true && e.which === "daily");
  });

  test("a provider usage-limit error sends the cap alert once", async () => {
    const db = memDb();
    await scan.migrateMediaScan(db);
    const alerts = [];
    scan.setAlertHook(async (info) => { alerts.push(info); });
    const env = { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: "quota" };
    const img = await jpeg(64);
    await assert.rejects(() => scan.scanBuffer(img, "image/jpeg", env, { db }));
    await assert.rejects(() => scan.scanBuffer(img, "image/jpeg", env, { db }));
    assert.equal(alerts.filter((a) => a.threshold === "cap").length, 1);
    scan.setAlertHook(null);
  });
});

describe("unit: fail safe", () => {
  function fileDb() {
    const db = memDb();
    db.raw.exec(`CREATE TABLE photo_files (id TEXT PRIMARY KEY, user_id INTEGER, mime TEXT, data TEXT, thumb_data TEXT, thumb_mime TEXT, ready INTEGER, storage TEXT, object_key TEXT, thumb_key TEXT, scan_status TEXT, scan_labels TEXT, scan_at TEXT, held INTEGER DEFAULT 0, sha256 TEXT, dhash TEXT)`);
    db.raw.exec(`CREATE TABLE reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER, target_id INTEGER, reason TEXT, status TEXT DEFAULT 'open')`);
    return db;
  }
  for (const mode of ["error", "quota"]) {
    test("profile photo is held for review on a scan " + mode + " (never passes unscanned)", async () => {
      const db = fileDb();
      await scan.migrateMediaScan(db);
      db.raw.exec(`INSERT INTO photo_files (id, user_id, mime, data) VALUES ('f1', 5, 'image/jpeg', '')`);
      const reports = [];
      const r = await scan.reviewUpload({ db, user: { id: 5, username: "u5" }, fileId: "f1", buffer: await jpeg(64), mime: "image/jpeg", createReport: async (o) => { reports.push(o); return { id: 1 }; }, env: { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: mode } });
      assert.equal(r.action, "hold");
      assert.equal(r.failSafe, true);
      const row = db.raw.prepare("SELECT held, scan_status FROM photo_files WHERE id='f1'").get();
      assert.equal(row.held, 1);
      assert.equal(row.scan_status, "error");
      assert.equal(reports.length, 1, "held photo goes to the queue so an admin can release it");
    });
    test("chat/post/story/crew images are refused on a scan " + mode, async () => {
      const db = fileDb();
      await scan.migrateMediaScan(db);
      for (const kind of ["chat_photo", "post_photo", "story_photo", "crew_photo"]) {
        const out = await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: await jpeg(64), mime: "image/jpeg", kind, env: { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: mode } });
        assert.equal(out.ok, false, kind);
        assert.equal(out.status, 503);
        assert.equal(out.code, "scan_unavailable");
        assert.equal(out.error, "We couldn't check this photo right now, try again later.");
      }
      const v = await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: await jpeg(64), mime: "image/jpeg", kind: "post_video", env: { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: mode } });
      assert.equal(v.error, "We couldn't check this video right now, try again later.");
    });
  }
  test("a missing poster frame is refused, not passed", async () => {
    const db = fileDb();
    await scan.migrateMediaScan(db);
    const out = await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: null, kind: "chat_video", env: { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: "clear" } });
    assert.equal(out.ok, false);
    assert.equal(out.code, "scan_unavailable");
  });
});

describe("unit: repeat-offender queue rule", () => {
  test("3+ blocked explicit sends/uploads in 7 days opens ONE automated report; single blocks don't", async () => {
    const db = memDb();
    await scan.migrateMediaScan(db);
    db.raw.exec(`CREATE TABLE reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER, target_id INTEGER, reason TEXT, status TEXT DEFAULT 'open')`);
    const reports = [];
    const createReport = async (o) => {
      reports.push(o);
      db.raw.prepare("INSERT INTO reports (reporter_id, target_id, reason) VALUES (?,?,?)").run(o.reporter.id, o.target.id, o.reason);
      return { id: reports.length };
    };
    const env = { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: "nudity" };
    const user = { id: 9, username: "rep" };
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await scan.recordBlock(db, { user, kind: "chat_photo", result: { reason: "x", labels: ["nudity"] }, createReport, now: old });
    for (let i = 0; i < 2; i++) {
      const out = await scan.screenBeforeStore({ db, user, buffer: await jpeg(64), mime: "image/jpeg", kind: "post_photo", createReport, env });
      assert.equal(out.code, "nudity_blocked");
    }
    assert.equal(reports.length, 0, "two blocks in 7 days (plus one older) don't reach the queue");
    await scan.screenBeforeStore({ db, user, buffer: await jpeg(64), mime: "image/jpeg", kind: "chat_photo", createReport, env });
    assert.equal(reports.length, 1);
    assert.equal(reports[0].reason, scan.REPEAT_REASON);
    assert.match(reports[0].reason, /^Automated:/);
    assert.equal(reports[0].reporter.id, 0);
    await scan.screenBeforeStore({ db, user, buffer: await jpeg(64), mime: "image/jpeg", kind: "story_photo", createReport, env });
    assert.equal(reports.length, 1, "no second report while the first is open");
    const logged = db.raw.prepare("SELECT COUNT(*) AS c FROM media_scan_blocks WHERE user_id=9").get();
    assert.equal(Number(logged.c), 5, "every block is logged");
  });
  test("a suspected minor (provider minor signal) goes to the queue", async () => {
    const db = memDb();
    await scan.migrateMediaScan(db);
    const reports = [];
    const out = await scan.screenBeforeStore({ db, user: { id: 3 }, buffer: await jpeg(64), mime: "image/jpeg", kind: "post_photo", createReport: async (o) => { reports.push(o); return { id: 1 }; }, env: { MEDIA_SCAN_PROVIDER: "mock", MEDIA_SCAN_MOCK_RESULT: "minor" } });
    assert.equal(out.ok, false);
    assert.equal(reports.length, 1);
    assert.match(reports[0].reason, /^Automated: possible minor/);
  });
});

describe("unit: full-size variant is scanned", () => {
  test("savePhotoFile hands the 1080 px variant to the scanner, not the 320 px thumb", async () => {
    const photo = require("../src/photo");
    const db = memDb();
    db.raw.exec(`CREATE TABLE photo_files (id TEXT PRIMARY KEY, user_id INTEGER, mime TEXT, data TEXT, thumb_data TEXT, thumb_mime TEXT, ready INTEGER, storage TEXT, object_key TEXT, thumb_key TEXT, scan_status TEXT, scan_labels TEXT, scan_at TEXT, held INTEGER DEFAULT 0, sha256 TEXT, dhash TEXT)`);
    let seen = null;
    photo.setMediaScanHook(async ({ buffer }) => { seen = buffer; return { action: "clear" }; });
    try {
      await photo.savePhotoFile(db, { userId: 1, buffer: await jpeg(2000), mime: "image/jpeg" });
    } finally { photo.setMediaScanHook(null); }
    assert.ok(seen, "scanner was called");
    const meta = await sharp(seen).metadata();
    assert.equal(Math.max(meta.width, meta.height), 1080);
  });
});

// ---------- server: explicit content (mock "nudity"), chat scan ON, fake S3 ----------
describe("server: explicit images with CHAT_MEDIA_SCAN=1", () => {
  let srv, s3, alice, bob;
  before(async () => {
    s3 = await fakeS3();
    srv = startServer({ MEDIA_SCAN_MOCK_RESULT: "nudity", CHAT_MEDIA_SCAN: "1", KANDI_S3_ENDPOINT: s3.endpoint, KANDI_S3_BUCKET: "test-bucket", KANDI_S3_ACCESS_KEY_ID: "test-key", KANDI_S3_SECRET_ACCESS_KEY: "test-secret", KANDI_S3_REGION: "auto" });
    await srv.ready;
    alice = await signup(srv.base, "mfalice");
    bob = await signup(srv.base, "mfbob");
    await match(alice, bob);
  });
  after(() => { if (srv) srv.stop(); if (s3) s3.server.close(); });

  test("explicit chat photo is blocked and nothing is stored", async () => {
    const r = await alice.c.form("POST", "/api/chats/" + bob.id, photoForm("media", await jpeg(), { type: "photo" }));
    assert.equal(r.status, 422, JSON.stringify(r.data));
    assert.equal(r.data.code, "nudity_blocked");
    assert.equal(r.data.error, "This photo can't be sent because it looks like it contains nudity.");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM chat_files")[0].c, 0);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM messages")[0].c, 0);
  });

  test("explicit chat video (poster frame) is blocked and nothing is stored", async () => {
    const fd = new FormData();
    fd.append("type", "video");
    fd.append("duration", "1");
    fd.append("media", new Blob([makeMp4()], { type: "video/mp4" }), "v.mp4");
    fd.append("poster", new Blob([await jpeg()], { type: "image/jpeg" }), "poster.jpg");
    const r = await alice.c.form("POST", "/api/chats/" + bob.id, fd);
    assert.equal(r.status, 422, JSON.stringify(r.data));
    assert.equal(r.data.error, "This video can't be sent because it looks like it contains nudity.");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM chat_files")[0].c, 0);
  });

  test("explicit post, story and crew photos are rejected at upload (no blank posts)", async () => {
    const before = q(srv.sqlite, "SELECT COUNT(*) AS c FROM photo_files")[0].c;
    const p = await bob.c.form("POST", "/api/posts", photoForm("photos", await jpeg(), { caption: "set was fire" }));
    assert.equal(p.status, 422, JSON.stringify(p.data));
    assert.equal(p.data.error, "That photo can't be posted because it looks like it contains nudity.");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM posts")[0].c, 0);
    const s = await bob.c.form("POST", "/api/stories", photoForm("media", await jpeg()));
    assert.equal(s.status, 422, JSON.stringify(s.data));
    assert.equal(s.data.error, "That photo can't be posted because it looks like it contains nudity.");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM stories")[0].c, 0);
    const g = await bob.c("POST", "/api/groups", { name: "Bass Fam", emoji: "🎧" });
    assert.equal(g.status, 200, JSON.stringify(g.data));
    const crewId = g.data.id || (g.data.crew && g.data.crew.id) || (g.data.group && g.data.group.id);
    const cp = await bob.c.form("POST", "/api/groups/" + crewId + "/photo", photoForm("photo", await jpeg()));
    assert.equal(cp.status, 422, JSON.stringify(cp.data));
    assert.equal(cp.data.error, "That photo can't be posted because it looks like it contains nudity.");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM photo_files")[0].c, before, "nothing stored");
  });

  test("repeat offender (3+ blocks in 7 days) gets ONE automated queue report", async () => {
    // bob has 3 blocks (post, story, crew) -> one repeat report; alice has 2 (chat photo, chat video) -> none.
    const bobReports = q(srv.sqlite, "SELECT reason FROM reports WHERE reporter_id=0 AND target_id=?", bob.id);
    assert.equal(bobReports.length, 1, JSON.stringify(bobReports));
    assert.equal(bobReports[0].reason, scan.REPEAT_REASON);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM reports WHERE reporter_id=0 AND target_id=?", alice.id)[0].c, 0, "single blocks don't go to the queue");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM media_scan_blocks WHERE user_id=?", alice.id)[0].c, 2);
  });

  test("explicit profile photo keeps the existing hold behavior", async () => {
    const r = await alice.c.form("POST", "/api/me/photo", photoForm("photo", await jpeg()));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.held, true);
    assert.match(r.data.warning, /held for review/);
  });

  test("direct-upload profile video: the poster is scanned and an explicit one holds the video", async () => {
    const u = await signup(srv.base, "mfdirect");
    const up = await u.c.form("POST", "/api/me/photo", photoForm("photo", await jpeg(300, 5)));
    assert.equal(up.status, 200);
    const putTo = async (purpose, mime, body) => {
      const p = await u.c("POST", "/api/media/presign", { purpose, mime, bytes: body.length });
      assert.equal(p.status, 200, JSON.stringify(p.data));
      const res = await fetch(p.data.url, { method: p.data.method || "PUT", headers: p.data.headers || {}, body });
      assert.ok(res.ok, "fake bucket accepted the upload");
      return p.data;
    };
    const vid = await putTo("video", "video/mp4", makeMp4());
    const poster = await putTo("poster", "image/jpeg", await jpeg(500, 6));
    const before = q(srv.sqlite, "SELECT COUNT(*) AS c FROM reports WHERE reporter_id=0 AND target_id=?", u.id)[0].c;
    const r = await u.c("POST", "/api/me/video", { key: vid.key, fileId: vid.fileId, mime: "video/mp4", posterKey: poster.key, posterFileId: poster.fileId, duration: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.held, true);
    assert.match(r.data.warning, /video was held for review/);
    const row = q(srv.sqlite, "SELECT held, scan_status FROM photo_files WHERE id=?", poster.fileId)[0];
    assert.equal(row.held, 1);
    assert.equal(row.scan_status, "flagged");
    assert.equal(q(srv.sqlite, "SELECT held FROM photo_files WHERE id=?", vid.fileId)[0].held, 1);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM reports WHERE reporter_id=0 AND target_id=?", u.id)[0].c, before + 1);
  });

  test("direct-upload profile video with no poster is held (fail safe)", async () => {
    const u = await signup(srv.base, "mfnoposter");
    await u.c.form("POST", "/api/me/photo", photoForm("photo", await jpeg(300, 7)));
    const p = await u.c("POST", "/api/media/presign", { purpose: "video", mime: "video/mp4", bytes: makeMp4().length });
    await fetch(p.data.url, { method: "PUT", headers: p.data.headers || {}, body: makeMp4() });
    const r = await u.c("POST", "/api/me/video", { key: p.data.key, fileId: p.data.fileId, mime: "video/mp4", duration: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.held, true);
  });
});

// ---------- server: chat scan OFF = unchanged; word list; slur blocks ----------
describe("server: CHAT_MEDIA_SCAN off, word-list prompts, slur blocks", () => {
  let srv, alice, bob;
  before(async () => {
    srv = startServer({ MEDIA_SCAN_MOCK_RESULT: "nudity" });
    await srv.ready;
    alice = await signup(srv.base, "wlalice");
    bob = await signup(srv.base, "wlbob");
    await match(alice, bob);
  });
  after(() => srv && srv.stop());

  test("CHAT_MEDIA_SCAN off: chat photos send exactly as before (not scanned)", async () => {
    const r = await alice.c.form("POST", "/api/chats/" + bob.id, photoForm("media", await jpeg(), { type: "photo" }));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.message.attachType, "photo");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM chat_files")[0].c, 1);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM media_scan_blocks")[0].c, 0);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM media_scan_usage")[0].c, 0, "no scan call for chat media");
  });

  test("chat: likely abusive text gets 409 are_you_sure; confirm=1 sends it with a flag the recipient sees", async () => {
    const a = await alice.c("POST", "/api/chats/" + bob.id, { text: "kys" });
    assert.equal(a.status, 409);
    assert.equal(a.data.code, "are_you_sure");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM messages WHERE text='kys'")[0].c, 0, "nothing sent before confirm");
    const b = await alice.c("POST", "/api/chats/" + bob.id, { text: "kys", confirm: 1 });
    assert.equal(b.status, 200, JSON.stringify(b.data));
    const ok = await alice.c("POST", "/api/chats/" + bob.id, { text: "that set killed it" });
    assert.equal(ok.status, 200, "banter is not prompted");
    const thread = await bob.c("GET", "/api/chats/" + alice.id);
    const flagged = thread.data.messages.find((m) => m.text === "kys");
    assert.equal(flagged.flagged, true);
    const plain = thread.data.messages.find((m) => m.text === "that set killed it");
    assert.ok(!plain.flagged);
  });

  test("crew chat and comments prompt first, then send on confirm", async () => {
    const g = await alice.c("POST", "/api/groups", { name: "Wub Crew", emoji: "🎧" });
    const crewId = g.data.id || (g.data.crew && g.data.crew.id) || (g.data.group && g.data.group.id);
    const m1 = await alice.c("POST", "/api/groups/" + crewId + "/messages", { text: "send nudes" });
    assert.equal(m1.status, 409);
    assert.equal(m1.data.code, "are_you_sure");
    const m2 = await alice.c("POST", "/api/groups/" + crewId + "/messages", { text: "send nudes", confirm: "1" });
    assert.equal(m2.status, 200, JSON.stringify(m2.data));
    assert.equal(m2.data.message.flagged, true);
    const list = await alice.c("GET", "/api/groups/" + crewId + "/messages");
    assert.equal(list.data.messages.find((m) => m.text === "send nudes").flagged, true);
    const post = await bob.c("POST", "/api/posts", { caption: "who's going tonight" });
    const postForm = new FormData();
    postForm.append("caption", "who's going tonight");
    const pr = post.status === 200 ? post : await bob.c.form("POST", "/api/posts", postForm);
    assert.equal(pr.status, 200, JSON.stringify(pr.data));
    const pid = pr.data.post.id;
    const c1 = await alice.c("POST", "/api/posts/" + pid + "/comments", { text: "i will kill you" });
    assert.equal(c1.status, 409);
    assert.equal(c1.data.code, "are_you_sure");
    const c2 = await alice.c("POST", "/api/posts/" + pid + "/comments", { text: "i will kill you", confirm: true });
    assert.equal(c2.status, 200, JSON.stringify(c2.data));
  });

  test("slurs are hard-blocked in usernames, display names and bios", async () => {
    const c = client(srv.base);
    const base = { password: "test-pass-123", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", meetIntent: "both" };
    const u1 = await c("POST", "/api/signup", Object.assign({}, base, { username: "xniggerx", name: "Sam", email: "s1@example.com" }));
    assert.equal(u1.status, 400);
    assert.equal(u1.data.error, "That username isn't allowed on Raveheart. Please pick another one.");
    const u2 = await c("POST", "/api/signup", Object.assign({}, base, { username: "okname1", name: "Faggot Sam", email: "s2@example.com" }));
    assert.equal(u2.status, 400);
    assert.equal(u2.data.error, "That name isn't allowed on Raveheart. Slurs can't be used in names.");
    const bio = await alice.c("PUT", "/api/me", { name: "wlalice", bio: "no trannies" });
    assert.equal(bio.status, 400);
    assert.equal(bio.data.error, "Your profile can't include slurs. Please edit it and try again.");
    const fine = await alice.c("PUT", "/api/me", { name: "wlalice", bio: "fuck yeah, bass music forever" });
    assert.equal(fine.status, 200, "ordinary profanity is fine in a bio");
  });
});

// ---------- server: clean scans (stories + story replies), fail safe on error ----------
describe("server: clean images and story replies", () => {
  let srv, alice, bob;
  before(async () => {
    srv = startServer({ MEDIA_SCAN_MOCK_RESULT: "clear", CHAT_MEDIA_SCAN: "1" });
    await srv.ready;
    alice = await signup(srv.base, "stalice");
    bob = await signup(srv.base, "stbob");
    await match(alice, bob);
  });
  after(() => srv && srv.stop());

  test("a clean chat photo, post and story go through with one scan each", async () => {
    const c = await alice.c.form("POST", "/api/chats/" + bob.id, photoForm("media", await jpeg(), { type: "photo" }));
    assert.equal(c.status, 200, JSON.stringify(c.data));
    const p = await bob.c.form("POST", "/api/posts", photoForm("photos", await jpeg(), { caption: "hi" }));
    assert.equal(p.status, 200, JSON.stringify(p.data));
    const s = await bob.c.form("POST", "/api/stories", photoForm("media", await jpeg()));
    assert.equal(s.status, 200, JSON.stringify(s.data));
    const ops = q(srv.sqlite, "SELECT ops FROM media_scan_usage WHERE period LIKE 'm:%'")[0].ops;
    assert.equal(ops, 3, "pre-store scan is not repeated by the upload hook");
  });

  test("story reply prompts first; confirmed reply is flagged for the recipient", async () => {
    const story = q(srv.sqlite, "SELECT id FROM stories WHERE user_id=? ORDER BY id DESC LIMIT 1", bob.id)[0];
    const r1 = await alice.c("POST", "/api/stories/" + story.id + "/reply", { text: "go kill yourself" });
    assert.equal(r1.status, 409);
    assert.equal(r1.data.code, "are_you_sure");
    const r2 = await alice.c("POST", "/api/stories/" + story.id + "/reply", { text: "go kill yourself", confirm: 1 });
    assert.equal(r2.status, 200, JSON.stringify(r2.data));
    const thread = await bob.c("GET", "/api/chats/" + alice.id);
    assert.equal(thread.data.messages.find((m) => /go kill yourself/.test(m.text)).flagged, true);
  });
});

describe("server: fail safe on scan error", () => {
  let srv, alice, bob;
  before(async () => {
    srv = startServer({ MEDIA_SCAN_MOCK_RESULT: "error", CHAT_MEDIA_SCAN: "1" });
    await srv.ready;
    alice = await signup(srv.base, "fsalice");
    bob = await signup(srv.base, "fsbob");
    await match(alice, bob);
  });
  after(() => srv && srv.stop());

  test("chat photo, post and story are refused with the try-again message; profile photo is held", async () => {
    const msg = "We couldn't check this photo right now, try again later.";
    const c = await alice.c.form("POST", "/api/chats/" + bob.id, photoForm("media", await jpeg(), { type: "photo" }));
    assert.equal(c.status, 503);
    assert.equal(c.data.error, msg);
    const p = await bob.c.form("POST", "/api/posts", photoForm("photos", await jpeg(), { caption: "x" }));
    assert.equal(p.status, 503);
    assert.equal(p.data.error, msg);
    const s = await bob.c.form("POST", "/api/stories", photoForm("media", await jpeg()));
    assert.equal(s.status, 503);
    assert.equal(s.data.error, msg);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM chat_files")[0].c, 0);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM posts")[0].c, 0);
    const pr = await alice.c.form("POST", "/api/me/photo", photoForm("photo", await jpeg()));
    assert.equal(pr.status, 200, JSON.stringify(pr.data));
    assert.equal(pr.data.held, true, "profile photo held for review, not passed");
    const row = q(srv.sqlite, "SELECT held, scan_status FROM photo_files WHERE user_id=? ORDER BY rowid DESC LIMIT 1", alice.id)[0];
    assert.equal(row.held, 1);
    assert.equal(row.scan_status, "error");
  });
});

describe("server: fail safe when the quota is used up", () => {
  let srv, u;
  before(async () => {
    srv = startServer({ MEDIA_SCAN_MOCK_RESULT: "quota" });
    await srv.ready;
    u = await signup(srv.base, "qtuser");
  });
  after(() => srv && srv.stop());

  test("post is refused, profile photo held, and one cap alert is recorded", async () => {
    const p = await u.c.form("POST", "/api/posts", photoForm("photos", await jpeg(), { caption: "x" }));
    assert.equal(p.status, 503);
    assert.equal(p.data.error, "We couldn't check this photo right now, try again later.");
    const pr = await u.c.form("POST", "/api/me/photo", photoForm("photo", await jpeg()));
    assert.equal(pr.data.held, true);
    const alerts = q(srv.sqlite, "SELECT threshold FROM media_scan_alerts");
    assert.deepEqual(alerts.map((a) => a.threshold), ["cap"]);
    assert.match(srv.log(), /Sightengine quota alert \(cap\)/);
  });
});

describe("unit: production with Sightengine keys missing", () => {
  const PROD = { RENDER: "true", RENDER_SERVICE_ID: "srv-test" };
  function nkDb() {
    const db = memDb();
    db.raw.exec(`CREATE TABLE photo_files (id TEXT PRIMARY KEY, user_id INTEGER, mime TEXT, data TEXT, thumb_data TEXT, thumb_mime TEXT, ready INTEGER, storage TEXT, object_key TEXT, thumb_key TEXT, scan_status TEXT, scan_labels TEXT, scan_at TEXT, held INTEGER DEFAULT 0)`);
    db.raw.exec(`CREATE TABLE reports (id INTEGER PRIMARY KEY AUTOINCREMENT, reporter_id INTEGER, target_id INTEGER, reason TEXT, status TEXT DEFAULT 'open')`);
    return db;
  }
  test("prod is detected from Render's own env (not NODE_ENV)", () => {
    assert.equal(scan.isProduction({ RENDER: "true" }), true);
    assert.equal(scan.isProduction({ RENDER_SERVICE_ID: "srv-x" }), true);
    assert.equal(scan.isProduction({ NODE_ENV: "production" }), false);
    assert.equal(scan.isProduction({}), false);
    assert.equal(scan.keysMissingInProd({ ...PROD }), true);
    assert.equal(scan.keysMissingInProd({ ...PROD, SIGHTENGINE_API_USER: "u", SIGHTENGINE_API_SECRET: "s" }), false);
    assert.equal(scan.keysMissingInProd({ NODE_ENV: "production" }), false);
  });
  test("production, no keys: every kind of upload is refused with the exact message", async () => {
    const db = nkDb();
    await scan.migrateMediaScan(db);
    for (const kind of ["chat_photo", "post_photo", "story_photo", "crew_photo"]) {
      const out = await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: await jpeg(64), mime: "image/jpeg", kind, env: { ...PROD } });
      assert.equal(out.ok, false, kind);
      assert.equal(out.status, 503);
      assert.equal(out.code, "scan_unavailable");
      assert.equal(out.error, "We couldn't check this photo right now, try again later.");
    }
    const v = await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: await jpeg(64), mime: "image/jpeg", kind: "post_video", env: { ...PROD } });
    assert.equal(v.ok, false);
    assert.equal(v.error, "We couldn't check this video right now, try again later.");
  });
  test("production, no keys: a profile photo is held for review and reported, never passed", async () => {
    const db = nkDb();
    await scan.migrateMediaScan(db);
    db.raw.exec(`INSERT INTO photo_files (id, user_id, mime, data) VALUES ('f9', 5, 'image/jpeg', '')`);
    const reports = [];
    const r = await scan.reviewUpload({ db, user: { id: 5, username: "u5" }, fileId: "f9", buffer: await jpeg(64), mime: "image/jpeg", createReport: async (o) => { reports.push(o); return { id: 1 }; }, env: { ...PROD } });
    assert.equal(r.action, "hold");
    assert.equal(r.failSafe, true);
    assert.equal(db.raw.prepare("SELECT held FROM photo_files WHERE id='f9'").get().held, 1);
    assert.equal(reports.length, 1);
  });
  test("production, no keys: admin alert fires once a day, not on every upload", async () => {
    const db = nkDb();
    await scan.migrateMediaScan(db);
    const alerts = [];
    scan.setAlertHook(async (info) => { alerts.push(info); });
    const day1 = new Date("2026-12-09T20:00:00Z");
    for (let i = 0; i < 5; i++) await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: await jpeg(64), mime: "image/jpeg", kind: "post_photo", env: { ...PROD }, now: day1 });
    assert.equal(alerts.length, 1);
    assert.equal(alerts[0].threshold, "nokeys");
    assert.match(alerts[0].subject, /keys are missing/i);
    await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: await jpeg(64), mime: "image/jpeg", kind: "post_photo", env: { ...PROD }, now: new Date("2026-12-10T08:00:00Z") });
    assert.equal(alerts.length, 2, "a new day alerts again");
    scan.setAlertHook(null);
  });
  test("dev and tests (not production), no keys: uploads still go through unscanned, no alert", async () => {
    const db = nkDb();
    await scan.migrateMediaScan(db);
    const alerts = [];
    scan.setAlertHook(async (info) => { alerts.push(info); });
    for (const env of [{}, { NODE_ENV: "production" }, { NODE_ENV: "test" }]) {
      const out = await scan.screenBeforeStore({ db, user: { id: 5 }, buffer: await jpeg(64), mime: "image/jpeg", kind: "post_photo", env });
      assert.equal(out.ok, true);
      assert.equal(out.result.action, "skip");
    }
    assert.equal(alerts.length, 0);
    assert.equal(scan.mustScan({}), false);
    scan.setAlertHook(null);
  });
  test("production WITH keys still scans normally", () => {
    assert.equal(scan.configuredProvider({ ...PROD, SIGHTENGINE_API_USER: "u", SIGHTENGINE_API_SECRET: "s" }), "sightengine");
    assert.equal(scan.mustScan({ ...PROD, SIGHTENGINE_API_USER: "u", SIGHTENGINE_API_SECRET: "s" }), true);
  });
});

describe("server: production with Sightengine keys missing", () => {
  let srv, u;
  before(async () => {
    srv = startServer({ MEDIA_SCAN_PROVIDER: "", RENDER: "true", RENDER_SERVICE_ID: "srv-test" });
    await srv.ready;
    u = await signup(srv.base, "nkuser");
  });
  after(() => srv && srv.stop());

  test("post refused with the exact message, profile photo held, one keys-missing alert recorded", async () => {
    const p = await u.c.form("POST", "/api/posts", photoForm("photos", await jpeg(), { caption: "x" }));
    assert.equal(p.status, 503);
    assert.equal(p.data.error, "We couldn't check this photo right now, try again later.");
    const p2 = await u.c.form("POST", "/api/posts", photoForm("photos", await jpeg(), { caption: "y" }));
    assert.equal(p2.status, 503);
    const pr = await u.c.form("POST", "/api/me/photo", photoForm("photo", await jpeg()));
    assert.equal(pr.data.held, true);
    const alerts = q(srv.sqlite, "SELECT threshold FROM media_scan_alerts");
    assert.deepEqual(alerts.map((a) => a.threshold), ["nokeys"]);
    assert.match(srv.log(), /keys are missing in production/);
  });
});

describe("server: no keys outside production keeps uploads working", () => {
  let srv, u;
  before(async () => {
    srv = startServer({ MEDIA_SCAN_PROVIDER: "" });
    await srv.ready;
    u = await signup(srv.base, "devuser");
  });
  after(() => srv && srv.stop());

  test("post goes through unscanned and no alert is recorded", async () => {
    const p = await u.c.form("POST", "/api/posts", photoForm("photos", await jpeg(), { caption: "x" }));
    assert.equal(p.status, 200);
    assert.equal(q(srv.sqlite, "SELECT threshold FROM media_scan_alerts").length, 0);
  });
});
