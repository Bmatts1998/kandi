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


// SELFIE_BEFORE_MESSAGING (off by default): selfie before messaging for every unverified member.
describe("selfie before messaging (SELFIE_BEFORE_MESSAGING)", () => {
  const login = async (srv, username) => {
    const res = await fetch(srv.base + "/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password: "test-pass-123" }) });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    const sid = raw.map((l) => String(l).split(";")[0]).find((p) => p.startsWith("kandi_sid="));
    assert.ok(sid, "login cookie");
    return sid;
  };
  const as = (srv, sid) => {
    const f = async (method, url, body) => {
      const res = await fetch(srv.base + url, { method, headers: { "Content-Type": "application/json", Cookie: sid }, body: body ? JSON.stringify(body) : undefined });
      return { status: res.status, data: await res.json().catch(() => ({})) };
    };
    f.sid = sid;
    return f;
  };
  const selfie = async (srv, sid, pose) => {
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 255, g: 92, b: 0 } } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("selfie", new Blob([jpg], { type: "image/jpeg" }), "selfie.jpg");
    fd.append("pose", pose || "thumbs_up");
    const res = await fetch(srv.base + "/api/verification", { method: "POST", headers: { Cookie: sid }, body: fd });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  // A world of pre-gate members (KANDI_SELFIE_GATE off, so verification_gate=0): boston (admin), a and b matched,
  // b has a story, a crew with a and b, and a show.
  async function world(extraEnv) {
    const srv = startServer(Object.assign({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_SELFIE_GATE: "off" }, extraEnv));
    await srv.ready;
    for (const [u, n] of [["boston", "Boston"], ["sbm_a", "Ada"], ["sbm_b", "Bea"]]) {
      const r = await client(srv.base)("POST", "/api/signup", signupBody(u, n));
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    const w = { srv };
    w.admin = as(srv, await login(srv, "boston"));
    w.a = as(srv, await login(srv, "sbm_a"));
    w.b = as(srv, await login(srv, "sbm_b"));
    for (const k of ["admin", "a", "b"]) w[k].id = (await w[k]("GET", "/api/me")).data.user.id;
    const db = await openDb(srv.dir + "/k.sqlite");
    const pair = (x, y) => [Math.min(x, y), Math.max(x, y)];
    await db.prepare("INSERT INTO matches (a_id, b_id) VALUES (?,?)").run(...pair(w.a.id, w.b.id));
    await db.prepare("INSERT INTO matches (a_id, b_id) VALUES (?,?)").run(...pair(w.a.id, w.admin.id));
    const st = await db.prepare("INSERT INTO stories (user_id, media_id, kind) VALUES (?,?,?)").run(w.b.id, "sbm-media", "photo");
    w.storyId = Number(st.lastInsertRowid);
    const cr = await db.prepare("INSERT INTO crews (name, created_by, join_mode) VALUES (?,?,?)").run("SBM crew", w.a.id, "open");
    w.crewId = Number(cr.lastInsertRowid);
    await db.prepare("INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,?)").run(w.crewId, w.a.id, "owner");
    await db.prepare("INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,?)").run(w.crewId, w.b.id, "member");
    for (const id of ["sbm-show-1", "sbm-show-2", "sbm-show-3"]) {
      await db.prepare("INSERT INTO events (id, name, city, date_label, venue) VALUES (?,?,?,?,?)").run(id, "SBM Show " + id, "Salt Lake City", "Sat, Jan 9", "The Great Saltair");
    }
    if (typeof db.close === "function") await db.close();
    // The four routes that send a message to another member.
    w.send = async (who, n) => [
      await who("POST", "/api/chats/" + w.b.id, { text: "hi there" }),
      await who("POST", "/api/stories/" + w.storyId + "/reply", { text: "love it" }),
      await who("POST", "/api/events/sbm-show-" + (n || 1) + "/invite", { userId: w.b.id }),
      await who("POST", "/api/groups/" + w.crewId + "/messages", { text: "crew hi" }),
    ];
    return w;
  }
  const ROUTES = ["DM", "story reply", "show invite", "crew chat"];
  const MSG_UNVERIFIED = "Verify with a quick selfie to send messages. You can still read messages, and you can reply once you're approved.";
  const MSG_PENDING = "Your selfie is in review. You can send messages as soon as it's approved.";
  const MSG_REJECTED = "Your last selfie didn't match your profile photos. Take a new one to send messages.";

  test("helpers: flag parsing and who is locked", () => {
    const v = require("../src/verification");
    assert.equal(v.messagingSelfieEnabled({}), false);
    for (const on of ["1", "true", "on", "yes", "ON"]) assert.equal(v.messagingSelfieEnabled({ SELFIE_BEFORE_MESSAGING: on }), true, on);
    for (const off of ["0", "off", "no", ""]) assert.equal(v.messagingSelfieEnabled({ SELFIE_BEFORE_MESSAGING: off }), false, off);
    const on = { SELFIE_BEFORE_MESSAGING: "1" };
    const base = { username: "x", verification_gate: 0 };
    assert.equal(v.messagingLocked(base, {}), false, "flag off: never locked");
    assert.equal(v.messagingLocked(base, on), true);
    assert.equal(v.messagingLocked(Object.assign({}, base, { verification_status: "pending" }), on), true);
    assert.equal(v.messagingLocked(Object.assign({}, base, { verification_status: "rejected" }), on), true);
    assert.equal(v.messagingLocked(Object.assign({}, base, { verification_status: "stale" }), on), true, "stale counts as not verified");
    assert.equal(v.messagingLocked(Object.assign({}, base, { verification_status: "approved", verified_at: "2026-11-01" }), on), false);
    // The 30-day selfie auto-delete removes the image only; status stays approved, so the member stays unlocked.
    assert.equal(v.messagingLocked(Object.assign({}, base, { verification_status: "approved", verified_at: "2026-11-01", verification_selfie_deleted_at: "2026-12-01" }), on), false);
    assert.equal(v.messagingLocked({ username: "demo", is_demo: 1 }, on), false, "demo exempt");
    assert.equal(v.messagingLocked({ username: "x", is_admin: 1 }, on), false, "admin exempt");
    assert.equal(v.selfieState(base).messagingLocked, false, "process env has the flag off");
  });

  test("flag off: a pre-gate member can DM, reply to a story, send a show invite and post in crew chat; Pending is newest first", async () => {
    const w = await world({});
    try {
      const me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.messagingLocked, false);
      assert.equal(me.selfie.mustVerify, false);
      const rs = await w.send(w.a);
      rs.forEach((r, i) => assert.equal(r.status, 200, ROUTES[i] + ": " + JSON.stringify(r.data)));
      assert.equal((await selfie(w.srv, w.a.sid)).status, 200);
      assert.equal((await selfie(w.srv, w.b.sid)).status, 200);
      const pend = (await w.admin("GET", "/api/admin/verifications?status=pending")).data.requests;
      assert.equal(pend.length, 2);
      assert.equal(pend[0].userId, w.b.id, "newest first");
    } finally { w.srv.stop(); }
  });

  test("flag on: unverified -> pending -> rejected -> approved on all four routes; reading, likes and invite answers still work", async () => {
    const w = await world({ SELFIE_BEFORE_MESSAGING: "1" });
    try {
      let me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.messagingLocked, true);
      assert.equal(me.selfie.mustVerify, false, "pre-gate member, not the new-account gate");
      assert.equal((await w.admin("GET", "/api/me")).data.user.selfie.messagingLocked, false, "admin never locked");

      let rs = await w.send(w.a);
      rs.forEach((r, i) => {
        assert.equal(r.status, 403, ROUTES[i]);
        assert.equal(r.data.code, "selfie_required", ROUTES[i]);
        assert.equal(r.data.reason, "messaging", ROUTES[i]);
        assert.equal(r.data.error, MSG_UNVERIFIED, ROUTES[i]);
        assert.equal(r.data.selfie.messagingLocked, true, ROUTES[i]);
      });

      // Still allowed: reading the chat, receiving (admin is exempt and can send), answering a show invite, liking.
      const inv = await w.admin("POST", "/api/events/sbm-show-2/invite", { userId: w.a.id });
      assert.equal(inv.status, 200, JSON.stringify(inv.data));
      const read = await w.a("GET", "/api/chats/" + w.admin.id);
      assert.equal(read.status, 200, JSON.stringify(read.data));
      assert.ok((read.data.messages || []).some((m) => Number(m.id) === Number(inv.data.message.id)), "received the admin's message");
      const ans = await w.a("POST", "/api/events/invites/" + inv.data.message.id + "/respond", { response: "out" });
      assert.equal(ans.status, 200, JSON.stringify(ans.data));
      const like = await w.a("POST", "/api/like", { userId: w.b.id, type: "photo", targetId: "0" });
      assert.notEqual(like.data.code, "selfie_required");

      // Upload: pending message.
      assert.equal((await selfie(w.srv, w.a.sid)).status, 200);
      assert.equal((await selfie(w.srv, w.b.sid)).status, 200);
      me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.messagingLocked, true);
      rs = await w.send(w.a);
      rs.forEach((r, i) => { assert.equal(r.status, 403, ROUTES[i]); assert.equal(r.data.error, MSG_PENDING, ROUTES[i]); });

      // Admin Pending tab is oldest first while the flag is on.
      const pend = (await w.admin("GET", "/api/admin/verifications?status=pending")).data.requests;
      assert.equal(pend[0].userId, w.a.id, "oldest first");
      const reqA = pend.find((x) => x.userId === w.a.id);

      // Reject: rejected message.
      assert.equal((await w.admin("POST", "/api/admin/verifications/" + reqA.id, { action: "reject", reason: "Face not visible" })).status, 200);
      me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.messagingLocked, true);
      assert.equal(me.selfie.blocked, false, "not the blocking screen");
      rs = await w.send(w.a);
      rs.forEach((r, i) => { assert.equal(r.status, 403, ROUTES[i]); assert.equal(r.data.error, MSG_REJECTED, ROUTES[i]); });

      // Approve: all four succeed.
      assert.equal((await selfie(w.srv, w.a.sid, "peace")).status, 200);
      const again = (await w.admin("GET", "/api/admin/verifications?status=pending")).data.requests.find((x) => x.userId === w.a.id);
      assert.equal((await w.admin("POST", "/api/admin/verifications/" + again.id, { action: "approve" })).status, 200);
      me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.messagingLocked, false);
      rs = await w.send(w.a, 3);
      rs.forEach((r, i) => assert.equal(r.status, 200, ROUTES[i] + ": " + JSON.stringify(r.data)));

      // The 30-day auto-delete removes the selfie image; the approved member stays unlocked.
      const retention = require("../src/selfie-retention");
      const db = await openDb(w.srv.dir + "/k.sqlite");
      await retention.runOnce({ db, now: Date.now() + 31 * 86400000, log: () => {} });
      if (typeof db.close === "function") await db.close();
      me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.state, "verified");
      assert.equal(me.selfie.messagingLocked, false);
      assert.equal((await w.a("POST", "/api/chats/" + w.b.id, { text: "still here" })).status, 200);

      // Main photo changed (stale): DMs stop until re-approved.
      const db2 = await openDb(w.srv.dir + "/k.sqlite");
      await db2.prepare("UPDATE users SET verification_status='stale', verified_at=NULL WHERE id=?").run(w.a.id);
      if (typeof db2.close === "function") await db2.close();
      me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.messagingLocked, true);
      const dm = await w.a("POST", "/api/chats/" + w.b.id, { text: "hello again" });
      assert.equal(dm.status, 403);
      assert.equal(dm.data.reason, "messaging");
    } finally { w.srv.stop(); }
  });

  test("flag on: accounts held by verification_required keep today's message and blocking screen", async () => {
    const w = await world({ SELFIE_BEFORE_MESSAGING: "1" });
    try {
      assert.equal((await w.admin("POST", "/api/admin/users/" + w.a.id + "/verification", { action: "require" })).status, 200);
      const me = (await w.a("GET", "/api/me")).data.user;
      assert.equal(me.selfie.blocked, true);
      const r = await w.a("POST", "/api/chats/" + w.b.id, { text: "hi" });
      assert.equal(r.status, 403);
      assert.equal(r.data.code, "selfie_required");
      assert.equal(r.data.error, "Verify you're real with a quick selfie to start liking and messaging.");
      assert.equal(r.data.reason, undefined);
    } finally { w.srv.stop(); }
  });

  test("flag on with TERMS_REACCEPT_GATE: Terms first, then the selfie", async () => {
    const w = await world({ SELFIE_BEFORE_MESSAGING: "1", TERMS_REACCEPT_GATE: "1" });
    try {
      const db = await openDb(w.srv.dir + "/k.sqlite");
      await db.prepare("UPDATE users SET terms_version=?, terms_accepted_at=? WHERE id=?").run("2026-12-03", "2026-12-03T00:00:00.000Z", w.a.id);
      if (typeof db.close === "function") await db.close();
      let r = await w.a("POST", "/api/chats/" + w.b.id, { text: "hi" });
      assert.equal(r.status, 403);
      assert.equal(r.data.code, "terms_required");
      assert.equal((await w.a("POST", "/api/terms/accept", {})).status, 200);
      r = await w.a("POST", "/api/chats/" + w.b.id, { text: "hi" });
      assert.equal(r.status, 403);
      assert.equal(r.data.code, "selfie_required");
      assert.equal(r.data.reason, "messaging");
    } finally { w.srv.stop(); }
  });

  test("client: composer hint and banner only show when messagingLocked (never while the flag is off)", () => {
    const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    const i = app.indexOf("function messagingSelfieHintHtml()");
    assert.ok(i > 0);
    const fn = app.slice(i, app.indexOf("function dobBannerHtml", i));
    assert.match(fn, /if \(!s \|\| !s\.messagingLocked\) return "";/);
    assert.match(fn, /Selfie in review\. You can send messages once it's approved\./);
    assert.match(fn, /Verify with a selfie to send messages\./);
    assert.match(fn, /data-act="open-get-verified">Verify</);
    assert.doesNotMatch(fn, /disabled/);
    const composer = app.indexOf('<div class="chat-composer-wrap">');
    assert.ok(app.slice(composer, composer + 120).includes("messagingSelfieHintHtml()"), "one-on-one composer");
    const crew = app.indexOf('<div class="crew-chat">');
    assert.ok(app.slice(crew, crew + 300).includes("messagingSelfieHintHtml()"), "crew composer");
    assert.match(app, /s\.messagingLocked \? "Take a quick selfie to send messages\."/);
  });
});

