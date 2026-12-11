"use strict";
// Utah-only rule (Boston, Dec 7 2026): signup and home-location changes must be in Utah.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const utah = require("../src/utah-only");
const C = require("../public/city-picker.js");

const MSG = "Raveheart is only open in Utah right now. We'll let you know when we expand.";

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-utah-"));
  const dbFile = path.join(dir, "k.sqlite");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbFile, SEED_ON_BOOT: "0", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", ...extraEnv };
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
  return { child, base, ready, dbFile, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    for (const line of res.headers.getSetCookie()) {
      const pair = String(line).split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

function signupBody(username, extra) {
  return { username, password: "test-pass-123", name: "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", ...(extra || {}) };
}

describe("Utah location recognition (unit)", () => {
  const kind = (s) => utah.checkLocation(s).status;

  test("Utah forms are recognized and canonicalized", () => {
    for (const [s, v] of [["Provo, UT", "Provo, UT"], ["provo, utah", "Provo, UT"], ["Provo Utah", "Provo, UT"], ["Provo UT", "Provo, UT"], ["  salt   lake city , ut ", "Salt Lake City, UT"],
      ["St George, UT", "St. George, UT"], ["Saint George, Utah", "St. George, UT"], ["Provo, UT, USA", "Provo, UT"], ["Provo, Utah, United States", "Provo, UT"], ["Provo, UT 84601", "Provo, UT"],
      ["Washington, UT", "Washington, UT"], ["Kamas, UT", "Kamas, UT"], ["Tiny Town, Utah", "Tiny Town, UT"],
      ["Provo", "Provo, UT"], ["Salt Lake City", "Salt Lake City, UT"]]) {
      const r = utah.checkLocation(s);
      assert.equal(r.status, "utah", s + " " + JSON.stringify(r));
      assert.equal(r.value, v, s);
    }
  });

  test("every Utah city in the bundled list passes in every spelling (no false blocks)", () => {
    const rows = require("../public/us-cities.json").cities.filter((r) => r[1] === "UT");
    assert.ok(rows.length > 300);
    for (const [name] of rows) {
      for (const f of [name + ", UT", name + ", Utah", name + " UT", name + " Utah", name.toUpperCase() + ", ut"]) assert.equal(kind(f), "utah", f);
      assert.notEqual(kind(name), "not_utah", name); // bare name is never blocked as non-Utah
    }
  });

  test("places outside Utah are recognized", () => {
    for (const s of ["Los Angeles, CA", "Los Angeles", "Beaumont, CA", "California", "CA", "Cali", "San Diego, California", "Sandy, OR", "Las Vegas, NV", "Las Vegas", "Boise, ID", "Washington, DC", "Austin TX", "New York", "Chicago", "Portland"]) {
      assert.equal(kind(s), "not_utah", s);
    }
  });

  test("ambiguous or unclear input is not treated as outside Utah (asks to pick from the list)", () => {
    for (const s of ["", "Sandy", "Murray", "Salem", "Washington", "Utah", "UT", "Provo, Utha", "Toronto, Canada", "Zxcv"]) {
      assert.equal(kind(s), "unclear", s);
    }
  });

  test("client and server share the same check", () => {
    assert.equal(C.UTAH_ONLY_MESSAGE, MSG);
    assert.equal(utah.UTAH_ONLY_MESSAGE, MSG);
  });

  test("checkChange: unchanged, cleared, Utah, non-Utah, unclear", () => {
    assert.deepEqual(utah.checkChange("Beaumont, CA", "Beaumont, CA"), { ok: true, value: null });
    assert.deepEqual(utah.checkChange("beaumont, ca", "Beaumont, CA"), { ok: true, value: null });
    assert.deepEqual(utah.checkChange("", "Beaumont, CA"), { ok: true, value: "" });
    assert.deepEqual(utah.checkChange("Orem, UT", "Beaumont, CA"), { ok: true, value: "Orem, UT" });
    const bad = utah.checkChange("Los Angeles, CA", "Beaumont, CA");
    assert.equal(bad.ok, false); assert.equal(bad.status, 403); assert.equal(bad.body.code, "utah_only"); assert.equal(bad.body.error, MSG);
    const unclear = utah.checkChange("Sandy", "Provo, UT");
    assert.equal(unclear.ok, false); assert.equal(unclear.status, 400);
  });
});

describe("Utah-only (server)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());

  test("signup with a non-Utah location is blocked, no account is created", async () => {
    const call = client(srv.base);
    for (const loc of ["Los Angeles, CA", "California", "Austin, TX", "Sandy, OR", "Las Vegas", "Boise, Idaho"]) {
      const u = "out_" + Math.random().toString(36).slice(2, 8);
      const r = await call("POST", "/api/signup", signupBody(u, { homeLocation: loc }));
      assert.equal(r.status, 403, loc + " " + JSON.stringify(r.data));
      assert.equal(r.data.error, MSG);
      assert.equal(r.data.code, "utah_only");
      const login = await call("POST", "/api/login", { username: u, password: "test-pass-123" });
      assert.equal(login.status, 401, "account must not exist for " + loc);
    }
  });

  test("signup with a Utah location works in every spelling", async () => {
    const call = client(srv.base);
    for (const [loc, want] of [["Provo, UT", "Provo, UT"], ["salt lake city, utah", "Salt Lake City, UT"], ["Kamas, UT", "Kamas, UT"], ["Provo, UT, USA", "Provo, UT"]]) {
      const u = "in_" + Math.random().toString(36).slice(2, 8);
      const r = await call("POST", "/api/signup", signupBody(u, { homeLocation: loc }));
      assert.equal(r.status, 200, loc + " " + JSON.stringify(r.data));
      assert.equal(r.data.user.homeLocation, want);
    }
  });

  test("signup with a missing or unclear location is still a normal 'pick your city' error, not the Utah message", async () => {
    const call = client(srv.base);
    for (const loc of ["", "Sandy", "Utah"]) {
      const r = await call("POST", "/api/signup", signupBody("unc_" + Math.random().toString(36).slice(2, 8), { homeLocation: loc }));
      assert.equal(r.status, 400, loc + " " + JSON.stringify(r.data));
      assert.notEqual(r.data.error, MSG);
    }
  });

  test("profile edit: a Utah member can move within Utah but not outside it", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("edit_ut"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await call("PUT", "/api/me", { name: "Tester", homeLocation: "Los Angeles, CA" });
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.equal(r.data.error, MSG);
    assert.equal(r.data.code, "utah_only");
    r = await call("PUT", "/api/me", { home_location: "Boise, ID" });
    assert.equal(r.status, 403);
    r = await call("PUT", "/api/me", { homeLocation: "California", homeCityStrict: true });
    assert.equal(r.status, 403);
    r = await call("PUT", "/api/me", { homeLocation: "Sandy" });
    assert.equal(r.status, 400);
    assert.equal((await call("GET", "/api/me")).data.user.homeLocation, "Provo, UT", "blocked edits change nothing");
    r = await call("PUT", "/api/me", { homeLocation: "orem, utah" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.homeLocation, "Orem, UT");
    r = await call("PUT", "/api/me", { homeLocation: "Salt Lake City" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.homeLocation, "Salt Lake City, UT");
  });

  test("claim-founding cannot be used to set a non-Utah location", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("claim_ut"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await call("POST", "/api/plus/claim-founding", { homeLocation: "Los Angeles, CA" });
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.equal(r.data.code, "utah_only");
    assert.equal((await call("GET", "/api/me")).data.user.homeLocation, "Provo, UT");
  });

  test("existing member outside Utah: can log in, use the app, save the profile, but not pick another non-Utah place", async () => {
    // Make an existing member the way they exist in production: a saved location outside Utah.
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("legacy_ca"));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(srv.dbFile);
    db.prepare("UPDATE users SET home_location=? WHERE lower(username)=?").run("Beaumont, CA", "legacy_ca");
    db.close();
    await call("POST", "/api/logout");

    r = await call("POST", "/api/login", { username: "legacy_ca", password: "test-pass-123" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.homeLocation, "Beaumont, CA");
    assert.equal((await call("GET", "/api/me")).status, 200);
    assert.equal((await call("GET", "/api/profiles")).status < 500, true);

    // Saving the profile with the same location (what the Edit screen does) keeps working.
    r = await call("PUT", "/api/me", { name: "Legacy Name", bio: "still here", homeLocation: "Beaumont, CA" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.name, "Legacy Name");
    assert.equal(r.data.user.homeLocation, "Beaumont, CA");
    // Leaving location out entirely also keeps it.
    r = await call("PUT", "/api/me", { name: "Legacy Name 2" });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.homeLocation, "Beaumont, CA");

    // Another non-Utah place is refused.
    r = await call("PUT", "/api/me", { homeLocation: "Los Angeles, CA" });
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.equal(r.data.error, MSG);
    assert.equal((await call("GET", "/api/me")).data.user.homeLocation, "Beaumont, CA");

    // A Utah place is accepted.
    r = await call("PUT", "/api/me", { homeLocation: "Lehi, UT" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.homeLocation, "Lehi, UT");
  });
});

describe("Utah-only zip gate at signup (Dec 10 2026)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());
  const ZIP_MSG = "Raveheart is Utah-only for now. Enter a Utah zip code to sign up.";
  const zipOf = (username) => {
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(srv.dbFile);
    const row = db.prepare("SELECT signup_zip FROM users WHERE lower(username)=?").get(username);
    db.close();
    return row;
  };

  test("missing or malformed zip is refused before any account is created", async () => {
    const call = client(srv.base);
    for (const zip of [undefined, "", "8460", "abcde"]) {
      const body = signupBody("zip_missing");
      if (zip === undefined) delete body.zip; else body.zip = zip;
      const r = await call("POST", "/api/signup", body);
      assert.equal(r.status, 400, JSON.stringify(r.data));
      assert.equal(r.data.error, "Enter your 5-digit zip code.");
      assert.equal(r.data.field, "zip");
    }
    assert.equal(zipOf("zip_missing"), undefined);
  });

  test("a zip outside Utah is refused with the Utah-only message, even with a Utah city", async () => {
    const call = client(srv.base);
    for (const zip of ["90210", "83702", "89101", "10001"]) {
      const r = await call("POST", "/api/signup", signupBody("zip_out", { zip }));
      assert.equal(r.status, 403, JSON.stringify(r.data));
      assert.equal(r.data.error, ZIP_MSG);
      assert.equal(r.data.code, "utah_only");
      assert.equal(r.data.field, "zip");
    }
    assert.equal(zipOf("zip_out"), undefined);
  });

  test("a Utah zip signs up and the 5-digit zip is stored", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("zip_ok", { zip: "84101-1234" }));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(zipOf("zip_ok").signup_zip, "84101");
    assert.ok(!("signupZip" in r.data.user) && !("signup_zip" in r.data.user), "zip is not sent back in the public user");
  });

  test("existing members with no zip on file are not forced through the gate", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("zip_legacy"));
    assert.equal(r.status, 200);
    const { DatabaseSync } = require("node:sqlite");
    const db = new DatabaseSync(srv.dbFile);
    db.prepare("UPDATE users SET signup_zip=NULL WHERE lower(username)=?").run("zip_legacy");
    db.close();
    await call("POST", "/api/logout");
    r = await call("POST", "/api/login", { username: "zip_legacy", password: "test-pass-123" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await call("GET", "/api/me")).status, 200);
    r = await call("PUT", "/api/me", { name: "Legacy Zip", bio: "no zip" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  });

  test("deleting the account removes the stored signup zip (the users row goes with it)", async () => {
    const call = client(srv.base);
    let r = await call("POST", "/api/signup", signupBody("zip_gone", { zip: "84606" }));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(zipOf("zip_gone").signup_zip, "84606");
    r = await call("DELETE", "/api/account", { username: "zip_gone", confirm: "DELETE" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(zipOf("zip_gone"), undefined, "no users row, so no signup_zip, remains");
  });
});
