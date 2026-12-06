"use strict";

// "Live now": a listed, real show is live from starts_at until ends_at, else the latest
// set end in sets_lineup, else start + 8 hours. The map lights live shows up.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-live-now-"));
process.env.KANDI_SQLITE_PATH = path.join(dir, "k.sqlite");
process.env.FIND_MY_CREW_V2 = "1";
delete process.env.DATABASE_URL;

const express = require("express");
const { open } = require("../src/db");
const crew = require("../src/show-crew");
const end = require("../src/event-end");

const HOUR = 3600 * 1000;
const T = (s) => Date.parse(s);

describe("live rule", () => {
  const ev = { id: "e", status: "active", starts_at: "2026-12-05T21:00:00-07:00" };

  test("no ends_at and no sets: live from start for 8 hours", () => {
    assert.equal(end.eventIsLive(ev, T("2026-12-05T20:59:59-07:00")), false);
    assert.equal(end.eventIsLive(ev, T("2026-12-05T21:00:00-07:00")), true);
    assert.equal(end.eventIsLive(ev, T("2026-12-06T04:59:59-07:00")), true);
    assert.equal(end.eventIsLive(ev, T("2026-12-06T05:00:00-07:00")), false);
  });

  test("ends_at wins when set", () => {
    const e = { ...ev, ends_at: "2026-12-06T00:30:00-07:00" };
    assert.equal(end.eventIsLive(e, T("2026-12-06T00:29:00-07:00")), true);
    assert.equal(end.eventIsLive(e, T("2026-12-06T00:30:00-07:00")), false);
  });

  test("ends_at stored as 2 AM on the start date rolls to the next morning", () => {
    const e = { ...ev, ends_at: "2026-12-05T02:00:00-07:00" };
    assert.equal(end.eventIsLive(e, T("2026-12-06T01:00:00-07:00")), true);
    assert.equal(end.eventIsLive(e, T("2026-12-06T02:00:00-07:00")), false);
  });

  test("blank ends_at uses the latest set end", () => {
    const setEnd = T("2026-12-06T01:15:00-07:00");
    assert.equal(end.eventIsLive(ev, T("2026-12-06T01:14:00-07:00"), setEnd), true);
    assert.equal(end.eventIsLive(ev, T("2026-12-06T01:15:00-07:00"), setEnd), false);
    const w = end.eventLiveWindow(ev, setEnd);
    assert.equal(w.from, T("2026-12-05T21:00:00-07:00"));
    assert.equal(w.until, setEnd);
  });

  test("a set end at or before the start is ignored (falls back to start + 8h)", () => {
    const w = end.eventLiveWindow(ev, T("2026-12-05T20:00:00-07:00"));
    assert.equal(w.until, T("2026-12-06T05:00:00-07:00"));
  });

  test("ends_at beats set ends", () => {
    const e = { ...ev, ends_at: "2026-12-06T00:00:00-07:00" };
    assert.equal(end.eventLiveWindow(e, T("2026-12-06T03:00:00-07:00")).until, T("2026-12-06T00:00:00-07:00"));
  });

  test("removed, past, example and Time TBA shows are never live", () => {
    const now = T("2026-12-05T22:00:00-07:00");
    assert.equal(end.eventIsLive({ ...ev, status: "removed" }, now), false);
    assert.equal(end.eventIsLive({ ...ev, status: "past" }, now), false);
    assert.equal(end.eventIsLive({ ...ev, is_example: 1 }, now), false);
    assert.equal(end.eventIsLive({ ...ev, time_tba: 1 }, now), false);
    assert.equal(end.eventIsLive({ ...ev, starts_at: "2026-12-05T23:59:00-07:00" }, T("2026-12-06T00:30:00-07:00")), false);
    assert.equal(end.eventIsLive({ ...ev, starts_at: "2026-12-05" }, now), false);
    assert.equal(end.eventIsLive({ id: "x", status: "active" }, now), false);
  });

  test("agrees with the over rule: live never overlaps over", () => {
    for (const e of [ev, { ...ev, ends_at: "2026-12-06T00:30:00-07:00" }]) {
      for (let t = T("2026-12-05T18:00:00-07:00"); t < T("2026-12-06T08:00:00-07:00"); t += 15 * 60 * 1000) {
        if (end.eventIsLive(e, t)) assert.equal(end.eventIsOver(e, t), false);
      }
    }
  });
});

describe("live now on the map", () => {
  let db, server, base;
  const U = {};

  const as = (user) => async (method, url) => {
    const res = await fetch(base + url, { method, headers: { "x-test-user": String(U[user]) } });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  const iso = (ms) => new Date(ms).toISOString();

  before(async () => {
    db = await open();
    const app = express();
    app.use(express.json());
    const auth = async (req, res, next) => {
      const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(req.headers["x-test-user"]));
      if (!u) return res.status(401).json({ error: "Sign in required" });
      req.user = u; next();
    };
    const publicUser = (u) => ({ id: Number(u.id), name: u.name, username: u.username, photos: [] });
    crew.installShowCrew({ app, getDb: () => db, auth, publicUser, blockedSet: async () => new Set(), v2: () => true, broadcastToUser: () => {} });
    await new Promise((r) => { server = app.listen(0, "127.0.0.1", r); });
    base = "http://127.0.0.1:" + server.address().port;
    const r = await db.prepare(`INSERT INTO users (username, password_hash, name, age) VALUES (?,?,?,?)`).run("lia", "x", "Lia", 25);
    U.lia = r.lastInsertRowid;

    const now = Date.now();
    const ins = (id, name, venue, address, city, startsAt, endsAt, status) => db.prepare(
      `INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key, status) VALUES (?,?,?,?,?,?,?,?,?,?)`
    ).run(id, name, city, "Tonight", venue, address, startsAt, endsAt, "key-" + id, status || "active");
    // live on a known venue, no ends_at: runs until its latest set end
    await ins("live-eve", "R&BASS", "EVE SLC", "609 S State St, Salt Lake City, UT 84111", "Salt Lake City", iso(now - HOUR), "");
    await db.prepare(`INSERT INTO sets_lineup (event_id, artist, starts_at, ends_at, status, source) VALUES (?,?,?,?,?,?)`).run("live-eve", "Opener", iso(now - HOUR), iso(now + HOUR), "approved", "import");
    await db.prepare(`INSERT INTO sets_lineup (event_id, artist, starts_at, ends_at, status, source) VALUES (?,?,?,?,?,?)`).run("live-eve", "Headliner", iso(now + HOUR), iso(now + 2 * HOUR), "approved", "import");
    // live with plain 8-hour rule
    await ins("live-sky", "Will Sparks", "Sky SLC", "149 W Pierpont Ave, Salt Lake City, UT 84101", "Salt Lake City", iso(now - 2 * HOUR), "");
    // not live: hasn't started, already ended, removed, past status, unknown venue
    await ins("soon", "Later", "Soundwell", "149 W 200 S, Salt Lake City, UT 84101", "Salt Lake City", iso(now + 2 * HOUR), "");
    await ins("done", "Earlier", "Rockwell at The Complex", "536 W 100 S, Salt Lake City, UT 84101", "Salt Lake City", iso(now - 5 * HOUR), iso(now - HOUR));
    await ins("gone", "Cancelled", "The Marquis", "427 Main St, Park City, UT 84060", "Park City", iso(now - HOUR), "", "removed");
    await ins("stale", "Marked past", "Plumhouse", "569 W 600 S, Salt Lake City, UT 84101", "Salt Lake City", iso(now - HOUR), "", "past");
    await ins("nowhere", "Mystery", "Some Barn", "1 Nowhere Rd", "Nowhereville", iso(now - HOUR), "");
  });
  after(() => new Promise((r) => server.close(r)));

  test("the map payload lists exactly the live shows that sit on a known venue", async () => {
    const r = await as("lia")("GET", "/api/show-crew/map");
    assert.equal(r.status, 200);
    const ids = r.data.live.map((l) => l.event.id).sort();
    assert.deepEqual(ids, ["live-eve", "live-sky"]);
    const eve = r.data.live.find((l) => l.event.id === "live-eve");
    assert.equal(typeof eve.venue.lat, "number");
    assert.equal(typeof eve.venue.lng, "number");
    assert.ok(eve.venue.name);
  });

  test("a set-based live window ends at the latest set end", async () => {
    const r = await as("lia")("GET", "/api/show-crew/map");
    const eve = r.data.live.find((l) => l.event.id === "live-eve");
    const sets = await db.prepare(`SELECT MAX(ends_at) AS m FROM sets_lineup WHERE event_id=?`).get("live-eve");
    assert.equal(Date.parse(eve.liveUntil), Date.parse(sets.m));
    const sky = r.data.live.find((l) => l.event.id === "live-sky");
    assert.equal(Date.parse(sky.liveUntil) - Date.parse(sky.liveFrom), 8 * HOUR);
  });

  test("loadLatestSetEnds ignores set rows with no end and unapproved sets", async () => {
    await db.prepare(`INSERT INTO sets_lineup (event_id, artist, starts_at, ends_at, status, source) VALUES (?,?,?,?,?,?)`).run("live-sky", "TBA", "", "", "approved", "import");
    await db.prepare(`INSERT INTO sets_lineup (event_id, artist, starts_at, ends_at, status, source) VALUES (?,?,?,?,?,?)`).run("live-sky", "Pending", "", iso(Date.now() + 9 * HOUR), "pending", "import");
    const m = await end.loadLatestSetEnds(db);
    assert.equal(m.has("live-sky"), false);
    assert.equal(m.has("live-eve"), true);
  });
});

describe("map client", () => {
  const js = fs.readFileSync(path.join(__dirname, "../public/crew-map.js"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "../public/crew-map.css"), "utf8");

  test("draws a LIVE marker and honours the live window on the client", () => {
    assert.match(js, /cm-live-mk/);
    assert.match(js, /cm-live-badge">LIVE</);
    assert.match(js, /liveUntil/);
  });

  test("the glow pulses but goes static under prefers-reduced-motion", () => {
    assert.match(css, /@keyframes cm-live-pulse/);
    const rm = css.slice(css.indexOf("prefers-reduced-motion"));
    assert.match(rm, /\.cm-live-ring \{ animation: none/);
  });
});
