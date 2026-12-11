"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const sharp = require("sharp");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-playage-"));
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

function signupBody(username) {
  return { username, password: "test-pass-123", name: "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" };
}

async function openDb(file) {
  process.env.KANDI_SQLITE_PATH = file;
  delete process.env.DATABASE_URL;
  const resolved = require.resolve("../src/db");
  delete require.cache[resolved];
  const { open } = require("../src/db");
  return open();
}

const ageCheck = require("../src/age-check");
const ROOT = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("Google Play Age Signals: result mapping", () => {
  const g = (body) => ageCheck.resolveSubmission(Object.assign({ provider: "google_play" }, body));

  test("an 18+ range is an adult result and keeps the range and the Google Play provider", () => {
    const r = g({ status: "sharing", lowerBound: 18, declaration: "google_tier_a" });
    assert.equal(r.status, "over18");
    assert.equal(r.lower, 18);
    assert.equal(r.provider, "google_play");
    assert.equal(r.declaration, "google_tier_a");
  });

  test("a closed range under 18 (including supervised) is under18", () => {
    assert.equal(g({ status: "sharing", lowerBound: 16, upperBound: 17 }).status, "under18");
    assert.equal(g({ status: "sharing", lowerBound: 13, upperBound: 15, declaration: "google_tier_b" }).status, "under18");
    assert.equal(g({ status: "under18" }).status, "under18");
  });

  test("ambiguous shares are review, never adult and never a ban", () => {
    assert.equal(g({ status: "review", reason: "significant_change_pending" }).status, "review");
    assert.equal(g({ status: "review", reason: "significant_change_pending" }).reason, "significant_change_pending");
    assert.equal(g({ status: "sharing" }).status, "review", "shared but no range");
    assert.equal(g({ status: "sharing", lowerBound: 15 }).status, "review", "open band under 18 (custom ranges)");
    assert.equal(g({ status: "review" }).lower, null);
  });

  test("declined and unavailable fall back like iOS", () => {
    assert.equal(g({ status: "declined" }).status, "declined");
    const u = g({ status: "unavailable", reason: "verification_required" });
    assert.equal(u.status, "unavailable");
    assert.equal(u.reason, "verification_required");
    assert.equal(g({ status: "unavailable", reason: "network_error" }).provider, "google_play");
  });

  test("provider defaults to apple; review is Google Play only; unknown providers are refused", () => {
    assert.equal(ageCheck.resolveSubmission({ status: "sharing", lowerBound: 18 }).provider, "apple");
    assert.equal(ageCheck.resolveSubmission({ status: "review" }).error, "Send a valid age check status.");
    assert.ok(ageCheck.resolveSubmission({ status: "declined", provider: "huawei" }).error);
    assert.equal(ageCheck.normalizeProvider("Google Play"), "google_play");
    assert.equal(ageCheck.normalizeProvider(""), "apple");
    // Apple still reads any non-18+ share as under 18, exactly as before.
    assert.equal(ageCheck.resolveSubmission({ status: "sharing", lowerBound: 15 }).status, "under18");
  });

  test("review accounts are not asked again on every launch; the provider shows in the public state", () => {
    const pub = ageCheck.publicAgeCheck({ age_check_status: "review", age_check_provider: "google_play" });
    assert.equal(pub.status, "review");
    assert.equal(pub.provider, "google_play");
    assert.equal(pub.needsCheck, false);
    assert.equal(pub.locked, false);
    assert.equal(ageCheck.isUnder18({ age_check_status: "review" }), false);
    assert.equal(ageCheck.publicAgeCheck({ age_check_status: "over18" }).provider, "apple");
  });
});

describe("Google Play Age Signals: API and gating", () => {
  let srv, admin;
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
  const member = async (username) => {
    const r = await client(srv.base)("POST", "/api/signup", signupBody(username));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const call = as(await login(username));
    call.sid = await login(username);
    call.id = (await call("GET", "/api/me")).data.user.id;
    return call;
  };
  const sendSelfie = async (sid) => {
    const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: { r: 255, g: 92, b: 0 } } }).jpeg().toBuffer();
    const fd = new FormData();
    fd.append("selfie", new Blob([jpg], { type: "image/jpeg" }), "selfie.jpg");
    fd.append("pose", "thumbs_up");
    const res = await fetch(srv.base + "/api/verification", { method: "POST", headers: { Cookie: sid }, body: fd });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };

  before(async () => {
    // Selfie gate off so only the age-signal restriction (verification_required) gates people.
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_SELFIE_GATE: "off", KANDI_ADMINS: "boston" });
    await srv.ready;
    const r = await client(srv.base)("POST", "/api/signup", signupBody("boston"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    admin = as(await login("boston"));
  });
  after(() => srv && srv.stop());

  test("verified 18+ from Google Play: adult result, source recorded, no birthdate or exact age stored", async () => {
    const u = await member("gp_adult");
    const before = await openDb(srv.dir + "/k.sqlite").then((db) => db.prepare("SELECT date_of_birth, age FROM users WHERE id=?").get(u.id));
    const r = await u("POST", "/api/age-check", { status: "sharing", lowerBound: 18, declaration: "google_tier_a", provider: "google_play" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.blocked, false);
    assert.equal(r.data.ageCheck.status, "over18");
    assert.equal(r.data.ageCheck.provider, "google_play");
    assert.equal(r.data.ageCheck.needsCheck, false);
    const me = (await u("GET", "/api/me")).data.user;
    assert.equal(me.ageCheck.status, "over18");
    assert.equal(me.selfie.blocked, false);
    const db = await openDb(srv.dir + "/k.sqlite");
    const row = await db.prepare("SELECT * FROM users WHERE id=?").get(u.id);
    assert.equal(row.age_check_provider, "google_play");
    // The range bounds are used to decide 18+ and are not kept (Dec 10 2026).
    assert.equal(row.age_check_lower, null);
    assert.equal(row.age_check_upper, null);
    assert.equal(row.date_of_birth, before.date_of_birth, "the signal never touches the birthdate");
    assert.equal(row.age, before.age);
  });

  test("a minor / supervised under-18 signal blocks the account (kept, not banned), is sticky, and only an admin clears it", async () => {
    const u = await member("gp_minor");
    let r = await u("POST", "/api/age-check", { status: "sharing", lowerBound: 13, upperBound: 15, declaration: "google_tier_b", provider: "google_play" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "age_blocked");
    assert.equal(r.data.blocked, true);
    assert.equal(r.data.ageCheck.status, "under18");
    assert.equal(r.data.ageCheck.provider, "google_play");
    assert.match(r.data.error, /Google Play/);
    assert.doesNotMatch(r.data.error, /Apple/);
    const me = await u("GET", "/api/me");
    assert.equal(me.status, 200, "the account is kept and can still load /api/me");
    assert.equal(me.data.user.ageCheck.status, "under18");
    assert.equal((await u("PUT", "/api/me", { bio: "no" })).status, 403);
    // Sticky against later 18+, declined, unavailable and review results.
    for (const body of [
      { status: "sharing", lowerBound: 18, provider: "google_play" },
      { status: "declined", provider: "google_play" },
      { status: "unavailable", provider: "google_play" },
      { status: "review", provider: "google_play" },
    ]) {
      r = await u("POST", "/api/age-check", body);
      assert.equal(r.status, 403, JSON.stringify(body));
      assert.equal(r.data.ageCheck.status, "under18");
      assert.equal(r.data.ageCheck.locked, true);
    }
    assert.equal((await u("POST", "/api/admin/users/" + u.id + "/age-check", { action: "clear" })).status, 403);
    r = await admin("POST", "/api/admin/users/" + u.id + "/age-check", { action: "clear" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await u("PUT", "/api/me", { bio: "back" })).status, 200);
  });

  test("no signal, declined, verification still needed and API errors fall back to birthdate + selfie review (usable, unverified)", async () => {
    const cases = [
      // Re-ask cap (Dec 10 2026): declined waits 12 months; a passing reason waits 30 days; a device/build
      // reason (plugin_missing) is limited to once per app version by the app, so the server still says yes.
      ["gp_decl", { status: "declined" }, "declined", false],
      ["gp_verreq", { status: "unavailable", reason: "verification_required" }, "unavailable", false],
      ["gp_neterr", { status: "unavailable", reason: "network_error" }, "unavailable", false],
      ["gp_noplugin", { status: "unavailable", reason: "plugin_missing" }, "unavailable", true],
    ];
    for (const [name, body, status, again] of cases) {
      const u = await member(name);
      const r = await u("POST", "/api/age-check", Object.assign({ provider: "google_play" }, body));
      assert.equal(r.status, 200, name + " " + JSON.stringify(r.data));
      assert.equal(r.data.ageCheck.status, status);
      assert.equal(r.data.ageCheck.needsCheck, again, "re-ask cap");
      assert.equal(r.data.ageCheck.provider, "google_play");
      const me = (await u("GET", "/api/me")).data.user;
      assert.equal(me.selfie.blocked, false);
      assert.equal(me.selfie.required, false);
      assert.equal((await u("GET", "/api/discover")).status, 200);
    }
  });

  test("ambiguous result: restricted by the existing selfie gate (not banned) until an admin approves a selfie; badge pulled once; not re-applied each launch", async () => {
    const u = await member("gp_review");
    const other = await member("gp_review_other");
    let r = await u("POST", "/api/age-check", { status: "review", reason: "significant_change_pending", provider: "google_play" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.blocked, false);
    assert.equal(r.data.ageCheck.status, "review");
    assert.equal(r.data.ageCheck.provider, "google_play");
    assert.equal(r.data.ageCheck.needsCheck, false);
    assert.equal(r.data.user.selfie.required, true);
    assert.equal(r.data.user.selfie.blocked, true);
    let me = (await u("GET", "/api/me")).data.user;
    assert.equal(me.selfie.blocked, true, "blocking selfie screen");
    assert.equal(me.ageCheck.status, "review");
    // Not a ban: account loads, other routes aren't age_blocked/banned.
    r = await u("POST", "/api/like", { userId: other.id, type: "photo", targetId: "0" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "selfie_required");

    // Selfie in -> pending (not blocked, but still can't like), human approves -> normal.
    r = await sendSelfie(u.sid);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.selfie.state, "pending");
    const pending = (await admin("GET", "/api/admin/verifications?status=pending")).data.requests.find((x) => x.userId === u.id);
    assert.ok(pending, "shows up in the admin selfie queue");
    assert.equal(pending.required, true);
    r = await admin("POST", "/api/admin/verifications/" + pending.id, { action: "approve" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    me = (await u("GET", "/api/me")).data.user;
    assert.equal(me.selfie.state, "verified");
    assert.equal(me.selfie.blocked, false);

    // The same ambiguous result on the next launch doesn't undo the human's approval.
    r = await u("POST", "/api/age-check", { status: "review", reason: "significant_change_pending", provider: "google_play" });
    assert.equal(r.status, 200);
    me = (await u("GET", "/api/me")).data.user;
    assert.equal(me.selfie.state, "verified");
    assert.equal(me.selfie.required, false);
    assert.equal(me.ageCheck.status, "review");
  });

  test("an already-verified member with an ambiguous result loses the badge and is restricted until a person reviews again", async () => {
    const u = await member("gp_review2");
    let r = await admin("POST", "/api/admin/users/" + u.id + "/verification", { action: "require" });
    assert.equal(r.status, 200);
    r = await sendSelfie(u.sid);
    const item = (await admin("GET", "/api/admin/verifications?status=pending")).data.requests.find((x) => x.userId === u.id);
    await admin("POST", "/api/admin/verifications/" + item.id, { action: "approve" });
    assert.equal((await u("GET", "/api/me")).data.user.selfie.state, "verified");
    r = await u("POST", "/api/age-check", { status: "sharing", provider: "google_play" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.ageCheck.status, "review", "shared without a range is ambiguous");
    const me = (await u("GET", "/api/me")).data.user;
    assert.equal(me.selfie.state, "unverified");
    assert.equal(me.selfie.blocked, true);
  });

  test("admins and demo profiles are exempt from the selfie restriction", async () => {
    const r = await admin("POST", "/api/age-check", { status: "review", provider: "google_play" });
    assert.equal(r.status, 200);
    const me = (await admin("GET", "/api/me")).data.user;
    assert.equal(me.selfie.blocked, false);
    assert.equal(me.selfie.required, false);
  });

  test("Apple behavior is unchanged: no provider means apple, Apple wording, and 'review' is refused", async () => {
    const u = await member("gp_apple");
    let r = await u("POST", "/api/age-check", { status: "review" });
    assert.equal(r.status, 400);
    r = await u("POST", "/api/age-check", { status: "declined", provider: "huawei" });
    assert.equal(r.status, 400);
    r = await u("POST", "/api/age-check", { status: "sharing", lowerBound: 18, declaration: "selfDeclared" });
    assert.equal(r.status, 200);
    assert.equal(r.data.ageCheck.provider, "apple");
    const m = await member("gp_apple_minor");
    r = await m("POST", "/api/age-check", { status: "sharing", upperBound: 17 });
    assert.equal(r.status, 403);
    assert.match(r.data.error, /Apple/);
    assert.equal(r.data.ageCheck.provider, "apple");
  });
});

describe("Google Play Age Signals: Android wiring", () => {
  test("the Capacitor plugin and Gradle wiring exist and use the current Play library", () => {
    const pkg = JSON.parse(read("mobile/plugins/play-age-signals/package.json"));
    assert.equal(pkg.name, "@kandi/play-age-signals");
    assert.equal(pkg.capacitor.android.src, "android");
    const mobilePkg = JSON.parse(read("mobile/package.json"));
    assert.equal(mobilePkg.dependencies["@kandi/play-age-signals"], "file:plugins/play-age-signals");
    assert.match(read("mobile/android/capacitor.settings.gradle"), /include ':kandi-play-age-signals'/);
    assert.match(read("mobile/android/app/capacitor.build.gradle"), /implementation project\(':kandi-play-age-signals'\)/);
    assert.match(read("mobile/plugins/play-age-signals/android/build.gradle"), /com\.google\.android\.play:age-signals/);
    const plugin = read("mobile/plugins/play-age-signals/android/src/main/java/com/marshandbarb/kandi/agesignals/PlayAgeSignalsPlugin.java");
    assert.match(plugin, /@CapacitorPlugin\(name = "PlayAgeSignals"\)/);
    assert.match(plugin, /requestAgeSignalsAccess/);
    assert.match(plugin, /checkAgeSignals/);
    const mapper = read("mobile/plugins/play-age-signals/android/src/main/java/com/marshandbarb/kandi/agesignals/AgeSignalsMapper.java");
    assert.doesNotMatch(plugin + mapper, /installId\(\)|significantChangeApprovalDate\(\)|put\("(birth|age"|dob)/i, "no install id, approval date or birthdate is read or sent");
  });

  test("the web client calls the Android plugin and posts provider google_play to the same endpoint", () => {
    const app = read("public/app.js");
    assert.match(app, /Capacitor\.Plugins\.PlayAgeSignals|cap\.Plugins\.PlayAgeSignals/);
    assert.match(app, /function ageProvider\(\)/);
    assert.match(app, /provider: ageProvider\(\)/);
    assert.match(app, /isNativeAgeApp\(\)/);
    assert.match(app, /Google Play's age check shows this Google account is under 18/);
    // iOS-only Significant Change API still goes through the Apple plugin.
    assert.match(app, /const plugin = appleAgePlugin\(\);\s*\n\s*if \(!plugin \|\| typeof plugin\.requestSignificantChange/);
  });
});
