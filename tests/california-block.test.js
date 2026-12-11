"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const ca = require("../src/california-block");

const CA_IP = "1.178.100.5"; // DB-IP Lite: San Jose, California
const CA_IP6 = "2001:0:1::5"; // DB-IP Lite: Los Angeles, California
const UT_IP = "2.26.33.1"; // DB-IP Lite: Orem, Utah
const MSG = "Raveheart isn't available in California yet.";
// Utah-only rule (Dec 7 2026): a California location typed or picked at signup now gets the Utah message.
const UTAH_MSG = "Raveheart is only open in Utah right now. We'll let you know when we expand.";

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ca-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", ...extraEnv };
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
  return { child, base, ready, dir, dbFile: path.join(dir, "k.sqlite"), stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  let cookie = "";
  return async function call(method, url, body, headers) {
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}), ...(headers || {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

function signupBody(username, extra) {
  return { username, password: "test-pass-123", name: "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", ...(extra || {}) };
}

describe("California location detection (unit)", () => {
  test("entered location: California forms are detected", () => {
    for (const s of ["California", "CA", "California", "CA", "california", "Los Angeles, CA", "Los Angeles, California", "los angeles ca", "Los Angeles, CA, USA", "Beaumont, CA", "Los Angeles", "Sacramento"]) {
      assert.equal(ca.isCaliforniaLocation(s), true, s);
    }
  });
  test("entered location: non-California and ambiguous names pass", () => {
    for (const s of ["", null, "Provo, UT", "Salt Lake City, UT", "California, PA", "Glendale", "San Diego", "Oakland", "Austin, TX"]) {
      assert.equal(ca.isCaliforniaLocation(s), false, String(s));
    }
  });
  test("IP lookup: California, non-California, unknown", () => {
    assert.equal(ca.ipRegionIsCalifornia(CA_IP), true);
    assert.equal(ca.ipRegionIsCalifornia(CA_IP6), true);
    assert.equal(ca.ipRegionIsCalifornia("::ffff:" + CA_IP), true);
    assert.equal(ca.ipRegionIsCalifornia(UT_IP), false);
    assert.equal(ca.ipRegionIsCalifornia("127.0.0.1"), null);
    assert.equal(ca.ipRegionIsCalifornia("garbage"), null);
    assert.equal(ca.ipRegionIsCalifornia(""), null);
  });
});

describe("California signup block (server)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());

  test("California entered location is blocked (Utah-only message) and no account is created", async () => {
    const call = client(srv.base);
    for (const loc of ["Los Angeles, CA", "California", "San Diego, California"]) {
      const u = "ca_entered_" + Math.random().toString(36).slice(2, 8);
      const r = await call("POST", "/api/signup", signupBody(u, { homeLocation: loc }));
      assert.equal(r.status, 403, loc + " " + JSON.stringify(r.data));
      assert.equal(r.data.error, UTAH_MSG);
      assert.equal(r.data.code, "utah_only");
      const login = await call("POST", "/api/login", { username: u, password: "test-pass-123" });
      assert.equal(login.status, 401, "account must not exist");
    }
  });

  test("California IP is blocked (CF-Connecting-IP)", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("ca_ip_v4"), { "CF-Connecting-IP": CA_IP });
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.equal(r.data.error, MSG);
    r = await call("POST", "/api/signup", signupBody("ca_ip_v6", { homeLocation: "Provo, UT" }), { "CF-Connecting-IP": CA_IP6 });
    assert.equal(r.status, 403, JSON.stringify(r.data));
  });

  test("non-California entered location and IP pass", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("ut_ok_1", { homeLocation: "Provo, UT" }), { "CF-Connecting-IP": UT_IP });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(r.data.user && r.data.user.id);
  });

  test("existing California member can still log in", async () => {
    // Create an account, then give it a California home location the way an existing member has one.
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("existing_ca", { homeLocation: "Provo, UT" }), { "CF-Connecting-IP": UT_IP });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    // (Moving a profile to a non-Utah place is refused now; the existing member's location is set in the database.)
    const { DatabaseSync } = require("node:sqlite");
    const sdb = new DatabaseSync(srv.dbFile);
    sdb.prepare("UPDATE users SET home_location=? WHERE lower(username)=?").run("Beaumont, CA", "existing_ca");
    sdb.close();
    await call("POST", "/api/logout");
    // Log in from a California IP: login is unchanged.
    r = await call("POST", "/api/login", { username: "existing_ca", password: "test-pass-123" }, { "CF-Connecting-IP": CA_IP });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.homeLocation, "Beaumont, CA");
  });
});

describe("California signup block: IP lookup failure falls back to entered location", () => {
  let srv;
  before(async () => {
    srv = startServer({ CA_IP_RANGES_PATH: path.join(os.tmpdir(), "does-not-exist-ca-ranges.bin") });
    await srv.ready;
  });
  after(() => srv && srv.stop());

  test("California IP is not blocked when the IP database is missing", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("fallback_ip", { homeLocation: "Provo, UT" }), { "CF-Connecting-IP": CA_IP });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  });

  test("California entered location is still blocked when the IP database is missing", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("fallback_entered", { homeLocation: "Los Angeles, CA" }), { "CF-Connecting-IP": UT_IP });
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.equal(r.data.error, UTAH_MSG);
  });
});

describe("Home city required on the Create account form (server)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());

  test("sign-up without a home city is refused and no account is created", async () => {
    const call = client(srv.base);
    const body = signupBody("nocity_1");
    delete body.homeLocation;
    const r = await call("POST", "/api/signup", body);
    assert.equal(r.status, 400, JSON.stringify(r.data));
    assert.equal(r.data.field, "homeLocation");
    assert.match(r.data.error, /city/i);
    const login = await call("POST", "/api/login", { username: "nocity_1", password: "test-pass-123" });
    assert.equal(login.status, 401);
  });

  test("sign-up with a city missing its state is refused", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("nostate_1", { homeLocation: "Sandy" }));
    assert.equal(r.status, 400, JSON.stringify(r.data));
    assert.equal(r.data.field, "homeLocation");
  });

  test("sign-up saves the chosen city in canonical form", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("citysave_1", { homeLocation: "springville, ut" }));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.homeLocation, "Springville, UT");
  });

  test("California city is refused with the Utah-only message, before the format check", async () => {
    const call = client(srv.base);
    for (const loc of ["Los Angeles, CA", "California"]) {
      const r = await call("POST", "/api/signup", signupBody("careq_" + Math.random().toString(36).slice(2, 7), { homeLocation: loc }));
      assert.equal(r.status, 403, loc);
      assert.equal(r.data.error, UTAH_MSG);
    }
  });
});
