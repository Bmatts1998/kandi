"use strict";

// Selfie retention: verification selfies are deleted 30 days after the decision (src/selfie-retention.js).

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");

const retention = require("../src/selfie-retention");

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.parse("2026-12-08T18:00:00.000Z");
const ago = (days) => new Date(NOW - days * DAY).toISOString();

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-selfie-ret-"));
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
    const iv = setInterval(() => {
      if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); }
    }, 100);
  });
  return { child, base, dir, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

async function openDb(file) {
  process.env.KANDI_SQLITE_PATH = file;
  delete process.env.DATABASE_URL;
  const resolved = require.resolve("../src/db");
  delete require.cache[resolved];
  const { open } = require("../src/db");
  return open();
}

function fakeStore({ enabled = true, failKeys = [] } = {}) {
  const deleted = [];
  return {
    deleted,
    enabled: () => enabled,
    async deleteObjectStrict(key) {
      if (failKeys.includes(key)) throw new Error("object-store delete failed (500)");
      deleted.push(key);
    },
  };
}

describe("selfie retention job (unit, sqlite)", () => {
  let db, dir, seq = 0;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-selfie-ret-unit-"));
    db = await openDb(path.join(dir, "k.sqlite"));
  });
  after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

  async function member(tag, { status = "approved", verified = true } = {}) {
    seq++;
    const uname = "ret_" + tag + "_" + seq;
    const info = await db.prepare(`INSERT INTO users (username,password_hash,name,age,verified_at,verification_status) VALUES (?,?,?,?,?,?)`)
      .run(uname, "x", uname, 25, verified ? ago(40) : null, status);
    return Number(info.lastInsertRowid);
  }
  async function request(uid, { status, createdAt, reviewedAt = null, key = "", data = "" }) {
    const info = await db.prepare(
      `INSERT INTO verification_requests (user_id,pose,selfie_data,selfie_mime,status,created_at,reviewed_at,reason,selfie_key,selfie_storage) VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).run(uid, "peace", data, "image/jpeg", status, createdAt, reviewedAt, "", key || null, key ? "s3" : null);
    const id = Number(info.lastInsertRowid);
    if (key) await db.prepare(`UPDATE users SET verification_selfie_key=? WHERE id=?`).run(key, uid);
    return id;
  }
  const get = (id) => db.prepare(`SELECT * FROM verification_requests WHERE id=?`).get(id);
  const run = (store, lines) => retention.runOnce({ db, store, now: NOW, log: (l) => lines.push(l) });

  test("approved more than 30 days ago: file deleted, reference cleared, row and badge kept", async () => {
    const uid = await member("appr");
    const key = "private/selfies/" + uid + "/pending-a.jpg";
    const id = await request(uid, { status: "approved", createdAt: ago(41), reviewedAt: ago(31), key });
    const store = fakeStore(); const lines = [];
    const r = await run(store, lines);
    assert.ok(r.deleted >= 1);
    assert.ok(store.deleted.includes(key));
    const row = await get(id);
    assert.equal(row.selfie_key, null);
    assert.equal(row.selfie_storage, null);
    assert.equal(row.selfie_data, "");
    assert.ok(row.selfie_deleted_at);
    assert.equal(row.status, "approved");
    assert.equal(row.reviewed_at, ago(31));
    const u = await db.prepare(`SELECT verified_at, verification_status, verification_selfie_key FROM users WHERE id=?`).get(uid);
    assert.ok(u.verified_at, "badge kept");
    assert.equal(u.verification_status, "approved");
    assert.equal(u.verification_selfie_key, null);
  });

  test("approved less than 30 days ago is kept", async () => {
    const uid = await member("new");
    const key = "private/selfies/" + uid + "/pending-b.jpg";
    const id = await request(uid, { status: "approved", createdAt: ago(10), reviewedAt: ago(29), key });
    const store = fakeStore();
    await run(store, []);
    assert.ok(!store.deleted.includes(key));
    const row = await get(id);
    assert.equal(row.selfie_key, key);
    assert.equal(row.selfie_deleted_at, null);
  });

  test("rejected: 30 days after the last review, not after the upload", async () => {
    const uid = await member("rej", { status: "rejected", verified: false });
    const oldKey = "private/selfies/" + uid + "/pending-old.jpg";
    const freshKey = "private/selfies/" + uid + "/pending-fresh.jpg";
    // uploaded 60 days ago but reviewed 5 days ago -> kept
    const kept = await request(uid, { status: "rejected", createdAt: ago(60), reviewedAt: ago(5), key: freshKey });
    // reviewed 31 days ago -> deleted
    const gone = await request(uid, { status: "rejected", createdAt: ago(35), reviewedAt: ago(31), key: oldKey });
    const store = fakeStore();
    await run(store, []);
    assert.ok(store.deleted.includes(oldKey));
    assert.ok(!store.deleted.includes(freshKey));
    assert.equal((await get(gone)).selfie_key, null);
    assert.equal((await get(gone)).status, "rejected");
    assert.equal((await get(kept)).selfie_key, freshKey);
    const u = await db.prepare(`SELECT verified_at, verification_status FROM users WHERE id=?`).get(uid);
    assert.equal(u.verification_status, "rejected");
  });

  test("pending is never deleted, however old", async () => {
    const uid = await member("pend", { status: "pending", verified: false });
    const key = "private/selfies/" + uid + "/pending-c.jpg";
    const id = await request(uid, { status: "pending", createdAt: ago(200), key });
    const store = fakeStore();
    await run(store, []);
    assert.ok(!store.deleted.includes(key));
    assert.equal((await get(id)).selfie_key, key);
  });

  test("a selfie replaced before review (superseded) is deleted 30 days after the newer one arrived", async () => {
    const uid = await member("sup", { status: "pending", verified: false });
    const oldKey = "private/selfies/" + uid + "/pending-s1.jpg";
    const oldKey2 = "private/selfies/" + uid + "/pending-s2.jpg";
    const a = await request(uid, { status: "superseded", createdAt: ago(100), key: oldKey });
    await request(uid, { status: "pending", createdAt: ago(40), key: "private/selfies/" + uid + "/pending-s3.jpg" });
    const store = fakeStore();
    await run(store, []);
    assert.ok(store.deleted.includes(oldKey));
    assert.equal((await get(a)).selfie_key, null);
    // replaced only 3 days ago -> kept
    const uid2 = await member("sup2", { status: "pending", verified: false });
    const b = await request(uid2, { status: "superseded", createdAt: ago(100), key: oldKey2 });
    await request(uid2, { status: "pending", createdAt: ago(3), key: "private/selfies/" + uid2 + "/pending-s4.jpg" });
    await run(store, []);
    assert.ok(!store.deleted.includes(oldKey2));
    assert.equal((await get(b)).selfie_key, oldKey2);
  });

  test("selfies kept in the database (no object storage) are cleared too, even when storage is off", async () => {
    const uid = await member("dbonly");
    const id = await request(uid, { status: "approved", createdAt: ago(50), reviewedAt: ago(45), data: Buffer.from("fakejpeg").toString("base64") });
    const lines = [];
    await run(fakeStore({ enabled: false }), lines);
    const row = await get(id);
    assert.equal(row.selfie_data, "");
    assert.ok(row.selfie_deleted_at);
  });

  test("object storage not configured: file selfies are skipped and logged, nothing cleared", async () => {
    const uid = await member("nostore");
    const key = "private/selfies/" + uid + "/pending-d.jpg";
    const id = await request(uid, { status: "approved", createdAt: ago(50), reviewedAt: ago(45), key });
    const lines = [];
    const r = await run(fakeStore({ enabled: false }), lines);
    assert.ok(r.skipped >= 1);
    assert.ok(lines.some((l) => /skipped \d+ \(object storage not configured\)/.test(l)));
    assert.equal((await get(id)).selfie_key, key);
    assert.equal((await get(id)).selfie_deleted_at, null);
  });

  test("a failed delete keeps the reference so tomorrow's run retries it; it is idempotent once done", async () => {
    const uid = await member("fail");
    const key = "private/selfies/" + uid + "/pending-e.jpg";
    const id = await request(uid, { status: "approved", createdAt: ago(50), reviewedAt: ago(45), key });
    let lines = [];
    let r = await run(fakeStore({ failKeys: [key] }), lines);
    assert.ok(r.failed >= 1);
    assert.equal((await get(id)).selfie_key, key);
    assert.equal((await get(id)).selfie_deleted_at, null);
    // retry succeeds
    const store = fakeStore();
    r = await run(store, lines);
    assert.ok(store.deleted.includes(key));
    assert.equal((await get(id)).selfie_key, null);
    // a third run has nothing left to do for it
    const again = fakeStore();
    await run(again, []);
    assert.ok(!again.deleted.includes(key));
  });

  test("log lines carry counts only: no keys, user ids, usernames or image data", async () => {
    const uid = await member("pii");
    const key = "private/selfies/" + uid + "/pending-secret-name.jpg";
    await request(uid, { status: "approved", createdAt: ago(50), reviewedAt: ago(45), key, data: "" });
    const lines = [];
    const consoleLines = [];
    const origLog = console.log; const origErr = console.error;
    console.log = (...a) => consoleLines.push(a.join(" ")); console.error = (...a) => consoleLines.push(a.join(" "));
    try {
      await retention.runOnce({ db, store: fakeStore({ failKeys: [key] }), now: NOW, log: (l) => lines.push(l) });
      await retention.runOnce({ db, store: fakeStore(), now: NOW, log: (l) => lines.push(l) });
    } finally { console.log = origLog; console.error = origErr; }
    const all = lines.concat(consoleLines).join("\n");
    assert.ok(lines.length >= 2);
    for (const l of lines) assert.match(l, /^\[selfie-retention\] deleted \d+, failed \d+(, skipped \d+ \(object storage not configured\))?$/);
    assert.ok(!all.includes("secret-name"));
    assert.ok(!all.includes("private/selfies"));
    assert.ok(!all.includes("ret_pii"));
    assert.equal(consoleLines.length, 0);
  });

  test("clockStart: pending has no clock; approved and rejected use reviewed_at", () => {
    assert.equal(retention.clockStart({ status: "pending", reviewed_at: null }, null), null);
    assert.equal(retention.clockStart({ status: "approved", reviewed_at: ago(2) }, null), NOW - 2 * DAY);
    assert.equal(retention.clockStart({ status: "approved", reviewed_at: null }, null), null);
    assert.equal(retention.clockStart({ status: "rejected", reviewed_at: ago(3) }, null), NOW - 3 * DAY);
  });
});

describe("selfie retention in the running app", () => {
  let srv, adminSid, userSid, userId, reqId;
  const login = async (username) => {
    const res = await fetch(srv.base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password: "test-pass-123" }) });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    const sid = raw.map((l) => String(l).split(";")[0]).find((p) => p.startsWith("kandi_sid="));
    assert.ok(sid, "login cookie");
    return sid;
  };
  const call = async (sid, method, url, body) => {
    const res = await fetch(srv.base + url, { method, headers: { "Content-Type": "application/json", Cookie: sid }, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  const signup = async (username) => {
    const res = await fetch(srv.base + "/api/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" }) });
    assert.equal(res.status, 200);
  };

  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_SELFIE_GATE: "on" });
    await srv.ready;
    await signup("boston");
    await signup("ret_member");
    adminSid = await login("boston");
    userSid = await login("ret_member");
    userId = (await call(userSid, "GET", "/api/me")).data.user.id;
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 255, g: 92, b: 0 } } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("selfie", new Blob([jpg], { type: "image/jpeg" }), "selfie.jpg");
    fd.append("pose", "peace");
    const up = await fetch(srv.base + "/api/verification", { method: "POST", headers: { Cookie: userSid }, body: fd });
    reqId = (await up.json()).id;
    const ok = await call(adminSid, "POST", "/api/admin/verifications/" + reqId, { action: "approve" });
    assert.equal(ok.status, 200);
  });
  after(() => { if (srv) srv.stop(); });

  test("the job registers at startup and logs no secrets", () => {
    assert.match(srv.log(), /\[selfie-retention\] scheduled: daily, selfies deleted 30 days after review/);
  });

  test("before 30 days the admin still sees the selfie; after the job the badge stays and the admin sees the deleted note", async () => {
    let q = await call(adminSid, "GET", "/api/admin/verifications?status=approved");
    let row = q.data.requests.find((x) => x.id === reqId);
    assert.equal(row.selfieUrl, "/api/verification/photo/" + reqId);
    assert.equal(row.selfieDeleted, false);
    const photoBefore = await fetch(srv.base + "/api/verification/photo/" + reqId, { headers: { Cookie: adminSid } });
    assert.equal(photoBefore.status, 200);

    const db = await openDb(srv.dir + "/k.sqlite");
    await db.prepare(`UPDATE verification_requests SET reviewed_at=? WHERE id=?`).run(ago(31), reqId);
    const lines = [];
    const r = await retention.runOnce({ db, store: fakeStore({ enabled: false }), now: NOW, log: (l) => lines.push(l) });
    assert.equal(r.deleted, 1);

    q = await call(adminSid, "GET", "/api/admin/verifications?status=approved");
    row = q.data.requests.find((x) => x.id === reqId);
    assert.equal(row.selfieUrl, "");
    assert.equal(row.selfieDeleted, true);
    assert.equal(row.status, "approved");
    for (const sid of [adminSid, userSid]) {
      const gone = await call(sid, "GET", "/api/verification/photo/" + reqId);
      assert.equal(gone.status, 410);
      assert.equal(gone.data.error, "Selfie deleted after 30 days.");
    }
    // badge and status unchanged
    const me = await call(userSid, "GET", "/api/me");
    assert.equal(me.data.user.verificationStatus, "approved");
    const v = await call(userSid, "GET", "/api/verification");
    assert.equal(v.data.verified, true);
    assert.equal(v.data.latest.status, "approved");
  });

  test("changing the main photo after the file is gone still marks the badge stale (re-verification asks for a new selfie)", async () => {
    const { maybeStaleVerification } = require("../src/verification");
    const db = await openDb(srv.dir + "/k.sqlite");
    await db.prepare(`UPDATE users SET verified_photo=?, photos=? WHERE id=?`).run("/uploads/a.jpg", JSON.stringify([{ url: "/uploads/a.jpg" }]), userId);
    const user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(userId);
    await maybeStaleVerification(db, user, JSON.stringify([{ url: "/uploads/b.jpg" }]));
    const after = await db.prepare(`SELECT verification_status, verified_at FROM users WHERE id=?`).get(userId);
    assert.equal(after.verification_status, "stale");
    assert.equal(after.verified_at, null);
    // a new selfie is accepted again
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 0, g: 92, b: 255 } } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("selfie", new Blob([jpg], { type: "image/jpeg" }), "selfie.jpg");
    fd.append("pose", "thumbs_up");
    const up = await fetch(srv.base + "/api/verification", { method: "POST", headers: { Cookie: userSid }, body: fd });
    assert.equal(up.status, 200);
  });
});

describe("copy and client", () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");
  test("privacy page states the 30-day rule and the old sentence is gone", () => {
    const html = read("public/privacy.html");
    assert.ok(html.includes("We delete it 30 days after your verification is approved, or 30 days after our last review if it isn't approved, and right away if you delete your account."));
    assert.ok(!html.includes("We delete it when you delete your account."));
    assert.ok(html.includes("Last updated December 10, 2026."));
  });
  test("admin queue card shows 'Selfie deleted after 30 days' when the file is gone", () => {
    assert.ok(read("public/app.js").includes("Selfie deleted after 30 days"));
  });
  test("account deletion still removes selfies right away", () => {
    const s = read("src/server.js");
    assert.match(s, /SELECT selfie_key FROM verification_requests WHERE user_id=\?[\s\S]{0,200}objectStore\.deleteKeys/);
  });
});
