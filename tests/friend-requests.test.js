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


describe("friend requests (Add friend from the Invite screen)", () => {
  let srv;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", SEED_ON_BOOT: "1" });
    await srv.ready;
  });
  after(() => { srv && srv.stop(); });

  test("lookup is exact-username only: no partial matches, no directory", async () => {
    const a = await signup(srv.base, "fq_alice", "friends");
    await signup(srv.base, "fq_andrew", "friends");
    let r = await a.c("GET", "/api/friends/search?q=fq_andrew");
    assert.equal(r.status, 200);
    assert.deepEqual((r.data.people || []).map((p) => p.username), ["fq_andrew"]);
    assert.equal(r.data.people[0].state, "can_add");
    r = await a.c("GET", "/api/friends/search?q=fq_and");
    assert.deepEqual(r.data.people, [], "partial usernames must not list strangers");
    r = await a.c("GET", "/api/friends/search?q=f");
    assert.deepEqual(r.data.people, []);
    r = await a.c("GET", "/api/friends/search?q=" + encodeURIComponent("@FQ_ANDREW"));
    assert.equal((r.data.people || []).length, 1, "@ and case are ignored");
  });

  test("request must be accepted; accepting makes a friend match; no duplicates", async () => {
    const a = await signup(srv.base, "fq_sam", "friends");
    const b = await signup(srv.base, "fq_bo", "friends");
    let r = await a.c("POST", "/api/friends/request", { userId: b.id });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.state, "pending_out");
    // Not friends yet: no match, no chat.
    let m = await a.c("GET", "/api/matches");
    assert.equal((m.data.matches || []).some((x) => Number(x.user.id) === Number(b.id)), false);
    // Asking twice does nothing new.
    r = await a.c("POST", "/api/friends/request", { userId: b.id });
    assert.equal(r.data.state, "pending_out");
    // Receiver sees it (requests list + notifications), sender doesn't see it as incoming.
    r = await b.c("GET", "/api/friends/requests");
    assert.equal(r.data.incomingCount, 1);
    assert.equal(r.data.incoming[0].from.username, "fq_sam");
    r = await a.c("GET", "/api/friends/requests");
    assert.equal(r.data.incomingCount, 0);
    assert.equal(r.data.outgoing.length, 1);
    r = await b.c("GET", "/api/notifications");
    assert.ok((r.data.notifications || []).some((n) => n.kind === "friend_request" && n.user && n.user.username === "fq_sam"));
    // Sender can't accept their own request.
    r = await a.c("POST", "/api/friends/requests/" + b.id + "/respond", { accept: true });
    assert.equal(r.status, 404);
    // Receiver accepts.
    r = await b.c("POST", "/api/friends/requests/" + a.id + "/respond", { accept: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.state, "matched");
    m = await a.c("GET", "/api/matches");
    const row = (m.data.matches || []).find((x) => Number(x.user.id) === Number(b.id));
    assert.ok(row, "friends appear in matches");
    assert.equal(row.matchKind, "friend");
    r = await a.c("GET", "/api/friends/search?q=fq_bo");
    assert.equal(r.data.people[0].state, "matched");
    r = await b.c("GET", "/api/friends/requests");
    assert.equal(r.data.incomingCount, 0);
  });

  test("adding back someone who already asked you makes you friends", async () => {
    const a = await signup(srv.base, "fq_cleo", "both");
    const b = await signup(srv.base, "fq_dan", "friends");
    await a.c("POST", "/api/friends/request", { userId: b.id });
    const r = await b.c("POST", "/api/friends/request", { userId: a.id });
    assert.equal(r.data.state, "matched");
  });

  test("declined requests look 'sent' to the asker and can't be nagged", async () => {
    const a = await signup(srv.base, "fq_eli", "friends");
    const b = await signup(srv.base, "fq_fay", "friends");
    await a.c("POST", "/api/friends/request", { userId: b.id });
    let r = await b.c("POST", "/api/friends/requests/" + a.id + "/respond", { accept: false });
    assert.equal(r.data.state, "declined");
    r = await a.c("POST", "/api/friends/request", { userId: b.id });
    assert.equal(r.data.state, "pending_out");
    r = await b.c("GET", "/api/friends/requests");
    assert.equal(r.data.incomingCount, 0, "the decliner is not asked again");
  });

  test("blocked, dating-only and demo accounts are never reachable", async () => {
    const a = await signup(srv.base, "fq_gus", "friends");
    const blockedUser = await signup(srv.base, "fq_hal", "friends");
    await signup(srv.base, "fq_ivy", "dating");
    let r = await a.c("GET", "/api/friends/search?q=fq_ivy");
    assert.deepEqual(r.data.people, [], "dating-only members can't be friend-requested");
    r = await a.c("POST", "/api/friends/request", { userId: blockedUser.id });
    assert.equal(r.data.state, "pending_out");
    r = await a.c("POST", "/api/block", { userId: blockedUser.id });
    assert.ok(r.status < 300, JSON.stringify(r.data));
    r = await a.c("GET", "/api/friends/search?q=fq_hal");
    assert.deepEqual(r.data.people, []);
    r = await blockedUser.c("GET", "/api/friends/search?q=fq_gus");
    assert.deepEqual(r.data.people, []);
    r = await blockedUser.c("GET", "/api/friends/requests");
    assert.equal(r.data.incomingCount, 0);
    r = await blockedUser.c("POST", "/api/friends/request", { userId: a.id });
    assert.equal(r.status, 404);
    // Demo accounts are invisible to real members.
    r = await a.c("GET", "/api/friends/search?q=vesper");
    assert.deepEqual(r.data.people, []);
  });

  test("cannot add yourself; request volume is capped", async () => {
    const a = await signup(srv.base, "fq_jo", "friends");
    let r = await a.c("POST", "/api/friends/request", { userId: a.id });
    assert.equal(r.status, 400);
    let last;
    for (let i = 0; i < 12; i++) {
      const t = await signup(srv.base, "fq_t" + i, "friends");
      last = await a.c("POST", "/api/friends/request", { userId: t.id });
    }
    assert.equal(last.status, 429, "11th+ request in an hour is refused");
  });

  test("request by invite code sends or auto-accepts a friend request and does not grant referral Plus", async () => {
    const a = await signup(srv.base, "fq_codea", "friends");
    const b = await signup(srv.base, "fq_codeb", "friends");
    const ra = await a.c("GET", "/api/referral");
    assert.equal(ra.status, 200, JSON.stringify(ra.data));
    const code = ra.data.code;
    assert.ok(code && String(code).length >= 4);
    const plusBeforeA = ra.data.plusUntil || null;
    const rb0 = await b.c("GET", "/api/referral");
    const plusBeforeB = rb0.data.plusUntil || null;

    let r = await b.c("POST", "/api/friends/request", { code });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.state, "pending_out");
    assert.equal(r.data.person && r.data.person.username, "fq_codea");

    r = await a.c("GET", "/api/friends/requests");
    assert.equal(r.data.incomingCount, 1);
    assert.equal(r.data.incoming[0].from.username, "fq_codeb");

    r = await a.c("GET", "/api/referral");
    assert.equal(r.data.plusUntil || null, plusBeforeA);
    assert.equal(Number(r.data.qualified) || 0, 0);
    r = await b.c("GET", "/api/referral");
    assert.equal(r.data.plusUntil || null, plusBeforeB);
    assert.equal(r.data.joinedBonus, false);

    // Opening your own invite link is refused.
    r = await a.c("POST", "/api/friends/request", { code });
    assert.equal(r.status, 400);
    assert.match(String(r.data.error || ""), /your invite link/i);

    r = await b.c("POST", "/api/friends/request", { code: "ZZZZZZ" });
    assert.equal(r.status, 404);

    // If A already asked B, B scanning A's code auto-accepts.
    const c = await signup(srv.base, "fq_codec", "friends");
    const d = await signup(srv.base, "fq_coded", "friends");
    const rc = await c.c("GET", "/api/referral");
    await c.c("POST", "/api/friends/request", { userId: d.id });
    r = await d.c("POST", "/api/friends/request", { code: rc.data.code });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.state, "matched");
    assert.equal(r.data.person && r.data.person.username, "fq_codec");
    const matches = await d.c("GET", "/api/matches");
    assert.ok((matches.data.matches || []).some((x) => x.user && x.user.username === "fq_codec" && x.matchKind === "friend"));
  });
});
