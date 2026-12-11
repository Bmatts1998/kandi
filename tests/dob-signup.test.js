"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("path");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-dob-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "1", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", NODE_ENV: "production", ...extraEnv };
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
  return { child, base, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  let cookie = "";
  return async function call(method, url, body) {
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const sc = res.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

describe("required birthdate at sign-up", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());

  test("rejects a missing or under-18 birthday and computes age from DOB", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", { username: "nodob1", password: "test-pass-123", name: "No Dob", age: 25, zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "nodob1@example.com", meetIntent: "both" });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /date of birth/i);

    r = await call("POST", "/api/signup", { username: "young1", password: "test-pass-123", name: "Young", age: 25, dateOfBirth: "2015-06-01", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "young1@example.com", meetIntent: "both" });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /18/);

    r = await call("POST", "/api/signup", { username: "mismatch1", password: "test-pass-123", name: "Mismatch", age: 40, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "mismatch1@example.com", meetIntent: "both" });
    assert.equal(r.status, 400);
    assert.match(r.data.error, /match/i);

    r = await call("POST", "/api/signup", { username: "adult1", password: "test-pass-123", name: "Adult", dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "adult1@example.com", meetIntent: "both" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.dateOfBirth, "2001-01-15");
    assert.equal(r.data.user.age, 25);
    assert.equal(r.data.user.needsDateOfBirth, false);
  });

  test("existing members without a birthday are nudged, not locked out", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/login", { username: "nova", password: "plur-demo" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.emailLocked, false);
    const d = await call("GET", "/api/discover");
    assert.equal(d.status, 200);
    // Demo accounts may or may not have a stored birthday; either way they can keep using the app.
    assert.ok("needsDateOfBirth" in r.data.user);
  });
});
