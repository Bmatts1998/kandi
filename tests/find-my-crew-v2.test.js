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
    assert.ok(lee && lee.area === true && lee.lat === 41.22 && lee.lng === -111.969, "no preset: the ~110 m rounded point only");
    assert.strictEqual(r.data.me, null, "viewer isn't sharing");
    assert.ok(r.data.places.length >= 36 && r.data.places.some((v) => v.id === "dixie-center"), "known Utah venues for the statewide view");
    assert.ok(r.data.shows.every((x) => typeof x.myNote === "string"), "own note per show (zone prototype)");
  });
});
