"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ageCheck = require("../src/age-check");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-age-"));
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
  return { child, base, ready, sqlitePath: path.join(dir, "k.sqlite"), log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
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

describe("age-check helpers", () => {
  test("maps Apple sharing results from the lower bound", () => {
    assert.equal(ageCheck.resolveSubmission({ status: "sharing", lowerBound: 18 }).status, "over18");
    assert.equal(ageCheck.resolveSubmission({ status: "sharing", lowerBound: 18, upperBound: null }).lower, 18);
    assert.equal(ageCheck.resolveSubmission({ status: "sharing" }).status, "under18");
    assert.equal(ageCheck.resolveSubmission({ status: "sharing", upperBound: 17 }).status, "under18");
    // The app now sends the status it derived on the phone, with no bounds.
    assert.equal(ageCheck.resolveSubmission({ status: "over18" }).status, "over18");
  });

  test("a derived over18 (no bounds) is accepted from Apple and Google Play; a low bound still means under18", () => {
    for (const provider of ["apple", "google_play"]) {
      const r = ageCheck.resolveSubmission({ status: "over18", provider });
      assert.equal(r.status, "over18", provider);
      assert.equal(r.lower, null);
      assert.equal(r.upper, null);
      assert.equal(r.declaration, "");
      assert.equal(r.provider, provider);
    }
    assert.equal(ageCheck.resolveSubmission({ status: "over18", lowerBound: 15 }).status, "under18");
    assert.equal(ageCheck.resolveSubmission({ status: "over18", lowerBound: 15, provider: "google_play" }).status, "under18");
    // Older cached clients still send sharing plus bounds.
    assert.equal(ageCheck.resolveSubmission({ status: "sharing", lowerBound: 18 }).status, "over18");
  });

  test("a reason never keeps range bounds or digit runs; known reason codes are unchanged", () => {
    assert.equal(ageCheck.resolveSubmission({ status: "unavailable", reason: "plugin_error lower=17 upper=20" }).reason, "plugin_error");
    assert.equal(ageCheck.resolveSubmission({ status: "declined", reason: "lower=17 upper=20" }).reason, "");
    assert.equal(ageCheck.resolveSubmission({ status: "unavailable", reason: "age 17" }).reason, "age");
    for (const code of ["ios_version", "sdk", "plugin_missing", "web", "plugin_timeout", "plugin_error", "not_available", "network", "error", "unavailable", "review", "range_not_18_plus", "empty", "unknown_response"]) {
      assert.equal(ageCheck.cleanReason(code), code);
    }
  });

  test("publicAgeCheck has no declaration key", () => {
    assert.ok(!("declaration" in ageCheck.publicAgeCheck({ age_check_status: "over18", age_check_declaration: "selfDeclared" })));
    assert.ok(!("declaration" in ageCheck.publicAgeCheck({})));
  });

  test("accepts declined and unavailable without blocking", () => {
    assert.equal(ageCheck.resolveSubmission({ status: "declined" }).status, "declined");
    assert.equal(ageCheck.resolveSubmission({ status: "declinedSharing" }).status, "declined");
    assert.equal(ageCheck.resolveSubmission({ status: "unavailable", reason: "ios_version" }).status, "unavailable");
    assert.equal(ageCheck.resolveSubmission({ status: "not_available" }).status, "unavailable");
    assert.ok(ageCheck.resolveSubmission({ status: "nope" }).error);
  });

  test("needsCheck is true until a real 18+ share; a decline or unavailable result is asked again only after its limit", () => {
    assert.equal(ageCheck.publicAgeCheck({}).needsCheck, true);
    // A result with no time on file, or that is already past its limit, is asked again.
    assert.equal(ageCheck.publicAgeCheck({ age_check_status: "unavailable" }).needsCheck, true);
    assert.equal(ageCheck.publicAgeCheck({ age_check_status: "declined" }).needsCheck, true);
    assert.equal(ageCheck.publicAgeCheck({ age_check_status: "over18", age_check_minor_at: "2026-12-01" }).status, "under18");
    assert.equal(ageCheck.isUnder18({ age_check_status: "over18", age_check_minor_at: "2026-12-01" }), true);
    assert.equal(ageCheck.publicAgeCheck({ age_check_status: "over18" }).needsCheck, false);
    assert.equal(ageCheck.publicAgeCheck({ age_check_status: "under18" }).needsCheck, false);
  });
});

describe("re-ask cap", () => {
  const NOW = Date.parse("2026-12-10T12:00:00Z");
  const daysAgo = (n) => new Date(NOW - n * 86400000).toISOString();
  const needs = (u) => ageCheck.publicAgeCheck(u, NOW).needsCheck;

  test("declined: not asked again for 12 months, then asked", () => {
    assert.equal(needs({ age_check_status: "declined", age_check_at: daysAgo(1) }), false);
    assert.equal(needs({ age_check_status: "declined", age_check_at: daysAgo(200) }), false);
    assert.equal(needs({ age_check_status: "declined", age_check_at: daysAgo(364) }), false);
    assert.equal(needs({ age_check_status: "declined", age_check_at: daysAgo(366) }), true);
  });

  test("unavailable for a passing reason: asked again after 30 days", () => {
    for (const reason of ["plugin_timeout", "plugin_error", "not_available", "network", "error", "unavailable", ""]) {
      assert.equal(needs({ age_check_status: "unavailable", age_check_reason: reason, age_check_at: daysAgo(5) }), false, reason);
      assert.equal(needs({ age_check_status: "unavailable", age_check_reason: reason, age_check_at: daysAgo(29) }), false, reason);
      assert.equal(needs({ age_check_status: "unavailable", age_check_reason: reason, age_check_at: daysAgo(31) }), true, reason);
    }
  });

  test("unavailable for a device or build reason: the server leaves it to the app, which asks once per app version", () => {
    for (const reason of ["ios_version", "sdk", "plugin_missing", "web"]) {
      assert.ok(ageCheck.VERSION_REASONS.has(reason));
      assert.equal(needs({ age_check_status: "unavailable", age_check_reason: reason, age_check_at: daysAgo(1) }), true, reason);
    }
  });

  test("a new account (no result yet) is always asked; 18+, review and under-18 are never re-asked", () => {
    assert.equal(needs({}), true);
    assert.equal(needs({ age_check_status: null }), true);
    assert.equal(needs({ age_check_status: "over18", age_check_at: daysAgo(400) }), false);
    assert.equal(needs({ age_check_status: "review", age_check_at: daysAgo(400) }), false);
    assert.equal(needs({ age_check_status: "under18", age_check_minor_at: daysAgo(400) }), false);
  });
});

describe("age-check API", () => {
  let srv;
  before(async () => { srv = startServer({ NODE_ENV: "production" }); srv.dbFile = () => srv.sqlitePath; await srv.ready; });
  after(() => srv && srv.stop());

  test("new accounts start with no Apple age check, and the web client is unchanged", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("ageweb1"));
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.user.ageCheck.status, null);
    assert.equal(r.data.user.ageCheck.needsCheck, true);
  });

  test("requires sign-in", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/age-check", { status: "unavailable" });
    assert.equal(r.status, 401);
  });

  test("stores over18 from a shared 18+ range", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("ageover1"));
    assert.equal(r.status, 200, r.data.error);
    r = await call("POST", "/api/age-check", { status: "sharing", lowerBound: 18, declaration: "selfDeclared" });
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.ageCheck.status, "over18");
    assert.equal(r.data.blocked, false);
    const me = await call("GET", "/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user.ageCheck.status, "over18");
    // The declaration text is no longer kept, and there is no declaration field.
    assert.ok(!("declaration" in me.data.user.ageCheck));
    assert.equal(me.data.user.ageCheck.needsCheck, false);
  });

  test("the range bounds and declaration are never written to the database, and GET /api/me keeps the same shape", async () => {
    const { DatabaseSync } = require("node:sqlite");
    const call = client(srv.base);
    const before = await call("POST", "/api/signup", signupBody("agestore1"));
    assert.equal(before.status, 200, before.data.error);
    const meBefore = await call("GET", "/api/me");
    const shapeBefore = (o) => Object.keys(o).sort();
    const userKeysBefore = shapeBefore(meBefore.data.user);
    const ageKeysBefore = shapeBefore(meBefore.data.user.ageCheck);
    let r = await call("POST", "/api/age-check", { status: "sharing", lowerBound: 18, upperBound: null, declaration: "selfDeclared", provider: "apple" });
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.ageCheck.status, "over18");
    const meAfter = await call("GET", "/api/me");
    assert.equal(meAfter.status, 200);
    // Same keys at the top of the user object and inside ageCheck as before any age result existed.
    assert.deepEqual(shapeBefore(meAfter.data.user), userKeysBefore);
    assert.deepEqual(shapeBefore(meAfter.data.user.ageCheck), ageKeysBefore);
    assert.deepEqual(ageKeysBefore, ["at", "locked", "needsCheck", "provider", "status"]);
    assert.equal(meAfter.data.user.ageCheck.provider, "apple");
    assert.ok(meAfter.data.user.ageCheck.at);
    assert.equal(meAfter.data.user.ageCheck.locked, false);
    // Nothing else about the member changed shape: the raw columns are not exposed.
    for (const k of ["age_check_lower", "age_check_upper", "age_check_declaration", "lowerBound", "upperBound"]) {
      assert.ok(!(k in meAfter.data.user), k + " must not be on the user");
    }
    // And the stored row has status/time/provider only; bounds and declaration are NULL.
    const dbFile = srv.dbFile();
    const raw = new DatabaseSync(dbFile);
    const row = raw.prepare("SELECT age_check_status, age_check_at, age_check_provider, age_check_reason, age_check_lower, age_check_upper, age_check_declaration FROM users WHERE username=?").get("agestore1");
    raw.close();
    assert.equal(row.age_check_status, "over18");
    assert.ok(row.age_check_at);
    assert.equal(row.age_check_provider, "apple");
    assert.equal(row.age_check_lower, null);
    assert.equal(row.age_check_upper, null);
    assert.equal(row.age_check_declaration, null);
  });

  test("a derived over18 from the app (no bounds) is stored as over18 with NULL bounds and declaration", async () => {
    const { DatabaseSync } = require("node:sqlite");
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("agederived1"));
    assert.equal(r.status, 200, r.data.error);
    r = await call("POST", "/api/age-check", { status: "over18", provider: "apple" });
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.ageCheck.status, "over18");
    const raw = new DatabaseSync(srv.dbFile());
    const row = raw.prepare("SELECT age_check_status, age_check_lower, age_check_upper, age_check_declaration FROM users WHERE username=?").get("agederived1");
    raw.close();
    assert.equal(row.age_check_status, "over18");
    assert.equal(row.age_check_lower, null);
    assert.equal(row.age_check_upper, null);
    assert.equal(row.age_check_declaration, null);
  });

  test("a posted reason holding bounds is stored without them", async () => {
    const { DatabaseSync } = require("node:sqlite");
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("agereason1"));
    assert.equal(r.status, 200, r.data.error);
    r = await call("POST", "/api/age-check", { status: "unavailable", reason: "plugin_error lower=17 upper=20", provider: "apple" });
    assert.equal(r.status, 200, r.data.error);
    const raw = new DatabaseSync(srv.dbFile());
    const row = raw.prepare("SELECT age_check_reason FROM users WHERE username=?").get("agereason1");
    raw.close();
    assert.equal(row.age_check_reason, "plugin_error");
    assert.doesNotMatch(row.age_check_reason, /lower|upper|\d/);
  });

  test("an under-18 result is stored without its bounds, the sticky lock still works, and the admin clear is unchanged", async () => {
    const { DatabaseSync } = require("node:sqlite");
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("agestore2"));
    assert.equal(r.status, 200, r.data.error);
    r = await call("POST", "/api/age-check", { status: "sharing", lowerBound: 13, upperBound: 17, declaration: "guardianDeclared" });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "age_blocked");
    const raw = new DatabaseSync(srv.dbFile());
    const row = raw.prepare("SELECT age_check_status, age_check_minor_at, age_check_lower, age_check_upper, age_check_declaration FROM users WHERE username=?").get("agestore2");
    raw.close();
    assert.equal(row.age_check_status, "under18");
    assert.ok(row.age_check_minor_at, "sticky lock stamped");
    assert.equal(row.age_check_lower, null);
    assert.equal(row.age_check_upper, null);
    assert.equal(row.age_check_declaration, null);
    // A later 18+ answer is ignored, and the note it leaves holds no bounds.
    const lifted = await call("POST", "/api/age-check", { status: "sharing", lowerBound: 18 });
    assert.equal(lifted.status, 403);
    const raw2 = new DatabaseSync(srv.dbFile());
    const row2 = raw2.prepare("SELECT age_check_status, age_check_reason, age_check_lower FROM users WHERE username=?").get("agestore2");
    raw2.close();
    assert.equal(row2.age_check_status, "under18");
    assert.doesNotMatch(row2.age_check_reason, /lower=/);
    assert.equal(row2.age_check_lower, null);
  });

  test("a declined result is not asked for again for 12 months, but a brand-new account is", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("agecap1"));
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.user.ageCheck.needsCheck, true);
    r = await call("POST", "/api/age-check", { status: "declined" });
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.ageCheck.status, "declined");
    assert.equal(r.data.ageCheck.needsCheck, false);
    const me = await call("GET", "/api/me");
    assert.equal(me.data.user.ageCheck.needsCheck, false);
    const fresh = client(srv.base);
    const created = await fresh("POST", "/api/signup", signupBody("agecap2"));
    assert.equal(created.status, 200, created.data.error);
    assert.equal(created.data.user.ageCheck.needsCheck, true);
  });

  test("an unavailable result for a passing reason waits 30 days; a device/build reason is left to the app's per-version note", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("agecap3"));
    assert.equal(r.status, 200, r.data.error);
    r = await call("POST", "/api/age-check", { status: "unavailable", reason: "plugin_timeout" });
    assert.equal(r.data.ageCheck.needsCheck, false);
    r = await call("POST", "/api/age-check", { status: "unavailable", reason: "ios_version" });
    assert.equal(r.data.ageCheck.needsCheck, true);
  });

  test("declined and unavailable keep the account usable", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("agedecl1"));
    assert.equal(r.status, 200, r.data.error);
    r = await call("POST", "/api/age-check", { status: "declined" });
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.ageCheck.status, "declined");
    assert.equal((await call("GET", "/api/me")).status, 200);

    const call2 = client(srv.base);
    r = await call2("POST", "/api/signup", signupBody("ageunav1"));
    assert.equal(r.status, 200, r.data.error);
    r = await call2("POST", "/api/age-check", { status: "unavailable", reason: "ios_version" });
    assert.equal(r.status, 200, r.data.error);
    assert.equal(r.data.ageCheck.status, "unavailable");
    assert.equal(r.data.ageCheck.needsCheck, true);
    assert.equal((await call2("GET", "/api/me")).status, 200);
  });

  test("under18 blocks the account (sticky) but still allows me and logout; a later 18+ recheck does not lift it", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("ageunder1"));
    assert.equal(r.status, 200, r.data.error);
    r = await call("POST", "/api/age-check", { status: "sharing", upperBound: 17 });
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "age_blocked");
    assert.equal(r.data.ageCheck.status, "under18");
    assert.equal(r.data.blocked, true);

    const me = await call("GET", "/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user.ageCheck.status, "under18");

    const denied = await call("PUT", "/api/me", { bio: "should not save" });
    assert.equal(denied.status, 403);
    assert.equal(denied.data.code, "age_blocked");

    const login = client(srv.base);
    const loggedIn = await login("POST", "/api/login", { username: "ageunder1", password: "test-pass-123" });
    assert.equal(loggedIn.status, 200);
    assert.equal(loggedIn.data.user.ageCheck.status, "under18");
    const stillDenied = await login("PUT", "/api/me", { bio: "nope" });
    assert.equal(stillDenied.status, 403);

    const lifted = await login("POST", "/api/age-check", { status: "sharing", lowerBound: 18, declaration: "selfDeclared" });
    assert.equal(lifted.status, 403);
    assert.equal(lifted.data.ageCheck.status, "under18");
    assert.equal((await login("PUT", "/api/me", { bio: "still blocked" })).status, 403);
  });
});
