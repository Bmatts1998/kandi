"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-discover-likes-"));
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

let seq = 0;
async function signup(base, prefix, intent) {
  seq += 1;
  const username = (prefix + seq + "_" + Date.now().toString(36)).slice(0, 20).toLowerCase();
  const c = client(base);
  const r = await c("POST", "/api/signup", {
    username, password: "test-pass-123", name: prefix.replace(/^./, (ch) => ch.toUpperCase()) + seq,
    age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: intent || "both",
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, name: r.data.user.name, username };
}

function inDeck(data, id) {
  return (data.people || []).some((p) => Number(p.id) === Number(id));
}

describe("discover exclusions and idempotent likes", () => {
  let srv;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" });
    await srv.ready;
  });
  after(() => { srv && srv.stop(); });

  test("Discover hides people the viewer already liked, in every filter mode", async () => {
    const a = await signup(srv.base, "dl_a", "both");
    const b = await signup(srv.base, "dl_b", "both");
    for (const qs of ["", "?mode=friends", "?mode=dating"]) {
      const d = await a.c("GET", "/api/discover" + qs);
      assert.equal(d.status, 200, JSON.stringify(d.data));
      assert.ok(inDeck(d.data, b.id), "expected " + b.id + " in discover" + qs);
    }
    const like = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" });
    assert.equal(like.status, 200, JSON.stringify(like.data));
    assert.equal(like.data.already, false);
    assert.equal(like.data.matched, false);
    const left = like.data.likesLeft;

    const { DatabaseSync } = require("node:sqlite");
    const eventId = "dl-same-show";
    const starts = new Date(Date.now() + 86400000).toISOString();
    const ends = new Date(Date.now() + 2 * 86400000).toISOString();
    const raw = new DatabaseSync(srv.dbPath);
    raw.exec("PRAGMA foreign_keys = ON;");
    raw.prepare(`
      INSERT INTO events (id, event_key, name, city, date_label, venue, genres, artists, emoji, color, is_example, category, starts_at, ends_at, status, time_tba)
      VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,'active',0)
    `).run(eventId, eventId, "Shared Show", "Salt Lake City", "Tomorrow", "The Complex", "[]", "[]", "🎧", "", "rave", starts, ends);
    raw.close();
    assert.equal((await a.c("POST", "/api/events/" + eventId + "/going", { going: true })).status, 200);
    assert.equal((await b.c("POST", "/api/events/" + eventId + "/going", { going: true })).status, 200);

    for (const qs of ["", "?mode=friends", "?mode=dating", "?event=same", "?sets=same"]) {
      const d = await a.c("GET", "/api/discover" + qs);
      assert.equal(d.status, 200, JSON.stringify(d.data));
      assert.ok(!inDeck(d.data, b.id), "liked user still in discover" + qs);
      assert.ok((d.data.likedIds || []).map(Number).includes(Number(b.id)), "likedIds missing for" + qs);
    }

    const again = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" });
    assert.equal(again.status, 200, JSON.stringify(again.data));
    assert.equal(again.data.ok, true);
    assert.equal(again.data.already, true);
    assert.equal(again.data.matched, false);
    assert.equal(again.data.likesLeft, left, "duplicate like must not charge the daily count");
  });

  test("a repeat like on someone you already matched is ok and shows the match, without charging", async () => {
    const a = await signup(srv.base, "dl_m1", "both");
    const b = await signup(srv.base, "dl_m2", "both");
    const first = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "dating" });
    assert.equal(first.status, 200, JSON.stringify(first.data));
    const left = first.data.likesLeft;
    const back = await b.c("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0", mode: "dating" });
    assert.equal(back.status, 200, JSON.stringify(back.data));
    assert.equal(back.data.matched, true);

    const disc = await a.c("GET", "/api/discover");
    assert.equal(disc.status, 200, JSON.stringify(disc.data));
    assert.ok(!inDeck(disc.data, b.id), "matched user still in discover");

    const again = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "dating" });
    assert.equal(again.status, 200, JSON.stringify(again.data));
    assert.equal(again.data.already, true);
    assert.equal(again.data.matched, true);
    assert.ok(again.data.matchId);
    assert.equal(again.data.likesLeft, left, "duplicate like after a match must not charge");
  });

  test("Discover hides passed and blocked people, and a duplicate like still works when out of likes", async () => {
    const a = await signup(srv.base, "dl_p", "both");
    const passed = await signup(srv.base, "dl_pass", "both");
    const blocked = await signup(srv.base, "dl_blk", "both");
    const liked = await signup(srv.base, "dl_lk", "both");

    assert.equal((await a.c("POST", "/api/pass", { userId: passed.id })).status, 200);
    assert.equal((await a.c("POST", "/api/block", { userId: blocked.id, reason: "test" })).status, 200);
    const like = await a.c("POST", "/api/like", { userId: liked.id, type: "photo", targetId: "0" });
    assert.equal(like.status, 200, JSON.stringify(like.data));

    const d = await a.c("GET", "/api/discover");
    assert.equal(d.status, 200);
    assert.ok(!inDeck(d.data, passed.id), "passed user still in discover");
    assert.ok(!inDeck(d.data, blocked.id), "blocked user still in discover");
    assert.ok(!inDeck(d.data, liked.id), "liked user still in discover");

    // New accounts can be complimentary Plus (founding), so force the daily cap in like_days
    // and clear plus so the 402 path is real. A duplicate like must still be 200, not 402.
    const { DatabaseSync } = require("node:sqlite");
    const raw = new DatabaseSync(srv.dbPath);
    raw.exec("PRAGMA foreign_keys = ON;");
    const day = new Date().toISOString().slice(0, 10);
    raw.prepare(`UPDATE users SET subscription=NULL, plus_until=NULL, is_founder=0 WHERE id=?`).run(a.id);
    raw.prepare(`INSERT INTO like_days (user_id, day, count) VALUES (?,?,8) ON CONFLICT(user_id, day) DO UPDATE SET count=8`).run(a.id, day);
    raw.close();
    const fresh = await a.c("POST", "/api/like", { userId: passed.id, type: "photo", targetId: "0" });
    assert.equal(fresh.status, 402, JSON.stringify(fresh.data));
    const dup = await a.c("POST", "/api/like", { userId: liked.id, type: "photo", targetId: "0" });
    assert.equal(dup.status, 200, JSON.stringify(dup.data));
    assert.equal(dup.data.already, true);
    assert.ok(dup.data.likesLeft == null || dup.data.likesLeft === 0);
  });

  test("show attendee payloads mark people the viewer already liked", async () => {
    const { DatabaseSync } = require("node:sqlite");
    const a = await signup(srv.base, "dl_ev1", "both");
    const b = await signup(srv.base, "dl_ev2", "both");
    const eventId = "dl-likes-show";
    const starts = new Date(Date.now() + 86400000).toISOString();
    const ends = new Date(Date.now() + 2 * 86400000).toISOString();
    const raw = new DatabaseSync(srv.dbPath);
    raw.exec("PRAGMA foreign_keys = ON;");
    raw.prepare(`
      INSERT INTO events (id, event_key, name, city, date_label, venue, genres, artists, emoji, color, is_example, category, starts_at, ends_at, status, time_tba)
      VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,'active',0)
    `).run(eventId, eventId, "Likes Test Show", "Salt Lake City", "Tomorrow", "The Complex", "[]", "[]", "🎧", "", "rave", starts, ends);
    raw.close();

    const ga = await a.c("POST", "/api/events/" + eventId + "/going", { going: true, open: true });
    assert.equal(ga.status, 200, JSON.stringify(ga.data));
    const gb = await b.c("POST", "/api/events/" + eventId + "/going", { going: true, open: true });
    assert.equal(gb.status, 200, JSON.stringify(gb.data));
    assert.equal((await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0" })).status, 200);

    const ev = await a.c("GET", "/api/events/" + eventId);
    assert.equal(ev.status, 200, JSON.stringify(ev.data));
    const person = (ev.data.event.going || []).find((p) => Number(p.id) === Number(b.id));
    assert.ok(person, "expected B in going list");
    assert.equal(person.likedByMe, true);
  });
});
