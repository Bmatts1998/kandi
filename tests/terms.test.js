"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const { DatabaseSync } = require("node:sqlite");
const { TERMS_VERSION } = require("../src/terms");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-terms-"));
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
  return { child, base, dir, dbPath: path.join(dir, "k.sqlite"), ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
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

function signupBody(username, extra) {
  return Object.assign({
    username,
    password: "test-pass-123",
    name: "Tester",
    age: 25, dateOfBirth: "2001-01-15",
    acceptedTerms: true,
    email: username + "@example.com",
    meetIntent: "both",
  }, extra || {});
}

function openDb(dbPath) {
  return new DatabaseSync(dbPath);
}

describe("terms acceptance", () => {
  let srv;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" });
    await srv.ready;
  });
  after(() => { if (srv) srv.stop(); });

  test("sign-up is rejected without agreeing to the terms", async () => {
    const call = client(srv.base);
    for (const body of [
      signupBody("noterms1", { acceptedTerms: undefined }),
      signupBody("noterms2", { acceptedTerms: false }),
      signupBody("noterms3", { acceptedTerms: "no" }),
    ]) {
      delete body.acceptedTerms;
      if (body.username === "noterms2") body.acceptedTerms = false;
      if (body.username === "noterms3") body.acceptedTerms = "no";
      if (body.username === "noterms1") delete body.acceptedTerms;
      const r = await call("POST", "/api/signup", body);
      assert.strictEqual(r.status, 400, JSON.stringify(r.data));
      assert.match(String(r.data.error || ""), /Terms of Service/i);
    }
    const db = openDb(srv.dbPath);
    const rows = db.prepare("SELECT username FROM users WHERE username IN ('noterms1','noterms2','noterms3')").all();
    db.close();
    assert.deepStrictEqual(rows, []);
  });

  test("sign-up stores terms_accepted_at and terms_version", async () => {
    const before = Date.now() - 1000;
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", signupBody("termsok"));
    assert.strictEqual(r.status, 200, JSON.stringify(r.data));
    assert.strictEqual(r.data.user.termsVersion, TERMS_VERSION);
    const acceptedAt = Date.parse(r.data.user.termsAcceptedAt);
    assert.ok(Number.isFinite(acceptedAt), "termsAcceptedAt should be a date");
    assert.ok(acceptedAt >= before && acceptedAt <= Date.now() + 1000);

    const me = await call("GET", "/api/me");
    assert.strictEqual(me.status, 200);
    assert.strictEqual(me.data.user.termsVersion, TERMS_VERSION);
    assert.strictEqual(me.data.user.termsAcceptedAt, r.data.user.termsAcceptedAt);

    const db = openDb(srv.dbPath);
    const row = db.prepare("SELECT terms_accepted_at, terms_version FROM users WHERE username=?").get("termsok");
    db.close();
    assert.strictEqual(row.terms_version, TERMS_VERSION);
    assert.strictEqual(row.terms_accepted_at, r.data.user.termsAcceptedAt);
  });

  test("existing users are not forced to accept terms to log in", async () => {
    const db = openDb(srv.dbPath);
    db.prepare(
      "INSERT INTO users (username,password_hash,name,age,email) VALUES (?,?,?,?,?)"
    ).run("olduser", bcrypt.hashSync("test-pass-123", 10), "Old User", 28, "olduser@example.com");
    db.close();

    const call = client(srv.base);
    const r = await call("POST", "/api/login", { username: "olduser", password: "test-pass-123" });
    assert.strictEqual(r.status, 200, JSON.stringify(r.data));
    assert.strictEqual(r.data.user.username, "olduser");
    assert.strictEqual(r.data.user.termsAcceptedAt, null);
    assert.strictEqual(r.data.user.termsVersion, null);
  });

  test("claim is rejected without agreeing, then stores acceptance when agreed", async () => {
    const token = crypto.randomBytes(24).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const expires = new Date(Date.now() + 24 * 3600 * 1000).toISOString();
    const db = openDb(srv.dbPath);
    const info = db.prepare(
      "INSERT INTO users (username,password_hash,name,age,email,needs_profile) VALUES (?,?,?,?,?,1)"
    ).run("claimme", "!", "Claim Me", 21, "claimme@example.com");
    db.prepare("INSERT INTO setup_tokens (token_hash, user_id, expires_at) VALUES (?,?,?)")
      .run(tokenHash, Number(info.lastInsertRowid), expires);
    db.close();

    const denied = client(srv.base);
    const noAgree = await denied("POST", "/api/claim", { token, password: "test-pass-123", age: 21 });
    assert.strictEqual(noAgree.status, 400, JSON.stringify(noAgree.data));
    assert.match(String(noAgree.data.error || ""), /Terms of Service/i);

    const ok = client(srv.base);
    const r = await ok("POST", "/api/claim", { token, password: "test-pass-123", age: 21, dateOfBirth: "2005-01-15", acceptedTerms: true });
    assert.strictEqual(r.status, 200, JSON.stringify(r.data));

    const me = await ok("GET", "/api/me");
    assert.strictEqual(me.status, 200);
    assert.strictEqual(me.data.user.termsVersion, TERMS_VERSION);
    assert.ok(me.data.user.termsAcceptedAt);
  });
});
