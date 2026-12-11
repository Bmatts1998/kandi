"use strict";

// General legal holds (preservation 18 USC 2703(f) / other) on the shared hold store and flags,
// police_hold mirroring, nondisclosure, and the 365-day deletion of closed fraud case and takedown
// records. Local sqlite only; every record here is a test record.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");
const { DatabaseSync } = require("node:sqlite");
const ev = require("../src/evidence-hold");

const KEY_HEX = crypto.randomBytes(32).toString("hex"); // test-only key

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ev-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const sqlite = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: sqlite, SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "console", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "MEDIA_SCAN_PROVIDER", "SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "HIVE_API_KEY", "CHAT_MEDIA_SCAN", "KANDI_S3_ENDPOINT", "KANDI_S3_BUCKET", "KANDI_S3_ACCESS_KEY_ID", "KANDI_S3_SECRET_ACCESS_KEY", "S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY_ID", "S3_SECRET_ACCESS_KEY", "EVIDENCE_ENCRYPTION_KEY"]) {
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
  call.raw = raw;
  call.form = async (method, url, fd) => { const res = await raw(method, url, { form: fd }); return { status: res.status, data: await res.json().catch(() => ({})) }; };
  return call;
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}

async function demoImage(seed, size = 480) {
  const cells = 4;
  const px = Buffer.alloc(cells * cells * 3);
  let x = seed * 9301 + 49297;
  for (let i = 0; i < px.length; i++) { x = (x * 9301 + 49297) % 233280; px[i] = Math.floor((x / 233280) * 255); }
  return sharp(px, { raw: { width: cells, height: cells, channels: 3 } }).resize(size, size, { kernel: "cubic" }).blur(8).jpeg({ quality: 90 }).toBuffer();
}
function form(field, buf, extra) {
  const fd = new FormData();
  for (const [k, v] of Object.entries(extra || {})) fd.append(k, v);
  fd.append(field, new Blob([buf], { type: "image/jpeg" }), "p.jpg");
  return fd;
}
async function uploadPhoto(u, buf) {
  const r = await u.c.form("POST", "/api/me/photo", form("photo", buf));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const list = r.data.user.photos || [];
  return list[list.length - 1].url;
}
const fileId = (url) => String(url).split("/").pop().split("?")[0];

function q(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
}
function run(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).run(...args); } finally { db.close(); }
}
const status = async (c, url) => (await c.raw("GET", url)).status;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitFor(fn, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await sleep(300); }
}
const actions = (sqlite, caseId) => q(sqlite, "SELECT action FROM evidence_audit WHERE case_id=? ORDER BY id", caseId).map((r) => r.action);


const DAY = 86400000;
const ago = (days) => new Date(Date.now() - days * DAY).toISOString();
function fraudCase(sqlite, { targetId, closedDaysAgo, openedDaysAgo = 500, policeHold = 0, leDelayUntil = null }) {
  const r = run(sqlite, "INSERT INTO fraud_cases (target_id, target_username, opened_at, state, closed_at, police_hold, le_delay_until) VALUES (?,?,?,?,?,?,?)",
    targetId, "t" + targetId, ago(openedDaysAgo), closedDaysAgo == null ? "open" : "closed_other", closedDaysAgo == null ? null : ago(closedDaysAgo), policeHold, leDelayUntil);
  const id = Number(r.lastInsertRowid);
  run(sqlite, "INSERT INTO fraud_case_events (case_id, at, actor_role, event) VALUES (?,?,?,?)", id, ago(openedDaysAgo), "system", "opened");
  return id;
}
function takedownReq(sqlite, { uploaderId = null, closedDaysAgo, policeHold = 0 }) {
  const open = closedDaysAgo == null;
  const r = run(sqlite, "INSERT INTO takedown_requests (status, signature_name, attested_at, reporter_email, statement, uploader_id, received_at, deadline_at, closed_at, police_hold) VALUES (?,?,?,?,?,?,?,?,?,?)",
    open ? "open" : "removed", "Test Person", ago(500), "t@example.com", "test", uploaderId, ago(500), ago(498), open ? null : ago(closedDaysAgo), policeHold);
  const id = Number(r.lastInsertRowid);
  run(sqlite, "INSERT INTO takedown_events (request_id, at, event) VALUES (?,?,?)", id, ago(500), "received");
  return id;
}
const exists = (sqlite, table, id) => q(sqlite, `SELECT COUNT(*) c FROM ${table} WHERE id=?`, id)[0].c === 1;

describe("legal holds and record retention", () => {
  let srv, admin, bob, carol, zed, uli;
  const rec = {};
  before(async () => {
    srv = startServer({ KANDI_ADMINS: "lhadmin", EVIDENCE_SWEEP_MS: "600000", TAKEDOWN_BACKFILL_DELAY_MS: "600000" });
    await srv.ready;
    admin = await signup(srv.base, "lhadmin");
    bob = await signup(srv.base, "lhbob");
    carol = await signup(srv.base, "lhcarol");
    zed = await signup(srv.base, "lhzed");
    uli = await signup(srv.base, "lhuli");
    rec.bobPhoto = fileId(await uploadPhoto(bob, await demoImage(11)));
    const s = await bob.c.form("POST", "/api/stories", form("media", await demoImage(12)));
    assert.equal(s.status, 200, JSON.stringify(s.data));
    rec.bobStory = q(srv.sqlite, "SELECT id FROM stories WHERE user_id=?", bob.id)[0].id;
  });
  after(() => srv && srv.stop());

  test("admin only; type, reference and coverage are required; CSAM goes through quarantine", async () => {
    assert.equal((await carol.c("POST", "/api/admin/legal-holds", { type: "preservation", reference: "X1", accounts: [String(bob.id)] })).status, 404);
    assert.equal((await carol.c("GET", "/api/admin/legal-holds")).status, 404);
    assert.equal((await admin.c("POST", "/api/admin/legal-holds", { type: "csam", reference: "X1", accounts: [String(bob.id)] })).status, 400);
    assert.equal((await admin.c("POST", "/api/admin/legal-holds", { type: "preservation", reference: "", accounts: [String(bob.id)] })).status, 400);
    assert.equal((await admin.c("POST", "/api/admin/legal-holds", { type: "preservation", reference: "X1" })).status, 400);
    assert.equal((await admin.c("POST", "/api/admin/legal-holds", { type: "other", reference: "X1", accounts: ["@lhbob"] })).status, 400, "other needs an end date");
  });

  test("preservation hold: 90 days, held flags on the account's records, nothing hidden, deletion refused", async () => {
    const r = await admin.c("POST", "/api/admin/legal-holds", { type: "preservation", reference: "2703f-UCPD-001", accounts: ["@lhbob"], nondisclosure: true, note: "test" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const h = r.data.case;
    rec.pres = h.id;
    assert.equal(h.hold_type, "preservation");
    assert.equal(h.nondisclosure, 1);
    assert.equal(Math.round((Date.parse(h.hold_until) - Date.parse(h.quarantined_at)) / DAY), 90);
    // same store and flags as the CSAM hold
    assert.equal(q(srv.sqlite, "SELECT evidence_case_id FROM photo_files WHERE id=?", rec.bobPhoto)[0].evidence_case_id, h.id);
    assert.equal(q(srv.sqlite, "SELECT evidence_case_id FROM stories WHERE id=?", rec.bobStory)[0].evidence_case_id, h.id);
    const dev = q(srv.sqlite, "SELECT * FROM user_devices WHERE user_id=?", bob.id);
    assert.ok(dev.length && dev.every((d) => d.evidence_case_id === h.id));
    // nothing hidden, not suspended
    assert.equal(await status(carol.c, "/uploads/" + rec.bobPhoto), 200);
    assert.equal((await bob.c("GET", "/api/me")).status, 200);
    // deletion refused (self and admin)
    assert.equal((await bob.c("DELETE", "/api/account", { username: "lhbob", confirm: "DELETE" })).data.code, "deletion_blocked");
    assert.equal((await admin.c("DELETE", "/api/admin/users/" + bob.id, { confirm: "lhbob", fraudRisk: false })).status, 409);
    // device/IP records aren't altered while held
    const heldDevs = "SELECT device_id, last_seen, ip FROM user_devices WHERE user_id=? AND evidence_case_id IS NOT NULL ORDER BY device_id";
    const before = q(srv.sqlite, heldDevs, bob.id);
    await sleep(20);
    await bob.c("GET", "/api/me");
    assert.deepEqual(q(srv.sqlite, heldDevs, bob.id), before);
    // story 24h expiry skips the held story
    run(srv.sqlite, "UPDATE stories SET created_at=? WHERE id=?", ago(3), rec.bobStory);
    assert.equal((await carol.c("GET", "/api/stories")).status, 200);
    assert.ok(exists(srv.sqlite, "stories", rec.bobStory));
    assert.deepEqual(actions(srv.sqlite, h.id), ["create"]);
  });

  test("90-day extension on renewal, and view are logged", async () => {
    const before = q(srv.sqlite, "SELECT hold_until FROM evidence_cases WHERE id=?", rec.pres)[0].hold_until;
    const r = await admin.c("POST", "/api/admin/legal-holds/" + rec.pres + "/extend", { note: "renewal letter" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(Math.round((Date.parse(r.data.case.hold_until) - Date.parse(before)) / DAY), 90);
    assert.equal(r.data.case.extended_count, 1);
    const v = await admin.c("GET", "/api/admin/legal-holds/" + rec.pres);
    assert.equal(v.status, 200);
    assert.equal(v.data.hold.type, "preservation");
    assert.ok(v.data.hold.covered.users === 1 && v.data.hold.covered.photo_files >= 1);
    assert.deepEqual(actions(srv.sqlite, rec.pres), ["create", "extend", "view"]);
  });

  test("nondisclosure suppresses member notice: a banned account under the hold just sees a sign-in failure", async () => {
    run(srv.sqlite, "UPDATE users SET banned_at=? WHERE id=?", new Date().toISOString(), zed.id);
    const plain = await client(srv.base)("POST", "/api/login", { username: "lhzed", password: "test-pass-123" });
    assert.equal(plain.status, 403);
    assert.equal(plain.data.code, "banned");
    const h = await admin.c("POST", "/api/admin/legal-holds", { type: "other", reference: "GJ-SUBPOENA-9", accounts: [String(zed.id)], endAt: new Date(Date.now() + 30 * DAY).toISOString(), nondisclosure: true });
    assert.equal(h.status, 200, JSON.stringify(h.data));
    rec.other = h.data.case.id;
    const quiet = await client(srv.base)("POST", "/api/login", { username: "lhzed", password: "test-pass-123" });
    assert.equal(quiet.status, 401);
    assert.equal(quiet.data.error, ev.NEUTRAL_SIGNIN_ERROR);
  });

  test("release ends a legal hold: flags cleared, deletion allowed again, logged", async () => {
    const url = "/api/admin/legal-holds/" + rec.pres + "/release";
    assert.equal((await admin.c("POST", url, { confirm: "RELEASE", note: "" })).status, 400);
    const r = await admin.c("POST", url, { confirm: "RELEASE", note: "Agency withdrew the request" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.case.status, "ended");
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM photo_files WHERE user_id=? AND evidence_case_id IS NOT NULL", bob.id)[0].c, 0);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM user_devices WHERE user_id=? AND evidence_case_id IS NOT NULL", bob.id)[0].c, 0);
    assert.ok(actions(srv.sqlite, rec.pres).includes("release"));
    const d = await bob.c("DELETE", "/api/account", { username: "lhbob", confirm: "DELETE" });
    assert.equal(d.status, 200, JSON.stringify(d.data));
  });

  test("retention: 365 days after closing deleted, 364 kept, held kept, open kept; police_hold mirrored as a legal hold", async () => {
    rec.f366 = fraudCase(srv.sqlite, { targetId: carol.id, closedDaysAgo: 366 });
    rec.f364 = fraudCase(srv.sqlite, { targetId: carol.id, closedDaysAgo: 364 });
    rec.fOpen = fraudCase(srv.sqlite, { targetId: carol.id, closedDaysAgo: null, openedDaysAgo: 800 });
    rec.fPolice = fraudCase(srv.sqlite, { targetId: uli.id, closedDaysAgo: 400, policeHold: 1 });
    rec.fLe = fraudCase(srv.sqlite, { targetId: carol.id, closedDaysAgo: 400, leDelayUntil: new Date(Date.now() + 5 * DAY).toISOString() });
    rec.fLegal = fraudCase(srv.sqlite, { targetId: zed.id, closedDaysAgo: 400 }); // zed is under the "other" legal hold
    rec.t366 = takedownReq(srv.sqlite, { closedDaysAgo: 366 });
    rec.t364 = takedownReq(srv.sqlite, { closedDaysAgo: 364 });
    rec.tOpen = takedownReq(srv.sqlite, { closedDaysAgo: null });
    rec.tPolice = takedownReq(srv.sqlite, { uploaderId: null, closedDaysAgo: 400, policeHold: 1 });
    const retention = require("../src/record-retention");
    const { DatabaseSync: D } = require("node:sqlite");
    const raw = new D(srv.sqlite);
    raw.exec("PRAGMA busy_timeout=15000");
    const db = { prepare: (sql) => { const st = raw.prepare(sql); return { get: async (...p) => st.get(...p), all: async (...p) => st.all(...p), run: async (...p) => st.run(...p) }; } };
    // police_hold mirror (same sync the scheduled job and the police-hold actions run)
    const mirror = await admin.c("POST", "/api/admin/fraud-cases/" + rec.fPolice + "/police-hold", { on: true });
    assert.equal(mirror.status, 200, JSON.stringify(mirror.data));
    const m = q(srv.sqlite, "SELECT * FROM evidence_cases WHERE source='fraud_police_hold' AND source_id=? AND status='active'", String(rec.fPolice))[0];
    assert.ok(m, "fraud police hold mirrored");
    assert.equal(m.le_hold, 1, "no end date");
    assert.equal((await admin.c("DELETE", "/api/admin/users/" + uli.id, { confirm: "lhuli", fraudRisk: false })).status, 409, "police hold counts as held");
    const out = await retention.runRetention(db);
    raw.close();
    assert.deepEqual(out, { fraud: 1, takedown: 1 });
    assert.equal(exists(srv.sqlite, "fraud_cases", rec.f366), false);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM fraud_case_events WHERE case_id=?", rec.f366)[0].c, 0);
    for (const id of [rec.f364, rec.fOpen, rec.fPolice, rec.fLe, rec.fLegal]) assert.ok(exists(srv.sqlite, "fraud_cases", id), "kept " + id);
    assert.equal(exists(srv.sqlite, "takedown_requests", rec.t366), false);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM takedown_events WHERE request_id=?", rec.t366)[0].c, 0);
    for (const id of [rec.t364, rec.tOpen, rec.tPolice]) assert.ok(exists(srv.sqlite, "takedown_requests", id), "kept " + id);
    const log = q(srv.sqlite, "SELECT detail FROM evidence_audit WHERE action='retention_delete'").map((r) => r.detail).join("\n");
    assert.match(log, new RegExp("fraud case #" + rec.f366 + ":"));
    assert.match(log, new RegExp("takedown request #" + rec.t366 + ":"));
  });

  test("clearing the police hold releases the mirror; the record is then deleted on schedule", async () => {
    const r = await admin.c("POST", "/api/admin/fraud-cases/" + rec.fPolice + "/police-hold", { on: false });
    assert.equal(r.status, 200);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM evidence_cases WHERE source='fraud_police_hold' AND source_id=? AND status='active'", String(rec.fPolice))[0].c, 0);
    const retention = require("../src/record-retention");
    const { DatabaseSync: D } = require("node:sqlite");
    const raw = new D(srv.sqlite);
    raw.exec("PRAGMA busy_timeout=15000");
    const db = { prepare: (sql) => { const st = raw.prepare(sql); return { get: async (...p) => st.get(...p), all: async (...p) => st.all(...p), run: async (...p) => st.run(...p) }; } };
    const due = await retention.dueRecords(db);
    raw.close();
    assert.ok(due.fraud.some((x) => x.id === rec.fPolice));
  });
});

describe("scheduled job: legal hold expiry, police_hold mirror and retention run on the sweep", () => {
  let srv, admin, kim;
  before(async () => {
    srv = startServer({ KANDI_ADMINS: "lhadmin2", EVIDENCE_SWEEP_MS: "1500", TAKEDOWN_BACKFILL_DELAY_MS: "600000" });
    await srv.ready;
    admin = await signup(srv.base, "lhadmin2");
    kim = await signup(srv.base, "lhkim");
  });
  after(() => srv && srv.stop());

  test("the sweep expires an ended hold, mirrors a takedown police hold and deletes a 366-day-old record", async () => {
    const h = await admin.c("POST", "/api/admin/legal-holds", { type: "preservation", reference: "2703f-T2", accounts: [String(kim.id)] });
    assert.equal(h.status, 200);
    run(srv.sqlite, "UPDATE evidence_cases SET hold_until=? WHERE id=?", ago(1), h.data.case.id);
    const td = takedownReq(srv.sqlite, { uploaderId: kim.id, closedDaysAgo: 30, policeHold: 1 });
    const old = fraudCase(srv.sqlite, { targetId: kim.id, closedDaysAgo: 366 });
    const ok = await waitFor(() => q(srv.sqlite, "SELECT status FROM evidence_cases WHERE id=?", h.data.case.id)[0].status === "ended"
      && q(srv.sqlite, "SELECT COUNT(*) c FROM evidence_cases WHERE source='takedown_police_hold' AND source_id=? AND status='active'", String(td))[0].c === 1);
    assert.ok(ok, "expired and mirrored");
    assert.ok(actions(srv.sqlite, h.data.case.id).includes("expire"));
    // kim is held by the takedown police hold mirror, so the old fraud case on kim is kept
    await sleep(2000);
    assert.ok(exists(srv.sqlite, "fraud_cases", old), "kept while the account is under a hold");
    run(srv.sqlite, "UPDATE takedown_requests SET police_hold=0 WHERE id=?", td);
    const gone = await waitFor(() => !exists(srv.sqlite, "fraud_cases", old));
    assert.ok(gone, "deleted once no hold is active");
  });
});
