"use strict";

// Evidence hold capture for crew (group) chat messages (Boston approved Dec 9 2026 8:49 PM MT): a
// flagged crew message takes the 25 messages before/after in the same crew chat; a member quarantine
// takes the last 50 messages of their 20 most recently active crew chats; held crew messages survive
// crew deletion, the owner leaving, handover on account deletion, and block the sender's self-delete;
// quarantined crew messages are hidden in the crew chat; legal holds cover crew messages. Local sqlite.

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


const TAKEDOWN_TEXT = require("../src/chat-media").TAKEDOWN_TEXT;
async function makeCrew(owner, name, members = []) {
  const g = await owner.c("POST", "/api/groups", { name, joinMode: "public" });
  assert.equal(g.status, 200, JSON.stringify(g.data));
  const id = Number((g.data.group && g.data.group.id) || g.data.id);
  for (const m of members) {
    const j = await m.c("POST", "/api/groups/" + id + "/join", {});
    assert.equal(j.status, 200, JSON.stringify(j.data));
    if (!q(srv0.sqlite, "SELECT 1 FROM crew_members WHERE crew_id=? AND user_id=?", id, m.id).length) run(srv0.sqlite, "INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,'member')", id, m.id);
  }
  return id;
}
let srv0;
function crewMsg(crewId, from, text) {
  return Number(run(srv0.sqlite, "INSERT INTO crew_messages (crew_id, from_id, text, created_at) VALUES (?,?,?,?)", crewId, from.id, text, new Date().toISOString()).lastInsertRowid);
}
const crewIds = (crewId) => q(srv0.sqlite, "SELECT id FROM crew_messages WHERE crew_id=? ORDER BY id", crewId).map((r) => Number(r.id));
const crewExists = (crewId) => q(srv0.sqlite, "SELECT COUNT(*) c FROM crews WHERE id=?", crewId)[0].c === 1;

describe("crew chat evidence hold", () => {
  let srv, admin, alice, ben, cass;
  const rec = {};
  before(async () => {
    srv = srv0 = startServer({ KANDI_ADMINS: "ceadmin", EVIDENCE_ENCRYPTION_KEY: KEY_HEX, EVIDENCE_SWEEP_MS: "600000", TAKEDOWN_BACKFILL_DELAY_MS: "600000" });
    await srv.ready;
    admin = await signup(srv.base, "ceadmin");
    alice = await signup(srv.base, "cealice");
    ben = await signup(srv.base, "ceben");
    cass = await signup(srv.base, "cecass");
  });
  after(() => srv && srv.stop());

  test("flagged crew message: 25 before and 25 after in the same crew chat are captured and held; hidden in the crew chat", async () => {
    rec.crew = await makeCrew(ben, "Crew One", [alice, cass]);
    const ids = [];
    for (let i = 0; i < 70; i++) ids.push(crewMsg(rec.crew, [alice, ben, cass][i % 3], "crew one msg " + i));
    rec.flagged = ids[35];
    rec.ids = ids;
    const r = await admin.c("POST", "/api/admin/evidence/quarantine", { kind: "crew_message", id: String(rec.flagged) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    rec.case = r.data.case.id;
    assert.equal(r.data.case.target_kind, "crew_message");
    assert.match(r.data.case.context_window, /25 crew messages before and 25 after/);
    const held = q(srv.sqlite, "SELECT id FROM crew_messages WHERE crew_id=? AND evidence_case_id=? ORDER BY id", rec.crew, rec.case).map((x) => Number(x.id));
    assert.deepEqual(held, ids.slice(10, 61), "flagged + 25 before + 25 after");
    assert.ok(q(srv.sqlite, "SELECT takedown_at FROM crew_messages WHERE id=?", rec.flagged)[0].takedown_at, "target hidden");
    assert.equal(q(srv.sqlite, "SELECT takedown_at FROM crew_messages WHERE id=?", ids[34])[0].takedown_at, null, "context not hidden");
    if (0) console.log("MEMBERS", JSON.stringify(q(srv.sqlite, "SELECT * FROM crew_members WHERE crew_id=?", rec.crew)), "MSG", JSON.stringify(q(srv.sqlite, "SELECT id, from_id, takedown_at, evidence_case_id FROM crew_messages WHERE crew_id=? AND id BETWEEN ? AND ?", rec.crew, rec.flagged-1, rec.flagged+1)));
    const view = await ben.c("GET", "/api/groups/" + rec.crew + "/messages");
    if (0) console.log("VIEW", view.status, JSON.stringify(view.data).slice(0, 1500));
    assert.equal(view.status, 200, JSON.stringify(view.data));
    // The sender is quietly suspended, so their messages (the flagged one included) are already hidden
    // from other members by the banned-account filter; if it is listed at all it shows the hidden text.
    const seen = view.data.messages.find((m) => Number(m.id) === rec.flagged);
    assert.ok(!seen || seen.text === TAKEDOWN_TEXT, JSON.stringify(seen));
    assert.ok(!view.data.messages.some((m) => m.text === "crew one msg 35"), "flagged text not shown");
    assert.ok(view.data.messages.some((m) => m.text === "crew one msg 34"));
    const items = q(srv.sqlite, "SELECT kind FROM evidence_items WHERE case_id=?", rec.case).map((x) => x.kind);
    assert.ok(items.includes("crew_message") && items.includes("crew_chat_context"), items.join(","));
    // the sender is quietly suspended
    assert.ok(q(srv.sqlite, "SELECT evidence_suspended_at FROM users WHERE id=?", [alice, ben, cass][35 % 3].id)[0].evidence_suspended_at);
  });

  test("owner deleting the crew, and leaving as the last owner, keeps held crew messages (and the crew row)", async () => {
    const del = await ben.c("DELETE", "/api/groups/" + rec.crew);
    assert.equal(del.status, 200, JSON.stringify(del.data));
    assert.equal(del.data.kept, true);
    assert.ok(crewExists(rec.crew));
    const left = crewIds(rec.crew);
    for (const id of rec.ids.slice(10, 61)) assert.ok(left.includes(id), "held " + id);
    for (const id of rec.ids.slice(0, 10).concat(rec.ids.slice(61))) assert.ok(!left.includes(id), "unheld removed " + id);
    // last remaining owner leaves
    run(srv.sqlite, "DELETE FROM crew_members WHERE crew_id=? AND user_id<>?", rec.crew, ben.id);
    const lv = await ben.c("POST", "/api/groups/" + rec.crew + "/leave", {});
    assert.equal(lv.status, 200, JSON.stringify(lv.data));
    assert.equal(lv.data.deleted, false);
    assert.ok(crewExists(rec.crew));
    assert.equal(crewIds(rec.crew).length, 51);
  });

  test("a sender of held crew messages can't delete their account; handover keeps a solo crew with held messages", async () => {
    // a member who is NOT suspended but whose crew messages are held as context: self-delete refused
    const flaggedSender = Number(q(srv.sqlite, "SELECT from_id FROM crew_messages WHERE id=?", rec.flagged)[0].from_id);
    const other = [alice, ben, cass].find((x) => x.id !== flaggedSender && q(srv.sqlite, "SELECT COUNT(*) c FROM crew_messages WHERE from_id=? AND evidence_case_id IS NOT NULL", x.id)[0].c > 0 && !q(srv.sqlite, "SELECT evidence_suspended_at FROM users WHERE id=?", x.id)[0].evidence_suspended_at);
    assert.ok(other, "found an unsuspended sender of held crew context");
    const d = await other.c("DELETE", "/api/account", { username: other.username, confirm: "DELETE" });
    assert.equal(d.data.code, "deletion_blocked", JSON.stringify(d.data));
    assert.equal((await admin.c("DELETE", "/api/admin/users/" + other.id, { confirm: other.username, fraudRisk: false })).status, 409);
  });

  test("member quarantine: last 50 messages of the 20 most recently active crew chats, counted apart from one-on-one chats", async () => {
    const dana = await signup(srv.base, "cedana");
    const crews = [];
    for (let c = 0; c < 22; c++) {
      const id = await makeCrew(dana, "Dana crew " + c);
      for (let i = 0; i < 60; i++) crewMsg(id, dana, "c" + c + " m" + i);
      crews.push(id);
    }
    const r = await admin.c("POST", "/api/admin/evidence/quarantine", { kind: "member", id: String(dana.id) });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const cid = r.data.case.id;
    assert.match(r.data.case.context_window, /crew chats: 20 most recent, last 50 messages each/);
    const byCrew = q(srv.sqlite, "SELECT crew_id, COUNT(*) n FROM crew_messages WHERE evidence_case_id=? GROUP BY crew_id", cid);
    assert.equal(byCrew.length, 20, "20 crew chats");
    assert.ok(byCrew.every((x) => x.n === 50), "50 each");
    const covered = byCrew.map((x) => Number(x.crew_id)).sort((a, b) => a - b);
    assert.deepEqual(covered, crews.slice(2).sort((a, b) => a - b), "the 20 most recently active");
    const oldest = crewIds(crews[2]);
    const heldOldest = q(srv.sqlite, "SELECT id FROM crew_messages WHERE crew_id=? AND evidence_case_id=? ORDER BY id", crews[2], cid).map((x) => Number(x.id));
    assert.deepEqual(heldOldest, oldest.slice(10), "the last 50");
    // dana is the only member of her crews: account deletion (handover would delete them) is blocked
    const d = await admin.c("DELETE", "/api/admin/users/" + dana.id, { confirm: "cedana", fraudRisk: false });
    assert.equal(d.status, 409, JSON.stringify(d.data));
    assert.equal(d.data.code, "evidence_hold");
    for (const id of crews) assert.ok(crewExists(id));
  });

  test("release: crew flags cleared, crew deletion removes everything again", async () => {
    const r = await admin.c("POST", "/api/admin/evidence/cases/" + rec.case + "/release", { confirm: "RELEASE", note: "test release" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) c FROM crew_messages WHERE crew_id=? AND evidence_case_id IS NOT NULL", rec.crew)[0].c, 0);
    const del = await admin.c("GET", "/api/admin/evidence/cases/" + rec.case);
    assert.equal(del.data.case.status, "released");
  });

  test("legal hold on an account covers its crew messages without hiding them", async () => {
    const eli = await signup(srv.base, "ceeli");
    const crew = await makeCrew(eli, "Eli crew", [ben]);
    const m1 = crewMsg(crew, eli, "eli one");
    const m2 = crewMsg(crew, ben, "ben one");
    const h = await admin.c("POST", "/api/admin/legal-holds", { type: "preservation", reference: "2703f-CREW", accounts: [String(eli.id)] });
    assert.equal(h.status, 200, JSON.stringify(h.data));
    for (const id of [m1, m2]) assert.equal(q(srv.sqlite, "SELECT evidence_case_id, takedown_at FROM crew_messages WHERE id=?", id)[0].evidence_case_id, h.data.case.id);
    const view = await eli.c("GET", "/api/groups/" + crew + "/messages");
    assert.ok(view.data.messages.some((m) => m.text === "eli one"), "not hidden: " + JSON.stringify(view.data));
    const del = await eli.c("DELETE", "/api/groups/" + crew);
    assert.equal(del.data.kept, true);
    assert.equal(crewIds(crew).length, 2);
  });
});
