"use strict";

// One-time Terms re-acceptance gate (TERMS_REACCEPT_GATE), the append-only acceptance log
// (terms_acceptances) and its legal-hold coverage. Local sqlite only; every record is a test record.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const WebSocket = require("ws");
const terms = require("../src/terms");

const KEY_HEX = crypto.randomBytes(32).toString("hex"); // test-only evidence key
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function startServer(extraEnv, opts) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-tg-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const sqlite = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: sqlite, SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "console", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off", ...extraEnv };
  delete env.DATABASE_URL;
  if (!(extraEnv && "TERMS_REACCEPT_GATE" in extraEnv)) delete env.TERMS_REACCEPT_GATE;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "MEDIA_SCAN_PROVIDER", "SIGHTENGINE_API_USER", "SIGHTENGINE_API_SECRET", "CHAT_MEDIA_SCAN", "EVIDENCE_ENCRYPTION_KEY"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const args = [path.join(__dirname, "..", "src", "server.js")];
  if (opts && opts.preload) args.unshift("--require", opts.preload);
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { child, base, port, sqlite, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const sc = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
    for (const line of sc) { const pair = String(line || "").split(";")[0]; const i = pair.indexOf("="); if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  }
  call.cookie = () => Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
  return call;
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username, signup: r.data };
}

function q(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
}
function run(sqlite, sql, ...args) {
  const db = new DatabaseSync(sqlite);
  db.exec("PRAGMA busy_timeout=15000");
  try { return db.prepare(sql).run(...args); } finally { db.close(); }
}
const makeStale = (sqlite, id, v) => run(sqlite, "UPDATE users SET terms_version=?, terms_accepted_at=? WHERE id=?", v, v ? "2026-12-03T00:00:00.000Z" : null, id);
const logRows = (sqlite, id) => q(sqlite, "SELECT user_id, terms_version, accepted_at FROM terms_acceptances WHERE user_id=? ORDER BY id", id);

describe("version and flag", () => {
  test("Terms version is 2026-12-10 and the gate is off unless TERMS_REACCEPT_GATE is set", () => {
    assert.equal(terms.TERMS_VERSION, "2026-12-10");
    assert.equal(terms.gateEnabled({}), false);
    assert.equal(terms.gateEnabled({ TERMS_REACCEPT_GATE: "" }), false);
    assert.equal(terms.gateEnabled({ TERMS_REACCEPT_GATE: "0" }), false);
    assert.equal(terms.gateEnabled({ TERMS_REACCEPT_GATE: "off" }), false);
    for (const v of ["1", "true", "on", "yes", "TRUE"]) assert.equal(terms.gateEnabled({ TERMS_REACCEPT_GATE: v }), true);
    // flag off: no one needs terms, whatever their version
    const saved = process.env.TERMS_REACCEPT_GATE;
    delete process.env.TERMS_REACCEPT_GATE;
    try {
      assert.equal(terms.needsTerms({ id: 1, terms_version: "2026-12-05" }), false);
      assert.equal(terms.needsTerms({ id: 1, terms_version: null }), false);
    } finally { if (saved !== undefined) process.env.TERMS_REACCEPT_GATE = saved; }
  });
});

describe("flag OFF (default): bumping the version changes nothing for existing members", () => {
  let srv, a, b;
  before(async () => {
    srv = startServer();
    await srv.ready;
    a = await signup(srv.base, "tgoffa");
    b = await signup(srv.base, "tgoffb");
  });
  after(() => srv && srv.stop());

  test("an old or missing version shows no gate, no flag, and nothing is blocked", async () => {
    for (const v of ["2026-12-05", "2026-12-03", null]) {
      makeStale(srv.sqlite, a.id, v);
      const me = await a.c("GET", "/api/me");
      assert.equal(me.status, 200);
      assert.equal(me.data.user.needsTerms, false, "needsTerms stays false with the flag off (version " + v + ")");
      for (const [m, u, body] of [
        ["GET", "/api/discover"],
        ["POST", "/api/like", { userId: b.id, type: "photo", targetId: "0" }],
        ["POST", "/api/pass", { userId: b.id }],
        ["POST", "/api/chats/" + b.id, { text: "hi" }],
        ["POST", "/api/groups/1/messages", { text: "hi" }],
        ["POST", "/api/matches/" + b.id + "/meet", {}],
      ].map((x) => [x[0], x[1], x[2]])) {
        const r = await a.c(m, u, body);
        assert.notEqual((r.data && r.data.code) || "", "terms_required", m + " " + u + " must not be gated with the flag off");
        assert.ok(!(r.status === 403 && r.data && r.data.needsTerms), m + " " + u);
      }
    }
    // logging in is unchanged too
    const again = client(srv.base);
    const login = await again("POST", "/api/login", { username: "tgoffa", password: "test-pass-123" });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.needsTerms, false);
  });

  test("the websocket is not closed for terms with the flag off", async () => {
    makeStale(srv.sqlite, a.id, "2026-12-03");
    const ws = new WebSocket("ws://127.0.0.1:" + srv.port + "/ws", { headers: { Cookie: a.c.cookie() } });
    const res = await new Promise((resolve) => {
      ws.on("close", (code) => resolve({ closed: code }));
      ws.on("message", () => resolve({ open: true }));
      ws.on("error", () => resolve({ error: true }));
      setTimeout(() => resolve({ timeout: true }), 3000);
    });
    ws.terminate();
    assert.notEqual(res.closed, 4004, JSON.stringify(res));
  });

  test("a new signup is stamped with the current version and logged, flag off", async () => {
    const c = await signup(srv.base, "tgoffnew");
    assert.equal(c.signup.user.termsVersion, terms.TERMS_VERSION);
    assert.equal(c.signup.user.needsTerms, false);
    const rows = logRows(srv.sqlite, c.id);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].terms_version, terms.TERMS_VERSION);
  });
});

describe("flag ON: gate, blocked routes, accept and log", () => {
  let srv, stale, target, fresh;
  before(async () => {
    srv = startServer({ TERMS_REACCEPT_GATE: "1" });
    await srv.ready;
    target = await signup(srv.base, "tgontarget");
    stale = await signup(srv.base, "tgonstale");
    fresh = await signup(srv.base, "tgonfresh");
    makeStale(srv.sqlite, stale.id, "2026-12-05");
  });
  after(() => srv && srv.stop());

  test("/api/me flags the stale member; the current version and the new signup are not gated", async () => {
    const me = await stale.c("GET", "/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.data.user.needsTerms, true);
    assert.equal(me.data.user.currentTermsVersion, "2026-12-10");
    assert.equal(me.data.user.termsVersion, "2026-12-05");
    const f = await fresh.c("GET", "/api/me");
    assert.equal(f.data.user.needsTerms, false);
    assert.equal(fresh.signup.user.needsTerms, false);
    assert.equal(fresh.signup.user.termsVersion, "2026-12-10");
    const r = await fresh.c("GET", "/api/discover");
    assert.notEqual((r.data && r.data.code) || "", "terms_required");
  });

  test("blocks only message sends, story replies, likes, crew chat sends, invites and friend-request accepts on the server with terms_required", async () => {
    const T = target.id;
    const blocked = [
      ["POST", "/api/chats/" + T, { text: "hello" }],
      ["POST", "/api/stories/1/reply", { text: "hi" }],
      ["POST", "/api/like", { userId: T, type: "photo", targetId: "0" }],
      ["POST", "/api/groups/1/messages", { text: "hello crew" }],
      ["POST", "/api/events/1/invite", { userId: T }],
      ["POST", "/api/events/invites/1/respond", { response: "in" }],
      ["POST", "/api/friends/requests/" + T + "/respond", { accept: true }],
      ["POST", "/api/friends/requests/" + T + "/respond", { response: "accept" }],
    ];
    for (const [m, u, body] of blocked) {
      const r = await stale.c(m, u, body);
      assert.equal(r.status, 403, m + " " + u + " -> " + r.status + " " + JSON.stringify(r.data));
      assert.equal(r.data.code, "terms_required", m + " " + u);
      assert.equal(r.data.needsTerms, true);
      assert.ok(r.data.error);
    }
    // a member on the current version is not blocked by terms on the same routes
    const ok = await fresh.c("POST", "/api/like", { userId: T, type: "photo", targetId: "0" });
    assert.notEqual(ok.data.code, "terms_required");
  });

  test("routes outside the blocked list stay open: discover, browsing, follows, trades, comments, passes, rewind, meet, sending and declining friend requests, the disappearing-messages toggle", async () => {
    const T = target.id;
    const open = [
      ["GET", "/api/discover"],
      ["GET", "/api/matches"],
      ["GET", "/api/likes-received"],
      ["GET", "/api/chats/" + T],
      ["GET", "/api/groups/1/messages"],
      ["GET", "/api/stories"],
      ["GET", "/api/notifications"],
      ["GET", "/api/events"],
      ["POST", "/api/pass", { userId: T }],
      ["POST", "/api/rewind", {}],
      ["POST", "/api/chats/" + T + "/disappear", {}],
      ["POST", "/api/groups", { name: "x" }],
      ["POST", "/api/groups/1/join", {}],
      ["POST", "/api/groups/1/invite", {}],
      ["POST", "/api/matches/" + T + "/meet", {}],
      ["POST", "/api/events/1/meet", {}],
      ["POST", "/api/friends/request", { toId: T }],
      ["POST", "/api/friends/scan", {}],
      ["POST", "/api/friends/requests/" + T + "/respond", { accept: false }],
      ["POST", "/api/friends/requests/" + T + "/respond", { response: "decline" }],
      ["POST", "/api/users/" + T + "/follow", {}],
      ["POST", "/api/trades/offers", {}],
      ["POST", "/api/posts/1/comments", { text: "hi" }],
      ["POST", "/api/posts/1/like", {}],
      ["POST", "/api/show-crew/1/note", { text: "hi" }],
      ["POST", "/api/stories/1/view", {}],
    ];
    for (const [m, u, body] of open) {
      const r = await stale.c(m, u, body);
      assert.notEqual((r.data && r.data.code) || "", "terms_required", m + " " + u + " must be open: " + r.status + " " + JSON.stringify(r.data).slice(0, 120));
    }
    // the gate screen still gets its signal at app load
    assert.equal((await stale.c("GET", "/api/me")).data.user.needsTerms, true);
  });

  test("route sweep: the set of routes that answer terms_required for a stale member is exactly the reviewed blocked list", async () => {
    const dumpPath = path.join(os.tmpdir(), "kandi-tg-routes-" + process.pid + "-" + Date.now() + ".json");
    const s = startServer({ TERMS_REACCEPT_GATE: "1", ROUTE_DUMP_PATH: dumpPath }, { preload: path.join(__dirname, "route-dump-preload.js") });
    await s.ready;
    try {
      for (let i = 0; i < 50 && !fs.existsSync(dumpPath); i++) await wait(100);
      const routes = JSON.parse(fs.readFileSync(dumpPath, "utf8")).filter((r) => r.path.startsWith("/api") && /^\/[A-Za-z0-9_\-\/:]+$/.test(r.path));
      assert.ok(routes.length > 200, "routes found: " + routes.length);
      const st = await signup(s.base, "tgsweep");
      makeStale(s.sqlite, st.id, "2026-12-05");
      const gated = [];
      for (const r of routes) {
        // Destructive or session-ending routes would change the member mid-sweep; the gate never blocks them.
        if (r.method === "DELETE" || /\/(logout|account|password\/reset|terms\/accept|claim)$/.test(r.path)) continue;
        // Re-apply the stale version before every call, so no earlier call in the sweep can lift the gate.
        makeStale(s.sqlite, st.id, "2026-12-05");
        const url = r.path.replace(/:[A-Za-z]+/g, "1");
        const x = await st.c(r.method, url, r.method === "GET" ? undefined : {});
        if (x.status === 403 && x.data && x.data.code === "terms_required") gated.push(r.method + " " + r.path);
      }
      const reviewed = terms.BLOCKED_WHILE_PENDING.map((r) => r.method + " " + r.path).sort();
      // The sweep sends {} bodies, so the accept-only friend route (blocked when ACCEPTING) is checked with an accept body below.
      const acceptOnly = terms.BLOCKED_WHILE_PENDING.filter((r) => r.when).map((r) => r.method + " " + r.path);
      assert.deepEqual(acceptOnly, ["POST /api/friends/requests/:fromId/respond"]);
      makeStale(s.sqlite, st.id, "2026-12-05");
      const acc = await st.c("POST", "/api/friends/requests/1/respond", { accept: true });
      assert.equal(acc.data.code, "terms_required");
      gated.push(acceptOnly[0]);
      assert.deepEqual(gated.sort(), reviewed, "routes gated for a stale member differ from the reviewed blocked list");
      assert.deepEqual(reviewed, [
        "POST /api/chats/:userId", "POST /api/events/:id/invite", "POST /api/events/invites/:messageId/respond",
        "POST /api/friends/requests/:fromId/respond", "POST /api/groups/:id/messages", "POST /api/like", "POST /api/stories/:id/reply",
      ]);
    } finally { s.stop(); try { fs.unlinkSync(dumpPath); } catch (_) {} }
  });

  test("no send, like or match path is missed: every INSERT into messages, crew_messages, likes or matches belongs to a reviewed file, and its route is blocked or explicitly open", async () => {
    const srcDir = path.join(__dirname, "..", "src");
    const hits = {};
    for (const f of fs.readdirSync(srcDir).filter((n) => n.endsWith(".js"))) {
      const src = fs.readFileSync(path.join(srcDir, f), "utf8");
      const re = /INSERT\s+(?:OR\s+\w+\s+)?INTO\s+(messages|crew_messages|likes|matches)\b/gi;
      let m;
      while ((m = re.exec(src))) (hits[f] = hits[f] || []).push(m[1].toLowerCase());
    }
    // Reviewed: which files write these tables, and whether a member action there is blocked.
    // terms.js only has the append-only terms_acceptances log; seed.js only seeds demo data.
    delete hits["terms.js"];
    delete hits["seed.js"];
    const reviewedFiles = {
      "chat-routes.js": "POST /api/chats/:userId (blocked); disappear toggle writes a system notice (open)",
      "stories.js": "POST /api/stories/:id/reply (blocked)",
      "group-routes.js": "POST /api/groups/:id/messages (blocked)",
      "server.js": "POST /api/like (blocked); mutual like creates the match; signup welcome likes from demos (not a member action)",
      "show-invites.js": "POST /api/events/:id/invite writes a chat message (blocked); invite-respond (blocked)",
      "friend-requests.js": "accepting a friend request creates a friend match (blocked on accept only); sending and declining are open",
      "demo-chat.js": "demo auto-replies only, not a member action",
    };
    assert.deepEqual(Object.keys(hits).sort(), Object.keys(reviewedFiles).sort(), "a new file writes messages/likes/matches: review it against the gate");
    // Blocked routes really map to the blocked-list constants.
    const blocked = terms.BLOCKED_WHILE_PENDING.map((r) => r.method + " " + r.path);
    for (const k of ["POST /api/chats/:userId", "POST /api/stories/:id/reply", "POST /api/like", "POST /api/groups/:id/messages", "POST /api/events/:id/invite", "POST /api/friends/requests/:fromId/respond"]) assert.ok(blocked.includes(k), k);
    // Each blocked route's handler file contains the INSERT (so the list is not a typo of a route that does nothing).
    for (const [file, route] of [["chat-routes.js", "/api/chats/:userId"], ["stories.js", "/api/stories/:id/reply"], ["group-routes.js", "/api/groups/:id/messages"], ["server.js", "/api/like"], ["show-invites.js", "/api/events/:id/invite"], ["show-invites.js", "/api/events/invites/:messageId/respond"], ["friend-requests.js", "/api/friends/requests/:fromId/respond"]]) {
      const src = fs.readFileSync(path.join(srcDir, file), "utf8");
      assert.ok(src.includes('"' + route + '"'), file + " registers " + route);
    }
  });

  test("the websocket stays open for a stale member (no 4004); it has no send action, sends go over HTTP", async () => {
    const ws = new WebSocket("ws://127.0.0.1:" + srv.port + "/ws", { headers: { Cookie: stale.c.cookie() } });
    const res = await new Promise((resolve) => {
      ws.on("close", (c) => resolve({ closed: c }));
      ws.on("message", (d) => resolve({ hello: JSON.parse(String(d)).type }));
      ws.on("error", () => {});
      setTimeout(() => resolve({ timeout: true }), 4000);
    });
    // try to send a message frame over the socket: it is ignored (the socket only accepts visibility)
    try { ws.send(JSON.stringify({ type: "message", to: target.id, text: "via ws" })); } catch (_) {}
    await wait(300);
    const ready = ws.readyState;
    ws.terminate();
    assert.equal(res.hello, "hello", JSON.stringify(res));
    assert.equal(ready, WebSocket.OPEN);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS n FROM messages WHERE from_id=? AND text='via ws'", stale.id)[0].n, 0);
  });

  test("Terms, settings, billing cancel, sign-out and delete-account stay open", async () => {
    for (const p of ["/terms", "/privacy", "/acceptable-use", "/support", "/delete-account"]) {
      const r = await fetch(srv.base + p, { headers: { Cookie: stale.c.cookie() } });
      assert.equal(r.status, 200, p);
    }
    assert.equal((await stale.c("GET", "/api/me")).status, 200);
    const put = await stale.c("PUT", "/api/me", { name: "Stale Name" });
    assert.notEqual((put.data && put.data.code) || "", "terms_required", JSON.stringify(put.data));
    const cancel = await stale.c("POST", "/api/subscribe/cancel", {});
    assert.notEqual((cancel.data && cancel.data.code) || "", "terms_required");
    const bill = await stale.c("POST", "/api/billing/cancel", {});
    assert.notEqual((bill.data && bill.data.code) || "", "terms_required");
    const push = await stale.c("PUT", "/api/me/push-settings", {});
    assert.notEqual((push.data && push.data.code) || "", "terms_required");
  });

  test("accepting unblocks the member and logs user id, version and server UTC time", async () => {
    const before = Date.now() - 1000;
    assert.equal(logRows(srv.sqlite, stale.id).length, 1, "only the signup row so far");
    const blocked = await stale.c("POST", "/api/like", { userId: target.id, type: "photo", targetId: "0" });
    assert.equal(blocked.data.code, "terms_required");
    const acc = await stale.c("POST", "/api/terms/accept", {});
    assert.equal(acc.status, 200, JSON.stringify(acc.data));
    assert.equal(acc.data.user.needsTerms, false);
    assert.equal(acc.data.user.termsVersion, "2026-12-10");
    const rows = logRows(srv.sqlite, stale.id);
    assert.equal(rows.length, 2);
    const last = rows[1];
    assert.equal(last.user_id, stale.id);
    assert.equal(last.terms_version, "2026-12-10");
    assert.match(last.accepted_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
    assert.ok(Date.parse(last.accepted_at) >= before && Date.parse(last.accepted_at) <= Date.now() + 1000);
    const u = q(srv.sqlite, "SELECT terms_version, terms_accepted_at FROM users WHERE id=?", stale.id)[0];
    assert.equal(u.terms_version, "2026-12-10");
    assert.equal(u.terms_accepted_at, last.accepted_at);
    const after = await stale.c("POST", "/api/like", { userId: target.id, type: "photo", targetId: "0" });
    assert.notEqual(after.data.code, "terms_required");
    assert.equal((await stale.c("GET", "/api/discover")).status, 200);
  });

  test("a claim (account setup link) accepts the current version and logs it", async () => {
    const token = crypto.randomBytes(24).toString("hex");
    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const info = run(srv.sqlite, "INSERT INTO users (username,password_hash,name,age,email,needs_profile) VALUES (?,?,?,?,?,1)", "tgclaim", "!", "Claim", 21, "tgclaim@example.com");
    run(srv.sqlite, "INSERT INTO setup_tokens (token_hash, user_id, expires_at) VALUES (?,?,?)", tokenHash, Number(info.lastInsertRowid), new Date(Date.now() + 3600000).toISOString());
    const c = client(srv.base);
    const r = await c("POST", "/api/claim", { token, password: "test-pass-123", age: 21, dateOfBirth: "2005-01-15", zip: "84601", acceptedTerms: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const me = await c("GET", "/api/me");
    assert.equal(me.data.user.termsVersion, "2026-12-10");
    assert.equal(me.data.user.needsTerms, false);
    const rows = logRows(srv.sqlite, Number(info.lastInsertRowid));
    assert.equal(rows.length, 1);
    assert.equal(rows[0].terms_version, "2026-12-10");
  });

  test("new signups are never gated: they accept at signup and can act at once", async () => {
    const n = await signup(srv.base, "tgbrandnew");
    assert.equal(n.signup.user.needsTerms, false);
    assert.equal(n.signup.user.termsVersion, "2026-12-10");
    assert.equal(logRows(srv.sqlite, n.id).length, 1);
    for (const [m, u, body] of [["GET", "/api/discover"], ["POST", "/api/like", { userId: target.id, type: "photo", targetId: "0" }], ["POST", "/api/chats/" + target.id, { text: "hi" }], ["POST", "/api/groups/1/messages", { text: "hi" }]]) {
      const r = await n.c(m, u, body);
      assert.notEqual((r.data && r.data.code) || "", "terms_required", m + " " + u);
    }
    // signing up without agreeing is still refused
    const bad = await client(srv.base)("POST", "/api/signup", { username: "tgnoagree", password: "test-pass-123", name: "x", age: 25, dateOfBirth: "2001-01-15", homeLocation: "Provo, UT", email: "tgnoagree@example.com", meetIntent: "both" });
    assert.equal(bad.status, 400);
    assert.equal(q(srv.sqlite, "SELECT COUNT(*) AS c FROM terms_acceptances WHERE user_id NOT IN (SELECT id FROM users)").length, 1);
  });
});

describe("acceptance log: append-only, kept on deletion, covered by legal holds", () => {
  let srv, admin, bob, carol, dave;
  before(async () => {
    srv = startServer({ KANDI_ADMINS: "tgadmin", EVIDENCE_ENCRYPTION_KEY: KEY_HEX, EVIDENCE_SWEEP_MS: "600000", TAKEDOWN_BACKFILL_DELAY_MS: "600000", TERMS_REACCEPT_GATE: "1" });
    await srv.ready;
    admin = await signup(srv.base, "tgadmin");
    bob = await signup(srv.base, "tgbob");
    carol = await signup(srv.base, "tgcarol");
    dave = await signup(srv.base, "tgdave");
  });
  after(() => srv && srv.stop());

  test("the database refuses update, delete and (on Postgres) truncate of the log", () => {
    const db = new DatabaseSync(srv.sqlite);
    try {
      assert.throws(() => db.prepare("UPDATE terms_acceptances SET terms_version='x' WHERE user_id=?").run(bob.id), /append-only/);
      assert.throws(() => db.prepare("DELETE FROM terms_acceptances WHERE user_id=?").run(bob.id), /append-only/);
      assert.throws(() => db.prepare("DELETE FROM terms_acceptances").run(), /append-only/);
      // appending is allowed
      db.prepare("INSERT INTO terms_acceptances (user_id, terms_version, accepted_at) VALUES (?,?,?)").run(bob.id, "2026-12-10", new Date().toISOString());
    } finally { db.close(); }
    assert.equal(logRows(srv.sqlite, bob.id).length, 2);
    assert.equal(logRows(srv.sqlite, bob.id)[0].terms_version, "2026-12-10");
    // Postgres: same BEFORE UPDATE OR DELETE row trigger and BEFORE TRUNCATE statement trigger as evidence_audit
    const src = fs.readFileSync(path.join(__dirname, "..", "src", "terms.js"), "utf8");
    assert.match(src, /CREATE TRIGGER terms_acceptances_no_change BEFORE UPDATE OR DELETE ON terms_acceptances FOR EACH ROW/);
    assert.match(src, /CREATE TRIGGER terms_acceptances_no_truncate BEFORE TRUNCATE ON terms_acceptances FOR EACH STATEMENT/);
    assert.match(src, /RAISE EXCEPTION 'terms_acceptances is append-only'/);
  });

  test("account deletion with no hold keeps the log rows (user id, version, time only)", async () => {
    const before = logRows(srv.sqlite, carol.id);
    assert.equal(before.length, 1);
    const del = await carol.c("DELETE", "/api/account", { username: "tgcarol", confirm: "DELETE" });
    assert.equal(del.status, 200, JSON.stringify(del.data));
    assert.equal(q(srv.sqlite, "SELECT id FROM users WHERE id=?", carol.id).length, 0, "account is gone");
    assert.deepEqual(logRows(srv.sqlite, carol.id), before, "log rows survive account deletion unchanged");
  });

  test("legal hold coverage: an account hold lists the log as covered, blocks deletion, release leaves the log intact", async () => {
    const before = logRows(srv.sqlite, dave.id);
    assert.equal(before.length, 1);
    const h = await admin.c("POST", "/api/admin/legal-holds", { type: "preservation", reference: "2703f-TG-001", accounts: ["@tgdave"], nondisclosure: true });
    assert.equal(h.status, 200, JSON.stringify(h.data));
    const view = await admin.c("GET", "/api/admin/legal-holds/" + h.data.case.id);
    assert.equal(view.status, 200);
    assert.equal(view.data.hold.covered.terms_acceptances, 1);
    const links = q(srv.sqlite, "SELECT table_name, row_id FROM evidence_links WHERE case_id=? AND table_name='terms_acceptances'", h.data.case.id);
    assert.equal(links.length, 1);
    // deletion refused under the hold; log untouched
    const del = await dave.c("DELETE", "/api/account", { username: "tgdave", confirm: "DELETE" });
    assert.notEqual(del.status, 200);
    assert.equal(q(srv.sqlite, "SELECT id FROM users WHERE id=?", dave.id).length, 1);
    assert.deepEqual(logRows(srv.sqlite, dave.id), before);
    // release: nothing to un-flag, no error, log intact
    const rel = await admin.c("POST", "/api/admin/legal-holds/" + h.data.case.id + "/release", { confirm: "RELEASE", note: "done" });
    assert.equal(rel.status, 200, JSON.stringify(rel.data));
    assert.deepEqual(logRows(srv.sqlite, dave.id), before);
    assert.ok(!/release link terms_acceptances/.test(srv.log()), "release must not try to flag the append-only table");
    // the hold is over, so deletion works again and the log is still kept
    const del2 = await dave.c("DELETE", "/api/account", { username: "tgdave", confirm: "DELETE" });
    assert.equal(del2.status, 200, JSON.stringify(del2.data));
    assert.deepEqual(logRows(srv.sqlite, dave.id), before);
  });

  test("a CSAM evidence hold's account record includes the member's acceptance log", async () => {
    const eve = await signup(srv.base, "tgeve");
    makeStale(srv.sqlite, eve.id, "2026-12-05");
    await eve.c("POST", "/api/terms/accept", {});
    assert.equal(logRows(srv.sqlite, eve.id).length, 2);
    const qz = await admin.c("POST", "/api/admin/evidence/quarantine", { kind: "member", id: String(eve.id) });
    assert.equal(qz.status, 200, JSON.stringify(qz.data));
    const caseId = (qz.data.case || {}).id;
    const bundle = await admin.c("GET", "/api/admin/evidence/cases/" + caseId + "/export");
    assert.equal(bundle.status, 200);
    const acct = bundle.data.items.find((i) => i.kind === "account").content;
    assert.equal(acct.termsAcceptances.length, 2);
    assert.deepEqual(acct.termsAcceptances.map((t) => t.version), ["2026-12-10", "2026-12-10"]);
    const view = q(srv.sqlite, "SELECT COUNT(*) AS n FROM evidence_links WHERE case_id=? AND table_name='terms_acceptances'", caseId);
    assert.equal(Number(view[0].n), 0, "CSAM capture embeds the log in the case record; it does not need row flags");
  });
});

describe("app load banner and retry after accepting (client)", () => {
  const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
  test("a non-blocking banner replaces the launch screen, with the approved text", () => {
    assert.ok(app.includes("We updated our Terms — review and agree"));
    assert.match(app, /function termsBannerHtml\(\)/);
    assert.match(app, /data-act="open-terms-accept"/);
    // nothing sends a member to the blocking screen at launch, login, signup, verify or claim
    assert.equal((app.match(/enterTermsAccept\(\)/g) || []).length, 2, "only the function itself and the banner tap call it");
    assert.ok(!/else if \(needsTermsAccept\(state\.me\)\) html = viewTermsAccept\(\)/.test(app), "render must not take over the screen just because terms are pending");
    // the banner is only drawn in the app view and never while the send-time box is up
    assert.match(app, /state\.view !== "app" \|\| state\.termsSendBox\) return ""/);
  });
  test("the full gate screen comes from a blocked action's terms_required, and the action is retried after agreeing", () => {
    assert.match(app, /state\.termsRetry = \{ path, opts \}/);
    assert.match(app, /const retry = state\.termsRetry; state\.termsRetry = null;/);
    assert.match(app, /await api\(retry\.path, retry\.opts\)/);
    assert.match(app, /state\.overlay = ret\.overlay \|\| null; state\.tab = ret\.tab \|\| "home"/);
  });
  test("the banner has styles in the black and neon orange look", () => {
    const css = fs.readFileSync(path.join(__dirname, "..", "public", "styles.css"), "utf8");
    assert.match(css, /\.terms-banner \{[^}]*background: #000;[^}]*rgba\(255,92,0/);
  });
});
