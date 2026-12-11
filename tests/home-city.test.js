"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const C = require("../public/city-picker.js");
const homeCity = require("../src/home-city");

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


describe("home city picker core", () => {
  const idx = C.makeIndex(require("../public/us-cities.json").cities);

  test("bundled list covers the Wasatch Front and big US cities", () => {
    for (const label of ["Salt Lake City, UT", "Sandy, UT", "Springville, UT", "Provo, UT", "Lehi, UT", "Kearns, UT", "Magna, UT",
      "New York, NY", "Los Angeles, CA", "Honolulu, HI", "Nashville, TN", "Louisville, KY", "Boise, ID", "Las Vegas, NV", "Paradise, NV"]) {
      const s = C.splitQuery(label);
      assert.ok(C.lookup(idx, s.city, s.st), label + " should be listed");
    }
  });

  test("empty query shows popular Utah cities; Utah ranks first on prefixes", () => {
    const popular = C.search(idx, "", 8).map(C.label);
    assert.strictEqual(popular[0], "Salt Lake City, UT");
    assert.ok(popular.every((l) => l.endsWith(", UT")));
    assert.strictEqual(C.label(C.search(idx, "sandy")[0]), "Sandy, UT");
    assert.ok(C.search(idx, "spr", 3).map(C.label).includes("Springville, UT"));
    assert.deepStrictEqual(C.search(idx, "portland, or").map(C.label), ["Portland, OR"]);
    assert.strictEqual(C.label(C.search(idx, "saint george")[0]), "St. George, UT");
  });

  test("normalize: canonical labels, unlisted towns, and rejections", () => {
    assert.strictEqual(C.normalize(idx, "  springville,   ut ").value, "Springville, UT");
    assert.strictEqual(C.normalize(idx, "sandy utah").value, "Sandy, UT");
    const custom = C.normalize(idx, "tiny town, utah");
    assert.strictEqual(custom.value, "Tiny Town, UT");
    assert.strictEqual(custom.known, false);
    assert.strictEqual(C.normalize(idx, "").code, "empty");
    assert.strictEqual(C.normalize(idx, "Sandy").code, "state");
    assert.strictEqual(C.normalize(idx, "Paris, FR").code, "state");
    assert.strictEqual(C.normalize(idx, "123, UT").code, "city");
    assert.strictEqual(C.normalize(idx, "x".repeat(90) + ", UT").code, "long");
  });

  test("nearest city to a GPS fix", () => {
    assert.strictEqual(C.nearest(idx, 40.165, -111.61).label, "Springville, UT");
    assert.strictEqual(C.nearest(idx, 40.57, -111.86).label, "Sandy, UT");
    assert.strictEqual(C.nearest(idx, 0, 0), null);
  });

  test("server lenient clean keeps legacy free text", () => {
    assert.strictEqual(homeCity.cleanHomeLocation("provo, ut"), "Provo, UT");
    assert.strictEqual(homeCity.cleanHomeLocation("Sandy"), "Sandy");
    assert.strictEqual(homeCity.cleanHomeLocation("   "), "");
  });
});

describe("home city API", () => {
  let srv;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" });
    await srv.ready;
  });
  after(() => { if (srv) srv.stop(); });

  test("sign-up step saves a validated city; Edit Profile keeps working", async () => {
    const call = client(srv.base);
    const su = await call("POST", "/api/signup", { username: "cityqa", password: "test-pass-123", name: "City QA", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "cityqa@example.com", meetIntent: "both" });
    assert.strictEqual(su.status, 200, JSON.stringify(su.data));
    assert.strictEqual(su.data.user.homeLocation, "Provo, UT");

    let r = await call("PUT", "/api/me", { homeLocation: "Sandy", homeCityStrict: true });
    assert.strictEqual(r.status, 400);
    assert.strictEqual(r.data.field, "homeLocation");
    r = await call("PUT", "/api/me", { homeLocation: "", homeCityStrict: true });
    assert.strictEqual(r.status, 400);

    r = await call("PUT", "/api/me", { homeLocation: "springville, ut", homeCityStrict: true });
    assert.strictEqual(r.status, 200, JSON.stringify(r.data));
    assert.strictEqual(r.data.user.homeLocation, "Springville, UT");

    const me = await call("GET", "/api/me");
    assert.strictEqual(me.data.user.homeLocation, "Springville, UT");

    // Edit Profile (lenient): picks are canonicalized, other fields untouched.
    r = await call("PUT", "/api/me", { homeLocation: "lehi, UT" });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.user.homeLocation, "Lehi, UT");
    assert.strictEqual(r.data.user.name, "City QA");
  });

  test("sign-up body city is canonicalized", async () => {
    const a = client(srv.base);
    const su = await a("POST", "/api/signup", { username: "cityqb", password: "test-pass-123", name: "City QB", age: 26, dateOfBirth: "2000-01-15", zip: "84601", acceptedTerms: true, email: "cityqb@example.com", meetIntent: "both", homeLocation: "provo, utah" });
    assert.strictEqual(su.status, 200, JSON.stringify(su.data));
    assert.strictEqual(su.data.user.homeLocation, "Provo, UT");
  });
});
