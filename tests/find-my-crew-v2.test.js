"use strict";

// Find My Crew Phase 1 (FIND_MY_CREW_V2): audience, time limit, precision,
// rate limit, background token, lost push, venue presets, and flag-off.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-crew-v2-"));
process.env.KANDI_SQLITE_PATH = path.join(dir, "k.sqlite");
process.env.FIND_MY_CREW_V2 = "1"; // so open() runs the additive v2 migration
delete process.env.DATABASE_URL;

const express = require("express");
const { open } = require("../src/db");
const crew = require("../src/show-crew");
const push = require("../src/push");
const { venueFor } = require("../src/venue-presets");

const HOUR = 3600 * 1000;
let db, server, base;
let v2on = true;
const sent = [];
const U = {};
const EV = "fest";

async function addUser(username, age) {
  const r = await db.prepare(`INSERT INTO users (username, password_hash, name, age) VALUES (?,?,?,?)`).run(username, "x", username[0].toUpperCase() + username.slice(1), age || 25);
  U[username] = r.lastInsertRowid;
}
async function going(user, eventId) {
  await db.prepare(`INSERT INTO event_going (user_id, event_id, event_key) VALUES (?,?,?)`).run(U[user], eventId, "key-" + eventId);
}
async function match(a, b) {
  const [x, y] = U[a] < U[b] ? [U[a], U[b]] : [U[b], U[a]];
  await db.prepare(`INSERT INTO matches (a_id, b_id) VALUES (?,?)`).run(x, y);
}
async function friends(a, b) {
  await db.prepare(`INSERT INTO follows (follower_id, following_id) VALUES (?,?)`).run(U[a], U[b]);
  await db.prepare(`INSERT INTO follows (follower_id, following_id) VALUES (?,?)`).run(U[b], U[a]);
}
function as(user, headers) {
  return async (method, url, body) => {
    const h = { "Content-Type": "application/json", ...(headers || {}) };
    if (user) h["x-test-user"] = String(U[user]);
    const res = await fetch(base + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}
const member = (snap, name) => snap.members.find((m) => m.user.id === U[name]);
const clearSent = () => { sent.length = 0; };

before(async () => {
  db = await open();
  const app = express();
  app.use(express.json());
  const auth = async (req, res, next) => {
    const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(req.headers["x-test-user"]));
    if (!u) return res.status(401).json({ error: "Sign in required" });
    req.user = u; next();
  };
  const blockedSet = async (id) => {
    const rows = await db.prepare(`SELECT blocked_id AS id FROM blocks WHERE user_id=? UNION SELECT user_id AS id FROM blocks WHERE blocked_id=?`).all(id, id);
    return new Set(rows.map((r) => Number(r.id)));
  };
  const publicUser = (u) => ({ id: Number(u.id), name: u.name, username: u.username, photos: [] });
  crew.installShowCrew({ app, getDb: () => db, auth, publicUser, blockedSet, v2: () => v2on, broadcastToUser: (id, p) => sent.push({ id: Number(id), ...p }) });
  await new Promise((r) => { server = app.listen(0, "127.0.0.1", r); });
  base = "http://127.0.0.1:" + server.address().port;

  for (const n of ["ava", "ben", "cam", "dee", "eli", "fay"]) await addUser(n);
  const now = Date.now();
  await db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(EV, "Das Energi", "Magna", "Tonight", "Saltair", "12408 W Saltair Dr, Magna, UT 84044", new Date(now - HOUR).toISOString(), new Date(now + 4 * HOUR).toISOString(), "key-" + EV);
  for (const n of ["ava", "ben", "cam", "dee", "eli", "fay"]) await going(n, EV);
  await match("ava", "ben");   // match
  await friends("ava", "cam"); // friend
  await match("ava", "dee"); await friends("ava", "dee"); // both
  await match("ava", "eli");   // will be blocked later
  // fay is going but not connected to ava
});
after(() => new Promise((r) => server.close(r)));

describe("v2 schema migration", () => {
  test("open() applies the additive columns and audience table, and a second run is a no-op", async () => {
    const cols = (await db.prepare(`PRAGMA table_info(crew_show_status)`).all()).map((c) => c.name);
    for (const name of ["audience", "share_until", "precision", "background", "bg_token_hash"]) {
      assert.ok(cols.includes(name), "missing " + name);
    }
    const table = await db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='crew_show_audience'`).get();
    assert.ok(table);
    await crew.migrateShowCrewV2(db);
    await crew.migrateShowCrewV2(db);
  });

  test("migrateShowCrewV2 refuses an unready handle instead of crashing on .driver", async () => {
    await assert.rejects(() => crew.migrateShowCrewV2(undefined), /database is not ready/);
    await assert.rejects(() => crew.migrateShowCrewV2(null), /database is not ready/);
    await assert.rejects(() => crew.migrateShowCrewV2({}), /database is not ready/);
  });

  test("installShowCrew does not migrate before the DB handle exists", () => {
    const src = fs.readFileSync(path.join(__dirname, "../src/show-crew.js"), "utf8");
    assert.doesNotMatch(src, /if \(isV2\(\)\) migrateShowCrewV2\(db\(\)\)/);
    assert.match(src, /if \(v2FromEnv\(\)\) await migrateShowCrewV2\(db\)/);
  });
});

describe("flag", () => {
  test("off: new routes 404, snapshot has no v2 fields, lost has no push", async () => {
    v2on = false;
    try {
      assert.strictEqual((await as("ava")("POST", `/api/show-crew/${EV}/share`, {})).status, 404);
      assert.strictEqual((await as("ava")("POST", `/api/show-crew/stop-all`, {})).status, 404);
      const snap = (await as("ava")("GET", `/api/show-crew/${EV}`)).data;
      assert.strictEqual(snap.v2, undefined);
      assert.strictEqual(snap.venue, undefined);
      const today = (await as("ava")("GET", `/api/show-crew/today`)).data;
      assert.strictEqual(today.v2, undefined);
      assert.strictEqual(crew.v2FromEnv({}), false);
      assert.strictEqual(crew.v2FromEnv({ FIND_MY_CREW_V2: "1" }), true);
    } finally { v2on = true; }
  });
});

describe("audience", () => {
  test("default is friends and matches; relation tags are set", async () => {
    const r = await as("ava")("POST", `/api/show-crew/${EV}/share`, { precision: "precise" });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.v2, true);
    assert.strictEqual(r.data.me.audience, "all");
    assert.strictEqual(r.data.me.visibleTo, 4); // ben, cam, dee, eli
    assert.strictEqual(member(r.data, "ben").relation, "match");
    assert.strictEqual(member(r.data, "cam").relation, "friend");
    assert.strictEqual(member(r.data, "dee").relation, "both");
    assert.ok(!member(r.data, "fay"), "not connected -> not in crew");
    assert.strictEqual(r.data.bgToken, undefined);
    const loc = await as("ava")("POST", `/api/show-crew/${EV}/location`, { lat: 40.747212345, lng: -112.188098765, accuracy: 8 });
    assert.strictEqual(loc.status, 200);
    assert.strictEqual(loc.data.members, undefined, "lightweight ack, not a snapshot");
    assert.strictEqual(loc.data.location.lat, 40.7472);
    assert.strictEqual(loc.data.sentTo, 4);
    for (const n of ["ben", "cam", "dee"]) assert.ok(member((await as(n)("GET", `/api/show-crew/${EV}`)).data, "ava").location, n + " sees ava");
  });

  test("matches only: friend loses the point, gets a null location over ws", async () => {
    clearSent();
    const r = await as("ava")("POST", `/api/show-crew/${EV}/share`, { audience: "matches", precision: "precise" });
    assert.strictEqual(r.data.me.audience, "matches");
    assert.strictEqual(r.data.me.visibleTo, 3); // ben, dee, eli
    assert.ok(member((await as("ben")("GET", `/api/show-crew/${EV}`)).data, "ava").location);
    assert.strictEqual(member((await as("cam")("GET", `/api/show-crew/${EV}`)).data, "ava").location, null);
    const toCam = sent.filter((p) => p.id === U.cam && p.kind === "location");
    assert.ok(toCam.length && toCam.every((p) => p.location === null));
    const toBen = sent.filter((p) => p.id === U.ben && p.kind === "location");
    assert.ok(toBen.some((p) => p.location && p.location.lat === 40.7472));
    // Member status API follows the audience too.
    assert.strictEqual((await as("cam")("GET", `/api/show-crew/${EV}/members/${U.ava}`)).data.location, null);
  });

  test("friends only", async () => {
    await as("ava")("POST", `/api/show-crew/${EV}/share`, { audience: "friends", precision: "precise" });
    assert.strictEqual(member((await as("ben")("GET", `/api/show-crew/${EV}`)).data, "ava").location, null);
    assert.ok(member((await as("cam")("GET", `/api/show-crew/${EV}`)).data, "ava").location);
    assert.ok(member((await as("dee")("GET", `/api/show-crew/${EV}`)).data, "ava").location);
  });

  test("picked: only chosen crew members; strangers and bad ids are dropped", async () => {
    const bad = await as("ava")("POST", `/api/show-crew/${EV}/share`, { audience: "picked", picked: [U.fay, 99999] });
    assert.strictEqual(bad.status, 400);
    const r = await as("ava")("POST", `/api/show-crew/${EV}/share`, { audience: "picked", picked: [U.cam, U.fay], precision: "precise" });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.data.me.picked, [U.cam]);
    assert.strictEqual(r.data.me.visibleTo, 1);
    assert.ok(member((await as("cam")("GET", `/api/show-crew/${EV}`)).data, "ava").location);
    assert.strictEqual(member((await as("ben")("GET", `/api/show-crew/${EV}`)).data, "ava").location, null);
  });

  test("lost-ping coordinates follow the audience; the ping itself reaches the crew with push", async () => {
    clearSent();
    const r = await as("ava")("POST", `/api/show-crew/${EV}/lost`, { note: "by the water station" });
    assert.strictEqual(r.status, 200);
    const pushes = sent.filter((p) => p.kind === "lost");
    assert.strictEqual(pushes.length, 4);
    assert.ok(pushes.every((p) => p.push === true));
    const benPing = (await as("ben")("GET", `/api/show-crew/${EV}`)).data.pings.find((p) => p.by.id === U.ava);
    assert.ok(benPing && benPing.note === "by the water station");
    assert.strictEqual(benPing.lat, null, "ben is not in the picked audience");
    const camPing = (await as("cam")("GET", `/api/show-crew/${EV}`)).data.pings.find((p) => p.by.id === U.ava);
    assert.strictEqual(camPing.lat, 40.7472);
    const note = push.describeEvent({ ...pushes[0], type: "show-crew" });
    assert.strictEqual(note.title, "Find My Crew");
    assert.match(note.body, /^Ava is lost at Das Energi/);
    assert.ok(!/water/.test(note.body), "push never includes the note");
    assert.strictEqual(note.data.type, "show-crew");
    assert.strictEqual(push.describeEvent({ type: "show-crew", kind: "lost", from: { id: 1, name: "A" } }), null, "no push flag -> no push");
  });
});

describe("rate limit, precision, time limit", () => {
  test("second point inside 30 s is throttled and not stored", async () => {
    await as("ben")("POST", `/api/show-crew/${EV}/share`, {});
    const a = await as("ben")("POST", `/api/show-crew/${EV}/location`, { lat: 40.7470, lng: -112.1880 });
    assert.ok(a.data.location);
    const b = await as("ben")("POST", `/api/show-crew/${EV}/location`, { lat: 40.7480, lng: -112.1890 });
    assert.strictEqual(b.data.throttled, true);
    assert.ok(b.data.retryInMs > 0 && b.data.retryInMs <= 30000 && b.data.retryInMs > 15000);
    const row = await db.prepare(`SELECT lat FROM crew_show_status WHERE event_id=? AND user_id=?`).get(EV, U.ben);
    assert.strictEqual(row.lat, 40.747);
  });

  test("venue area is the default; exact spot is opt-in", async () => {
    const r = await as("eli")("POST", `/api/show-crew/${EV}/share`, {});
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.me.precision, "venue");
    const p = await as("eli")("POST", `/api/show-crew/${EV}/share`, { precision: "precise" });
    assert.strictEqual(p.data.me.precision, "precise");
  });

  test("venue-area precision rounds to ~110 m", async () => {
    await as("cam")("POST", `/api/show-crew/${EV}/share`, { precision: "venue" });
    const r = await as("cam")("POST", `/api/show-crew/${EV}/location`, { lat: 40.747256, lng: -112.188149, accuracy: 5 });
    assert.strictEqual(r.data.location.lat, 40.747);
    assert.strictEqual(r.data.location.lng, -112.188);
    assert.ok(r.data.location.accuracy >= 150);
  });

  test("time limit hides the point at once, refuses new points, and the sweeper wipes it", async () => {
    const bad = await as("dee")("POST", `/api/show-crew/${EV}/share`, { minutes: 7 });
    assert.strictEqual(bad.status, 400);
    const r = await as("dee")("POST", `/api/show-crew/${EV}/share`, { minutes: 60 });
    const until = Date.parse(r.data.me.shareUntil);
    assert.ok(Math.abs(until - (Date.now() + HOUR)) < 10000);
    await as("dee")("POST", `/api/show-crew/${EV}/location`, { lat: 40.7471, lng: -112.1879 });
    assert.ok(member((await as("ava")("GET", `/api/show-crew/${EV}`)).data, "dee").location);
    await db.prepare(`UPDATE crew_show_status SET share_until=? WHERE event_id=? AND user_id=?`).run(new Date(Date.now() - 1000).toISOString(), EV, U.dee);
    assert.strictEqual(member((await as("ava")("GET", `/api/show-crew/${EV}`)).data, "dee").location, null);
    const mine = (await as("dee")("GET", `/api/show-crew/${EV}`)).data.me;
    assert.strictEqual(mine.sharing, false);
    assert.strictEqual(mine.shareUntil, null);
    // sweeper
    const n = await crew.sweepExpired(db);
    assert.ok(n >= 1);
    const row = await db.prepare(`SELECT lat, sharing, share_until FROM crew_show_status WHERE event_id=? AND user_id=?`).get(EV, U.dee);
    assert.strictEqual(row.lat, null);
    assert.strictEqual(Number(row.sharing), 0);
    assert.strictEqual(row.share_until, null);
  });

  test("a time limit never runs past the crew window", async () => {
    await db.prepare(`UPDATE events SET ends_at=? WHERE id=?`).run(new Date(Date.now() - 30 * 60 * 1000).toISOString(), EV);
    // window still open until 6 AM; just make sure until <= expiresAt
    const r = await as("eli")("POST", `/api/show-crew/${EV}/share`, { minutes: 240 });
    assert.ok(Date.parse(r.data.me.shareUntil) <= Date.parse(r.data.expiresAt));
    await db.prepare(`UPDATE events SET ends_at=? WHERE id=?`).run(new Date(Date.now() + 4 * HOUR).toISOString(), EV);
  });
});

describe("background token", () => {
  test("token posts work without a session and die on stop", async () => {
    const r = await as("fay")("POST", `/api/show-crew/${EV}/share`, { background: true });
    assert.strictEqual(r.status, 200);
    assert.ok(r.data.bgToken && r.data.bgToken.length >= 30);
    assert.strictEqual(r.data.me.background, true);
    const row = await db.prepare(`SELECT bg_token_hash FROM crew_show_status WHERE event_id=? AND user_id=?`).get(EV, U.fay);
    assert.notStrictEqual(row.bg_token_hash, r.data.bgToken, "only the hash is stored");
    const ok = await as(null, { "X-Crew-Token": r.data.bgToken })("POST", `/api/show-crew/${EV}/location`, { lat: 40.7473, lng: -112.1882 });
    assert.strictEqual(ok.status, 200);
    assert.ok(ok.data.location);
    const wrong = await as(null, { "X-Crew-Token": "nope-nope-nope-nope-nope-nope" })("POST", `/api/show-crew/${EV}/location`, { lat: 40.7473, lng: -112.1882 });
    assert.strictEqual(wrong.status, 401);
    // The token is not a session: it cannot read the crew.
    assert.strictEqual((await as(null, { "X-Crew-Token": r.data.bgToken })("GET", `/api/show-crew/${EV}`)).status, 401);
    await as("fay")("POST", `/api/show-crew/${EV}/location/stop`);
    const dead = await as(null, { "X-Crew-Token": r.data.bgToken })("POST", `/api/show-crew/${EV}/location`, { lat: 40.7473, lng: -112.1882 });
    assert.strictEqual(dead.status, 401);
    assert.strictEqual(dead.data.code, "share_ended");
  });
});

describe("block, stop-all, leave, delete", () => {
  test("a block removes the point both ways", async () => {
    await as("ava")("POST", `/api/show-crew/${EV}/share`, { precision: "precise" });
    await db.prepare(`INSERT INTO blocks (user_id, blocked_id) VALUES (?,?)`).run(U.eli, U.ava);
    const eliView = (await as("eli")("GET", `/api/show-crew/${EV}`)).data;
    assert.ok(!member(eliView, "ava"));
    const avaView = (await as("ava")("GET", `/api/show-crew/${EV}`)).data;
    assert.ok(!member(avaView, "eli"));
    assert.strictEqual(avaView.me.visibleTo, 3);
  });

  test("stop-all wipes every share I have", async () => {
    const r = await as("ava")("POST", `/api/show-crew/stop-all`, {});
    assert.strictEqual(r.data.stopped, 1);
    const row = await db.prepare(`SELECT lat, sharing FROM crew_show_status WHERE event_id=? AND user_id=?`).get(EV, U.ava);
    assert.strictEqual(row.lat, null);
    assert.strictEqual(Number(row.sharing), 0);
    assert.strictEqual(member((await as("ben")("GET", `/api/show-crew/${EV}`)).data, "ava").location, null);
  });

  test("today reports sharing for the pill", async () => {
    await as("ben")("POST", `/api/show-crew/${EV}/share`, { minutes: 120 });
    const t = (await as("ben")("GET", `/api/show-crew/today`)).data;
    assert.strictEqual(t.v2, true);
    const c = t.crews.find((x) => x.event.id === EV);
    assert.strictEqual(c.sharing, true);
    assert.ok(c.shareUntil);
    assert.strictEqual(c.visibleTo, c.memberCount);
  });

  test("leaving and account deletion clear audience rows", async () => {
    await as("cam")("POST", `/api/show-crew/${EV}/share`, { audience: "picked", picked: [U.ava] });
    let rows = await db.prepare(`SELECT * FROM crew_show_audience WHERE user_id=?`).all(U.cam);
    assert.strictEqual(rows.length, 1);
    await as("cam")("POST", `/api/show-crew/${EV}/leave`);
    rows = await db.prepare(`SELECT * FROM crew_show_audience WHERE user_id=?`).all(U.cam);
    assert.strictEqual(rows.length, 0);
    await as("cam")("POST", `/api/show-crew/${EV}/rejoin`);
    await as("cam")("POST", `/api/show-crew/${EV}/share`, { audience: "picked", picked: [U.ava] });
    await crew.deleteUserCrewData(db, U.ava);
    rows = await db.prepare(`SELECT * FROM crew_show_audience WHERE user_id=? OR viewer_id=?`).all(U.ava, U.ava);
    assert.strictEqual(rows.length, 0);
  });
});

describe("venue presets", () => {
  test("Utah festival venues frame the map", async () => {
    const snap = (await as("ben")("GET", `/api/show-crew/${EV}`)).data;
    assert.strictEqual(snap.venue.id, "saltair");
    assert.ok(snap.venue.festivals.includes("Das Energi"));
    assert.strictEqual(venueFor({ venue: "Utah State Fairpark", address: "155 N 1000 W" }).id, "fairpark");
    assert.strictEqual(venueFor({ venue: "America First Field", address: "9256 S State St, Sandy" }).id, "america-first-field");
    assert.strictEqual(venueFor({ venue: "Rockwell at The Complex", address: "536 W 100 S, Salt Lake City" }).id, "the-complex");
    assert.strictEqual(venueFor({ venue: "Soundwell", address: "149 W 200 S", city: "Salt Lake City" }).id, "soundwell");
    assert.strictEqual(venueFor({ venue: "BarDoof", address: "145 Pierpont Ave, Salt Lake City", city: "Salt Lake City" }).id, "bardoof", "shared building: the name decides");
    assert.strictEqual(venueFor({ venue: "Dixie Center", address: "1835 Convention Center Dr, St. George, UT", city: "St. George" }).id, "dixie-center");
    assert.strictEqual(venueFor({ venue: "Velour Live Music Gallery", city: "Provo" }).id, "velour");
    assert.strictEqual(venueFor({ venue: "The Depot", address: "2501 Wall Ave, Ogden", city: "Ogden" }), null, "a name in another town doesn't match");
    assert.strictEqual(venueFor({ venue: "Plumhouse", address: "569 W 600 S", city: "Salt Lake City" }), null, "unverified venues have no preset");
    const all = require("../src/venue-presets").listVenues();
    assert.ok(all.length >= 36 && new Set(all.map((v) => v.id)).size === all.length);
    for (const v of all) assert.ok(v.lat > 36.9 && v.lat < 42.1 && v.lng > -114.1 && v.lng < -109, v.id + " is in Utah");
  });
});

describe("map tab", () => {
  const E2 = "fest-map", E3 = "fest-ogden";
  before(async () => {
    for (const n of ["gia", "hal", "ivy", "jon", "kim", "lee"]) await addUser(n);
    const now = Date.now();
    await db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(E2, "Get Freaky", "Magna", "Tonight", "Saltair", "12408 W Saltair Dr, Magna, UT 84044", new Date(now - HOUR).toISOString(), new Date(now + 4 * HOUR).toISOString(), "key-" + E2);
    await db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(E3, "Moab Night", "Moab", "Tonight", "Backyard Barn", "1 Test Rd, Moab, UT", new Date(now - HOUR).toISOString(), new Date(now + 4 * HOUR).toISOString(), "key-" + E3);
    for (const n of ["gia", "hal", "ivy", "jon", "kim"]) await going(n, E2);
    for (const n of ["gia", "lee"]) await going(n, E3);
    await friends("gia", "hal"); await match("gia", "ivy"); await friends("gia", "jon"); await match("gia", "kim"); await friends("gia", "lee");
    await db.prepare(`UPDATE users SET home_location='Provo, UT' WHERE id=?`).run(U.gia);
    await as("hal")("POST", `/api/show-crew/${E2}/share`, { precision: "precise" });
    await as("hal")("POST", `/api/show-crew/${E2}/location`, { lat: 40.74712, lng: -112.18851, accuracy: 5 });
    await as("ivy")("POST", `/api/show-crew/${E2}/share`, {}); // venue area (default)
    await as("ivy")("POST", `/api/show-crew/${E2}/location`, { lat: 40.74801, lng: -112.18702, accuracy: 5 });
    await as("jon")("POST", `/api/show-crew/${E2}/share`, { audience: "matches", precision: "precise" }); // gia is a friend, not a match
    await as("jon")("POST", `/api/show-crew/${E2}/location`, { lat: 40.7475, lng: -112.1875, accuracy: 5 });
    await as("kim")("POST", `/api/show-crew/${E2}/share`, { precision: "precise" });
    await as("kim")("POST", `/api/show-crew/${E2}/location`, { lat: 40.7476, lng: -112.1876, accuracy: 5 });
    await db.prepare(`INSERT INTO blocks (user_id, blocked_id) VALUES (?,?)`).run(U.gia, U.kim);
    await as("lee")("POST", `/api/show-crew/${E3}/share`, {}); // venue area, venue has no preset
    await as("lee")("POST", `/api/show-crew/${E3}/location`, { lat: 41.219512, lng: -111.969121, accuracy: 5 });
  });

  test("flag off: 404", async () => {
    v2on = false;
    try { assert.strictEqual((await as("gia")("GET", `/api/show-crew/map`)).status, 404); } finally { v2on = true; }
  });

  test("shows today's crews and the people the viewer may see, never more exact than allowed", async () => {
    const r = await as("gia")("GET", `/api/show-crew/map`);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.homeState, "UT");
    assert.deepStrictEqual(r.data.shows.map((s) => s.event.id).sort(), [E2, E3].sort());
    const by = (n) => r.data.people.find((p) => p.user.id === U[n]);
    const hal = by("hal");
    assert.ok(hal && hal.area === false && hal.lat === 40.7471 && hal.lng === -112.1885, "precise friend keeps the (4-decimal) point");
    const ivy = by("ivy");
    assert.ok(ivy && ivy.area === true, "venue-area match is flagged");
    assert.strictEqual(ivy.lat, 40.7472); assert.strictEqual(ivy.lng, -112.1881); // snapped to the Saltair preset, not her spot
    assert.strictEqual(ivy.venueName, "The Great Saltair");
    assert.strictEqual(by("jon"), undefined, "audience = matches hides the point from a friend");
    assert.strictEqual(by("kim"), undefined, "blocked people are never on the map");
    const lee = by("lee");
    assert.strictEqual(lee, undefined, "no preset: a venue-area sharer is not on the map at all (no point, no marker)");
    assert.strictEqual(r.data.me, null, "viewer isn't sharing");
    assert.ok(r.data.places.length >= 36 && r.data.places.some((v) => v.id === "dixie-center"), "known Utah venues for the statewide view");
    assert.ok(r.data.shows.every((x) => typeof x.myNote === "string"), "own note per show (zone prototype)");
  });
});

describe("venue zone maps", () => {
  const Z = require("../public/venue-zones.js");
  const { listVenues } = require("../src/venue-presets");
  const inside = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
  test("every zone sits inside its OSM outline, zones don't overlap, labels are unique", () => {
    const ids = new Set(listVenues().map((v) => v.id));
    assert.ok(Z.ids().length >= 8);
    for (const id of Z.ids()) {
      const v = Z.get(id);
      assert.ok(ids.has(id), id + " is a venue preset");
      assert.match(v.osm, /^way\/\d+$/, id + " credits an OSM way");
      for (const z of v.zones) {
        const r = z.rect;
        for (const c of [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]]) assert.ok(inside(c, v.outline), `${id}/${z.id} inside the building`);
      }
      for (let i = 0; i < v.zones.length; i++) for (let j = i + 1; j < v.zones.length; j++) {
        const a = v.zones[i].rect, b = v.zones[j].rect;
        assert.ok(!(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]), `${id}: ${v.zones[i].id} overlaps ${v.zones[j].id}`);
      }
      const labels = Z.all(v).map((z) => z.label.toLowerCase());
      assert.strictEqual(new Set(labels).size, labels.length, id + " labels unique");
      // a zone tap round-trips through the crew note
      for (const z of Z.all(v)) assert.strictEqual(Z.zoneFromNote(v, Z.noteFor(z)).id, z.id);
    }
  });
  test("GPS points land in the right zone; rooms match the show", () => {
    const v = Z.get("delta-center");
    const f = v.zones.find((z) => z.id === "floor").rect;
    // invert the plan transform for the floor's center
    const cx = (f[0] + f[2]) / 2, cy = (f[1] + f[3]) / 2, a = -v.rotate;
    const x = cx * Math.cos(a) - cy * Math.sin(a), y = cx * Math.sin(a) + cy * Math.cos(a);
    assert.strictEqual(Z.zoneAt(v, v.center[0] + y / v.k[1], v.center[1] + x / v.k[0]).id, "floor");
    assert.strictEqual(Z.zoneAt(v, v.center[0] + 0.01, v.center[1]), null, "a point 1 km away isn't in a zone");
    const c = Z.get("the-complex");
    assert.strictEqual(Z.roomFor(c, "Rockwell at The Complex").id, "rockwell");
    assert.strictEqual(Z.roomFor(c, "The Grand at The Complex").id, "the-grand");
    assert.strictEqual(Z.roomFor(c, "The Lot at The Complex"), null);
    assert.strictEqual(Z.get("kilby-court"), null, "venues without a map keep the plain card");
    assert.strictEqual(Z.zoneFromNote(c, "meet by the rail"), null, "ordinary notes aren't zones");
  });
  test("every plan has a Rail, and generic-layout notes match the same labels", () => {
    for (const id of Z.ids()) {
      const v = Z.get(id);
      const rails = v.zones.filter((z) => z.kind === "rail");
      assert.ok(rails.length, id + " has a Rail");
      assert.ok(Z.zoneFromNote(v, "📍 Rail"), id + " recognizes 📍 Rail");
    }
    assert.ok(Z.get("saltair").zones.find((z) => z.kind === "rail").low, "Saltair Rail is low-confidence");
    assert.ok(Z.get("soundwell").zones.find((z) => z.kind === "rail").low);
    assert.ok(Z.get("metro-music-hall").zones.find((z) => z.kind === "rail").low);
    assert.ok(Z.get("fairpark").zones.find((z) => z.kind === "rail").low);
    assert.ok(!Z.get("sky-slc").zones.find((z) => z.kind === "rail").low, "Sky Rail is not marked low");
    assert.strictEqual(Z.zoneFromNote(Z.get("delta-center"), "📍 Dance floor").label, "Floor (GA)");
    assert.strictEqual(Z.zoneFromNote(Z.get("saltair"), "📍 Stage").label, "Main stage");
    assert.strictEqual(Z.zoneFromNote(Z.get("the-depot"), "📍 Bar").label, "Center bar");
    assert.strictEqual(Z.zoneFromNote(Z.get("the-complex"), "📍 Rail").label, "Rail (Rockwell)");
    assert.strictEqual(Z.zoneFromNote(Z.get("the-marquis"), "📍 Dance floor").label, "GA floor");
    assert.strictEqual(Z.zoneFromNote(Z.get("urban-lounge"), "📍 Outside").label, "Out front");
    const g = Z.generic();
    assert.ok(g.generic && Z.zoneFromNote(g, "📍 Rail").id === "rail");
    assert.strictEqual(Z.zoneAt(g, 40.7, -111.9), null, "generic plans have no GPS zones");
    assert.strictEqual(Z.get("kilby-court"), null);
  });

  test("plans face the way the real venue does (stage ends, doors, patios)", () => {
    // compass bearing from the building's center to a zone's center
    const bearing = (id, zid) => {
      const v = Z.get(id), r = Z.all(v).find((z) => z.id === zid).rect, a = -v.rotate;
      const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
      const x = cx * Math.cos(a) - cy * Math.sin(a), y = cx * Math.sin(a) + cy * Math.cos(a);
      return ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360;
    };
    const near = (b, want, tol = 50) => Math.abs(((b - want + 540) % 360) - 180) <= tol;
    for (const [id, zid, want] of [
      ["the-depot", "main-stage", 0], ["the-depot", "entry", 180], // north wing; lobby by the Grand Hall
      ["the-complex", "outside-back", 0], ["the-complex", "entry", 180], // The Lot north, door on 100 S
      ["delta-center", "stage", 225], // arena's "south end" faces SW
      ["soundwell", "entry", 180], ["eve-slc", "entry", 270], ["urban-lounge", "entry", 270],
      ["urban-lounge", "outside-back", 90], ["metro-music-hall", "entry", 0], ["metro-music-hall", "outside-back", 180],
      ["sky-slc", "entry", 0], ["the-marquis", "entry", 67], ["downstairs-park-city", "entry", 53], ["fairpark", "entry", 90],
    ]) assert.ok(near(bearing(id, zid), want), `${id}/${zid} faces ${want}° (got ${Math.round(bearing(id, zid))}°)`);
    assert.ok(Z.get("the-depot").trimmed, "the Depot outline is cut down to the north wing");
    assert.ok(Z.get("the-depot").size[1] < 60, "not the whole depot building");
  });
  test("is hidden with the flag off: the zone file is only loaded by the Map tab", () => {
    const fs = require("fs"), path = require("path");
    const html = fs.readFileSync(path.join(__dirname, "../public/index.html"), "utf8");
    assert.ok(!/venue-zones\.js/.test(html), "index.html doesn't load venue-zones.js");
    const cm = fs.readFileSync(path.join(__dirname, "../public/crew-map.js"), "utf8");
    assert.match(cm, /function enabled\(\) \{ return Boolean\(S\(\)\.showCrewV2\); \}/);
  });
});

describe("tap your spot: who can see it", () => {
  const spot = (user, body) => as(user)("POST", `/api/show-crew/${EV}/spot`, body);
  const snap = async (user) => (await as(user)("GET", `/api/show-crew/${EV}`)).data;
  const hereOf = async (user) => (await snap(user)).here || [];
  before(async () => {
    for (const n of ["sam", "tia", "uma", "vic", "wes", "xia", "yan", "zed"]) await addUser(n);
    for (const n of ["sam", "tia", "uma", "vic", "wes", "yan", "zed"]) await going(n, EV); // xia is not going
    await match("sam", "tia");
    await friends("sam", "uma");
    await match("sam", "zed"); // in sam's crew but not picked
    // vic, wes and yan are strangers to sam
  });

  test("a spot must be a zone on this show's venue map", async () => {
    for (const note of ["📍 call me 555-0100", "Rail", "📍 " + "x".repeat(80), 42]) {
      const r = await spot("sam", { note });
      assert.strictEqual(r.status, 400, String(note));
      assert.strictEqual(r.data.code, "bad_spot");
    }
    assert.strictEqual((await snap("sam")).me.note, "");
  });

  test("not going, or crew not open: a clear refusal, nothing saved", async () => {
    const r = await spot("xia", { note: "📍 Rail" });
    assert.strictEqual(r.status, 403);
    assert.strictEqual(r.data.code, "crew_not_going");
    v2on = false;
    try { assert.strictEqual((await spot("sam", { note: "📍 Rail" })).status, 404); } finally { v2on = true; }
  });

  test("friends and matches by default; an old-style tap needs no GPS", async () => {
    const r = await spot("sam", { note: "📍 Rail" });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.me.note, "📍 Rail");
    assert.strictEqual(r.data.me.sharing, false, "a spot is not location sharing");
    assert.strictEqual(r.data.me.audience, "all");
    for (const n of ["tia", "uma", "zed"]) assert.strictEqual(member(await snap(n), "sam").note, "📍 Rail", n + " sees the spot");
    assert.strictEqual((await snap("vic")).here.length, 0, "a stranger sees nothing");
    assert.ok(!(await snap("vic")).members.length || !(await snap("vic")).members.find((m) => m.user.id === U.sam));
  });

  test("picked: only the people I chose see the spot", async () => {
    const r = await spot("sam", { note: "📍 Bar", audience: "picked", picked: [U.tia, U.vic] });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.data.me.picked, [U.tia], "strangers can't be picked");
    assert.strictEqual(member(await snap("tia"), "sam").note, "📍 Bar");
    assert.strictEqual(member(await snap("uma"), "sam").note, "", "friend not picked");
    assert.strictEqual(member(await snap("zed"), "sam").note, "", "match not picked");
    assert.strictEqual((await snap("vic")).here.length, 0);
    assert.strictEqual((await spot("sam", { note: "📍 Bar", audience: "picked", picked: [] })).status, 400);
  });

  test("moving it is one call and keeps who can see it and for how long", async () => {
    const r = await spot("sam", { note: "📍 Stage" }); // generic labels land on the venue's own zone
    assert.strictEqual(r.data.me.note, "📍 Main stage");
    assert.strictEqual(r.data.me.audience, "picked");
    assert.deepStrictEqual(r.data.me.picked, [U.tia]);
  });

  test("anyone at this show: strangers going to the show see the zone and first name only", async () => {
    const r = await spot("sam", { note: "📍 Rail", audience: "show", minutes: 60 });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.data.me.audience, "show");
    assert.ok(r.data.me.shareUntil, "public always has a time limit");
    assert.ok(Date.parse(r.data.me.shareUntil) - Date.now() <= 61 * 60 * 1000);
    const v = await snap("vic");
    assert.strictEqual(v.here.length, 1);
    const h = v.here[0];
    assert.strictEqual(h.note, "📍 Rail");
    assert.strictEqual(h.user.name, "Sam");
    assert.deepStrictEqual(Object.keys(h.user).sort(), ["avatar", "id", "name", "photos"].filter((k) => k in h.user).sort(), "no username, email, age or location");
    const raw = JSON.stringify(h);
    assert.ok(!/"(lat|lng|accuracy|username|age|email)"/i.test(raw), "zone only: " + raw);
    assert.ok(!v.members.find((m) => m.user.id === U.sam), "not in vic's crew");
    // crew still gets it the usual way
    for (const n of ["tia", "uma", "zed"]) assert.strictEqual(member(await snap(n), "sam").note, "📍 Rail");
  });

  test("anyone at this show: no minutes means 2 hours, never 'until the show ends'", async () => {
    const r = await spot("sam", { note: "📍 Rail", audience: "show" });
    const mins = (Date.parse(r.data.me.shareUntil) - Date.now()) / 60000;
    assert.ok(mins > 110 && mins <= 121, "about 2 hours, got " + mins);
    const s = await as("sam")("POST", `/api/show-crew/${EV}/share`, { audience: "show" });
    assert.ok(s.data.me.shareUntil, "the location sheet can't make a public share open-ended either");
  });

  test("public visibility is limited to people going, 18+, in the crew, not blocked", async () => {
    await spot("sam", { note: "📍 Rail", audience: "show", minutes: 120 });
    assert.strictEqual((await snap("xia")).here, undefined, "not going: nothing");
    assert.strictEqual((await snap("xia")).members.length, 0);
    // blocked either way
    await db.prepare(`INSERT INTO blocks (user_id, blocked_id) VALUES (?,?)`).run(U.wes, U.sam);
    assert.strictEqual((await snap("wes")).here.length, 0, "wes blocked sam");
    await db.prepare(`DELETE FROM blocks WHERE user_id=? AND blocked_id=?`).run(U.wes, U.sam);
    await db.prepare(`INSERT INTO blocks (user_id, blocked_id) VALUES (?,?)`).run(U.sam, U.wes);
    assert.strictEqual((await snap("wes")).here.length, 0, "sam blocked wes");
    await db.prepare(`DELETE FROM blocks WHERE user_id=? AND blocked_id=?`).run(U.sam, U.wes);
    assert.strictEqual((await snap("wes")).here.length, 1);
    // someone who left the crew sees nobody
    await as("yan")("POST", `/api/show-crew/${EV}/leave`, {});
    assert.strictEqual((await hereOf("yan")).length, 0, "left the crew: sees nobody");
    await as("yan")("POST", `/api/show-crew/${EV}/rejoin`, {});
    // a minor never shows up, and never sees anyone
    await db.prepare(`UPDATE users SET age=17 WHERE id=?`).run(U.vic);
    try {
      assert.strictEqual((await snap("vic")).here.length, 0, "under 18 sees nobody");
      await db.prepare(`UPDATE users SET age=17 WHERE id=?`).run(U.sam);
      assert.strictEqual((await snap("wes")).here.length, 0, "an under-18 owner is never listed");
    } finally { await db.prepare(`UPDATE users SET age=25 WHERE id IN (?,?)`).run(U.vic, U.sam); }
  });

  test("a spot that is not a drawn zone, or free text, is never shown to strangers", async () => {
    await db.prepare(`UPDATE crew_show_status SET note=? WHERE event_id=? AND user_id=?`).run("📍 meet me at 555-0100", EV, U.sam);
    assert.strictEqual((await snap("vic")).here.length, 0);
    await spot("sam", { note: "📍 Rail" });
  });

  test("time limit: past it nobody sees the spot, and the sweeper clears it and the public audience", async () => {
    await db.prepare(`UPDATE crew_show_status SET share_until=? WHERE event_id=? AND user_id=?`).run(new Date(Date.now() - 1000).toISOString(), EV, U.sam);
    assert.strictEqual((await snap("vic")).here.length, 0);
    assert.strictEqual(member(await snap("tia"), "sam").note, "");
    assert.strictEqual((await snap("sam")).me.note, "");
    await crew.sweepExpired(db, Date.now());
    const row = await db.prepare(`SELECT note, audience FROM crew_show_status WHERE event_id=? AND user_id=?`).get(EV, U.sam);
    assert.strictEqual(row.note, "");
    assert.strictEqual(row.audience, "all");
  });

  test("stop: clears the spot at once and goes back to the default audience", async () => {
    await spot("sam", { note: "📍 Dance floor", audience: "show", minutes: 120 });
    assert.strictEqual((await snap("vic")).here.length, 1);
    const r = await spot("sam", { note: "" });
    assert.strictEqual(r.data.me.note, "");
    assert.strictEqual(r.data.me.audience, "all");
    assert.strictEqual(r.data.me.shareUntil, null);
    assert.strictEqual((await snap("vic")).here.length, 0);
  });

  test("turning off live location keeps a public spot's own time limit, and leaving removes it", async () => {
    await as("sam")("POST", `/api/show-crew/${EV}/share`, { audience: "show", minutes: 60 });
    await spot("sam", { note: "📍 Bar" });
    await as("sam")("POST", `/api/show-crew/${EV}/location/stop`, {});
    const me = (await snap("sam")).me;
    assert.strictEqual(me.sharing, false);
    assert.ok(me.shareUntil, "spot keeps its timer");
    assert.strictEqual((await snap("vic")).here.length, 1);
    await as("sam")("POST", `/api/show-crew/${EV}/leave`, {});
    assert.strictEqual((await snap("vic")).here.length, 0);
    await as("sam")("POST", `/api/show-crew/${EV}/rejoin`, {});
  });

  test("the map sends the zone of people I may see, never a point for strangers", async () => {
    await spot("sam", { note: "📍 Rail", audience: "show", minutes: 120 });
    const vic = (await as("vic")("GET", `/api/show-crew/map`)).data;
    const s = vic.shows.find((x) => x.event.id === EV);
    const sp = s.spots.find((x) => x.user.id === U.sam);
    assert.ok(sp && sp.everyone && sp.note === "📍 Rail");
    assert.ok(!vic.people.find((p) => p.user.id === U.sam), "no GPS dot for a stranger");
    const tia = (await as("tia")("GET", `/api/show-crew/map`)).data;
    assert.ok(tia.shows.find((x) => x.event.id === EV).spots.find((x) => x.user.id === U.sam));
    const today = (await as("sam")("GET", `/api/show-crew/today`)).data.crews.find((c) => c.event.id === EV);
    assert.strictEqual(today.spot, "Rail");
    assert.strictEqual(today.audience, "show");
  });
});

// ---- Venue area never leaks a point (Boston approved Dec 9, 2026) ----
describe("venue area: no point on any route, websocket or pin", () => {
  const VA = "fest-area", VB = "fest-nopreset";
  const WES = { lat: 40.74311, lng: -112.19277 };   // venue-area sharer at a known venue (Saltair)
  const XEN = { lat: 41.31377, lng: -111.88234 };   // venue-area sharer at a venue with no preset
  const YAN = { lat: 40.74366, lng: -112.19133 };   // exact-spot sharer at Saltair
  let wsToVic = [];
  // Every number in the payload that equals the raw point or its 4/3/2-decimal roundings (so a point can't hide in a rounded value).
  const leaks = (obj, pt) => {
    const bad = new Set();
    for (const v of [pt.lat, pt.lng]) for (const d of [6, 5, 4, 3, 2]) bad.add(Math.round(v * 10 ** d) / 10 ** d);
    const hits = [];
    (function walk(x) {
      if (typeof x === "number" && bad.has(x)) hits.push(x);
      else if (x && typeof x === "object") Object.values(x).forEach(walk);
    })(obj);
    return hits;
  };
  before(async () => {
    for (const n of ["qvic", "qwes", "qxen", "qyan"]) await addUser(n);
    const now = Date.now();
    await db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(VA, "Area Night", "Magna", "Tonight", "Saltair", "12408 W Saltair Dr, Magna, UT 84044", new Date(now - HOUR).toISOString(), new Date(now + 4 * HOUR).toISOString(), "key-" + VA);
    await db.prepare(`INSERT INTO events (id, name, city, date_label, venue, address, starts_at, ends_at, event_key) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(VB, "Barn Night", "Logan", "Tonight", "Backyard Barn", "1 Test Rd, Logan, UT", new Date(now - HOUR).toISOString(), new Date(now + 4 * HOUR).toISOString(), "key-" + VB);
    for (const n of ["qvic", "qwes", "qyan"]) await going(n, VA);
    for (const n of ["qvic", "qxen"]) await going(n, VB);
    await friends("qvic", "qwes"); await friends("qvic", "qyan"); await friends("qvic", "qxen");
    clearSent();
    await as("qwes")("POST", `/api/show-crew/${VA}/share`, { precision: "venue" });
    await as("qwes")("POST", `/api/show-crew/${VA}/location`, { ...WES, accuracy: 5 });
    await as("qyan")("POST", `/api/show-crew/${VA}/share`, { precision: "precise" });
    await as("qyan")("POST", `/api/show-crew/${VA}/location`, { ...YAN, accuracy: 5 });
    await as("qxen")("POST", `/api/show-crew/${VB}/share`, { precision: "venue" });
    await as("qxen")("POST", `/api/show-crew/${VB}/location`, { ...XEN, accuracy: 5 });
    wsToVic = sent.filter((p) => p.id === U.qvic && p.kind === "location");
  });

  test("GET /api/show-crew/:eventId: a venue-area sharer is the venue only", async () => {
    const r = await as("qvic")("GET", `/api/show-crew/${VA}`);
    assert.strictEqual(r.status, 200);
    const wes = member(r.data, "qwes");
    assert.strictEqual(wes.precision, "venue");
    assert.deepStrictEqual(Object.keys(wes.location).sort(), ["accuracy", "area", "at", "fresh", "lat", "lng", "venueId", "venueName"]);
    assert.strictEqual(wes.location.area, true);
    assert.strictEqual(wes.location.lat, null); assert.strictEqual(wes.location.lng, null);
    assert.strictEqual(wes.location.venueName, "The Great Saltair");
    assert.deepStrictEqual(leaks(r.data, WES), [], "no raw or rounded point anywhere in the response");
    // Exact spot is unchanged (4 decimals).
    const yan = member(r.data, "qyan");
    assert.strictEqual(yan.location.lat, 40.7437); assert.strictEqual(yan.location.lng, -112.1913);
    assert.ok(!yan.location.area);
  });

  test("the sharer still sees their own point", async () => {
    const r = await as("qwes")("GET", `/api/show-crew/${VA}`);
    assert.strictEqual(r.data.me.location.lat, 40.743); assert.strictEqual(r.data.me.location.lng, -112.193);
  });

  test("no venue location known: venue-area sharers are not located at all", async () => {
    const r = await as("qvic")("GET", `/api/show-crew/${VB}`);
    const xen = member(r.data, "qxen");
    assert.ok(xen, "still in the crew");
    assert.strictEqual(xen.location, null);
    assert.deepStrictEqual(leaks(r.data, XEN), []);
  });

  test("GET /api/show-crew/:eventId/members/:userId", async () => {
    const a = await as("qvic")("GET", `/api/show-crew/${VA}/members/${U.qwes}`);
    assert.strictEqual(a.status, 200);
    assert.strictEqual(a.data.location.area, true);
    assert.strictEqual(a.data.location.lat, null);
    assert.deepStrictEqual(leaks(a.data, WES), []);
    const b = await as("qvic")("GET", `/api/show-crew/${VB}/members/${U.qxen}`);
    assert.strictEqual(b.data.location, null);
    assert.deepStrictEqual(leaks(b.data, XEN), []);
    const c = await as("qvic")("GET", `/api/show-crew/${VA}/members/${U.qyan}`);
    assert.strictEqual(c.data.location.lat, 40.7437);
    const self = await as("qwes")("GET", `/api/show-crew/${VA}/members/${U.qwes}`);
    assert.strictEqual(self.data.location.lat, 40.743, "your own point is yours");
  });

  test("websocket location message", async () => {
    const toVic = wsToVic; // captured when wes and xen posted their first point (later posts are rate limited)
    const w = toVic.filter((p) => p.eventId === VA && p.from.id === U.qwes).pop();
    const x = toVic.filter((p) => p.eventId === VB && p.from.id === U.qxen).pop();
    assert.ok(w && x, "both location messages were sent");
    assert.strictEqual(w.location.area, true); assert.strictEqual(w.location.lat, null); assert.strictEqual(w.location.lng, null);
    assert.strictEqual(w.location.venueName, "The Great Saltair");
    assert.strictEqual(x.location, null, "no venue location known: nothing is sent");
    assert.deepStrictEqual(leaks(toVic, WES), []);
    assert.deepStrictEqual(leaks(toVic, XEN), []);
    const y = toVic.filter((p) => p.eventId === VA && p.from.id === U.qyan && p.location).pop();
    assert.strictEqual(y.location.lat, 40.7437, "exact spot is sent as before");
  });

  test("I'm lost ping: venue-area sharers carry the venue, never a point", async () => {
    await as("qwes")("POST", `/api/show-crew/${VA}/location`, { ...WES, accuracy: 5 });
    const ping = await as("qwes")("POST", `/api/show-crew/${VA}/lost`, { note: "by the bar" });
    assert.strictEqual(ping.status, 200);
    const row = await db.prepare(`SELECT lat, lng FROM crew_show_pings WHERE event_id=? AND user_id=?`).get(VA, U.qwes);
    assert.strictEqual(row.lat, 40.7472, "stored at the venue center, not their point");
    const snap = (await as("qvic")("GET", `/api/show-crew/${VA}`)).data;
    const p = snap.pings.find((x) => x.by.id === U.qwes);
    assert.strictEqual(p.lat, null); assert.strictEqual(p.lng, null);
    assert.strictEqual(p.area, true); assert.strictEqual(p.venueName, "The Great Saltair");
    assert.deepStrictEqual(leaks(snap, WES), []);
    // No venue known: no coordinates stored or sent.
    await as("qxen")("POST", `/api/show-crew/${VB}/location`, { ...XEN, accuracy: 5 });
    await as("qxen")("POST", `/api/show-crew/${VB}/lost`, { note: "lost" });
    const row2 = await db.prepare(`SELECT lat, lng FROM crew_show_pings WHERE event_id=? AND user_id=?`).get(VB, U.qxen);
    assert.strictEqual(row2.lat, null); assert.strictEqual(row2.lng, null);
    const snap2 = (await as("qvic")("GET", `/api/show-crew/${VB}`)).data;
    const p2 = snap2.pings.find((x) => x.by.id === U.qxen);
    assert.strictEqual(p2.lat, null); assert.ok(!p2.area);
    // Old rows with an exact point are masked on read too.
    await db.prepare(`UPDATE crew_show_pings SET lat=?, lng=? WHERE event_id=? AND user_id=?`).run(WES.lat, WES.lng, VA, U.qwes);
    assert.deepStrictEqual(leaks((await as("qvic")("GET", `/api/show-crew/${VA}`)).data, WES), []);
    // An exact sharer's ping keeps its point.
    await as("qyan")("POST", `/api/show-crew/${VA}/lost`, { note: "here" });
    const py = (await as("qvic")("GET", `/api/show-crew/${VA}`)).data.pings.find((x) => x.by.id === U.qyan);
    assert.strictEqual(py.lat, 40.7437);
  });

  test("pins: venue-area pins snap to the venue (no coordinates if unknown); exact pins unchanged", async () => {
    const a = await as("qwes")("POST", `/api/show-crew/${VA}/pins`, { label: "Bar", ...WES });
    assert.strictEqual(a.status, 200);
    const rowA = await db.prepare(`SELECT lat, lng FROM crew_show_pins WHERE event_id=? AND user_id=?`).get(VA, U.qwes);
    assert.strictEqual(rowA.lat, 40.7472); assert.strictEqual(rowA.lng, -112.1881);
    const b = await as("qxen")("POST", `/api/show-crew/${VB}/pins`, { label: "Gate", ...XEN });
    assert.strictEqual(b.status, 200);
    const rowB = await db.prepare(`SELECT lat, lng FROM crew_show_pins WHERE event_id=? AND user_id=?`).get(VB, U.qxen);
    assert.strictEqual(rowB.lat, null, "venue unknown: no point stored"); assert.strictEqual(rowB.lng, null);
    await as("qyan")("POST", `/api/show-crew/${VA}/pins`, { label: "Stage", ...YAN });
    const rowY = await db.prepare(`SELECT lat, lng FROM crew_show_pins WHERE event_id=? AND user_id=?`).get(VA, U.qyan);
    assert.strictEqual(rowY.lat, 40.7437); assert.strictEqual(rowY.lng, -112.1913);
    const snap = (await as("qvic")("GET", `/api/show-crew/${VA}`)).data;
    const pw = snap.pins.find((x) => x.label === "Bar"), py = snap.pins.find((x) => x.label === "Stage");
    assert.strictEqual(pw.area, true); assert.strictEqual(pw.lat, 40.7472);
    assert.strictEqual(py.lat, 40.7437); assert.ok(!py.area);
    assert.deepStrictEqual(leaks(snap, WES), []);
    // A pin saved while sharing exactly is masked once the owner is venue-area.
    await db.prepare(`UPDATE crew_show_pins SET lat=?, lng=? WHERE event_id=? AND user_id=?`).run(WES.lat, WES.lng, VA, U.qwes);
    assert.deepStrictEqual(leaks((await as("qvic")("GET", `/api/show-crew/${VA}`)).data, WES), []);
  });

  test("the map shows venue-area people on the venue only, and not at all without a known venue", async () => {
    const r = await as("qvic")("GET", `/api/show-crew/map`);
    const by = (n) => r.data.people.find((p) => p.user.id === U[n]);
    assert.ok(by("qwes") && by("qwes").area === true && by("qwes").lat === 40.7472 && by("qwes").lng === -112.1881);
    assert.strictEqual(by("qxen"), undefined);
    assert.ok(by("qyan") && by("qyan").area === false && by("qyan").lat === 40.7437);
    assert.deepStrictEqual(leaks(r.data.people, WES), []);
    assert.deepStrictEqual(leaks(r.data.people, XEN), []);
  });

  test("Safety Buddy's own read of the crew point is untouched", async () => {
    await as("qwes")("POST", `/api/show-crew/${VA}/location`, { ...WES, accuracy: 5 }).catch(() => {});
    const loc = await crew.getLastLocation(db, U.qwes, VA);
    assert.ok(loc && typeof loc.lat === "number", "getLastLocation still returns the stored point for Safety Buddy");
    const st = await crew.getCrewMemberStatus(db, U.qwes, U.qwes, VA);
    assert.ok(st.location && typeof st.location.lat === "number");
  });

  test("flag off: nothing changes (old routes keep their old shape)", async () => {
    v2on = false;
    try {
      const r = await as("qvic")("GET", `/api/show-crew/${VA}`);
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.data.v2, undefined);
      for (const m of r.data.members) if (m.location) assert.ok(!("area" in m.location));
    } finally { v2on = true; }
  });

  test("venue-area pin at an unknown venue: others get the label only, the owner sees their pin", async () => {
    // New pin: nothing stored, nothing sent to others.
    const b = await as("qxen")("POST", `/api/show-crew/${VB}/pins`, { label: "Back gate", ...XEN });
    assert.strictEqual(b.status, 200);
    const stored = await db.prepare(`SELECT lat, lng FROM crew_show_pins WHERE event_id=? AND user_id=? AND label='Back gate'`).get(VB, U.qxen);
    assert.strictEqual(stored.lat, null); assert.strictEqual(stored.lng, null);
    // Older venue-unknown pin that was stored with a 3-decimal point: masked on read.
    await db.prepare(`INSERT INTO crew_show_pins (id, event_id, user_id, label, lat, lng, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run("old-pin-xen", VB, U.qxen, "Old gate", 41.314, -111.882, new Date().toISOString(), new Date(Date.now() + 6 * HOUR).toISOString());
    const snap = (await as("qvic")("GET", `/api/show-crew/${VB}`)).data;
    for (const label of ["Back gate", "Old gate"]) {
      const p = snap.pins.find((x) => x.label === label);
      assert.ok(p, label + " listed for the crew");
      assert.strictEqual(p.lat, null); assert.strictEqual(p.lng, null);
      assert.strictEqual(p.area, true);
      assert.strictEqual(p.mine, false);
    }
    assert.deepStrictEqual(leaks(snap, XEN), [], "no coordinate of the pin (raw, 4, 3 or 2 decimals) in another member's snapshot");
    assert.deepStrictEqual(leaks(snap.pins, { lat: 41.314, lng: -111.882 }), []);
    // The owner still sees their pins in their own snapshot.
    const own = (await as("qxen")("GET", `/api/show-crew/${VB}`)).data;
    const mine = own.pins.filter((x) => x.mine);
    assert.ok(mine.some((x) => x.label === "Back gate") && mine.some((x) => x.label === "Old gate"));
    // Member route returns no pins at all.
    const ms = (await as("qvic")("GET", `/api/show-crew/${VB}/members/${U.qxen}`)).data;
    assert.ok(!("pins" in ms));
    assert.deepStrictEqual(leaks(ms, XEN), []);
    // Map route returns no pins.
    const map = (await as("qvic")("GET", `/api/show-crew/map`)).data;
    assert.ok(!JSON.stringify(map).includes("Back gate") && !JSON.stringify(map).includes("Old gate"));
    assert.deepStrictEqual(leaks(map, XEN), []);
    // Pin websocket message is label only.
    clearSent();
    await as("qxen")("POST", `/api/show-crew/${VB}/pins`, { label: "Third gate", ...XEN });
    const pinMsgs = sent.filter((p) => p.kind === "pin");
    assert.ok(pinMsgs.length >= 1);
    for (const m of pinMsgs) { assert.ok(!("lat" in m) && !("lng" in m)); }
    assert.deepStrictEqual(leaks(pinMsgs, XEN), []);
  });

  test("client lists a venue-only pin by label ('venue area'), never on the radar or map", async () => {
    const src = fs.readFileSync(path.join(__dirname, "../public/show-crew.js"), "utf8");
    assert.match(src, /p\.area \? \(p\.lat != null \? " · at the venue" : " · venue area"\)/);
    assert.strictEqual((src.match(/p\.lat != null && p\.lng != null && !p\.area/g) || []).length, 2, "radar and venue map skip area pins");
  });
});
