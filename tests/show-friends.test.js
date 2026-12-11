"use strict";

// Add a friend at a show: Scan to add (personal QR code) and Here now.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");

const SF = require("../src/show-friends");
const { nextSixAm } = require("../src/event-end");

const H = 3600e3;

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-sf-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const dbPath = path.join(dir, "k.sqlite");
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbPath, SEED_ON_BOOT: "0", NODE_ENV: "test", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL", "KANDI_SELFIE_GATE"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const done = (fn, arg) => { clearInterval(iv); clearTimeout(t); fn(arg); };
    const iv = setInterval(() => { if (/listening on/.test(out)) done(resolve); }, 100);
    child.once("exit", (code) => done(reject, new Error("server exited " + code + ":\n" + out)));
  });
  return { child, base, dir, dbPath, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const ck = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (ck) headers.Cookie = ck;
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

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", {
    username, password: "test-pass-123", name: username.replace(/^./, (ch) => ch.toUpperCase()),
    age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "friends",
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, name: r.data.user.name };
}

function withDb(srv, fn) {
  const db = new DatabaseSync(srv.dbPath);
  db.exec("PRAGMA busy_timeout = 8000");
  try { return fn(db); } finally { db.close(); }
}

function addEvent(srv, id, { startsAt, endsAt = "", timeTba = 0 } = {}) {
  withDb(srv, (db) => {
    db.prepare(`INSERT INTO events (id, name, city, date_label, venue, starts_at, ends_at, time_tba, event_key, category, status) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(id, "Show " + id, "Salt Lake City", "Tonight", "Venue " + id, startsAt == null ? "" : startsAt, endsAt, timeTba, "key-" + id, "rave", "active");
  });
}

describe("friend code payload", () => {
  test("only RAVEHEART-FRIEND: text (or a bare code) is accepted, never a URL", () => {
    assert.equal(SF.parseFriendPayload("RAVEHEART-FRIEND:ABCDEFGH23"), "ABCDEFGH23");
    assert.equal(SF.parseFriendPayload("raveheart-friend:abcdefgh23"), "ABCDEFGH23");
    assert.equal(SF.parseFriendPayload("ABCDEFGH23"), "ABCDEFGH23");
    assert.equal(SF.parseFriendPayload("https://raveheart.app/join/ABCDEFGH23"), null);
    assert.equal(SF.parseFriendPayload("KANDI-TRADE:ABCDEFGH23"), null);
    assert.equal(SF.parseFriendPayload("RAVEHEART-FRIEND:SHORT"), null);
    assert.equal(SF.parseFriendPayload("RAVEHEART-FRIEND:ABCDEFGH01"), null, "0 and 1 aren't in the alphabet");
    assert.equal(SF.qrPayload("ABCDEFGH23"), "RAVEHEART-FRIEND:ABCDEFGH23");
    assert.ok(!/^https?:/i.test(SF.qrPayload("ABCDEFGH23")), "the QR is not a link");
  });

  test("the client parser agrees and ignores other QR codes", () => {
    const sandbox = { window: {}, document: {}, navigator: {}, console, Intl, Date, Math, String, Number };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "public", "show-friends.js"), "utf8"), sandbox);
    const P = sandbox.KandiShowFriends.parsePayload;
    assert.equal(P("RAVEHEART-FRIEND:ABCDEFGH23"), "RAVEHEART-FRIEND:ABCDEFGH23");
    assert.equal(P("https://example.com"), null);
    assert.equal(P("KANDI-TRADE:ABC123"), null);
  });
});

describe("Here now window (when visibility ends)", () => {
  test("timed show: opens 2 h before start, ends at the show's end time", () => {
    const now = Date.parse("2026-12-12T03:00:00Z");
    const ev = { starts_at: "2026-12-12T04:00:00Z", ends_at: "2026-12-12T09:00:00Z" };
    const w = SF.hereNowWindow(ev, now);
    assert.equal(w.from, Date.parse("2026-12-12T02:00:00Z"));
    assert.equal(w.until, Date.parse("2026-12-12T09:00:00Z"));
  });
  test("no end time: start + 8 hours (same rule as everywhere else)", () => {
    const w = SF.hereNowWindow({ starts_at: "2026-12-12T04:00:00Z" }, Date.parse("2026-12-12T05:00:00Z"));
    assert.equal(w.until, Date.parse("2026-12-12T12:00:00Z"));
  });
  test("time-TBA date: opens 6 AM MT that day, ends 6 AM MT the next morning", () => {
    const w = SF.hereNowWindow({ starts_at: "2026-12-12", time_tba: 1 }, Date.parse("2026-12-12T20:00:00Z"));
    assert.equal(w.from, Date.parse("2026-12-12T13:00:00Z"));
    assert.equal(w.until, Date.parse("2026-12-13T13:00:00Z"));
  });
  test("no start or end at all: open now, ends at the next 6 AM MT", () => {
    const now = Date.parse("2026-12-12T05:00:00Z");
    const w = SF.hereNowWindow({}, now);
    assert.equal(w.from, null);
    assert.equal(w.until, nextSixAm(now));
  });
  test("status: not yet / open / ended", () => {
    const ev = { starts_at: "2026-12-12T04:00:00Z", ends_at: "2026-12-12T09:00:00Z" };
    assert.equal(SF.hereNowStatus(ev, Date.parse("2026-12-11T20:00:00Z")).reason, "not_yet");
    assert.equal(SF.hereNowStatus(ev, Date.parse("2026-12-12T05:00:00Z")).open, true);
    assert.equal(SF.hereNowStatus(ev, Date.parse("2026-12-12T09:00:01Z")).reason, "ended");
  });
});

describe("Scan to add and Here now (server)", () => {
  let srv;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", SEED_ON_BOOT: "0" });
    await srv.ready;
  });
  after(() => { srv && srv.stop(); });

  test("every member gets a stable code; scanning sends a request and returns name + photo", async () => {
    const a = await signup(srv.base, "sf_ari");
    const b = await signup(srv.base, "sf_bea");
    const c1 = await a.c("GET", "/api/friend-code");
    assert.equal(c1.status, 200);
    assert.match(c1.data.payload, /^RAVEHEART-FRIEND:[2-9A-HJ-NP-Z]{10}$/);
    const c2 = await a.c("GET", "/api/friend-code");
    assert.equal(c2.data.code, c1.data.code, "the code stays the same until reset");
    const r = await b.c("POST", "/api/friends/scan", { payload: c1.data.payload });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.state, "pending_out");
    assert.equal(r.data.person.id, a.id);
    assert.equal(r.data.person.name, "Sf_ari");
    assert.ok(Array.isArray(r.data.person.photos));
    const reqs = await a.c("GET", "/api/friends/requests");
    assert.equal(reqs.data.incoming.length, 1);
    assert.equal(reqs.data.incoming[0].from.id, b.id);
    // A scans B back: that accepts.
    const bCode = await b.c("GET", "/api/friend-code");
    const back = await a.c("POST", "/api/friends/scan", { payload: bCode.data.payload });
    assert.equal(back.data.state, "matched");
  });

  test("your own code, junk and other QR codes are refused", async () => {
    const a = await signup(srv.base, "sf_own");
    const mine = await a.c("GET", "/api/friend-code");
    let r = await a.c("POST", "/api/friends/scan", { payload: mine.data.payload });
    assert.equal(r.status, 400);
    r = await a.c("POST", "/api/friends/scan", { payload: "https://raveheart.app/join/ABCD" });
    assert.equal(r.status, 400);
    r = await a.c("POST", "/api/friends/scan", { payload: "RAVEHEART-FRIEND:ZZZZZZZZZZ" });
    assert.equal(r.status, 404);
  });

  test("reset makes a new code and the old one stops working", async () => {
    const a = await signup(srv.base, "sf_reset");
    const b = await signup(srv.base, "sf_resetb");
    const old = await a.c("GET", "/api/friend-code");
    const fresh = await a.c("POST", "/api/friend-code/reset", {});
    assert.equal(fresh.status, 200);
    assert.notEqual(fresh.data.code, old.data.code);
    let r = await b.c("POST", "/api/friends/scan", { payload: old.data.payload });
    assert.equal(r.status, 404);
    assert.equal(r.data.code, "invalid_code");
    r = await b.c("POST", "/api/friends/scan", { payload: fresh.data.payload });
    assert.equal(r.status, 200);
    assert.equal(r.data.state, "pending_out");
  });

  test("blocks work both ways for scanning", async () => {
    const a = await signup(srv.base, "sf_blk_a");
    const b = await signup(srv.base, "sf_blk_b");
    await a.c("POST", "/api/block", { userId: b.id });
    const aCode = await a.c("GET", "/api/friend-code");
    const bCode = await b.c("GET", "/api/friend-code");
    let r = await b.c("POST", "/api/friends/scan", { payload: aCode.data.payload });
    assert.equal(r.status, 404, "the blocked person can't add the blocker");
    r = await a.c("POST", "/api/friends/scan", { payload: bCode.data.payload });
    assert.equal(r.status, 404, "the blocker can't add the blocked person either");
  });

  test("under-18 accounts can't be added by scan", async () => {
    const a = await signup(srv.base, "sf_teen");
    const b = await signup(srv.base, "sf_adult");
    const aCode = await a.c("GET", "/api/friend-code");
    withDb(srv, (db) => db.prepare(`UPDATE users SET age=17 WHERE id=?`).run(a.id));
    const r = await b.c("POST", "/api/friends/scan", { payload: aCode.data.payload });
    assert.equal(r.status, 404);
  });

  test("Here now: off by default, must be going, mutual opt-in, no location", async () => {
    const now = Date.now();
    addEvent(srv, "hn-1", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    const a = await signup(srv.base, "sf_hn_a");
    const b = await signup(srv.base, "sf_hn_b");
    const c = await signup(srv.base, "sf_hn_c");

    let r = await a.c("GET", "/api/events/hn-1/here-now");
    assert.equal(r.status, 200);
    assert.equal(r.data.going, false);
    assert.equal(r.data.visible, false);
    r = await a.c("POST", "/api/events/hn-1/here-now", { visible: true });
    assert.equal(r.status, 409, "you have to say I'm going first");

    for (const u of [a, b, c]) assert.equal((await u.c("POST", "/api/events/hn-1/going", { going: true })).status, 200);
    r = await a.c("GET", "/api/events/hn-1/here-now");
    assert.equal(r.data.going, true);
    assert.equal(r.data.open, true);
    assert.equal(r.data.visible, false, "visibility defaults to off");
    assert.deepEqual(r.data.people, []);

    // B opts in; A (not visible) still sees nobody.
    r = await b.c("POST", "/api/events/hn-1/here-now", { visible: true });
    assert.equal(r.status, 200);
    assert.equal(Date.parse(r.data.visibleUntil), Date.parse(new Date(now + 4 * H).toISOString()), "visible until the show's end");
    r = await a.c("GET", "/api/events/hn-1/here-now");
    assert.deepEqual(r.data.people, [], "you have to be visible to see the list");

    // A opts in: A sees B, not C (going but not opted in).
    await a.c("POST", "/api/events/hn-1/here-now", { visible: true });
    r = await a.c("GET", "/api/events/hn-1/here-now");
    assert.deepEqual(r.data.people.map((p) => p.id), [b.id]);
    const p = r.data.people[0];
    assert.equal(p.here, "Here at this show");
    assert.equal(p.state, "can_add");
    const raw = JSON.stringify(r.data);
    for (const k of ["lat", "lng", "meetupSpot", "distance", "note", "address"]) assert.ok(!raw.includes('"' + k + '"'), "no " + k + " in the payload");

    // Add from the list.
    r = await a.c("POST", "/api/events/hn-1/here-now/add", { userId: b.id });
    assert.equal(r.status, 200);
    assert.equal(r.data.state, "pending_out");
    // Can't add someone who isn't visible.
    r = await a.c("POST", "/api/events/hn-1/here-now/add", { userId: c.id });
    assert.equal(r.status, 404);

    // Turning it off hides you right away.
    await b.c("POST", "/api/events/hn-1/here-now", { visible: false });
    r = await a.c("GET", "/api/events/hn-1/here-now");
    assert.deepEqual(r.data.people, []);
  });

  test("Here now respects blocks in both directions", async () => {
    const now = Date.now();
    addEvent(srv, "hn-blk", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    const a = await signup(srv.base, "sf_hb_a");
    const b = await signup(srv.base, "sf_hb_b");
    for (const u of [a, b]) {
      await u.c("POST", "/api/events/hn-blk/going", { going: true });
      await u.c("POST", "/api/events/hn-blk/here-now", { visible: true });
    }
    assert.equal((await a.c("GET", "/api/events/hn-blk/here-now")).data.people.length, 1);
    await b.c("POST", "/api/block", { userId: a.id });
    assert.deepEqual((await a.c("GET", "/api/events/hn-blk/here-now")).data.people, [], "blocked person doesn't see the blocker");
    assert.deepEqual((await b.c("GET", "/api/events/hn-blk/here-now")).data.people, [], "blocker doesn't see the blocked person");
    const r = await a.c("POST", "/api/events/hn-blk/here-now/add", { userId: b.id });
    assert.equal(r.status, 404);
  });

  test("Here now ends automatically when the show ends, and can't start after", async () => {
    const now = Date.now();
    addEvent(srv, "hn-end", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    addEvent(srv, "hn-over", { startsAt: new Date(now - 10 * H).toISOString(), endsAt: new Date(now - H).toISOString() });
    addEvent(srv, "hn-later", { startsAt: new Date(now + 30 * H).toISOString() });
    const a = await signup(srv.base, "sf_he_a");
    const b = await signup(srv.base, "sf_he_b");
    for (const u of [a, b]) {
      await u.c("POST", "/api/events/hn-end/going", { going: true });
      await u.c("POST", "/api/events/hn-end/here-now", { visible: true });
    }
    assert.equal((await a.c("GET", "/api/events/hn-end/here-now")).data.people.length, 1);
    // The show's end time moves into the past (e.g. an admin fixes ends_at).
    withDb(srv, (db) => db.prepare(`UPDATE events SET ends_at=? WHERE id=?`).run(new Date(Date.now() - 60000).toISOString(), "hn-end"));
    let r = await a.c("GET", "/api/events/hn-end/here-now");
    assert.equal(r.data.open, false);
    assert.equal(r.data.reason, "ended");
    assert.equal(r.data.visible, false);
    assert.deepEqual(r.data.people, []);

    // Stored expiry in the past also hides you even if the show runs on.
    addEvent(srv, "hn-exp", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    for (const u of [a, b]) {
      await u.c("POST", "/api/events/hn-exp/going", { going: true });
      await u.c("POST", "/api/events/hn-exp/here-now", { visible: true });
    }
    withDb(srv, (db) => db.prepare(`UPDATE here_now SET visible_until=? WHERE user_id=? AND event_id=?`).run(new Date(Date.now() - 1000).toISOString(), b.id, "hn-exp"));
    assert.deepEqual((await a.c("GET", "/api/events/hn-exp/here-now")).data.people, []);

    // Ended show: can't turn it on.
    r = await a.c("POST", "/api/events/hn-over/here-now", { visible: true });
    assert.equal(r.status, 410);
    // Show more than 2 hours away: not open yet.
    await a.c("POST", "/api/events/hn-later/going", { going: true });
    r = await a.c("GET", "/api/events/hn-later/here-now");
    assert.equal(r.data.open, false);
    assert.equal(r.data.reason, "not_yet");
    r = await a.c("POST", "/api/events/hn-later/here-now", { visible: true });
    assert.equal(r.status, 409);
  });

  test("leaving the show (un-RSVP) turns Here now off", async () => {
    const now = Date.now();
    addEvent(srv, "hn-leave", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    const a = await signup(srv.base, "sf_hl_a");
    const b = await signup(srv.base, "sf_hl_b");
    for (const u of [a, b]) {
      await u.c("POST", "/api/events/hn-leave/going", { going: true });
      await u.c("POST", "/api/events/hn-leave/here-now", { visible: true });
    }
    await b.c("POST", "/api/events/hn-leave/going", { going: false });
    assert.deepEqual((await a.c("GET", "/api/events/hn-leave/here-now")).data.people, []);
    await b.c("POST", "/api/events/hn-leave/going", { going: true });
    assert.deepEqual((await a.c("GET", "/api/events/hn-leave/here-now")).data.people, [], "going again doesn't silently turn it back on");
    const left = withDb(srv, (db) => db.prepare(`SELECT COUNT(*) AS n FROM here_now WHERE user_id=?`).get(b.id));
    assert.equal(Number(left.n), 0);
  });

  test("dating-only members appear in Here now, can be added, and the other side sees and answers the request", async () => {
    const now = Date.now();
    addEvent(srv, "hn-date", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    const signupIntent = async (username, intent) => {
      const c = client(srv.base);
      const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: intent });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      return { c, id: r.data.user.id };
    };
    const a = await signupIntent("sf_dt_a", "dating");
    const b = await signupIntent("sf_dt_b", "dating");
    const f = await signupIntent("sf_dt_f", "friends");
    // A's Show me filter would hide B in the friends mode; Here now must ignore it.
    withDb(srv, (db) => {
      db.prepare(`UPDATE users SET gender='woman', interested_in='["woman"]' WHERE id=?`).run(a.id);
      db.prepare(`UPDATE users SET gender='man', interested_in='["man"]' WHERE id=?`).run(b.id);
    });
    for (const u of [a, b, f]) {
      await u.c("POST", "/api/events/hn-date/going", { going: true });
      await u.c("POST", "/api/events/hn-date/here-now", { visible: true });
    }
    // The old rule still holds for Scan to add: dating-only members aren't reachable by scan.
    const bCode = await b.c("GET", "/api/friend-code");
    assert.equal((await a.c("POST", "/api/friends/scan", { payload: bCode.data.payload })).status, 404);

    let r = await a.c("GET", "/api/events/hn-date/here-now");
    assert.deepEqual(r.data.people.map((p) => p.id).sort(), [b.id, f.id].sort(), "dating-only B shows up for dating-only A");
    r = await a.c("POST", "/api/events/hn-date/here-now/add", { userId: b.id });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.state, "pending_out");
    // B sees it in their list, in the list of people here, and can accept.
    const reqs = await b.c("GET", "/api/friends/requests");
    assert.equal(reqs.data.incoming.length, 1);
    assert.equal(reqs.data.incoming[0].from.id, a.id);
    const seen = await b.c("GET", "/api/events/hn-date/here-now");
    assert.equal(seen.data.people.find((p) => p.id === a.id).state, "pending_in");
    const acc = await b.c("POST", "/api/friends/requests/" + a.id + "/respond", { accept: true });
    assert.equal(acc.status, 200, JSON.stringify(acc.data));
    assert.equal(acc.data.state, "matched");
    // The scan path still can't reach a dating-only member, and plain userId requests still follow the filter.
    const c = await signupIntent("sf_dt_c", "dating");
    assert.equal((await a.c("POST", "/api/friends/request", { userId: c.id })).status, 404, "normal requests still follow friends mode");
  });

  test("dating-only members still can't be exposed by Here now past blocks, 18+, or going-only", async () => {
    const now = Date.now();
    addEvent(srv, "hn-date2", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    const mk = async (username) => {
      const c = client(srv.base);
      const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "dating" });
      return { c, id: r.data.user.id };
    };
    const a = await mk("sf_d2_a"), blocker = await mk("sf_d2_b"), teen = await mk("sf_d2_t"), goingOnly = await mk("sf_d2_g");
    for (const u of [a, blocker, teen, goingOnly]) await u.c("POST", "/api/events/hn-date2/going", { going: true });
    for (const u of [a, blocker, teen]) await u.c("POST", "/api/events/hn-date2/here-now", { visible: true });
    await blocker.c("POST", "/api/block", { userId: a.id });
    withDb(srv, (db) => db.prepare(`UPDATE users SET age=17 WHERE id=?`).run(teen.id));
    const r = await a.c("GET", "/api/events/hn-date2/here-now");
    assert.deepEqual(r.data.people, [], "blocked, under-18 and going-only members never appear");
  });

  test("the show page's Who's going / Open to meet payload is unchanged by Here now", async () => {
    const now = Date.now();
    addEvent(srv, "hn-same", { startsAt: new Date(now - H).toISOString(), endsAt: new Date(now + 4 * H).toISOString() });
    const a = await signup(srv.base, "sf_sm_a");
    const b = await signup(srv.base, "sf_sm_b");
    for (const u of [a, b]) await u.c("POST", "/api/events/hn-same/going", { going: true });
    const before = (await a.c("GET", "/api/events/hn-same")).data.event;
    await b.c("POST", "/api/events/hn-same/here-now", { visible: true });
    await a.c("POST", "/api/events/hn-same/here-now", { visible: true });
    const after = (await a.c("GET", "/api/events/hn-same")).data.event;
    assert.deepEqual(after.going, before.going);
    assert.deepEqual(after.openToMeet, before.openToMeet);
    assert.equal(after.goingCount, before.goingCount);
    assert.ok(!JSON.stringify(after).includes("here"), "the event payload never says who is here now");
  });

  test("UI wiring: one combined Who's going section, and the brand stays black + orange", () => {
    const APP = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    const HTML = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
    const CSS = fs.readFileSync(path.join(__dirname, "..", "public", "show-friends.css"), "utf8");
    assert.match(HTML, /show-friends\.js/);
    assert.match(HTML, /show-friends\.css/);
    assert.match(APP, /KandiShowFriends\.friendsButtonsHtml\(\)/);
    assert.match(APP, /data-act="sf-open-code">My code</);
    assert.equal((APP.match(/goingSectionHtml\(e, (false|true)\)/g) || []).length, 2, "classic and v2 show pages use the combined section");
    assert.ok(!/eventEntryHtml\(e\)\s*:\s*""\}`;\s*\n\s*\}/.test(APP.split("function rsvpToggles")[1].split("function hasLiked")[0].replace("SC.eventEntryHtml", "")), "no separate Here now card under the RSVP toggles");
    const swVer = Number((/kandi-v(\d+)/.exec(fs.readFileSync(path.join(__dirname, "..", "public", "sw.js"), "utf8")) || [])[1]);
    assert.ok(swVer >= 71, "service worker cache bumped for this release");
    const colors = (CSS.match(/#[0-9a-f]{6}\b/gi) || []).map((c) => c.toLowerCase());
    const allowed = new Set(["#000000", "#ffffff", "#ff5c00", "#ff8a3d", "#fff7f0", "#0b0b0c", "#120a05", "#050505", "#141414", "#a1a1a6"]);
    for (const c of colors) assert.ok(allowed.has(c), "unexpected color " + c);
  });
});

describe("combined Who's going section (client rendering)", () => {
  function load() {
    const sandbox = { window: {}, document: {}, navigator: {}, console, Intl, Date, Math, String, Number };
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "public", "show-friends.js"), "utf8"), sandbox);
    const st = { hereNow: null };
    const esc = (x) => String(x).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    sandbox.KandiShowFriends.attach({ getState: () => st, api: async () => ({}), esc, toast() {}, render() {}, personAvatar: () => "" });
    const row = (p) => `<ROW ${p.id}>`;
    const head = (l, n) => `<H ${l} ${n}>`;
    return { SF: sandbox.KandiShowFriends, st, opts: { goerRow: row, head } };
  }
  const ev = (extra) => Object.assign({ id: "e1", imGoing: true, going: [{ id: 1 }, { id: 2 }, { id: 3, openToMeet: true, meetNote: "rail" }], openToMeet: [{ id: 3, openToMeet: true, meetNote: "rail" }], goingCount: 3, openCount: 1 }, extra || {});

  test("going alone changes nothing: no Here now group, same lists as before", () => {
    const { SF, st, opts } = load();
    const e = ev();
    const plain = SF.goingSectionHtml(e, opts);
    assert.ok(!/Here now/.test(plain));
    assert.match(plain, /<H Who's going 3>.*<ROW 1><ROW 2><ROW 3>.*<H Open to meet 1><ROW 3>/);
    st.hereNow = { eventId: "e1", going: true, open: true, visible: false, endsAt: new Date(Date.now() + 3600e3).toISOString(), people: [] };
    const prompt = SF.goingSectionHtml(e, opts);
    assert.match(prompt, /Show me in Here now/, "off by default, clearly prompted");
    assert.match(prompt, /We never share your exact location|never share your exact location/);
    assert.ok(!/sf-person/.test(prompt), "no one is listed until you opt in");
    assert.match(prompt, /<ROW 1><ROW 2><ROW 3>/, "the existing going list is untouched");
  });

  test("visible viewer: Here now group on top, those people not repeated below, meet notes kept", () => {
    const { SF, st, opts } = load();
    st.hereNow = { eventId: "e1", going: true, open: true, visible: true, visibleUntil: new Date(Date.now() + 3600e3).toISOString(),
      people: [{ id: 3, name: "Cam", age: 24, state: "can_add", here: "Here at this show" }] };
    const html = SF.goingSectionHtml(ev(), opts);
    assert.ok(html.indexOf("Here now (1)") < html.indexOf("<ROW 1>"), "Here now group is at the top");
    assert.match(html, /Open to meet · rail/, "their own Open to meet choice still shows");
    assert.equal((html.match(/Cam/g) || []).length, 1);
    assert.ok(!/<ROW 3>/.test(html), "not repeated in Who's going or Open to meet");
    assert.ok(!/<H Open to meet/.test(html));
    assert.match(html, /<H Who's going 3>/);
    assert.match(html, /Add friend/);
  });

  test("not going: no Here now block at all", () => {
    const { SF, st, opts } = load();
    st.hereNow = { eventId: "e1", going: false, open: true, visible: false, people: [] };
    assert.ok(!/Here now/.test(SF.goingSectionHtml(ev({ imGoing: false }), opts)));
  });
});
