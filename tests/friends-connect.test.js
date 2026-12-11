"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-friends-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "test", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const done = (fn, arg) => { clearInterval(iv); clearTimeout(t); fn(arg); };
    const iv = setInterval(() => {
      if (/listening on/.test(out)) done(resolve);
    }, 100);
    child.once("exit", (code) => done(reject, new Error("server exited " + code + ":\n" + out)));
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

async function signup(base, username, intent) {
  const c = client(base);
  const r = await c("POST", "/api/signup", {
    username, password: "test-pass-123", name: username.replace(/^./, (ch) => ch.toUpperCase()),
    age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: intent,
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, name: r.data.user.name };
}

describe("friends-mode connections", () => {
  let srv;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" });
    await srv.ready;
  });
  after(() => { srv && srv.stop(); });

  test("mutual like in friends mode stores match_kind friend and exposes it on matches and notifications", async () => {
    const a = await signup(srv.base, "fr_alex", "friends");
    const b = await signup(srv.base, "fr_blair", "friends");
    let r = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.matched, false);
    r = await b.c("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0", mode: "friends" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.matched, true);
    assert.equal(r.data.matchKind, "friend");

    const matches = await a.c("GET", "/api/matches");
    assert.equal(matches.status, 200);
    const row = (matches.data.matches || []).find((m) => m.user && Number(m.user.id) === Number(b.id));
    assert.ok(row, "friend connection should appear in the chats list");
    assert.equal(row.matchKind, "friend");

    const notifs = await a.c("GET", "/api/notifications");
    assert.equal(notifs.status, 200);
    const n = (notifs.data.notifications || []).find((item) => item.kind === "match" && item.user && Number(item.user.id) === Number(b.id));
    assert.ok(n, "friend connection should create a notification");
    assert.equal(n.matchKind, "friend");
  });

  test("mutual like in dating mode still stores match_kind date", async () => {
    const a = await signup(srv.base, "dt_casey", "dating");
    const b = await signup(srv.base, "dt_drew", "dating");
    await a.c("PUT", "/api/me", { gender: "man", interestedIn: ["everyone"] });
    await b.c("PUT", "/api/me", { gender: "woman", interestedIn: ["everyone"] });
    let r = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "dating" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await b.c("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0", mode: "dating" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.matched, true);
    assert.equal(r.data.matchKind, "date");
    const matches = await a.c("GET", "/api/matches");
    const row = (matches.data.matches || []).find((m) => m.user && Number(m.user.id) === Number(b.id));
    assert.equal(row && row.matchKind, "date");
  });
});
