"use strict";

// Utah 13-67-103 (SPEC B): the server refuses every member-to-member communication
// until the member has acknowledged the current no-background-screening notice.
// T01-T29: one test per guarded endpoint (403 + no side effect, ack, then success).
// T30-T41: exempt routes, the ack endpoint, legacy acks, version bump, text hash,
// migration, gate order, notices on /api/me/login/signup, no broadcast on refusal,
// WebSocket inbound frames, route coverage, and the safety text.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const WebSocket = require("ws");

const SN = require("../src/screening-notice");

const ROOT = path.join(__dirname, "..");
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
// A tiny MP4 container header (ftyp box). Enough for the type sniffers; never played.
function fakeMp4(brand) {
  const b = Buffer.alloc(64);
  b.writeUInt32BE(24, 0); b.write("ftyp", 4, "ascii"); b.write(brand || "isom", 8, "ascii");
  b.writeUInt32BE(0x200, 12); b.write("isomiso2", 16, "ascii");
  b.writeUInt32BE(40, 24); b.write("free", 28, "ascii");
  return b;
}

function startServer(extraEnv, opts) {
  const dir = (opts && opts.dir) || fs.mkdtempSync(path.join(os.tmpdir(), "kandi-sn-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const dbPath = path.join(dir, "k.sqlite");
  const env = {
    ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbPath, SEED_ON_BOOT: "0", NODE_ENV: "test",
    INVITE_ONLY: "0", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", FIND_MY_CREW_V2: "1", SCREENING_NOTICE_ENFORCE: "on",
    ...extraEnv,
  };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "KANDI_SELFIE_GATE", "SCREENING_NOTICE_TEST_VERSION"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const args = (opts && opts.preload) ? ["--require", opts.preload, path.join(ROOT, "src", "server.js")] : [path.join(ROOT, "src", "server.js")];
  const child = spawn(process.execPath, args, { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const done = (fn, arg) => { clearInterval(iv); clearTimeout(t); fn(arg); };
    const iv = setInterval(() => { if (/listening on/.test(out)) done(resolve); }, 100);
    child.once("exit", (code) => done(reject, new Error("server exited " + code + ":\n" + out)));
  });
  const exited = new Promise((r) => child.once("exit", r));
  return {
    child, base, dir, dbPath, port, ready, log: () => out,
    halt: async () => { child.kill(); await exited; },
    stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); },
  };
}

function client(base) {
  const jar = new Map();
  const cookie = () => Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
  const keep = (res) => {
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  };
  const call = async (method, url, body) => {
    const headers = { "Content-Type": "application/json" };
    const ck = cookie();
    if (ck) headers.Cookie = ck;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    keep(res);
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  call.form = async (url, fields, files) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields || {})) fd.append(k, String(v));
    for (const [k, f] of Object.entries(files || {})) fd.append(k, new Blob([f.buffer], { type: f.type }), f.name);
    const ck = cookie();
    const res = await fetch(base + url, { method: "POST", headers: ck ? { Cookie: ck } : {}, body: fd });
    keep(res);
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  call.cookie = cookie;
  return call;
}

let seq = 0;
async function signup(base, prefix) {
  const username = (prefix || "sn") + "_" + (++seq) + "_" + Date.now().toString(36).slice(-4);
  const c = client(base);
  const r = await c("POST", "/api/signup", {
    username, password: "test-pass-123", name: "M" + seq, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true,
    homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both",
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: Number(r.data.user.id), username, signup: r.data };
}

function withDb(srv, fn) {
  const db = new DatabaseSync(srv.dbPath);
  db.exec("PRAGMA busy_timeout = 8000");
  try { return fn(db); } finally { db.close(); }
}
const one = (srv, sql, ...args) => withDb(srv, (db) => db.prepare(sql).get(...args));
const count = (srv, sql, ...args) => Number(Object.values(one(srv, sql, ...args) || { c: 0 })[0]);

function match(srv, a, b) {
  const [x, y] = a.id < b.id ? [a.id, b.id] : [b.id, a.id];
  return withDb(srv, (db) => Number(db.prepare(`INSERT INTO matches (a_id, b_id, match_kind) VALUES (?,?,?)`).run(x, y, "friend").lastInsertRowid));
}
function liveEvent(srv, id) {
  const now = Date.now();
  withDb(srv, (db) => db.prepare(`INSERT INTO events (id, name, city, date_label, venue, starts_at, ends_at, event_key, category, status) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(id, "Show " + id, "Salt Lake City", "Tonight", "The Depot", new Date(now - 3600e3).toISOString(), new Date(now + 3 * 3600e3).toISOString(), "key-" + id, "rave", "active"));
  return id;
}
async function goTo(u, evId) {
  const r = await u.c("POST", "/api/events/" + evId + "/going", { going: true });
  assert.equal(r.status, 200, JSON.stringify(r.data));
}
async function ack(u) {
  const r = await u.c("POST", "/api/me/notices", { screening: true, screeningVersion: SN.VERSION });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.notices.screeningNotice.required, false);
}

// The pattern every guarded endpoint follows.
async function guarded(srv, actor, call, snapshot) {
  const before = snapshot();
  let r = await call();
  assert.equal(r.status, 403, "expected 403 before the ack: " + JSON.stringify(r.data));
  assert.equal(r.data.code, "screening_notice_required");
  assert.equal(r.data.notice.version, "v2");
  assert.equal(r.data.notice.text, SN.TEXTS.v2);
  assert.match(r.data.error, /criminal background screening/);
  assert.deepEqual(snapshot(), before, "a refused request must not change anything");
  await ack(actor);
  r = await call();
  assert.ok(r.status >= 200 && r.status < 300, "expected success after the ack, got " + r.status + " " + JSON.stringify(r.data));
  assert.notDeepEqual(snapshot(), before, "the allowed request did its work");
  return r;
}

describe("Utah 13-67-103 screening notice: guarded endpoints (T01-T29)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());

  const chatSnap = (m) => () => count(srv, `SELECT COUNT(*) AS c FROM messages WHERE match_id=?`, m);
  async function chatPair() {
    const a = await signup(srv.base, "cha"); const b = await signup(srv.base, "chb");
    return { a, b, m: match(srv, a, b) };
  }

  test("T01 POST /api/chats/:userId text", async () => {
    const { a, b, m } = await chatPair();
    await guarded(srv, a, () => a.c("POST", "/api/chats/" + b.id, { text: "hey, see you at the rail?" }), chatSnap(m));
  });
  test("T02 POST /api/chats/:userId photo", async () => {
    const { a, b, m } = await chatPair();
    await guarded(srv, a, () => a.c.form("/api/chats/" + b.id, { type: "photo" }, { photo: { buffer: PNG, type: "image/png", name: "p.png" } }),
      () => [chatSnap(m)(), count(srv, `SELECT COUNT(*) AS c FROM chat_files WHERE match_id=?`, m)]);
  });
  test("T03 POST /api/chats/:userId voice", async () => {
    const { a, b, m } = await chatPair();
    await guarded(srv, a, () => a.c.form("/api/chats/" + b.id, { type: "voice", duration: 2 }, { voice: { buffer: fakeMp4("M4A "), type: "audio/mp4", name: "v.m4a" } }),
      () => [chatSnap(m)(), count(srv, `SELECT COUNT(*) AS c FROM chat_files WHERE match_id=?`, m)]);
  });
  test("T04 POST /api/chats/:userId video", async () => {
    const { a, b, m } = await chatPair();
    await guarded(srv, a, () => a.c.form("/api/chats/" + b.id, { type: "video", duration: 2 }, { video: { buffer: fakeMp4("isom"), type: "video/mp4", name: "v.mp4" }, poster: { buffer: PNG, type: "image/png", name: "p.png" } }),
      () => [chatSnap(m)(), count(srv, `SELECT COUNT(*) AS c FROM chat_files WHERE match_id=?`, m)]);
  });
  test("T05 POST /api/chats/:userId music link", async () => {
    const { a, b, m } = await chatPair();
    await guarded(srv, a, () => a.c("POST", "/api/chats/" + b.id, { type: "music", linkUrl: "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC" }), chatSnap(m));
  });
  test("T06 POST /api/chats/:userId/disappear", async () => {
    const { a, b, m } = await chatPair();
    await guarded(srv, a, () => a.c("POST", "/api/chats/" + b.id + "/disappear", { on: true }),
      () => [chatSnap(m)(), one(srv, `SELECT disappear FROM matches WHERE id=?`, m).disappear]);
  });

  async function crew(owner, joinMode) {
    const r = await owner.c("POST", "/api/groups", { name: "Crew " + (++seq), joinMode: joinMode || "public" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return Number((r.data.group && r.data.group.id) || r.data.id);
  }
  test("T07 POST /api/groups/:id/messages", async () => {
    const a = await signup(srv.base, "gma"); const b = await signup(srv.base, "gmb");
    const id = await crew(a);
    withDb(srv, (db) => db.prepare(`INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,?)`).run(id, b.id, "member"));
    await guarded(srv, a, () => a.c("POST", "/api/groups/" + id + "/messages", { text: "meet at the bar" }),
      () => count(srv, `SELECT COUNT(*) AS c FROM crew_messages WHERE crew_id=?`, id));
  });
  test("T08 POST /api/groups/:id/invite", async () => {
    const a = await signup(srv.base, "gia"); const b = await signup(srv.base, "gib");
    const id = await crew(a);
    await guarded(srv, a, () => a.c("POST", "/api/groups/" + id + "/invite", { userId: b.id }),
      () => count(srv, `SELECT COUNT(*) AS c FROM crew_requests WHERE crew_id=?`, id));
  });
  test("T09 POST /api/groups/:id/join (private crew creates a request)", async () => {
    const a = await signup(srv.base, "gja"); const b = await signup(srv.base, "gjb");
    const id = await crew(a, "request");
    await guarded(srv, b, () => b.c("POST", "/api/groups/" + id + "/join", {}),
      () => count(srv, `SELECT COUNT(*) AS c FROM crew_requests WHERE crew_id=?`, id));
  });
  test("T10 POST /api/groups/:id/requests/:rid/accept (admin approving a join)", async () => {
    const a = await signup(srv.base, "gra"); const b = await signup(srv.base, "grb");
    const id = await crew(a, "request");
    const rid = withDb(srv, (db) => Number(db.prepare(`INSERT INTO crew_requests (crew_id, user_id, kind) VALUES (?,?,?)`).run(id, b.id, "join").lastInsertRowid));
    await guarded(srv, a, () => a.c("POST", "/api/groups/" + id + "/requests/" + rid + "/accept", {}),
      () => count(srv, `SELECT COUNT(*) AS c FROM crew_members WHERE crew_id=?`, id));
  });

  function post(owner) {
    return withDb(srv, (db) => Number(db.prepare(`INSERT INTO posts (user_id, caption, created_at) VALUES (?,?,?)`).run(owner.id, "set times", new Date().toISOString()).lastInsertRowid));
  }
  test("T11 POST /api/posts/:id/comments", async () => {
    const a = await signup(srv.base, "pca"); const b = await signup(srv.base, "pcb");
    const p = post(b);
    await guarded(srv, a, () => a.c("POST", "/api/posts/" + p + "/comments", { text: "great set" }),
      () => count(srv, `SELECT COUNT(*) AS c FROM comments WHERE post_id=?`, p));
  });
  test("T12 POST /api/posts/:id/like", async () => {
    const a = await signup(srv.base, "pla"); const b = await signup(srv.base, "plb");
    const p = post(b);
    await guarded(srv, a, () => a.c("POST", "/api/posts/" + p + "/like", {}),
      () => count(srv, `SELECT COUNT(*) AS c FROM post_likes WHERE post_id=?`, p));
  });
  test("T13 POST /api/users/:id/follow", async () => {
    const { a, b } = await chatPair();
    await guarded(srv, a, () => a.c("POST", "/api/users/" + b.id + "/follow", {}),
      () => count(srv, `SELECT COUNT(*) AS c FROM follows WHERE follower_id=? AND following_id=?`, a.id, b.id));
  });
  test("T14 POST /api/stories/:id/reply", async () => {
    const { a, b, m } = await chatPair();
    const s = withDb(srv, (db) => Number(db.prepare(`INSERT INTO stories (user_id, media_id, kind, created_at) VALUES (?,?,?,?)`).run(b.id, "x", "photo", new Date().toISOString()).lastInsertRowid));
    await guarded(srv, a, () => a.c("POST", "/api/stories/" + s + "/reply", { text: "love this" }), chatSnap(m));
  });
  test("T15 POST /api/like (bare)", async () => {
    const a = await signup(srv.base, "lka"); const b = await signup(srv.base, "lkb");
    await guarded(srv, a, () => a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" }),
      () => count(srv, `SELECT COUNT(*) AS c FROM likes WHERE from_id=?`, a.id));
  });
  test("T16 POST /api/like with a typed comment", async () => {
    const a = await signup(srv.base, "lca"); const b = await signup(srv.base, "lcb");
    const r = await guarded(srv, a, () => a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", comment: "your kandi is amazing", mode: "friends" }),
      () => count(srv, `SELECT COUNT(*) AS c FROM likes WHERE from_id=?`, a.id));
    assert.ok(r.status === 200);
    assert.equal(one(srv, `SELECT comment FROM likes WHERE from_id=?`, a.id).comment, "your kandi is amazing");
  });

  async function frReady(u) { await u.c("GET", "/api/friends/requests"); }
  const frSnap = (to) => () => count(srv, `SELECT COUNT(*) AS c FROM friend_requests WHERE to_id=?`, to);
  test("T17 POST /api/friends/request (by user id)", async () => {
    const a = await signup(srv.base, "fra"); const b = await signup(srv.base, "frb");
    await frReady(a);
    await guarded(srv, a, () => a.c("POST", "/api/friends/request", { userId: b.id }), frSnap(b.id));
  });
  test("T18 POST /api/friends/request (by invite code)", async () => {
    const a = await signup(srv.base, "fca"); const b = await signup(srv.base, "fcb");
    await frReady(a);
    const code = "SNT" + String(b.id).padStart(5, "0");
    withDb(srv, (db) => db.prepare(`UPDATE users SET referral_code=? WHERE id=?`).run(code, b.id));
    await guarded(srv, a, () => a.c("POST", "/api/friends/request", { code }), frSnap(b.id));
  });
  test("T19 POST /api/friends/requests/:fromId/respond accept (decline stays open without the ack)", async () => {
    const a = await signup(srv.base, "rsa"); const b = await signup(srv.base, "rsb"); const c = await signup(srv.base, "rsc");
    await frReady(a);
    const ins = (from) => withDb(srv, (db) => db.prepare(`INSERT INTO friend_requests (from_id, to_id, status, created_at) VALUES (?,?,?,?)`).run(from.id, a.id, "pending", new Date().toISOString()));
    ins(b); ins(c);
    // Decline: ends contact, no ack needed.
    const d = await a.c("POST", "/api/friends/requests/" + c.id + "/respond", { accept: false });
    assert.equal(d.status, 200, JSON.stringify(d.data));
    assert.equal(d.data.state, "declined");
    await guarded(srv, a, () => a.c("POST", "/api/friends/requests/" + b.id + "/respond", { accept: true }),
      () => count(srv, `SELECT COUNT(*) AS c FROM matches WHERE (a_id=? AND b_id=?) OR (a_id=? AND b_id=?)`, a.id, b.id, b.id, a.id));
  });
  test("T20 POST /api/friends/scan", async () => {
    const a = await signup(srv.base, "sca"); const b = await signup(srv.base, "scb");
    await frReady(a);
    const code = await b.c("GET", "/api/friend-code");
    assert.equal(code.status, 200, JSON.stringify(code.data));
    await guarded(srv, a, () => a.c("POST", "/api/friends/scan", { payload: code.data.payload }), frSnap(b.id));
  });
  test("T21 POST /api/events/:id/here-now/add", async () => {
    const a = await signup(srv.base, "hna"); const b = await signup(srv.base, "hnb");
    await frReady(a);
    const ev = liveEvent(srv, "sn-hn-" + seq);
    for (const u of [a, b]) { await goTo(u, ev); const r = await u.c("POST", "/api/events/" + ev + "/here-now", { visible: true }); assert.equal(r.status, 200, JSON.stringify(r.data)); }
    await guarded(srv, a, () => a.c("POST", "/api/events/" + ev + "/here-now/add", { userId: b.id }), frSnap(b.id));
  });
  test("T22 POST /api/events/:id/invite", async () => {
    const { a, b, m } = await chatPair();
    const ev = liveEvent(srv, "sn-inv-" + seq);
    await guarded(srv, a, () => a.c("POST", "/api/events/" + ev + "/invite", { userId: b.id }), chatSnap(m));
  });
  test("T23 POST /api/events/invites/:messageId/respond", async () => {
    const { a, b } = await chatPair();
    const ev = liveEvent(srv, "sn-irs-" + seq);
    await ack(a);
    const inv = await a.c("POST", "/api/events/" + ev + "/invite", { userId: b.id });
    assert.equal(inv.status, 200, JSON.stringify(inv.data));
    const mid = inv.data.message.id;
    await guarded(srv, b, () => b.c("POST", "/api/events/invites/" + mid + "/respond", { response: "in" }),
      () => one(srv, `SELECT text FROM messages WHERE id=?`, mid).text);
  });
  test("T24 POST /api/matches/:id/meet", async () => {
    const { a, b, m } = await chatPair();
    const ev = liveEvent(srv, "sn-meet-" + seq);
    await goTo(a, ev); await goTo(b, ev);
    await guarded(srv, a, () => a.c("POST", "/api/matches/" + m + "/meet", { eventId: ev, spot: "left rail", time: "10pm" }),
      () => JSON.stringify(one(srv, `SELECT meet_spot, meet_time FROM matches WHERE id=?`, m)));
  });

  async function tradeSetup() {
    const a = await signup(srv.base, "tra"); const b = await signup(srv.base, "trb");
    const ev = liveEvent(srv, "sn-tr-" + seq);
    await goTo(a, ev); await goTo(b, ev);
    const created = await a.c("POST", "/api/trades/offers", {});
    assert.equal(created.status, 200, JSON.stringify(created.data));
    return { a, b, ev, offer: created.data.offer };
  }
  const tradeSnap = (id) => () => JSON.stringify(one(srv, `SELECT * FROM trade_offers WHERE id=?`, id));
  test("T25 POST /api/trades/offers/:ref/join", async () => {
    const { b, offer } = await tradeSetup();
    await guarded(srv, b, () => b.c("POST", "/api/trades/offers/" + offer.code + "/join", {}), tradeSnap(offer.id));
  });
  test("T26 POST /api/trades/offers/:ref/event", async () => {
    const { a, b, offer } = await tradeSetup();
    await ack(b);
    assert.equal((await b.c("POST", "/api/trades/offers/" + offer.code + "/join", {})).status, 200);
    const ev2 = liveEvent(srv, "sn-tr2-" + seq);
    await guarded(srv, a, () => a.c("POST", "/api/trades/offers/" + offer.id + "/event", { eventId: ev2 }), tradeSnap(offer.id));
  });
  test("T27 POST /api/trades/offers/:ref/ready", async () => {
    const { a, b, offer } = await tradeSetup();
    await ack(b);
    assert.equal((await b.c("POST", "/api/trades/offers/" + offer.code + "/join", {})).status, 200);
    const design = { style: "classic", beads: ["#ff5c00", "#ff8a1a", "#ffc14d", "#fff7f0", "#111111", "#ff3d9a"], word: "PLUR", message: "rail left" };
    await guarded(srv, a, () => a.c("POST", "/api/trades/offers/" + offer.id + "/ready", { design }), tradeSnap(offer.id));
  });

  test("T28 POST /api/show-crew/:eventId/note", async () => {
    const { a, b } = await chatPair();
    const ev = liveEvent(srv, "sn-note-" + seq);
    await goTo(a, ev); await goTo(b, ev);
    await guarded(srv, a, () => a.c("POST", "/api/show-crew/" + ev + "/note", { note: "by the left speaker" }),
      () => withDb(srv, (db) => JSON.stringify(db.prepare(`SELECT * FROM crew_show_status WHERE event_id=? AND user_id=?`).all(ev, a.id))));
  });
  test("T29 POST /api/show-crew/:eventId/pins", async () => {
    const { a, b } = await chatPair();
    const ev = liveEvent(srv, "sn-pin-" + seq);
    await goTo(a, ev); await goTo(b, ev);
    await guarded(srv, a, () => a.c("POST", "/api/show-crew/" + ev + "/pins", { label: "meet here", lat: 40.76, lng: -111.89 }),
      () => withDb(srv, (db) => JSON.stringify(db.prepare(`SELECT * FROM crew_show_pins WHERE event_id=?`).all(ev))));
  });
});

// Every guarded route with placeholder params: the guard answers before the handler.
const ROUTE_CALLS = [
  ["POST", "/api/chats/999999", { text: "x" }],
  ["POST", "/api/chats/999999/disappear", { on: true }],
  ["POST", "/api/groups/999999/messages", { text: "x" }],
  ["POST", "/api/groups/999999/invite", { userId: 1 }],
  ["POST", "/api/groups/999999/join", {}],
  ["POST", "/api/groups/999999/requests/1/accept", {}],
  ["POST", "/api/posts/999999/comments", { text: "x" }],
  ["POST", "/api/posts/999999/like", {}],
  ["POST", "/api/users/999999/follow", {}],
  ["POST", "/api/stories/999999/reply", { text: "x" }],
  ["POST", "/api/like", { userId: 999999 }],
  ["POST", "/api/friends/request", { userId: 999999 }],
  ["POST", "/api/friends/requests/999999/respond", { accept: true }],
  ["POST", "/api/friends/scan", { payload: "x" }],
  ["POST", "/api/events/nope/here-now/add", { userId: 1 }],
  ["POST", "/api/events/nope/invite", { userId: 1 }],
  ["POST", "/api/events/invites/999999/respond", { response: "in" }],
  ["POST", "/api/matches/999999/meet", { spot: "x" }],
  ["POST", "/api/trades/offers/NOPE/join", {}],
  ["POST", "/api/trades/offers/NOPE/event", {}],
  ["POST", "/api/trades/offers/NOPE/ready", {}],
  ["POST", "/api/show-crew/nope/note", { note: "x" }],
  ["POST", "/api/show-crew/nope/pins", { label: "x" }],
];

describe("Utah 13-67-103 screening notice: rules (T30-T41)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());

  test("T30 exempt routes still work without the ack", async () => {
    const a = await signup(srv.base, "exa"); const b = await signup(srv.base, "exb"); const c = await signup(srv.base, "exc");
    const d = await signup(srv.base, "exd"); const e = await signup(srv.base, "exe");
    match(srv, a, b); match(srv, a, c);
    const ev = liveEvent(srv, "sn-ex-" + seq);
    const okish = (r, what) => {
      assert.notEqual(r.data && r.data.code, "screening_notice_required", what + " must not need the notice");
      assert.ok(r.status >= 200 && r.status < 300, what + ": " + r.status + " " + JSON.stringify(r.data));
    };
    okish(await a.c("PUT", "/api/me", { bio: "here for the bass" }), "profile edit");
    okish(await a.c.form("/api/posts", { caption: "golden hour" }, { photo: { buffer: PNG, type: "image/png", name: "p.png" } }), "post a photo");
    await goTo(a, ev); await goTo(b, ev);
    okish(await a.c("POST", "/api/events/" + ev + "/here-now", { visible: true }), "here-now visibility");
    okish(await a.c("POST", "/api/show-crew/" + ev + "/location", { lat: 40.76, lng: -111.89, accuracy: 10 }), "location share");
    okish(await a.c("POST", "/api/show-crew/" + ev + "/lost", { note: "lost by the bar" }), "I'm lost ping");
    const sb = await a.c("POST", "/api/safety", { scheduleKind: "interval", intervalMinutes: 120, buddyIds: [b.id], eventId: ev, locationNote: "rail" });
    okish(sb, "Safety Buddy start");
    okish(await a.c("POST", "/api/safety/" + sb.data.check.id + "/checkin", { locationNote: "still here" }), "Safety Buddy check-in");
    okish(await a.c("POST", "/api/pass", { userId: d.id }), "pass");
    okish(await a.c("POST", "/api/report", { userId: e.id, reason: "Fake or misleading" }), "report");
    okish(await a.c("POST", "/api/report/misconduct", { username: e.username, details: "asked me for money" }), "report misconduct");
    okish(await a.c("POST", "/api/block", { userId: c.id }), "block");
    okish(await a.c("POST", "/api/matches/" + b.id + "/unmatch", {}), "unmatch");
    okish(await a.c("POST", "/api/logout", {}), "logout");
    okish(await d.c("DELETE", "/api/account", { username: d.username, confirm: "DELETE" }), "delete account");
    assert.equal(one(srv, `SELECT screening_notice_at AS at FROM users WHERE id=?`, a.id).at, null, "nothing above acknowledged the notice");
  });

  test("T31 ack endpoint: wrong version 409 with the current notice; right version stores time, version and an audit row", async () => {
    const u = await signup(srv.base, "ack");
    let r = await u.c("POST", "/api/me/notices", { screening: true, screeningVersion: "v0" });
    assert.equal(r.status, 409);
    assert.equal(r.data.notice.version, "v2");
    assert.equal(r.data.notice.text, SN.TEXTS.v2);
    assert.equal(one(srv, `SELECT screening_notice_at AS at FROM users WHERE id=?`, u.id).at, null, "nothing stored on a mismatch");
    assert.equal(count(srv, `SELECT COUNT(*) AS c FROM screening_notice_acks WHERE user_id=?`, u.id), 0);
    r = await u.c("POST", "/api/me/notices", { screening: true, screeningVersion: "v2", clientBuild: "web test" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const row = one(srv, `SELECT screening_notice_at AS at, screening_notice_version AS v FROM users WHERE id=?`, u.id);
    assert.ok(row.at);
    assert.equal(row.v, "v2");
    const audit = one(srv, `SELECT * FROM screening_notice_acks WHERE user_id=?`, u.id);
    assert.equal(audit.version, "v2");
    assert.equal(audit.text_sha256, SN.sha256(SN.TEXTS.v2));
    assert.equal(audit.client_build, "web test");
    assert.ok(audit.acked_at);
  });

  test("T32 legacy ack ({screening:true}, no version) is stored as v1 and no longer satisfies the guard (v2 is current)", async () => {
    const a = await signup(srv.base, "lga"); const b = await signup(srv.base, "lgb");
    const m = match(srv, a, b);
    assert.equal((await a.c("POST", "/api/chats/" + b.id, { text: "hi" })).status, 403);
    const r = await a.c("POST", "/api/me/notices", { screening: true });
    assert.equal(r.status, 200);
    assert.equal(one(srv, `SELECT screening_notice_version AS v FROM users WHERE id=?`, a.id).v, "v1");
    assert.match(one(srv, `SELECT client_build AS b FROM screening_notice_acks WHERE user_id=?`, a.id).b, /^legacy/);
    const again = await a.c("POST", "/api/chats/" + b.id, { text: "hi" });
    assert.equal(again.status, 403);
    assert.equal(again.data.code, "screening_notice_required");
    assert.equal(count(srv, `SELECT COUNT(*) AS c FROM messages WHERE match_id=?`, m), 0);
    assert.equal((await a.c("POST", "/api/me/notices", { screening: true, screeningVersion: "v2" })).status, 200);
    assert.equal((await a.c("POST", "/api/chats/" + b.id, { text: "hi" })).status, 200);
    assert.equal(count(srv, `SELECT COUNT(*) AS c FROM messages WHERE match_id=?`, m), 1);
  });

  test("T33 version bump: v1 acks are asked again on every guarded route; re-ack works; legacy acks don't satisfy v2", async () => {
    const own = startServer();
    await own.ready;
    let a;
    try {
      a = await signup(own.base, "bump");
      await ack(a);
      for (const [m, url, body] of ROUTE_CALLS) {
        const r = await a.c(m, url, body);
        assert.notEqual(r.data.code, "screening_notice_required", url + " passes with a v1 ack under v1");
      }
    } finally { await own.halt(); }
    const v2 = startServer({ SCREENING_NOTICE_TEST_VERSION: "v3" }, { dir: own.dir });
    await v2.ready;
    try {
      const c = client(v2.base);
      assert.equal((await c("POST", "/api/login", { username: a.username, password: "test-pass-123" })).status, 200);
      const me = await c("GET", "/api/me");
      assert.equal(me.data.user.notices.screeningNotice.version, "v3");
      assert.equal(me.data.user.notices.screeningNotice.required, true);
      for (const [m, url, body] of ROUTE_CALLS) {
        const r = await c(m, url, body);
        assert.equal(r.status, 403, url);
        assert.equal(r.data.code, "screening_notice_required", url);
        assert.equal(r.data.notice.version, "v3", url);
      }
      assert.equal((await c("POST", "/api/me/notices", { screening: true })).status, 200, "legacy ack accepted");
      assert.equal((await c("POST", "/api/chats/999999", { text: "x" })).data.code, "screening_notice_required", "legacy ack is v1, not v3");
      assert.equal((await c("POST", "/api/me/notices", { screening: true, screeningVersion: "v2" })).status, 409, "stale version refused");
      assert.equal((await c("POST", "/api/me/notices", { screening: true, screeningVersion: "v3" })).status, 200);
      for (const [m, url, body] of ROUTE_CALLS) {
        const r = await c(m, url, body);
        assert.notEqual(r.data.code, "screening_notice_required", url + " passes after the v3 ack");
      }
    } finally { v2.stop(); }
  });

  test("T34 text/version hash: TEXT can't change without a new VERSION", () => {
    for (const [v, text] of Object.entries(SN.TEXTS)) {
      assert.ok(SN.TEXT_SHA256[v], "missing stored hash for " + v);
      assert.equal(SN.sha256(text), SN.TEXT_SHA256[v], "the text for " + v + " changed; give it a new VERSION and hash");
    }
    assert.equal(SN.sha256(SN.TEXT), SN.TEXT_SHA256[SN.BASE_VERSION]);
    assert.equal(SN.BASE_VERSION, "v2");
  });

  test("T35 migration: existing acks become v1 with one backfill audit row; no ack stays empty; re-run is a no-op", async () => {
    const own = startServer();
    await own.ready;
    let had, none;
    try {
      had = await signup(own.base, "mig1");
      none = await signup(own.base, "mig2");
    } finally { await own.halt(); }
    withDb(own, (db) => db.prepare(`UPDATE users SET screening_notice_at=?, screening_notice_version=NULL WHERE id=?`).run("2026-12-02T15:00:00.000Z", had.id));
    for (let i = 0; i < 2; i++) {
      const s = startServer({}, { dir: own.dir });
      await s.ready;
      await s.halt();
      const u1 = one(own, `SELECT screening_notice_at AS at, screening_notice_version AS v FROM users WHERE id=?`, had.id);
      assert.equal(u1.v, "v1");
      assert.equal(u1.at, "2026-12-02T15:00:00.000Z", "original ack time kept");
      const rows = withDb(own, (db) => db.prepare(`SELECT * FROM screening_notice_acks WHERE user_id=?`).all(had.id));
      assert.equal(rows.length, 1, "exactly one backfill row after run " + (i + 1));
      assert.equal(rows[0].client_build, "backfill");
      assert.equal(rows[0].acked_at, "2026-12-02T15:00:00.000Z");
      assert.equal(rows[0].text_sha256, SN.sha256(SN.TEXTS.v1));
      const u2 = one(own, `SELECT screening_notice_at AS at, screening_notice_version AS v FROM users WHERE id=?`, none.id);
      assert.equal(u2.at, null); assert.equal(u2.v, null);
    }
    fs.rmSync(own.dir, { recursive: true, force: true });
  });

  test("T36 gate order: selfie_required before the notice; account_on_hold before the notice", async () => {
    const a = await signup(srv.base, "ord1"); const b = await signup(srv.base, "ord2");
    match(srv, a, b);
    withDb(srv, (db) => db.prepare(`UPDATE users SET verification_gate=1 WHERE id=?`).run(a.id));
    let r = await a.c("POST", "/api/like", { userId: b.id, mode: "friends" });
    assert.equal(r.data.code, "selfie_required", JSON.stringify(r.data));
    r = await a.c("POST", "/api/chats/" + b.id, { text: "hi" });
    assert.equal(r.data.code, "selfie_required", JSON.stringify(r.data));
    // Spec A's protective hold (users.hold_at). Add the column if Spec A hasn't yet.
    const h = await signup(srv.base, "ord3");
    withDb(srv, (db) => {
      try { db.exec(`ALTER TABLE users ADD COLUMN hold_at TEXT`); } catch (_) { /* exists */ }
      db.prepare(`UPDATE users SET hold_at=? WHERE id=?`).run(new Date().toISOString(), h.id);
    });
    for (const [m, url, body] of ROUTE_CALLS) {
      r = await h.c(m, url, body);
      assert.equal(r.status, 403, url);
      assert.equal(r.data.code, "account_on_hold", url);
    }
    withDb(srv, (db) => db.prepare(`UPDATE users SET hold_at=NULL WHERE id=?`).run(h.id));
    r = await h.c("POST", "/api/chats/" + b.id, { text: "hi" });
    assert.equal(r.data.code, "screening_notice_required");
  });

  test("T37 /api/me, login and signup carry notices.screeningNotice with the server's text and required flag", async () => {
    const u = await signup(srv.base, "nt");
    const check = (n, required) => {
      assert.equal(n.screeningNotice.version, "v2");
      assert.equal(n.screeningNotice.text, SN.TEXTS.v2);
      assert.equal(n.screeningNotice.required, required);
    };
    check(u.signup.user.notices, true);
    check((await u.c("GET", "/api/me")).data.user.notices, true);
    await ack(u);
    check((await u.c("GET", "/api/me")).data.user.notices, false);
    const c = client(srv.base);
    const r = await c("POST", "/api/login", { username: u.username, password: "test-pass-123" });
    assert.equal(r.status, 200);
    check(r.data.user.notices, false);
  });

  function socket(u) {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(srv.base.replace("http", "ws") + "/ws", { headers: { Cookie: u.c.cookie() } });
      const frames = [];
      ws.on("message", (d) => { try { frames.push(JSON.parse(String(d))); } catch (_) {} });
      ws.on("error", reject);
      const t = setInterval(() => { if (frames.some((f) => f.type === "hello")) { clearInterval(t); resolve({ ws, frames }); } }, 25);
    });
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  test("T38 a refused request sends no broadcast frame to the other member", async () => {
    const a = await signup(srv.base, "bca"); const b = await signup(srv.base, "bcb");
    match(srv, a, b);
    const { ws, frames } = await socket(b);
    try {
      assert.equal((await a.c("POST", "/api/chats/" + b.id, { text: "hi" })).status, 403);
      assert.equal((await a.c("POST", "/api/like", { userId: b.id, comment: "hey", mode: "friends" })).status, 403);
      assert.equal((await a.c("POST", "/api/chats/" + b.id + "/disappear", { on: true })).status, 403);
      await wait(400);
      assert.deepEqual(frames.filter((f) => f.type !== "hello"), [], "no frames reach the other member");
      assert.equal(count(srv, `SELECT COUNT(*) AS c FROM likes WHERE from_id=?`, a.id), 0);
      await ack(a);
      assert.equal((await a.c("POST", "/api/chats/" + b.id, { text: "hi" })).status, 200);
      await wait(300);
      assert.ok(frames.some((f) => f.type === "message"), "after the ack the message is delivered");
    } finally { ws.close(); }
  });

  test("T39 WebSocket ignores any inbound frame except visibility", async () => {
    const a = await signup(srv.base, "wsa"); const b = await signup(srv.base, "wsb");
    const m = match(srv, a, b);
    const sa = await socket(a); const sb = await socket(b);
    try {
      for (const f of [{ type: "message", matchId: m, to: b.id, text: "sneaky" }, { type: "chat", userId: b.id, text: "sneaky" }, { type: "crew-message", crewId: 1, text: "x" }, { type: "visibility", visible: true }]) {
        sa.ws.send(JSON.stringify(f));
      }
      await wait(400);
      assert.deepEqual(sb.frames.filter((f) => f.type !== "hello"), []);
      assert.equal(count(srv, `SELECT COUNT(*) AS c FROM messages WHERE match_id=?`, m), 0);
      assert.equal(sa.ws.readyState, WebSocket.OPEN);
    } finally { sa.ws.close(); sb.ws.close(); }
  });

  test("T40 route coverage: every non-GET /api route is guarded or on the exempt list with a reason", async () => {
    const dumpPath = path.join(os.tmpdir(), "kandi-routes-" + process.pid + "-" + Date.now() + ".json");
    const s = startServer({ ROUTE_DUMP_PATH: dumpPath }, { preload: path.join(__dirname, "route-dump-preload.js") });
    await s.ready;
    let routes;
    try {
      for (let i = 0; i < 50 && !fs.existsSync(dumpPath); i++) await wait(100);
      routes = JSON.parse(fs.readFileSync(dumpPath, "utf8"));
    } finally { s.stop(); try { fs.unlinkSync(dumpPath); } catch (_) {} }
    const api = routes.filter((r) => r.path.startsWith("/api") && r.method !== "GET" && r.method !== "HEAD");
    assert.ok(api.length > 100, "found the routes (" + api.length + ")");
    const problems = [];
    for (const r of api) {
      const key = r.method + " " + r.path;
      const exempt = Object.prototype.hasOwnProperty.call(SN.EXEMPT, key);
      if (r.guarded && exempt) problems.push("both guarded and exempt: " + key);
      if (!r.guarded && !exempt) problems.push("neither guarded nor exempt: " + key);
      if (exempt && !String(SN.EXEMPT[key] || "").trim()) problems.push("exempt without a reason: " + key);
    }
    for (const key of SN.GUARDED) {
      const [method, p] = key.split(" ");
      const r = api.find((x) => x.method === method && x.path === p);
      if (!r) problems.push("guarded route missing: " + key);
      else if (!r.guarded) problems.push("guarded route lost its guard: " + key);
    }
    assert.deepEqual(problems, []);
    assert.equal(SN.GUARDED.length, 23);
    assert.equal(api.filter((r) => r.guarded).length, 23, "exactly the 23 B.3 routes are guarded");
  });

  test("T40b sendRequest checks the notice itself, for any future caller", async () => {
    const prev = process.env.SCREENING_NOTICE_ENFORCE;
    process.env.SCREENING_NOTICE_ENFORCE = "on"; // npm test turns it off for the older suites
    after(() => { if (prev == null) delete process.env.SCREENING_NOTICE_ENFORCE; else process.env.SCREENING_NOTICE_ENFORCE = prev; });
    const { installFriendRequests } = require("../src/friend-requests");
    const noop = () => {};
    const fr = installFriendRequests({ app: { get: noop, post: noop, delete: noop }, getDb: () => null, auth: noop, publicUser: (u) => u, blockedSet: async () => new Set(), broadcastToUser: noop, blockIfSelfieRequired: () => false });
    const out = await fr.sendRequest({ id: 1, screening_notice_at: null, screening_notice_version: null }, 2);
    assert.equal(out.status, 403);
    assert.equal(out.body.code, "screening_notice_required");
    const held = await fr.sendRequest({ id: 1, hold_at: "2026-12-08T00:00:00Z", screening_notice_at: "x", screening_notice_version: "v1" }, 2);
    assert.equal(held.body.code, "account_on_hold");
  });

  test("T41 safety text unchanged: safety page, terms and the notice agree; v1 is today's live text", () => {
    const key = "Raveheart does not conduct criminal background screening of its members";
    const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");
    assert.ok(SN.TEXTS.v1.startsWith(key));
    assert.ok(SN.TEXTS.v2.startsWith(key), "v2 keeps the Utah 13-67-103 disclosure sentence first");
    assert.ok(read("public/safety.html").includes(key.toUpperCase() + "."), "safety page shows it in bold capitals (Dec 10 2026)");
    assert.ok(read("public/terms.html").includes(key));
    const live = /const NO_SCREENING_NOTICE = "([^"]+)";/.exec(read("public/app.js"));
    assert.ok(live, "client fallback constant present");
    assert.equal(live[1], SN.TEXTS.v2, "v2 is exactly the live client text");
    assert.equal(SN.TEXTS.v1, "Raveheart does not conduct criminal background screening of its members. We don't run criminal record or sex offender registry checks on anyone, so a selfie badge is not a background check.");
  });
});
