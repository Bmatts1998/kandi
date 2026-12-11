"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-selfie-"));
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

function client(base) {
  const jar = new Map();
  function cookieHeader() {
    return Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
  }
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const existing = cookieHeader();
    if (existing) headers.Cookie = existing;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

function signupBody(username, name) {
  return { username, password: "test-pass-123", name: name || "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" };
}

async function openDb(file) {
  process.env.KANDI_SQLITE_PATH = file;
  delete process.env.DATABASE_URL;
  const resolved = require.resolve("../src/db");
  delete require.cache[resolved];
  const { open } = require("../src/db");
  return open();
}

describe("selfie verification v2", () => {
  let srv, admin, newbie, other;
  const login = async (username) => {
    const res = await fetch(srv.base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password: "test-pass-123" }) });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    const sid = raw.map((l) => String(l).split(";")[0]).find((p) => p.startsWith("kandi_sid="));
    assert.ok(sid, "login cookie");
    return sid;
  };
  const as = (sid) => async (method, url, body) => {
    const res = await fetch(srv.base + url, { method, headers: { "Content-Type": "application/json", Cookie: sid }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  const selfie = async (sid, pose) => {
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 255, g: 92, b: 0 } } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("selfie", new Blob([jpg], { type: "image/jpeg" }), "selfie.jpg");
    fd.append("pose", pose || "thumbs_up");
    const res = await fetch(srv.base + "/api/verification", { method: "POST", headers: { Cookie: sid }, body: fd });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };

  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_SELFIE_GATE: "on" });
    await srv.ready;
    for (const [u, n] of [["boston", "Boston"], ["sv_newbie", "Newbie"], ["sv_other", "Other"]]) {
      const r = await client(srv.base)("POST", "/api/signup", signupBody(u, n));
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    admin = as(await login("boston"));
    newbie = as(await login("sv_newbie"));
    newbie.sid = await login("sv_newbie");
    other = as(await login("sv_other"));
    admin.id = (await admin("GET", "/api/me")).data.user.id;
    newbie.id = (await newbie("GET", "/api/me")).data.user.id;
    other.id = (await other("GET", "/api/me")).data.user.id;
  });
  after(() => { if (srv) srv.stop(); });

  test("helpers: gate env and state mapping", () => {
    const v = require("../src/verification");
    assert.equal(v.selfieGateActive({}), false);
    assert.equal(v.selfieGateActive({ DATABASE_URL: "postgres://x" }), true);
    assert.equal(v.selfieGateActive({ DATABASE_URL: "postgres://x", KANDI_SELFIE_GATE: "off" }), false);
    assert.equal(v.verificationState({ verification_status: "approved", verified_at: "x" }), "verified");
    assert.equal(v.verificationState({ verification_status: "stale" }), "unverified");
    assert.equal(v.selfieState({ is_demo: 1, verification_required: 1 }).blocked, false);
    const req = v.selfieState({ username: "x", verification_required: 1 });
    assert.equal(req.blocked, true);
    assert.equal(req.mustVerify, true);
    assert.equal(v.selfieState({ username: "x", verification_required: 1, verification_status: "pending" }).blocked, false);
  });

  test("new accounts are gated from liking and messaging until verified; admins are exempt", async () => {
    const me = (await newbie("GET", "/api/me")).data.user;
    assert.equal(me.selfie.mustVerify, true);
    assert.equal(me.selfie.blocked, false);
    assert.equal(me.selfie.state, "unverified");
    let r = await newbie("POST", "/api/like", { userId: other.id, type: "photo", targetId: "0" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "selfie_required");
    r = await newbie("POST", "/api/chats/" + other.id, { text: "hi" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "selfie_required");
    const a = (await admin("GET", "/api/me")).data.user;
    assert.equal(a.selfie.mustVerify, false);
    r = await admin("POST", "/api/like", { userId: other.id, type: "photo", targetId: "0" });
    assert.notEqual(r.data.code, "selfie_required");
  });

  test("only admins can list, review, require, or delete", async () => {
    assert.equal((await newbie("GET", "/api/admin/verifications")).status, 404);
    assert.equal((await newbie("GET", "/api/admin/verifications?status=unverified")).status, 404);
    assert.equal((await newbie("POST", "/api/admin/verifications/1", { action: "approve" })).status, 404);
    assert.equal((await newbie("POST", "/api/admin/users/" + other.id + "/verification", { action: "require" })).status, 404);
    assert.equal((await newbie("DELETE", "/api/admin/users/" + other.id, { confirm: "sv_other" })).status, 404);
    assert.equal((await as("kandi_sid=nope")("GET", "/api/admin/verifications")).status, 401);
    const still = await admin("GET", "/api/admin/verifications?status=unverified");
    assert.ok(still.data.requests.some((x) => x.userId === other.id), "other still exists");
  });

  test("require -> blocked; selfie -> pending; reject -> blocked again; approve -> verified and ungated", async () => {
    let r = await admin("POST", "/api/admin/users/" + newbie.id + "/verification", { action: "require" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.required, true);
    let me = (await newbie("GET", "/api/me")).data.user;
    assert.equal(me.selfie.required, true);
    assert.equal(me.selfie.blocked, true);

    r = await selfie(newbie.sid);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.selfie.state, "pending");
    assert.equal(r.data.selfie.blocked, false);
    assert.ok(r.data.selfie.submittedAt);

    const list = await admin("GET", "/api/admin/verifications?status=pending");
    assert.equal(list.status, 200);
    const item = list.data.requests.find((x) => x.userId === newbie.id);
    assert.ok(item, "pending item");
    assert.equal(item.name, "Newbie");
    assert.equal(item.age, 25);
    assert.ok(item.signedUpAt);
    assert.equal(item.required, true);
    // Selfie is visible to the admin and the owner only.
    assert.equal((await fetch(srv.base + item.selfieUrl, { headers: { Cookie: newbie.sid } })).status, 200);
    assert.equal((await other("GET", item.selfieUrl)).status, 404);

    r = await admin("POST", "/api/admin/verifications/" + item.id, { action: "reject", reason: "Face not visible" });
    assert.equal(r.status, 200);
    me = (await newbie("GET", "/api/me")).data.user;
    assert.equal(me.selfie.state, "rejected");
    assert.equal(me.selfie.blocked, true);
    assert.ok(me.selfie.reviewedAt);

    r = await selfie(newbie.sid, "peace");
    assert.equal(r.status, 200);
    const again = (await admin("GET", "/api/admin/verifications?status=pending")).data.requests.find((x) => x.userId === newbie.id);
    r = await admin("POST", "/api/admin/verifications/" + again.id, { action: "approve" });
    assert.equal(r.status, 200);
    assert.equal(r.data.state, "verified");
    me = (await newbie("GET", "/api/me")).data.user;
    assert.equal(me.selfie.state, "verified");
    assert.equal(me.selfie.required, false);
    assert.equal(me.selfie.mustVerify, false);
    assert.equal(me.verified, true);
    r = await newbie("POST", "/api/like", { userId: other.id, type: "photo", targetId: "0" });
    assert.notEqual(r.data.code, "selfie_required");
    const pub = await other("GET", "/api/users/" + newbie.id);
    if (pub.status === 200) assert.equal(pub.data.user.verified, true);
    const approved = (await admin("GET", "/api/admin/verifications?status=approved")).data.requests.find((x) => x.userId === newbie.id);
    assert.equal(approved.reviewer, "boston");
  });

  test("accounts that existed before the gate are not gated", async () => {
    const db = await openDb(srv.dir + "/k.sqlite");
    await db.prepare(`UPDATE users SET verification_gate=0 WHERE id=?`).run(other.id);
    if (typeof db.close === "function") await db.close();
    const me = (await other("GET", "/api/me")).data.user;
    assert.equal(me.selfie.mustVerify, false);
    assert.equal(me.selfie.showBanner, true);
    const r = await other("POST", "/api/like", { userId: admin.id, type: "photo", targetId: "0" });
    assert.notEqual(r.data.code, "selfie_required");
  });

  test("admin delete needs the username and refuses admins and self", async () => {
    let r = await admin("DELETE", "/api/admin/users/" + other.id, { confirm: "wrong" });
    assert.equal(r.status, 400);
    r = await admin("DELETE", "/api/admin/users/" + admin.id, { confirm: "boston" });
    assert.equal(r.status, 400);
    r = await admin("DELETE", "/api/admin/users/" + other.id, { confirm: "sv_other", fraudRisk: false });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await other("GET", "/api/me")).status, 401);
    assert.equal((await admin("DELETE", "/api/admin/users/" + other.id, { confirm: "sv_other" })).status, 404);
  });
});
