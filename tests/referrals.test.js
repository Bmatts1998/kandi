"use strict";

// Referral reward: the inviter and the invited friend each get 1 free month of Plus once the
// friend passes the 18+ check and finishes their profile. Inviters earn at most 6 months.

process.env.DATABASE_URL = "";
process.env.SEED_ON_BOOT = "0";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { test, describe, before, after } = require("node:test");

const DAY = 86400000;

describe("referral rewards (database level)", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ref-"));
  process.env.KANDI_SQLITE_PATH = path.join(tmpDir, "kandi.sqlite");
  const { open } = require("../src/db");
  const referrals = require("../src/referrals");
  const ageCheck = require("../src/age-check");
  const founding = require("../src/founding");
  let db;
  let n = 0;

  before(async () => { db = await open(); await referrals.ensureTables(db); });
  after(async () => {
    try { if (db && db.close) await db.close(); } catch (_) {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
  });

  async function addUser(fields = {}) {
    n += 1;
    const complete = fields.complete !== false;
    const info = await db.prepare(
      `INSERT INTO users (username,password_hash,name,age,date_of_birth,photos,vibes,looking,needs_profile,is_demo,plus_until,subscription,subscription_status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(
      "ref_u" + n + "_" + Math.random().toString(36).slice(2, 6),
      "x",
      "Tester " + n,
      25,
      "2001-01-15",
      complete ? JSON.stringify([{ type: "file", url: "/uploads/p" + n }]) : "[]",
      complete ? JSON.stringify(["house"]) : "[]",
      complete ? JSON.stringify(["friends"]) : "[]",
      0,
      fields.is_demo || 0,
      fields.plus_until || null,
      fields.subscription || null,
      fields.subscription_status || null,
      new Date().toISOString()
    );
    return db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(info.lastInsertRowid));
  }
  async function refer(inviter, invitee, status = "pending") {
    await db.prepare(`INSERT INTO referrals (inviter_id, invitee_id, code, status, created_at) VALUES (?,?,?,?,?)`)
      .run(inviter.id, invitee.id, "TESTCODE", status, new Date().toISOString());
  }
  const get = (id) => db.prepare(`SELECT * FROM users WHERE id=?`).get(id);
  const row = (inviteeId) => db.prepare(`SELECT * FROM referrals WHERE invitee_id=?`).get(inviteeId);
  const monthsBetween = (fromMs, toIso) => (Date.parse(toIso) - fromMs) / DAY;

  test("both sides get one month once the friend is eligible, and a second call changes nothing", async () => {
    const inviter = await addUser();
    const friend = await addUser();
    await refer(inviter, friend);
    const t0 = Date.now();
    await referrals.maybeQualifyReferral(db, friend);
    const f1 = await get(friend.id);
    const i1 = await get(inviter.id);
    assert.ok(monthsBetween(t0, f1.plus_until) > 27 && monthsBetween(t0, f1.plus_until) < 32);
    assert.ok(monthsBetween(t0, i1.plus_until) > 27 && monthsBetween(t0, i1.plus_until) < 32);
    assert.equal(f1.subscription, null, "subscription field is not touched");
    assert.equal((await row(friend.id)).status, "qualified");
    // Idempotent: repeat saves/age checks never add more time.
    await referrals.maybeQualifyReferral(db, f1);
    await referrals.maybeQualifyReferral(db, f1);
    assert.equal((await get(friend.id)).plus_until, f1.plus_until);
    assert.equal((await get(inviter.id)).plus_until, i1.plus_until);
    assert.equal(await referrals.earnedMonths(db, inviter.id), 1);
  });

  test("nothing is granted while the profile is unfinished, then it lands when the last piece arrives", async () => {
    const inviter = await addUser();
    const friend = await addUser({ complete: false });
    await refer(inviter, friend);
    await referrals.maybeQualifyReferral(db, friend);
    assert.equal((await get(friend.id)).plus_until, null);
    assert.equal((await get(inviter.id)).plus_until, null);
    assert.equal((await row(friend.id)).status, "pending");
    await db.prepare(`UPDATE users SET photos=?, vibes=?, looking=? WHERE id=?`)
      .run(JSON.stringify([{ type: "file", url: "/uploads/late" }]), '["techno"]', '["dates"]', friend.id);
    await referrals.maybeQualifyReferral(db, await get(friend.id));
    assert.ok((await get(friend.id)).plus_until);
    assert.ok((await get(inviter.id)).plus_until);
  });

  test("a failed 18+ check blocks the reward; a passed or unavailable one does not", async () => {
    const inviter = await addUser();
    const minor = await addUser();
    await refer(inviter, minor);
    await ageCheck.saveAgeCheck(db, minor.id, { status: "under18", lower: 13, upper: 17, declaration: "", reason: "" });
    await referrals.maybeQualifyReferral(db, await get(minor.id));
    assert.equal((await get(minor.id)).plus_until, null);
    assert.equal((await get(inviter.id)).plus_until, null);
    assert.equal((await row(minor.id)).status, "pending");

    const ok = await addUser();
    await refer(inviter, ok);
    await ageCheck.saveAgeCheck(db, ok.id, { status: "over18", lower: 18, upper: null, declaration: "selfDeclared", reason: "" });
    await referrals.maybeQualifyReferral(db, await get(ok.id));
    assert.ok((await get(ok.id)).plus_until);
    assert.ok((await get(inviter.id)).plus_until);
  });

  test("stacks on existing comp time and on a paid subscription without touching billing fields", async () => {
    const future = new Date(Date.now() + 100 * DAY).toISOString();
    const inviter = await addUser({ plus_until: future, subscription: "plus", subscription_status: "active" });
    const friend = await addUser();
    await refer(inviter, friend);
    await referrals.maybeQualifyReferral(db, friend);
    const i = await get(inviter.id);
    const gained = monthsBetween(Date.parse(future), i.plus_until);
    assert.ok(gained > 27 && gained < 32, "added on top of the existing 100 days: " + gained);
    assert.equal(i.subscription, "plus");
    assert.equal(i.subscription_status, "active");
    assert.equal(i.stripe_subscription_id || null, null);
  });

  test("inviter earns at most 6 months, later friends still get their own month", async () => {
    const inviter = await addUser();
    const friends = [];
    for (let k = 0; k < 8; k++) {
      const f = await addUser();
      await refer(inviter, f);
      friends.push(f);
    }
    const t0 = Date.now();
    for (const f of friends) await referrals.maybeQualifyReferral(db, f);
    assert.equal(await referrals.earnedMonths(db, inviter.id), 6);
    const i = await get(inviter.id);
    const months = monthsBetween(t0, i.plus_until) / 30.4;
    assert.ok(months > 5.7 && months < 6.3, "about 6 months total: " + months);
    for (const f of friends) {
      const u = await get(f.id);
      assert.ok(u.plus_until, "every friend gets their month");
      assert.equal((await row(f.id)).status, "qualified");
    }
    assert.equal((await row(friends[7].id)).reward_note, "inviter_cap");
    // Re-running never lifts the cap.
    for (const f of friends) await referrals.maybeQualifyReferral(db, f);
    assert.equal(await referrals.earnedMonths(db, inviter.id), 6);
    assert.equal((await get(inviter.id)).plus_until, i.plus_until);
  });

  test("two racing calls grant once", async () => {
    const inviter = await addUser();
    const friend = await addUser();
    await refer(inviter, friend);
    await Promise.all([referrals.maybeQualifyReferral(db, friend), referrals.maybeQualifyReferral(db, friend), referrals.maybeQualifyReferral(db, friend)]);
    assert.equal(await referrals.earnedMonths(db, inviter.id), 1);
    const t0 = Date.now();
    const f = await get(friend.id);
    assert.ok(monthsBetween(t0, f.plus_until) < 32, "friend got one month, not several");
  });

  test("a friend who shares a device with the inviter, or with an earlier rewarded friend, is rejected", async () => {
    const now = new Date().toISOString();
    const inviter = await addUser();
    const same = await addUser();
    await refer(inviter, same);
    await db.prepare(`INSERT INTO user_devices (user_id, device_id, ip, last_seen) VALUES (?,?,?,?)`).run(inviter.id, "dev-shared-1", "1.1.1.1", now);
    await db.prepare(`INSERT INTO user_devices (user_id, device_id, ip, last_seen) VALUES (?,?,?,?)`).run(same.id, "dev-shared-1", "1.1.1.1", now);
    await referrals.maybeQualifyReferral(db, same);
    assert.equal((await row(same.id)).status, "rejected");
    assert.equal((await row(same.id)).reason, "same_device");
    assert.equal((await get(same.id)).plus_until, null);
    assert.equal((await get(inviter.id)).plus_until, null);

    const other = await addUser();
    const first = await addUser();
    const dupe = await addUser();
    await refer(other, first);
    await refer(other, dupe);
    await db.prepare(`INSERT INTO user_devices (user_id, device_id, ip, last_seen) VALUES (?,?,?,?)`).run(first.id, "dev-twin-1", "2.2.2.2", now);
    await referrals.maybeQualifyReferral(db, first);
    assert.ok((await get(first.id)).plus_until);
    await db.prepare(`INSERT INTO user_devices (user_id, device_id, ip, last_seen) VALUES (?,?,?,?)`).run(dupe.id, "dev-twin-1", "2.2.2.3", now);
    await referrals.maybeQualifyReferral(db, dupe);
    assert.equal((await row(dupe.id)).reason, "duplicate_device");
    assert.equal((await get(dupe.id)).plus_until, null);
    assert.equal(await referrals.earnedMonths(db, other.id), 1);
  });

  test("demo and banned accounts never receive time", async () => {
    const inviter = await addUser({ is_demo: 1 });
    const friend = await addUser();
    await refer(inviter, friend);
    await referrals.maybeQualifyReferral(db, friend);
    assert.ok((await get(friend.id)).plus_until, "the real friend still gets theirs");
    assert.equal((await get(inviter.id)).plus_until, null);
    const banned = await addUser();
    await db.prepare(`UPDATE users SET banned_at=? WHERE id=?`).run(new Date().toISOString(), banned.id);
    const i2 = await addUser();
    await refer(i2, banned);
    await referrals.maybeQualifyReferral(db, await get(banned.id));
    assert.equal((await get(banned.id)).plus_until, null);
    assert.equal((await row(banned.id)).status, "pending");
  });

  test("a founding claim after a referral month keeps the referral month on top", async () => {
    const inviter = await addUser();
    const friend = await addUser();
    await refer(inviter, friend);
    await referrals.maybeQualifyReferral(db, friend);
    const before = (await get(friend.id)).plus_until;
    const res = await founding.claimFounding(db, await get(friend.id), { requireVerified: false });
    assert.ok(res.ok && res.granted, JSON.stringify(res));
    const after = (await get(friend.id)).plus_until;
    assert.ok(Date.parse(after) > Date.parse(before), "founding time is not swallowed by the referral month");
    const monthsFromNow = (Date.parse(after) - Date.now()) / DAY / 30.4;
    assert.ok(monthsFromNow > 3.8, "founding months plus the referral month: " + monthsFromNow);
  });

  test("the old 10-invite Ambassador grant no longer happens", async () => {
    const inviter = await addUser();
    for (let k = 0; k < 11; k++) {
      const f = await addUser();
      await refer(inviter, f);
      await referrals.maybeQualifyReferral(db, f);
    }
    assert.equal((await get(inviter.id)).ambassador_at, null);
    assert.equal(await referrals.earnedMonths(db, inviter.id), 6);
  });
});

describe("referral reward over HTTP", () => {
  let child, base, dir, jpgPath, out = "";

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ref-http-"));
    const sharp = require("sharp");
    jpgPath = path.join(dir, "p.jpg");
    await sharp({ create: { width: 400, height: 500, channels: 3, background: { r: 200, g: 60, b: 160 } } }).jpeg().toFile(jpgPath);
    const port = 20000 + Math.floor(Math.random() * 20000);
    const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "1", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", NODE_ENV: "production" };
    delete env.DATABASE_URL;
    child = spawn(process.execPath, [path.join(__dirname, "..", "src/server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    base = "http://127.0.0.1:" + port;
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
      const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    });
  });
  after(() => {
    if (child) child.kill();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  // One browser: its own cookie jar and its own apparent IP.
  function browser(ip) {
    const jar = new Map();
    const header = () => Array.from(jar, ([k, v]) => k + "=" + v).join("; ");
    const keep = (r) => {
      for (const sc of (r.headers.getSetCookie ? r.headers.getSetCookie() : [])) {
        const pair = sc.split(";")[0];
        const i = pair.indexOf("=");
        if (i > 0) jar.set(pair.slice(0, i), pair.slice(i + 1));
      }
    };
    const call = async (method, url, body) => {
      const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", "X-Forwarded-For": ip, ...(jar.size ? { Cookie: header() } : {}) }, body: body ? JSON.stringify(body) : undefined });
      keep(r);
      return { status: r.status, data: await r.json().catch(() => ({})) };
    };
    const photo = async () => {
      const fd = new FormData();
      fd.append("photo", new Blob([fs.readFileSync(jpgPath)], { type: "image/jpeg" }), "p.jpg");
      const r = await fetch(base + "/api/me/photo", { method: "POST", headers: { "X-Forwarded-For": ip, ...(jar.size ? { Cookie: header() } : {}) }, body: fd });
      keep(r);
      return { status: r.status, data: await r.json().catch(() => ({})) };
    };
    return { call, photo, visit: async (p) => { const r = await fetch(base + p, { headers: { "X-Forwarded-For": ip } }); keep(r); return r.status; } };
  }

  async function signup(b, username, extra = {}) {
    const r = await b.call("POST", "/api/signup", { username, password: "test-pass-123", name: username, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both", ...extra });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.user;
  }
  const finish = async (b) => {
    let r = await b.photo();
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await b.call("PUT", "/api/me", { vibes: ["house"], looking: ["friends"], homeLocation: "Provo, UT" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.user;
  };

  test("invite link, signup attribution, progress, reward on completion, self-referral blocked", async () => {
    const amy = browser("10.1.0.1");
    await signup(amy, "amy_inviter");
    let r = await amy.call("GET", "/api/referral");
    assert.equal(r.status, 200);
    assert.match(r.data.code, /^[A-Z0-9]{7,10}$/);
    assert.equal(r.data.path, "/join/" + r.data.code);
    assert.equal(r.data.earnedMonths, 0);
    assert.equal(r.data.maxMonths, 6);
    const code = r.data.code;
    const preview = await browser("10.1.0.9").call("GET", "/api/referral/preview/" + code);
    assert.equal(preview.status, 200);
    await finish(amy);
    const amyBefore = (await amy.call("GET", "/api/me")).data.user.plusUntil;

    // Friend arrives through the link: the /join cookie carries the code into signup.
    const bo = browser("10.1.0.2");
    assert.equal(await bo.visit("/join/" + code), 200);
    const boUser = await signup(bo, "bo_friend");
    r = await amy.call("GET", "/api/referral");
    assert.equal(r.data.pending, 1);
    assert.equal(r.data.earnedMonths, 0, "no reward before the profile is finished");
    const boBefore = boUser.plusUntil ? Date.parse(boUser.plusUntil) : Date.now();

    const boDone = await finish(bo);
    assert.ok(Date.parse(boDone.plusUntil) - boBefore > 27 * DAY, "friend gets a month");
    r = await amy.call("GET", "/api/referral");
    assert.equal(r.data.earnedMonths, 1);
    assert.equal(r.data.qualified, 1);
    const amyAfter = (await amy.call("GET", "/api/me")).data.user.plusUntil;
    const amyBeforeMs = amyBefore ? Date.parse(amyBefore) : Date.now();
    assert.ok(Date.parse(amyAfter) - amyBeforeMs > 27 * DAY && Date.parse(amyAfter) - amyBeforeMs < 32 * DAY, "inviter gets a month on top");

    // Saving again changes nothing.
    await bo.call("PUT", "/api/me", { vibes: ["house"], looking: ["friends"] });
    await bo.call("POST", "/api/age-check", { status: "unavailable" });
    assert.equal((await bo.call("GET", "/api/me")).data.user.plusUntil, boDone.plusUntil);
    assert.equal((await amy.call("GET", "/api/me")).data.user.plusUntil, amyAfter);

    // Self-referral: a new account from the inviter's own network/device is rejected.
    const sneaky = browser("10.1.0.1");
    await signup(sneaky, "amy_alt", { referralCode: code });
    await finish(sneaky);
    r = await amy.call("GET", "/api/referral");
    assert.equal(r.data.earnedMonths, 1, "self-referral earns nothing");
    assert.equal(r.data.pending, 0);
  });
});
