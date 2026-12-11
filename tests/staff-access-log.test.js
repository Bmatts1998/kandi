"use strict";
// Staff access log (Dec 10 2026): admin views of member data, reports, selfies and evidence are recorded
// (who, what, when) in an append-only table. Local sqlite only.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const log = require("../src/staff-access-log");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-sal-"));
  const dbFile = path.join(dir, "k.sqlite");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbFile, SEED_ON_BOOT: "0", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off", ...extraEnv };
  delete env.DATABASE_URL;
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
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    for (const line of res.headers.getSetCookie()) {
      const pair = String(line).split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}
const signupBody = (u) => ({ username: u, password: "test-pass-123", name: "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: u + "@example.com" });

describe("staff access log: classify (unit)", () => {
  test("routes map to what was viewed; non-staff routes are not logged", () => {
    assert.deepEqual(log.classify("/api/admin/reports"), { category: "reports", target: null });
    assert.deepEqual(log.classify("/api/admin/reports/media/42"), { category: "report_media", target: "42" });
    assert.deepEqual(log.classify("/api/verification/photo/7"), { category: "selfie", target: "7" });
    assert.deepEqual(log.classify("/api/admin/verifications"), { category: "selfie_queue", target: null });
    assert.deepEqual(log.classify("/api/admin/evidence/cases/3/items/9"), { category: "evidence", target: "3" });
    assert.deepEqual(log.classify("/api/responder/cases/12"), { category: "fraud_case", target: "12" });
    assert.equal(log.classify("/api/me"), null);
    assert.equal(log.classify("/api/responder/me"), null);
    assert.equal(log.classify("/terms"), null);
  });
});

describe("staff access log: HTTP (local sqlite)", () => {
  let srv, admin, member;
  const rows = (sql, ...a) => { const db = new DatabaseSync(srv.dbFile); try { return db.prepare(sql).all(...a); } finally { db.close(); } };
  before(async () => {
    srv = startServer({ KANDI_ADMINS: "salstaff" });
    await srv.ready;
    admin = client(srv.base); member = client(srv.base);
    assert.equal((await admin("POST", "/api/signup", signupBody("salstaff"))).status, 200);
    assert.equal((await member("POST", "/api/signup", signupBody("salmember"))).status, 200);
  });
  after(() => srv && srv.stop());
  const wait = () => new Promise((r) => setTimeout(r, 300));

  test("an admin opening the reports and selfie queues is logged with who, what and when", async () => {
    const t0 = Date.now() - 1000;
    assert.equal((await admin("GET", "/api/admin/reports?status=open")).status, 200);
    assert.equal((await admin("GET", "/api/admin/verifications?status=pending")).status, 200);
    await wait();
    const r = rows("SELECT * FROM staff_access_log ORDER BY id");
    assert.deepEqual(r.map((x) => x.category), ["reports", "selfie_queue"]);
    for (const x of r) {
      assert.equal(x.actor, "salstaff"); assert.equal(x.role, "admin"); assert.ok(Number(x.actor_id) > 0);
      assert.ok(Date.parse(x.at) >= t0);
    }
    assert.ok(!r.some((x) => /[?]/.test(x.route)), "query strings are not stored");
  });

  test("a regular member is refused and nothing is logged for them", async () => {
    const before = rows("SELECT COUNT(*) AS c FROM staff_access_log")[0].c;
    assert.equal((await member("GET", "/api/admin/reports")).status, 404);
    assert.equal((await member("GET", "/api/admin/verifications")).status, 404);
    assert.equal((await member("GET", "/api/me")).status, 200);
    await wait();
    assert.equal(rows("SELECT COUNT(*) AS c FROM staff_access_log")[0].c, before);
  });

  test("an admin's own non-staff requests and failed staff requests are not logged", async () => {
    const before = rows("SELECT COUNT(*) AS c FROM staff_access_log")[0].c;
    assert.equal((await admin("GET", "/api/me")).status, 200);
    assert.equal((await admin("GET", "/api/verification/photo/99999")).status, 404);
    await wait();
    assert.equal(rows("SELECT COUNT(*) AS c FROM staff_access_log")[0].c, before);
  });

  test("append-only: rows can't be changed or deleted", () => {
    const db = new DatabaseSync(srv.dbFile);
    try {
      assert.throws(() => db.prepare("UPDATE staff_access_log SET actor='x'").run(), /append-only/);
      assert.throws(() => db.prepare("DELETE FROM staff_access_log").run(), /append-only/);
    } finally { db.close(); }
  });

  test("deleting a member's account leaves the log rows (same retention as the evidence log)", async () => {
    const before = rows("SELECT COUNT(*) AS c FROM staff_access_log")[0].c;
    assert.ok(before >= 2);
    assert.equal((await member("DELETE", "/api/account", { username: "salmember", confirm: "DELETE" })).status, 200);
    assert.equal(rows("SELECT COUNT(*) AS c FROM staff_access_log")[0].c, before);
  });
});
