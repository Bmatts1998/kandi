"use strict";

// Find My Crew: a temporary, per-show crew for people marked going.
//
// Who is in my crew for a show?
//   Everyone who (1) has an event_going RSVP for that show, (2) is a match of
//   mine or a mutual follow (we follow each other), (3) has not blocked me and
//   I have not blocked them, (4) is 18+, and (5) has not left the show's crew.
//   Crews are ego-centric and pairwise: you see someone's note, location, pins
//   and "I'm lost" pings only when both of you are going, connected, unblocked
//   and still in the crew. There is no "friend of a friend" visibility.
//
// When is it open?
//   From midnight (America/Denver) on the show's start day (or 12 hours before
//   start, whichever is earlier) until 6 AM Denver after the show ends. Without
//   ends_at, a show is assumed to run 4 hours. After that, every crew row for
//   the show (notes, GPS, pins, pings) is deleted by the sweeper and is never
//   returned by the API even before the sweeper runs.
//
// Location is opt-in. Browser geolocation is rounded to ~11 m (4 decimals) and
// only the latest point is kept per person per show. Stopping sharing or
// leaving the crew wipes it immediately.
//
// -------------------------------------------------------------------------
// Reusable API (for the Safety buddy check-in and other features)
// -------------------------------------------------------------------------
// In-process (require("./show-crew")):
//   crewWindow(eventRow)                       -> { opensAt, expiresAt } (ms) or null
//   getCrewSnapshot(db, viewerId, eventIdOrKey, { blockedSet })
//        -> { status: "active"|"upcoming"|"ended"|"not_going"|"no_time"|"not_found",
//             event, opensAt, expiresAt, me, members[], pins[], pings[] }
//   crewMemberIds(db, userId, eventIdOrKey, { blockedSet }) -> [userId, ...]
//        (the user's current crew for the show, excluding themselves; [] when closed)
//   isCrewPair(db, viewerId, targetId, eventIdOrKey, { blockedSet }) -> boolean
//   getLastLocation(db, userId, eventIdOrKey)
//        -> { lat, lng, accuracy, at, note } or null (null when not sharing / expired)
//   getCrewMemberStatus(db, viewerId, targetId, eventIdOrKey, { blockedSet })
//        -> { member: boolean, user, note, location|null, expiresAt } (location only for crew pairs)
//   notifyCrew(ctx, userId, event, payload)    -> broadcast a WS payload to the user's crew
//
// HTTP (all require a signed-in session):
//   GET  /api/show-crew/today                         active crews for shows I'm going to (home banner)
//   GET  /api/show-crew/:eventId                      full snapshot (shape above)
//   GET  /api/show-crew/:eventId/members/:userId      { member, user, note, location, expiresAt }
//                                                 403 unless viewer is that user or a crew pair
//   POST /api/show-crew/:eventId/note        { note }                 short location note (<= 60 chars)
//   POST /api/show-crew/:eventId/location    { lat, lng, accuracy }   opt-in GPS update
//   POST /api/show-crew/:eventId/location/stop                        stop sharing + wipe GPS
//   POST /api/show-crew/:eventId/pins        { label, lat?, lng? }    meet-up pin (max 3 each)
//   DELETE /api/show-crew/:eventId/pins/:pinId
//   POST /api/show-crew/:eventId/lost        { note? }                "I'm lost" ping to the crew
//   POST /api/show-crew/:eventId/pings/:pingId/resolve                mark my ping found
//   POST /api/show-crew/:eventId/leave | /rejoin
// WebSocket payload to crew members on any change:
//   { type: "show-crew", eventId, kind: "note"|"location"|"pin"|"lost"|"found"|"leave"|"join", from }
//
// -------------------------------------------------------------------------
// Phase 1 additions, behind FIND_MY_CREW_V2=1 (default off)
// -------------------------------------------------------------------------
// With the flag off, nothing below changes behavior: no new columns or tables
// are created, the new routes answer 404, and the old routes behave as before.
//
// Who sees my location (audience): "all" (friends and matches in my crew, the
//   default), "matches", "friends", or "picked" (people I choose from my crew).
//   Notes, pins and "I'm lost" pings still go to the whole crew; the location
//   point (and the point attached to a lost ping) only goes to the audience.
//   Blocks and the crew rules above still apply first.
// Time limit: share_until (1, 2 or 4 hours, or until the crew window ends).
//   After it, the point is hidden at once and wiped by the sweeper.
// Precision: "venue" (default, ~110 m, 3 decimals) or "precise" (opt-in, ~11 m, 4 decimals).
// Rate limit: one stored point per person per show every 30 s, and a point
//   within 10 m of the last one is not re-stored for 60 s. Location posts get
//   a tiny ack instead of a full snapshot, and the crew gets the point over
//   the websocket, so a busy show does not multiply Neon reads and transfer.
// Background (native app only, needs a new iOS/Android build): POST /share
//   with background:true returns a one-show token. The native watcher sends
//   it as X-Crew-Token so posts work while the app is closed, without the web
//   session cookie. The token dies on Stop, Leave, share_until, or the end of
//   the crew window. Only its SHA-256 hash is stored.
// I'm lost also sends a push (APNs/FCM) to the crew, without the note or GPS.
//
// "Anyone at this show" (audience "show", FIND_MY_CREW_V2): the zone you tapped on the venue map
//   ("📍 Rail") is shown by name and first name to every signed-in, adult, unblocked person who is
//   also going to that show and has not left its crew, not just friends and matches. Zone only: no
//   GPS, no coordinates, no username. It always has a time limit (1, 2 or 4 hours, default 2) and
//   ends at once on Stop or Leave. Friends and matches in the crew who are allowed to see it get it
//   like any other audience (and still get the GPS point if you also turn that on).
//
// HTTP (v2):
//   POST /api/show-crew/:eventId/share   { audience, picked[], minutes|null, precision, background }
//   POST /api/show-crew/:eventId/spot    { note: "📍 Rail"|"" , audience?, picked[]?, minutes? }  set or clear my spot (no GPS)
//   POST /api/show-crew/stop-all                                   stop every share I have, wipe GPS

const crypto = require("crypto");
const screeningNotice = require("./screening-notice");
const { resolveEvent, isAdult } = require("./meetup");

const TZ = "America/Denver";
const HOUR = 3600 * 1000;
const DEFAULT_SHOW_HOURS = 4;
const MAX_NOTE = 60;
const MAX_PIN_LABEL = 40;
const MAX_PINS_EACH = 3;
const LOST_COOLDOWN_MS = 60 * 1000;
const LOCATION_FRESH_MS = 30 * 60 * 1000;

// ---------- Phase 1 (FIND_MY_CREW_V2) ----------
const V2_FLAG = "FIND_MY_CREW_V2";
const MIN_LOCATION_MS = 30 * 1000;
const SAME_SPOT_M = 10;
const SAME_SPOT_MS = 60 * 1000;
const AUDIENCES = new Set(["all", "matches", "friends", "picked", "show"]);
const DEFAULT_SHOW_MINUTES = 120;
const MAX_HERE = 300;
const PRECISIONS = new Set(["precise", "venue"]);
const SHARE_MINUTES = new Set([60, 120, 240]);
const MAX_PICKED = 50;
function v2FromEnv(env) { return String((env || process.env)[V2_FLAG] || "").trim() === "1"; }
const { venueFor, listVenues } = require("./venue-presets");
const { eventLiveWindow, eventIsLive, loadLatestSetEnds } = require("./event-end");
const zonesLib = require("../public/venue-zones.js");

// ---------- "where I am" spots (a zone tapped on the venue map, saved as the crew note "📍 Rail") ----------
const isSpotNote = (n) => /^\u{1F4CD}/u.test(String(n || ""));
function spotPlanFor(ev) {
  const v = venueFor(ev);
  return (v && zonesLib.get(v.id)) || zonesLib.generic();
}
// -> canonical note ("📍 Rail") for a zone of this show's venue map, or null.
function canonicalSpot(ev, note) {
  const z = zonesLib.zoneFromNote(spotPlanFor(ev), note);
  return z ? zonesLib.noteFor(z) : null;
}

// ---------- time helpers (America/Denver) ----------
const fmt = new Intl.DateTimeFormat("en-US", {
  timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
});
function tzParts(ms) {
  const o = {};
  for (const p of fmt.formatToParts(new Date(ms))) if (p.type !== "literal") o[p.type] = Number(p.value);
  return { y: o.year, m: o.month, d: o.day, h: o.hour % 24, mi: o.minute, s: o.second };
}
function tzOffset(ms) {
  const p = tzParts(ms);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - (Math.floor(ms / 1000) * 1000);
}
// Wall-clock time in Denver -> epoch ms. Day overflow (d+1) is normalized by Date.UTC.
function zoned(y, m, d, h) {
  const guess = Date.UTC(y, m - 1, d, h || 0);
  const off = tzOffset(guess);
  let t = guess - off;
  const off2 = tzOffset(t);
  if (off2 !== off) t = guess - off2;
  return t;
}
function nextSixAm(ms) {
  const p = tzParts(ms);
  let t = zoned(p.y, p.m, p.d, 6);
  if (t <= ms) t = zoned(p.y, p.m, p.d + 1, 6);
  return t;
}
function parseTime(v) {
  if (!v) return NaN;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? t : NaN;
}

function crewWindow(ev) {
  if (!ev) return null;
  const start = parseTime(ev.starts_at || ev.startsAt);
  if (!Number.isFinite(start)) return null;
  let end = parseTime(ev.ends_at || ev.endsAt);
  if (!Number.isFinite(end) || end < start) end = start;
  end = Math.max(end, start + DEFAULT_SHOW_HOURS * HOUR);
  const p = tzParts(start);
  const opensAt = Math.min(zoned(p.y, p.m, p.d, 0), start - 12 * HOUR);
  return { opensAt, expiresAt: nextSixAm(end) };
}
function windowStatus(win, now) {
  if (!win) return "no_time";
  if (now < win.opensAt) return "upcoming";
  if (now >= win.expiresAt) return "ended";
  return "active";
}

// ---------- small helpers ----------
const iso = (ms) => new Date(ms).toISOString();
const clip = (v, n) => String(v == null ? "" : v).replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
function roundCoord(v) { return Math.round(Number(v) * 1e4) / 1e4; }
function validLat(v) { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) && n >= -90 && n <= 90; }
function validLng(v) { const n = Number(v); return v !== null && v !== "" && Number.isFinite(n) && n >= -180 && n <= 180; }
function num(v) { return v == null || v === "" ? null : Number(v); }
function meters(a, b) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function newId() { return crypto.randomBytes(9).toString("base64url"); }

async function defaultBlockedSet(db, userId) {
  const rows = await db.prepare(`SELECT blocked_id AS id FROM blocks WHERE user_id=? UNION SELECT user_id AS id FROM blocks WHERE blocked_id=?`).all(userId, userId);
  const set = new Set(rows.map((r) => Number(r.id)));
  for (const id of await require("./demo-hide").hiddenDemoIds(db, userId)) set.add(id);
  for (const id of await require("./access-hide").hiddenBlockedIds(db, userId)) set.add(id);
  return set;
}

// id -> "match" | "friend" | "both". Matches and mutual follows are both symmetric.
async function relationMap(db, userId) {
  const me = Number(userId);
  const out = new Map();
  const ms = await db.prepare(`SELECT a_id, b_id FROM matches WHERE a_id=? OR b_id=?`).all(me, me);
  for (const m of ms) out.set(Number(m.a_id) === me ? Number(m.b_id) : Number(m.a_id), "match");
  const fs = await db.prepare(`SELECT f1.following_id AS id FROM follows f1 JOIN follows f2 ON f2.follower_id = f1.following_id AND f2.following_id = f1.follower_id WHERE f1.follower_id=?`).all(me);
  for (const f of fs) { const id = Number(f.id); out.set(id, out.get(id) === "match" ? "both" : "friend"); }
  out.delete(me);
  return out;
}

async function connectedIds(db, userId) {
  return new Set((await relationMap(db, userId)).keys());
}

function audienceOf(row) { const a = row && row.audience; return AUDIENCES.has(a) ? a : "all"; }
function precisionOf(row) { const p = row && row.precision; return PRECISIONS.has(p) ? p : "venue"; }

// May viewerId see ownerId's location point? Crew membership is checked by the caller.
async function audienceAllows(db, eventId, ownerRow, ownerId, viewerId, relation) {
  if (Number(ownerId) === Number(viewerId)) return true;
  const a = audienceOf(ownerRow);
  if (a === "all" || a === "show") return true; // "show": the crew sees it like "all"; the rest of the show sees the zone only
  if (a === "matches") return relation === "match" || relation === "both";
  if (a === "friends") return relation === "friend" || relation === "both";
  if (a === "picked") {
    try {
      const r = await db.prepare(`SELECT viewer_id FROM crew_show_audience WHERE event_id=? AND user_id=? AND viewer_id=?`).get(eventId, Number(ownerId), Number(viewerId));
      return Boolean(r);
    } catch (_) { return false; }
  }
  return false;
}

async function pickedIds(db, eventId, ownerId) {
  try {
    const rows = await db.prepare(`SELECT viewer_id FROM crew_show_audience WHERE event_id=? AND user_id=?`).all(eventId, Number(ownerId));
    return rows.map((r) => Number(r.viewer_id));
  } catch (_) { return []; }
}

async function goingUserIds(db, ev) {
  let key = ev.event_key || "";
  if (!key) { try { key = require("./event-key").eventKey(ev) || ""; } catch (_) { key = ""; } }
  const rows = key
    ? await db.prepare(`SELECT DISTINCT user_id FROM event_going WHERE event_id=? OR event_key=?`).all(ev.id, key)
    : await db.prepare(`SELECT DISTINCT user_id FROM event_going WHERE event_id=?`).all(ev.id);
  return new Set(rows.map((r) => Number(r.user_id)));
}

function isAgeBlocked(u) {
  try { return require("./age-check").isUnder18(u); } catch (_) { return false; }
}

async function statusRow(db, eventId, userId) {
  return db.prepare(`SELECT * FROM crew_show_status WHERE event_id=? AND user_id=?`).get(eventId, Number(userId));
}

// Core membership resolution shared by every reader.
async function resolveCrew(db, viewerId, eventIdOrKey, opts) {
  const now = (opts && opts.now) || Date.now();
  const ev = typeof eventIdOrKey === "object" && eventIdOrKey ? eventIdOrKey : await resolveEvent(db, eventIdOrKey);
  if (!ev || ev.is_example || String(ev.status || "active") === "removed") return { status: "not_found", ev: null };
  const win = crewWindow(ev);
  const status = windowStatus(win, now);
  const going = await goingUserIds(db, ev);
  const me = Number(viewerId);
  const imGoing = going.has(me);
  const base = { ev, win, status, imGoing, memberIds: [] };
  if (!imGoing) return { ...base, status: status === "ended" ? "ended" : "not_going" };
  const myRow = await statusRow(db, ev.id, me);
  const iLeft = Boolean(myRow && myRow.left_at);
  base.myRow = myRow;
  base.iLeft = iLeft;
  if (status !== "active" && status !== "upcoming") return base;
  const blocked = opts && opts.blockedSet ? await opts.blockedSet(me) : await defaultBlockedSet(db, me);
  const rel = await relationMap(db, me);
  base.relations = rel;
  base.blocked = blocked;
  base.going = going;
  const candidates = [...rel.keys()].filter((id) => going.has(id) && !blocked.has(id));
  if (!candidates.length || iLeft) return base;
  const leftRows = await db.prepare(`SELECT user_id FROM crew_show_status WHERE event_id=? AND left_at IS NOT NULL`).all(ev.id);
  const left = new Set(leftRows.map((r) => Number(r.user_id)));
  const ids = [];
  for (const id of candidates) {
    if (left.has(id)) continue;
    const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(id);
    if (!u || !isAdult(u) || isAgeBlocked(u)) continue;
    ids.push(id);
  }
  base.memberIds = ids;
  return base;
}

function shapeEvent(ev) {
  if (!ev) return null;
  return {
    id: ev.id,
    name: ev.name,
    venue: ev.venue || "",
    city: ev.city || "",
    date: ev.date_label || "",
    startsAt: ev.starts_at || "",
    endsAt: ev.ends_at || "",
    emoji: ev.emoji || "",
    color: ev.color || "",
    imageUrl: ev.image_url || "",
    address: ev.address || "",
  };
}

function shareEnded(row, now) {
  if (!row || !row.share_until) return false;
  const t = parseTime(row.share_until);
  return Number.isFinite(t) && t <= now;
}

// A spot ("📍 Rail") follows the same time limit as the rest of the share. Past it, nobody sees it.
function spotExpired(row, now) { return Boolean(row && isSpotNote(row.note) && shareEnded(row, now)); }
// Spots obey the owner's audience (a "picked" spot is for the picked people only); other notes go to the whole crew.
function spotVisible(row, allowed, now) {
  if (!isSpotNote(row.note)) return true;
  return allowed !== false && !spotExpired(row, now);
}

function shapeLocation(row, now) {
  if (!row || !Number(row.sharing) || row.lat == null || row.lng == null || !row.loc_at) return null;
  if (shareEnded(row, now)) return null;
  const at = parseTime(row.loc_at);
  return {
    lat: Number(row.lat),
    lng: Number(row.lng),
    accuracy: num(row.accuracy),
    at: row.loc_at,
    fresh: Number.isFinite(at) && now - at < LOCATION_FRESH_MS,
  };
}

// Venue-area privacy (FIND_MY_CREW_V2). Someone who shares "Venue area" is only ever shown as being at the
// venue, never as a point (not even a rounded one), on every route and websocket message other people see.
//   exact sharer          -> the point as stored
//   venue-area, venue known -> { area: true, lat: null, lng: null, venueId, venueName, at, fresh }  (the venue, no point)
//   venue-area, no venue    -> null (not shown as located at all)
// `loc` is the shapeLocation() result. The owner always sees their own point, so callers skip this for themselves.
function areaLocation(loc, precision, venue) {
  if (!loc) return null;
  if (precision !== "venue") return loc;
  if (!venue) return null;
  return { lat: null, lng: null, accuracy: null, at: loc.at, fresh: loc.fresh, area: true, venueId: venue.id, venueName: venue.name };
}
// Coordinates a venue-area person's pin may carry: the venue center when the venue is known (area: true),
// or no coordinates at all when the venue is unknown (area: true, lat/lng null: label only). Exact sharers keep the 4-decimal point.
function pinCoords(lat, lng, precision, venue) {
  if (precision !== "venue") return { lat: num(lat), lng: num(lng), area: false };
  if (venue) return { lat: venue.lat, lng: venue.lng, area: true };
  return { lat: null, lng: null, area: true };
}
// Where a new pin is stored: same rules, except a pin with no coordinates sent stays without coordinates.
function pinWriteCoords(lat, lng, precision, venue) {
  if (lat == null || lng == null) return { lat: null, lng: null };
  const c = pinCoords(lat, lng, precision, venue);
  return { lat: c.lat, lng: c.lng };
}

function miniUser(u, publicUser) {
  if (!u) return null;
  if (publicUser) {
    const p = publicUser(u);
    return { id: p.id, name: p.name, username: p.username, photos: (p.photos || []).slice(0, 1), avatar: p.avatar };
  }
  return { id: Number(u.id), name: u.name, username: u.username, photos: [] };
}

async function getCrewSnapshot(db, viewerId, eventIdOrKey, opts) {
  const now = (opts && opts.now) || Date.now();
  const publicUser = opts && opts.publicUser;
  const r = await resolveCrew(db, viewerId, eventIdOrKey, opts);
  const out = {
    status: r.status,
    event: shapeEvent(r.ev),
    opensAt: r.win ? iso(r.win.opensAt) : null,
    expiresAt: r.win ? iso(r.win.expiresAt) : null,
    me: null,
    members: [],
    pins: [],
    pings: [],
  };
  if (opts && opts.v2) { out.v2 = true; out.venue = venueFor(r.ev); }
  if (!r.ev || !r.imGoing) return out;
  const myRow = r.myRow;
  out.me = {
    id: Number(viewerId),
    left: Boolean(r.iLeft),
    note: myRow && !myRow.left_at && !spotExpired(myRow, now) ? String(myRow.note || "") : "",
    noteAt: myRow && !spotExpired(myRow, now) ? myRow.note_at || null : null,
    sharing: Boolean(myRow && Number(myRow.sharing)),
    location: r.status === "active" ? shapeLocation(myRow, now) : null,
  };
  if (r.status !== "active" && r.status !== "upcoming") return out;
  const visible = [Number(viewerId), ...r.memberIds];
  const memberRows = [];
  for (const id of r.memberIds) {
    const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(id);
    const s = await statusRow(db, r.ev.id, id);
    memberRows.push({ u, s });
  }
  const rels = r.relations || new Map();
  const seesOwner = new Map(); // ownerId -> may the viewer see their point
  for (const { u, s } of memberRows) {
    seesOwner.set(Number(u.id), await audienceAllows(db, r.ev.id, s, u.id, viewerId, rels.get(Number(u.id))));
  }
  const v2 = Boolean(opts && opts.v2);
  const showVenue = v2 ? venueFor(r.ev) : null;
  const precisionOfUser = new Map(memberRows.map(({ u, s }) => [Number(u.id), precisionOf(s)]));
  out.members = memberRows.map(({ u, s }) => ({
    user: miniUser(u, publicUser),
    note: s && spotVisible(s, seesOwner.get(Number(u.id)), now) ? String(s.note || "") : "",
    noteAt: s && spotVisible(s, seesOwner.get(Number(u.id)), now) ? s.note_at || null : null,
    location: r.status === "active" && seesOwner.get(Number(u.id))
      ? (v2 ? areaLocation(shapeLocation(s, now), precisionOf(s), showVenue) : shapeLocation(s, now))
      : null,
    lastSeenAt: s ? s.updated_at || null : null,
    relation: rels.get(Number(u.id)) || "",
    ...(opts && opts.v2 ? { precision: precisionOf(s) } : {}),
  })).sort((a, b) => String(b.lastSeenAt || "").localeCompare(String(a.lastSeenAt || "")));
  if (opts && opts.v2) {
    // Who can see my point, so the Sharing pill can say "Visible to N".
    let visibleTo = 0;
    for (const id of r.memberIds) if (await audienceAllows(db, r.ev.id, myRow, viewerId, id, rels.get(Number(id)))) visibleTo += 1;
    Object.assign(out.me, {
      audience: audienceOf(myRow),
      picked: audienceOf(myRow) === "picked" ? await pickedIds(db, r.ev.id, viewerId) : [],
      precision: precisionOf(myRow),
      shareUntil: myRow && myRow.share_until && !shareEnded(myRow, now) ? myRow.share_until : null,
      background: Boolean(myRow && Number(myRow.background) && !shareEnded(myRow, now)),
      visibleTo,
    });
    if (myRow && shareEnded(myRow, now)) { out.me.sharing = false; out.me.location = null; }
  }
  if (r.iLeft || r.status !== "active") return out;
  const nowIso = iso(now);
  const marks = visible.map(() => "?").join(",");
  const users = new Map(memberRows.map(({ u }) => [Number(u.id), u]));
  const meRow = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(viewerId));
  if (meRow) users.set(Number(meRow.id), meRow);
  const pins = await db.prepare(`SELECT * FROM crew_show_pins WHERE event_id=? AND expires_at > ? AND user_id IN (${marks}) ORDER BY created_at DESC`).all(r.ev.id, nowIso, ...visible);
  const pinPrecision = (p) => (v2 && Number(p.user_id) !== Number(viewerId) ? precisionOfUser.get(Number(p.user_id)) || "venue" : "precise");
  out.pins = pins.map((p) => {
    const c = pinCoords(num(p.lat), num(p.lng), pinPrecision(p), showVenue);
    return {
    id: p.id,
    label: p.label,
    lat: c.lat,
    lng: c.lng,
    area: c.area,
    at: p.created_at,
    mine: Number(p.user_id) === Number(viewerId),
    by: miniUser(users.get(Number(p.user_id)), publicUser),
    };
  });
  const pings = await db.prepare(`SELECT * FROM crew_show_pings WHERE event_id=? AND expires_at > ? AND user_id IN (${marks}) ORDER BY created_at DESC LIMIT 20`).all(r.ev.id, nowIso, ...visible);
  const pingCoords = (p) => Number(p.user_id) === Number(viewerId) || seesOwner.get(Number(p.user_id)) !== false;
  out.pings = pings.map((p) => {
    // A venue-area sharer's ping never carries a point: just "at this venue" (or nothing when the venue is unknown).
    const masked = v2 && Number(p.user_id) !== Number(viewerId) && (precisionOfUser.get(Number(p.user_id)) || "venue") === "venue";
    const coords = pingCoords(p) && !masked;
    return {
      id: p.id,
      kind: p.kind || "lost",
      note: p.note || "",
      lat: coords ? num(p.lat) : null,
      lng: coords ? num(p.lng) : null,
      ...(masked && pingCoords(p) && p.lat != null && showVenue ? { area: true, venueName: showVenue.name } : {}),
      at: p.created_at,
      resolvedAt: p.resolved_at || null,
      mine: Number(p.user_id) === Number(viewerId),
      by: miniUser(users.get(Number(p.user_id)), publicUser),
    };
  });
  if (opts && opts.v2) out.here = await publicSpots(db, r, meRow, now, publicUser);
  return out;
}

// "Anyone at this show": people going to this show (not in my crew) who chose to show their zone to everyone
// going. Zone name and first name only. Checked live: going, 18+, not left, not blocked either way (or banned),
// not past their time limit, and only a zone that exists on this show's venue map.
async function publicSpots(db, r, meRow, now, publicUser) {
  if (!meRow || !isAdult(meRow) || isAgeBlocked(meRow)) return [];
  let rows = [];
  try { rows = await db.prepare(`SELECT * FROM crew_show_status WHERE event_id=? AND audience='show' AND left_at IS NULL`).all(r.ev.id); } catch (_) { return []; }
  const me = Number(meRow.id), inCrew = new Set(r.memberIds), out = [];
  for (const s of rows) {
    const id = Number(s.user_id);
    if (id === me || inCrew.has(id) || !r.going.has(id) || (r.blocked && r.blocked.has(id))) continue;
    if (shareEnded(s, now) || !isSpotNote(s.note)) continue;
    const note = canonicalSpot(r.ev, s.note);
    if (!note) continue;
    const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(id);
    if (!u || !isAdult(u) || isAgeBlocked(u)) continue;
    const p = publicUser ? publicUser(u) : {};
    out.push({ user: { id, name: String(u.name || u.username || "Someone").trim().split(/\s+/)[0], photos: (p.photos || []).slice(0, 1).map((ph) => ({ ...ph, caption: undefined })), avatar: p.avatar }, note, noteAt: s.note_at || null, relation: "" });
    if (out.length >= MAX_HERE) break;
  }
  return out.sort((a, b) => String(b.noteAt || "").localeCompare(String(a.noteAt || "")));
}

async function crewMemberIds(db, userId, eventIdOrKey, opts) {
  const r = await resolveCrew(db, userId, eventIdOrKey, opts);
  return r.status === "active" && !r.iLeft ? r.memberIds.slice() : [];
}

async function isCrewPair(db, viewerId, targetId, eventIdOrKey, opts) {
  if (Number(viewerId) === Number(targetId)) return false;
  const ids = await crewMemberIds(db, viewerId, eventIdOrKey, opts);
  return ids.includes(Number(targetId));
}

async function getLastLocation(db, userId, eventIdOrKey, opts) {
  const now = (opts && opts.now) || Date.now();
  const ev = typeof eventIdOrKey === "object" && eventIdOrKey ? eventIdOrKey : await resolveEvent(db, eventIdOrKey);
  if (!ev) return null;
  if (windowStatus(crewWindow(ev), now) !== "active") return null;
  const row = await statusRow(db, ev.id, userId);
  if (!row || row.left_at) return null;
  const loc = shapeLocation(row, now);
  return loc ? { ...loc, note: String(row.note || "") } : null;
}

// Someone else's location through the venue-area rules (v2 only); my own point and non-v2 stay as stored.
async function memberLocationView(db, ev, row, self, opts, now, targetId) {
  const loc = await getLastLocation(db, targetId, ev, { now });
  if (!loc || self || !(opts && opts.v2)) return loc;
  const view = areaLocation(loc, precisionOf(row), venueFor(ev));
  return view ? (view.area ? { ...view, note: loc.note } : loc) : null;
}

async function getCrewMemberStatus(db, viewerId, targetId, eventIdOrKey, opts) {
  const now = (opts && opts.now) || Date.now();
  const publicUser = opts && opts.publicUser;
  const ev = await resolveEvent(db, eventIdOrKey);
  if (!ev) return { member: false };
  const self = Number(viewerId) === Number(targetId);
  const member = self || (await isCrewPair(db, viewerId, targetId, ev, opts));
  if (!member) return { member: false };
  const win = crewWindow(ev);
  const row = await statusRow(db, ev.id, targetId);
  const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(targetId));
  const relation = self ? "" : (await relationMap(db, viewerId)).get(Number(targetId));
  const allowed = self || (await audienceAllows(db, ev.id, row, targetId, viewerId, relation));
  return {
    member: true,
    user: miniUser(u, publicUser),
    event: shapeEvent(ev),
    note: row && !row.left_at ? String(row.note || "") : "",
    location: allowed ? await memberLocationView(db, ev, row, self, opts, now, targetId) : null,
    expiresAt: win ? iso(win.expiresAt) : null,
  };
}

async function upsertStatus(db, ev, userId, fields, now) {
  const win = crewWindow(ev);
  const nowIso = iso(now || Date.now());
  const existing = await statusRow(db, ev.id, userId);
  const row = Object.assign({
    note: "", note_at: null, lat: null, lng: null, accuracy: null, loc_at: null, sharing: 0, left_at: null,
  }, existing || {}, fields, { expires_at: iso(win.expiresAt), updated_at: nowIso });
  await db.prepare(`INSERT INTO crew_show_status (event_id, user_id, note, note_at, lat, lng, accuracy, loc_at, sharing, left_at, expires_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT (event_id, user_id) DO UPDATE SET note=excluded.note, note_at=excluded.note_at, lat=excluded.lat, lng=excluded.lng,
      accuracy=excluded.accuracy, loc_at=excluded.loc_at, sharing=excluded.sharing, left_at=excluded.left_at,
      expires_at=excluded.expires_at, updated_at=excluded.updated_at`)
    .run(ev.id, Number(userId), row.note || "", row.note_at, row.lat, row.lng, row.accuracy, row.loc_at, Number(row.sharing) ? 1 : 0, row.left_at, row.expires_at, row.updated_at);
}

async function sweepExpired(db, now) {
  const nowIso = iso(now || Date.now());
  let n = 0;
  for (const t of ["crew_show_status", "crew_show_pins", "crew_show_pings"]) {
    const r = await db.prepare(`DELETE FROM ${t} WHERE expires_at <= ?`).run(nowIso);
    n += (r && r.changes) || 0;
  }
  // Phase 1 tables/columns exist only once FIND_MY_CREW_V2 has migrated them.
  try {
    const r = await db.prepare(`DELETE FROM crew_show_audience WHERE expires_at <= ?`).run(nowIso);
    n += (r && r.changes) || 0;
  } catch (_) { /* not migrated */ }
  try {
    // A spot ends with its time limit, and a public one goes back to the default audience.
    const r = await db.prepare(`UPDATE crew_show_status SET note='', note_at=NULL WHERE share_until IS NOT NULL AND share_until <= ? AND note LIKE '\u{1F4CD}%'`).run(nowIso);
    n += (r && r.changes) || 0;
    await db.prepare(`UPDATE crew_show_status SET audience='all' WHERE audience='show' AND share_until IS NOT NULL AND share_until <= ?`).run(nowIso);
  } catch (_) { /* not migrated */ }
  try {
    const r = await db.prepare(`UPDATE crew_show_status SET lat=NULL, lng=NULL, accuracy=NULL, loc_at=NULL, sharing=0, share_until=NULL, bg_token_hash=NULL, background=0
      WHERE share_until IS NOT NULL AND share_until <= ?`).run(nowIso);
    n += (r && r.changes) || 0;
  } catch (_) { /* not migrated */ }
  return n;
}

async function deleteUserCrewData(db, userId) {
  for (const t of ["crew_show_status", "crew_show_pins", "crew_show_pings"]) {
    try { await db.prepare(`DELETE FROM ${t} WHERE user_id=?`).run(Number(userId)); } catch (_) { /* table may not exist yet */ }
  }
  try { await db.prepare(`DELETE FROM crew_show_audience WHERE user_id=? OR viewer_id=?`).run(Number(userId), Number(userId)); } catch (_) { /* not migrated */ }
}

// Notifications feed items: "I'm lost" pings from my current crews.
async function crewNotifications(db, userId, opts) {
  const now = (opts && opts.now) || Date.now();
  const rows = await db.prepare(`SELECT p.*, e.name AS event_name FROM crew_show_pings p JOIN events e ON e.id = p.event_id
    WHERE p.expires_at > ? AND p.user_id != ? ORDER BY p.created_at DESC LIMIT 30`).all(iso(now), Number(userId));
  const out = [];
  const pairCache = new Map();
  for (const r of rows) {
    const key = r.event_id;
    if (!pairCache.has(key)) pairCache.set(key, new Set(await crewMemberIds(db, userId, r.event_id, opts)));
    if (!pairCache.get(key).has(Number(r.user_id))) continue;
    out.push({ kind: "crew_lost", fromId: Number(r.user_id), at: r.created_at, eventId: r.event_id, text: r.resolved_at ? "found their crew" : (r.note || ""), eventName: r.event_name || "", resolved: Boolean(r.resolved_at) });
  }
  return out;
}

async function migrateShowCrew(db) {
  const pg = db.driver === "postgres";
  const real = pg ? "DOUBLE PRECISION" : "REAL";
  const stmts = [
    `CREATE TABLE IF NOT EXISTS crew_show_status (
      event_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      note TEXT DEFAULT '',
      note_at TEXT,
      lat ${real},
      lng ${real},
      accuracy ${real},
      loc_at TEXT,
      sharing INTEGER DEFAULT 0,
      left_at TEXT,
      expires_at TEXT NOT NULL,
      updated_at TEXT,
      PRIMARY KEY (event_id, user_id)
    )`,
    `CREATE TABLE IF NOT EXISTS crew_show_pins (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL,
      lat ${real},
      lng ${real},
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS crew_show_pings (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL DEFAULT 'lost',
      note TEXT DEFAULT '',
      lat ${real},
      lng ${real},
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      resolved_at TEXT
    )`,
    `CREATE INDEX IF NOT EXISTS idx_crew_show_status_expires ON crew_show_status(expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_crew_show_pins_event ON crew_show_pins(event_id, expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_crew_show_pings_event ON crew_show_pings(event_id, expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_crew_show_pings_expires ON crew_show_pings(expires_at)`,
  ];
  for (const sql of stmts) {
    try { await db.exec(sql); } catch (err) { console.error("crew_show migrate:", err.message || err); }
  }
  if (v2FromEnv()) await migrateShowCrewV2(db);
}

// Additive only (new nullable columns + one table). Called from migrateShowCrew()
// during open() when FIND_MY_CREW_V2=1, once the DB handle is ready. Idempotent.
async function migrateShowCrewV2(db) {
  if (!db || db.driver == null) throw new Error("database is not ready");
  const pg = db.driver === "postgres";
  const cols = [
    ["audience", "TEXT DEFAULT 'all'"],
    ["share_until", "TEXT"],
    ["precision", "TEXT DEFAULT 'venue'"],
    ["background", "INTEGER DEFAULT 0"],
    ["bg_token_hash", "TEXT"],
  ];
  for (const [col, type] of cols) {
    try {
      await db.exec(pg
        ? `ALTER TABLE crew_show_status ADD COLUMN IF NOT EXISTS ${col} ${type}`
        : `ALTER TABLE crew_show_status ADD COLUMN ${col} ${type}`);
    } catch (err) {
      if (pg) console.error("crew_show v2 migrate:", err.message || err);
    }
  }
  const stmts = [
    `CREATE TABLE IF NOT EXISTS crew_show_audience (
      event_id TEXT NOT NULL,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      viewer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      PRIMARY KEY (event_id, user_id, viewer_id)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_crew_show_audience_expires ON crew_show_audience(expires_at)`,
    `CREATE INDEX IF NOT EXISTS idx_crew_show_status_token ON crew_show_status(event_id, bg_token_hash)`,
  ];
  for (const sql of stmts) {
    try { await db.exec(sql); } catch (err) { console.error("crew_show v2 migrate:", err.message || err); }
  }
}

async function notifyCrew(ctx, userId, ev, payload) {
  if (!ctx || !ctx.broadcastToUser) return;
  let ids = [];
  try { ids = await crewMemberIds(ctx.getDb(), userId, ev, { blockedSet: ctx.blockedSet }); } catch (_) { ids = []; }
  for (const id of ids) ctx.broadcastToUser(id, { type: "show-crew", eventId: ev.id, ...payload });
  return ids;
}

function hashToken(t) { return crypto.createHash("sha256").update(String(t)).digest("hex"); }

// Phase 1 settings live outside upsertStatus so the old column list (and the
// flag-off schema) stays untouched.
async function setShareFields(db, ev, userId, f) {
  const sets = [];
  const vals = [];
  for (const k of ["audience", "share_until", "precision", "background", "bg_token_hash"]) {
    if (Object.prototype.hasOwnProperty.call(f, k)) { sets.push(k + "=?"); vals.push(f[k]); }
  }
  if (!sets.length) return;
  await db.prepare(`UPDATE crew_show_status SET ${sets.join(", ")} WHERE event_id=? AND user_id=?`).run(...vals, ev.id, Number(userId));
}

async function clearShare(db, ev, userId) {
  const before = await statusRow(db, ev.id, userId);
  await upsertStatus(db, ev, userId, { lat: null, lng: null, accuracy: null, loc_at: null, sharing: 0 });
  // A spot still showing keeps its own time limit; only the GPS part stops here.
  const keepSpot = before && before.audience === "show" && isSpotNote(before.note);
  await setShareFields(db, ev, userId, keepSpot ? { background: 0, bg_token_hash: null } : { share_until: null, background: 0, bg_token_hash: null });
}

function installShowCrew(ctx) {
  const { app, getDb, auth, publicUser, blockedSet, broadcastToUser } = ctx;
  const db = () => getDb();
  // ctx.v2 (boolean or function) overrides the env flag; tests use it.
  const isV2 = () => (typeof ctx.v2 === "function" ? Boolean(ctx.v2()) : (ctx.v2 != null ? Boolean(ctx.v2) : v2FromEnv()));
  const opts = () => ({ blockedSet, publicUser, v2: isV2() });
  const lastLost = new Map();
  const lastLoc = new Map(); // userId|eventId -> { t, lat, lng } (v2 rate limit)
  const v2Only = (req, res, next) => (isV2() ? next() : res.status(404).json({ error: "Not found." }));
  // v2 schema is applied in migrateShowCrew() during open(), after the DB handle
  // is ready. Do not migrate here: installShowCrew runs at module load, before boot.

  // Background posts from the native watcher carry X-Crew-Token instead of the
  // session cookie. The token is scoped to one person, one show, one share.
  async function authOrCrewToken(req, res, next) {
    const token = isV2() ? String(req.get("x-crew-token") || "").trim() : "";
    if (!token) return auth(req, res, next);
    try {
      const ev = await resolveEvent(db(), req.params.eventId);
      if (!ev) return res.status(404).json({ error: "Show not found." });
      const row = await db().prepare(`SELECT user_id FROM crew_show_status WHERE event_id=? AND bg_token_hash=? AND COALESCE(background,0)=1`).get(ev.id, hashToken(token));
      if (!row) return res.status(401).json({ error: "This share has ended.", code: "share_ended" });
      const u = await db().prepare(`SELECT * FROM users WHERE id=?`).get(Number(row.user_id));
      if (!u) return res.status(401).json({ error: "This share has ended.", code: "share_ended" });
      req.user = u;
      req.crewToken = true;
      next();
    } catch (err) { next(err); }
  }

  // v2 fan-out: the point goes only to crew members in my audience.
  async function notifyLocation(userId, ev, location) {
    if (!ctx.broadcastToUser) return 0;
    let ids = [];
    try { ids = await crewMemberIds(db(), userId, ev, { blockedSet }); } catch (_) { ids = []; }
    if (!ids.length) return 0;
    const row = await statusRow(db(), ev.id, userId);
    const rel = await relationMap(db(), userId);
    let n = 0;
    const u = await db().prepare(`SELECT id, name FROM users WHERE id=?`).get(Number(userId));
    // Venue-area sharers go out as "at the venue" only (or nothing without a known venue), never as a point.
    const shown = areaLocation(location, precisionOf(row), venueFor(ev));
    for (const id of ids) {
      const ok = shown && (await audienceAllows(db(), ev.id, row, userId, id, rel.get(Number(id))));
      ctx.broadcastToUser(id, { type: "show-crew", eventId: ev.id, kind: "location", from: from(u || { id: userId }), location: ok ? shown : null });
      if (ok) n += 1;
    }
    return n;
  }

  async function loadActive(req, res, { allowLeft } = {}) {
    const ev = await resolveEvent(db(), req.params.eventId);
    if (!ev || ev.is_example || String(ev.status || "active") === "removed") { res.status(404).json({ error: "Show not found." }); return null; }
    const st = windowStatus(crewWindow(ev), Date.now());
    if (st !== "active") {
      res.status(409).json({ error: st === "upcoming" ? "Find My Crew opens on show day." : (st === "ended" ? "This show's crew has ended." : "This show doesn't have a start time yet."), code: "crew_" + st });
      return null;
    }
    const going = await goingUserIds(db(), ev);
    if (!going.has(Number(req.user.id))) { res.status(403).json({ error: "Mark yourself going to this show to use Find My Crew.", code: "crew_not_going" }); return null; }
    if (!allowLeft) {
      const row = await statusRow(db(), ev.id, req.user.id);
      if (row && row.left_at) { res.status(409).json({ error: "You left this crew. Rejoin to share again.", code: "crew_left" }); return null; }
    }
    return ev;
  }
  function from(u) { return { id: Number(u.id), name: u.name }; }
  async function snapshot(req, ev) { return getCrewSnapshot(db(), req.user.id, ev, opts()); }

  app.get("/api/show-crew/today", auth, async (req, res) => {
    const now = Date.now();
    const rows = await db().prepare(`SELECT DISTINCT e.* FROM event_going g JOIN events e ON (e.id = g.event_id OR (e.event_key IS NOT NULL AND e.event_key <> '' AND e.event_key = g.event_key)) WHERE g.user_id=?`).all(req.user.id);
    const seen = new Set();
    const crews = [];
    for (const ev of rows) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      if (ev.is_example || String(ev.status || "active") === "removed") continue;
      if (windowStatus(crewWindow(ev), now) !== "active") continue;
      const snap = await getCrewSnapshot(db(), req.user.id, ev, opts());
      const item = {
        event: snap.event,
        expiresAt: snap.expiresAt,
        left: Boolean(snap.me && snap.me.left),
        memberCount: snap.members.length,
        members: snap.members.slice(0, 5).map((m) => m.user),
        openLost: snap.pings.filter((p) => !p.mine && !p.resolvedAt).length,
      };
      if (snap.v2 && snap.me) {
        item.sharing = Boolean(snap.me.sharing && !snap.me.left);
        item.shareUntil = snap.me.shareUntil || null;
        item.visibleTo = snap.me.visibleTo || 0;
        item.audience = snap.me.audience || "all";
        item.spot = isSpotNote(snap.me.note) ? String(snap.me.note).replace(/^\u{1F4CD}\s*/u, "") : "";
        item.spotUntil = item.spot ? (snap.me.shareUntil || null) : null;
      }
      crews.push(item);
    }
    crews.sort((a, b) => String(a.event.startsAt).localeCompare(String(b.event.startsAt)));
    res.json(isV2() ? { crews, v2: true } : { crews });
  });

  // Live now = start until ends_at / latest set end / start + 8h (src/event-end.js). Listed, real shows only.
  async function liveShows(now) {
    const all = await db().prepare(`SELECT * FROM events`).all();
    const cands = all.filter((e) => !e.is_example && String(e.status || "active") === "active" && eventIsLive(e, now));
    if (!cands.length) return [];
    const setEnds = await loadLatestSetEnds(db());
    const out = [];
    for (const e of cands) {
      const setEnd = setEnds.get(String(e.id));
      if (!eventIsLive(e, now, setEnd)) continue;
      const venue = venueFor(e);
      if (!venue) continue;
      const win = eventLiveWindow(e, setEnd);
      out.push({
        event: { id: e.id, name: e.name, venue: e.venue || "", city: e.city || "", startsAt: e.starts_at || "", emoji: e.emoji || "" },
        venue: { id: venue.id, name: venue.name, address: venue.address, lat: venue.lat, lng: venue.lng },
        liveFrom: new Date(win.from).toISOString(), liveUntil: new Date(win.until).toISOString(),
      });
    }
    out.sort((a, b) => String(a.liveFrom).localeCompare(String(b.liveFrom)));
    return out;
  }

  // Map tab (v2 only): everyone the viewer may see across today's crews, for one map.
  // Same crew, block and audience rules as each show's snapshot. A friend who shares
  // "venue area only" is placed on the venue itself, and left off the map when the venue
  // is unknown. Never at a point.
  app.get("/api/show-crew/map", auth, v2Only, async (req, res) => {
    const now = Date.now();
    const rows = await db().prepare(`SELECT DISTINCT e.* FROM event_going g JOIN events e ON (e.id = g.event_id OR (e.event_key IS NOT NULL AND e.event_key <> '' AND e.event_key = g.event_key)) WHERE g.user_id=?`).all(req.user.id);
    const seen = new Set();
    const shows = [];
    const people = new Map();
    let me = null;
    for (const ev of rows) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      if (ev.is_example || String(ev.status || "active") === "removed") continue;
      if (windowStatus(crewWindow(ev), now) !== "active") continue;
      const snap = await getCrewSnapshot(db(), req.user.id, ev, opts());
      if (snap.status !== "active") continue;
      const venue = snap.venue || null;
      // Everyone with a zone I may see: my crew's spots (their audience applied) and people who chose "anyone at this show".
      const spots = snap.members.filter((m) => m.user && isSpotNote(m.note)).map((m) => ({ user: m.user, relation: m.relation || "", note: m.note, at: m.noteAt || null }))
        .concat((snap.here || []).map((h) => ({ user: h.user, relation: "", note: h.note, at: h.noteAt || null, everyone: true })));
      shows.push({ event: snap.event, venue, expiresAt: snap.expiresAt, sharing: Boolean(snap.me && snap.me.sharing && !snap.me.left), myNote: (snap.me && snap.me.note) || "", myAudience: (snap.me && snap.me.audience) || "all", myUntil: (snap.me && snap.me.shareUntil) || null, spots });
      if (snap.me && snap.me.location && !snap.me.left) {
        const at = parseTime(snap.me.location.at);
        if (!me || at > parseTime(me.at)) me = { lat: snap.me.location.lat, lng: snap.me.location.lng, at: snap.me.location.at, eventId: snap.event.id };
      }
      for (const m of snap.members) {
        if (!m.location || !m.user) continue;
        // The snapshot already applied the venue-area rules: an area entry is placed on the venue itself.
        const area = Boolean(m.location.area);
        if (area && !venue) continue;
        const pt = area ? { lat: venue.lat, lng: venue.lng } : { lat: m.location.lat, lng: m.location.lng };
        const item = {
          user: m.user, relation: m.relation || "", eventId: snap.event.id, eventName: snap.event.name,
          venueName: (venue && venue.name) || snap.event.venue || "", lat: pt.lat, lng: pt.lng,
          at: m.location.at, fresh: Boolean(m.location.fresh), area, note: m.note || "",
        };
        const prev = people.get(Number(m.user.id));
        if (!prev || parseTime(item.at) > parseTime(prev.at)) people.set(Number(m.user.id), item);
      }
    }
    const home = String(req.user.home_location || "");
    const st = home.match(/,\s*([A-Z]{2})\s*$/);
    // Every known Utah venue, so the statewide map shows where shows happen (static, ~3 KB).
    const places = listVenues().map((v) => ({ id: v.id, name: v.name, address: v.address, lat: v.lat, lng: v.lng }));
    // Shows live right now (anyone's, not only mine) that sit on a known venue, so the map can light them up.
    const live = await liveShows(now);
    res.json({ v2: true, shows, people: [...people.values()], me, homeState: st ? st[1] : "", places, live });
  });

  app.get("/api/show-crew/:eventId", auth, async (req, res) => {
    const snap = await getCrewSnapshot(db(), req.user.id, req.params.eventId, opts());
    if (snap.status === "not_found") return res.status(404).json({ error: "Show not found." });
    res.json(snap);
  });

  app.get("/api/show-crew/:eventId/members/:userId", auth, async (req, res) => {
    const out = await getCrewMemberStatus(db(), req.user.id, Number(req.params.userId), req.params.eventId, opts());
    if (!out.member) return res.status(403).json({ error: "Not in your crew for this show.", member: false });
    res.json(out);
  });

  app.post("/api/show-crew/:eventId/note", auth, screeningNotice.memberComms(), async (req, res) => {
    const ev = await loadActive(req, res);
    if (!ev) return;
    const note = clip(req.body && req.body.note, MAX_NOTE);
    try {
      const { contentRejected } = require("./content-filter");
      if (note && contentRejected && contentRejected(note)) return res.status(400).json({ error: "Keep your note friendly." });
    } catch (_) {}
    await upsertStatus(db(), ev, req.user.id, { note, note_at: note ? iso(Date.now()) : null });
    await notifyCrew(ctx, req.user.id, ev, { kind: "note", from: from(req.user) });
    res.json(await snapshot(req, ev));
  });

  app.post("/api/show-crew/:eventId/location", authOrCrewToken, async (req, res) => {
    const ev = await loadActive(req, res);
    if (!ev) return;
    const b = req.body || {};
    if (!validLat(b.lat) || !validLng(b.lng)) return res.status(400).json({ error: "Send a valid location." });
    const acc = Number(b.accuracy);
    if (isV2()) return locationV2(req, res, ev, b, acc);
    await upsertStatus(db(), ev, req.user.id, {
      lat: roundCoord(b.lat), lng: roundCoord(b.lng),
      accuracy: Number.isFinite(acc) && acc >= 0 ? Math.min(Math.round(acc), 100000) : null,
      loc_at: iso(Date.now()), sharing: 1,
    });
    await notifyCrew(ctx, req.user.id, ev, { kind: "location", from: from(req.user) });
    res.json(await snapshot(req, ev));
  });

  async function locationV2(req, res, ev, b, acc) {
    const now = Date.now();
    const row = await statusRow(db(), ev.id, req.user.id);
    if (req.crewToken && (!row || !Number(row.sharing))) return res.status(409).json({ error: "This share has ended.", code: "share_ended" });
    if (row && shareEnded(row, now)) {
      await clearShare(db(), ev, req.user.id);
      await notifyLocation(req.user.id, ev, null);
      return res.status(409).json({ error: "Your time limit ended, so sharing stopped.", code: "share_ended" });
    }
    const key = req.user.id + "|" + ev.id;
    const prev = lastLoc.get(key);
    const venueLevel = precisionOf(row) === "venue";
    const lat = venueLevel ? Math.round(Number(b.lat) * 1e3) / 1e3 : roundCoord(b.lat);
    const lng = venueLevel ? Math.round(Number(b.lng) * 1e3) / 1e3 : roundCoord(b.lng);
    if (prev && now - prev.t < MIN_LOCATION_MS) {
      return res.json({ ok: true, throttled: true, retryInMs: MIN_LOCATION_MS - (now - prev.t) });
    }
    if (prev && now - prev.t < SAME_SPOT_MS && meters(prev, { lat, lng }) < SAME_SPOT_M && row && Number(row.sharing)) {
      return res.json({ ok: true, unchanged: true });
    }
    lastLoc.set(key, { t: now, lat, lng });
    if (lastLoc.size > 5000) { for (const [k, v] of lastLoc) if (now - v.t > 10 * 60 * 1000) lastLoc.delete(k); }
    let accuracy = Number.isFinite(acc) && acc >= 0 ? Math.min(Math.round(acc), 100000) : null;
    if (venueLevel) accuracy = Math.max(accuracy || 0, 150);
    const at = iso(now);
    await upsertStatus(db(), ev, req.user.id, { lat, lng, accuracy, loc_at: at, sharing: 1 });
    const location = { lat, lng, accuracy, at, fresh: true };
    const sentTo = await notifyLocation(req.user.id, ev, location);
    res.json({ ok: true, location, sentTo, shareUntil: (row && row.share_until) || null });
  }

  app.post("/api/show-crew/:eventId/share", auth, v2Only, async (req, res) => {
    const ev = await loadActive(req, res, { allowLeft: false });
    if (!ev) return;
    const b = req.body || {};
    const audience = AUDIENCES.has(b.audience) ? b.audience : "all";
    const precision = PRECISIONS.has(b.precision) ? b.precision : "venue";
    const win = crewWindow(ev);
    const now = Date.now();
    let until = null;
    if (b.minutes != null && b.minutes !== "") {
      const m = Number(b.minutes);
      if (!SHARE_MINUTES.has(m)) return res.status(400).json({ error: "Pick 1, 2 or 4 hours, or until the show ends." });
      until = Math.min(now + m * 60 * 1000, win.expiresAt);
    } else if (audience === "show") {
      until = Math.min(now + DEFAULT_SHOW_MINUTES * 60 * 1000, win.expiresAt); // public always has a time limit
    }
    const crewIds = new Set(await crewMemberIds(db(), req.user.id, ev, { blockedSet }));
    let picked = [];
    if (audience === "picked") {
      picked = [...new Set((Array.isArray(b.picked) ? b.picked : []).map(Number))].filter((id) => crewIds.has(id)).slice(0, MAX_PICKED);
      if (!picked.length) return res.status(400).json({ error: "Pick at least one person, or share with all your friends and matches." });
    }
    const background = Boolean(b.background);
    const token = background ? crypto.randomBytes(24).toString("base64url") : null;
    await upsertStatus(db(), ev, req.user.id, { sharing: 1 });
    await setShareFields(db(), ev, req.user.id, {
      audience, precision,
      share_until: until ? iso(until) : null,
      background: background ? 1 : 0,
      bg_token_hash: token ? hashToken(token) : null,
    });
    await db().prepare(`DELETE FROM crew_show_audience WHERE event_id=? AND user_id=?`).run(ev.id, req.user.id);
    for (const id of picked) {
      await db().prepare(`INSERT INTO crew_show_audience (event_id, user_id, viewer_id, expires_at) VALUES (?,?,?,?)`).run(ev.id, req.user.id, id, iso(win.expiresAt));
    }
    // Hide my old point from anyone who is no longer in my audience.
    const row = await statusRow(db(), ev.id, req.user.id);
    await notifyLocation(req.user.id, ev, shapeLocation(row, now));
    const snap = await snapshot(req, ev);
    res.json(token ? { ...snap, bgToken: token } : snap);
  });

  // Set or clear "where I am" (a zone on the venue map). No GPS involved. With audience/minutes it also sets who
  // sees it and for how long (the same fields the location sheet uses); without them it keeps what is already set.
  app.post("/api/show-crew/:eventId/spot", auth, v2Only, async (req, res) => {
    const ev = await loadActive(req, res);
    if (!ev) return;
    const b = req.body || {};
    const now = Date.now();
    const win = crewWindow(ev);
    const row0 = await statusRow(db(), ev.id, req.user.id);
    const wasPublic = Boolean(row0 && row0.audience === "show");
    const crewIds = new Set(await crewMemberIds(db(), req.user.id, ev, { blockedSet }));
    if (b.note === "" || b.note === null || b.clear) {
      await upsertStatus(db(), ev, req.user.id, { note: "", note_at: null });
      if (!row0 || !Number(row0.sharing)) { // back to the defaults unless the live location is still on
        await setShareFields(db(), ev, req.user.id, { audience: "all", share_until: null });
        await db().prepare(`DELETE FROM crew_show_audience WHERE event_id=? AND user_id=?`).run(ev.id, req.user.id);
      } else if (wasPublic) {
        await setShareFields(db(), ev, req.user.id, { audience: "all" }); // GPS stays, but nothing goes to the whole show
      }
      await notifyCrew(ctx, req.user.id, ev, { kind: "note", from: from(req.user) });
      return res.json(await snapshot(req, ev));
    }
    const note = canonicalSpot(ev, b.note);
    if (!note) return res.status(400).json({ error: "Pick your spot on the venue map.", code: "bad_spot" });
    let audience = audienceOf(row0);
    let until = row0 && row0.share_until && !shareEnded(row0, now) ? parseTime(row0.share_until) : null;
    let picked = null;
    if (b.audience !== undefined) {
      if (!AUDIENCES.has(b.audience)) return res.status(400).json({ error: "Pick who can see your spot." });
      audience = b.audience;
      until = null;
      if (b.minutes != null && b.minutes !== "") {
        const m = Number(b.minutes);
        if (!SHARE_MINUTES.has(m)) return res.status(400).json({ error: "Pick 1, 2 or 4 hours." });
        until = Math.min(now + m * 60 * 1000, win.expiresAt);
      }
      if (audience === "picked") {
        picked = [...new Set((Array.isArray(b.picked) ? b.picked : []).map(Number))].filter((id) => crewIds.has(id)).slice(0, MAX_PICKED);
        if (!picked.length) return res.status(400).json({ error: "Pick at least one person, or share with all your friends and matches." });
      }
    }
    if (audience === "show" && !until) until = Math.min(now + DEFAULT_SHOW_MINUTES * 60 * 1000, win.expiresAt);
    await upsertStatus(db(), ev, req.user.id, { note, note_at: iso(now) });
    await setShareFields(db(), ev, req.user.id, { audience, share_until: until ? iso(until) : null });
    if (picked) {
      await db().prepare(`DELETE FROM crew_show_audience WHERE event_id=? AND user_id=?`).run(ev.id, req.user.id);
      for (const id of picked) await db().prepare(`INSERT INTO crew_show_audience (event_id, user_id, viewer_id, expires_at) VALUES (?,?,?,?)`).run(ev.id, req.user.id, id, iso(win.expiresAt));
    } else if (b.audience !== undefined && audience !== "picked") {
      await db().prepare(`DELETE FROM crew_show_audience WHERE event_id=? AND user_id=?`).run(ev.id, req.user.id);
    }
    // The crew refetches, so each person gets only what their audience allows. Someone newly out of my audience loses the GPS point.
    const row = await statusRow(db(), ev.id, req.user.id);
    if (Number(row.sharing)) await notifyLocation(req.user.id, ev, shapeLocation(row, now));
    await notifyCrew(ctx, req.user.id, ev, { kind: "note", from: from(req.user) });
    res.json(await snapshot(req, ev));
  });

  app.post("/api/show-crew/stop-all", auth, v2Only, async (req, res) => {
    const rows = await db().prepare(`SELECT event_id FROM crew_show_status WHERE user_id=? AND sharing=1`).all(req.user.id);
    let stopped = 0;
    for (const r of rows) {
      const ev = await resolveEvent(db(), r.event_id);
      if (!ev || !crewWindow(ev)) continue;
      await clearShare(db(), ev, req.user.id);
      lastLoc.delete(req.user.id + "|" + ev.id);
      await notifyLocation(req.user.id, ev, null);
      stopped += 1;
    }
    res.json({ ok: true, stopped });
  });

  app.post("/api/show-crew/:eventId/location/stop", auth, async (req, res) => {
    const ev = await resolveEvent(db(), req.params.eventId);
    if (!ev) return res.status(404).json({ error: "Show not found." });
    const row = await statusRow(db(), ev.id, req.user.id);
    if (isV2()) {
      if (row && crewWindow(ev)) await clearShare(db(), ev, req.user.id);
      lastLoc.delete(req.user.id + "|" + ev.id);
      await notifyLocation(req.user.id, ev, null);
      return res.json(await snapshot(req, ev));
    }
    if (row && crewWindow(ev)) await upsertStatus(db(), ev, req.user.id, { lat: null, lng: null, accuracy: null, loc_at: null, sharing: 0 });
    await notifyCrew(ctx, req.user.id, ev, { kind: "location", from: from(req.user) });
    res.json(await snapshot(req, ev));
  });

  app.post("/api/show-crew/:eventId/pins", auth, screeningNotice.memberComms(), async (req, res) => {
    const ev = await loadActive(req, res);
    if (!ev) return;
    const b = req.body || {};
    const label = clip(b.label, MAX_PIN_LABEL);
    if (!label) return res.status(400).json({ error: "Give the meet-up spot a name." });
    const hasCoords = validLat(b.lat) && validLng(b.lng);
    const win = crewWindow(ev);
    const nowIso = iso(Date.now());
    const mine = await db().prepare(`SELECT id FROM crew_show_pins WHERE event_id=? AND user_id=? AND expires_at > ? ORDER BY created_at ASC`).all(ev.id, req.user.id, nowIso);
    for (const old of mine.slice(0, Math.max(0, mine.length - (MAX_PINS_EACH - 1)))) {
      await db().prepare(`DELETE FROM crew_show_pins WHERE id=?`).run(old.id);
    }
    // A "Venue area" sharer's pin is snapped to the venue, or stored without coordinates when the venue is unknown, so it can't show where they stand.
    const pinRow = isV2() ? await statusRow(db(), ev.id, req.user.id) : null;
    const pc = hasCoords
      ? (isV2() ? pinWriteCoords(roundCoord(b.lat), roundCoord(b.lng), precisionOf(pinRow), venueFor(ev)) : { lat: roundCoord(b.lat), lng: roundCoord(b.lng) })
      : { lat: null, lng: null };
    await db().prepare(`INSERT INTO crew_show_pins (id, event_id, user_id, label, lat, lng, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?)`)
      .run(newId(), ev.id, req.user.id, label, pc.lat, pc.lng, nowIso, iso(win.expiresAt));
    await notifyCrew(ctx, req.user.id, ev, { kind: "pin", from: from(req.user), label });
    res.json(await snapshot(req, ev));
  });

  app.delete("/api/show-crew/:eventId/pins/:pinId", auth, async (req, res) => {
    const ev = await resolveEvent(db(), req.params.eventId);
    if (!ev) return res.status(404).json({ error: "Show not found." });
    await db().prepare(`DELETE FROM crew_show_pins WHERE id=? AND user_id=? AND event_id=?`).run(String(req.params.pinId), req.user.id, ev.id);
    await notifyCrew(ctx, req.user.id, ev, { kind: "pin", from: from(req.user) });
    res.json(await snapshot(req, ev));
  });

  app.post("/api/show-crew/:eventId/lost", auth, async (req, res) => {
    const ev = await loadActive(req, res);
    if (!ev) return;
    const key = req.user.id + "|" + ev.id;
    const last = lastLost.get(key) || 0;
    if (Date.now() - last < LOST_COOLDOWN_MS) return res.status(429).json({ error: "Your crew already got your ping. Give them a minute." });
    lastLost.set(key, Date.now());
    const b = req.body || {};
    const note = clip(b.note, MAX_NOTE);
    const row = await statusRow(db(), ev.id, req.user.id);
    // A venue-area sharer's ping is stored at the venue center (never their point), or without coordinates when the venue is unknown.
    let loc = shapeLocation(row, Date.now());
    if (loc && isV2() && precisionOf(row) === "venue") { const pv = venueFor(ev); loc = pv ? { lat: pv.lat, lng: pv.lng } : null; }
    const win = crewWindow(ev);
    const nowIso = iso(Date.now());
    // One open ping per person: a new ping replaces the previous open one.
    await db().prepare(`DELETE FROM crew_show_pings WHERE event_id=? AND user_id=? AND resolved_at IS NULL`).run(ev.id, req.user.id);
    await db().prepare(`INSERT INTO crew_show_pings (id, event_id, user_id, kind, note, lat, lng, created_at, expires_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(newId(), ev.id, req.user.id, "lost", note || (row && row.note) || "", loc ? loc.lat : null, loc ? loc.lng : null, nowIso, iso(win.expiresAt));
    const notified = await notifyCrew(ctx, req.user.id, ev, isV2()
      ? { kind: "lost", from: from(req.user), note, eventName: ev.name, push: true }
      : { kind: "lost", from: from(req.user), note, eventName: ev.name });
    const snap = await snapshot(req, ev);
    res.json({ ...snap, notified: (notified || []).length });
  });

  app.post("/api/show-crew/:eventId/pings/:pingId/resolve", auth, async (req, res) => {
    const ev = await resolveEvent(db(), req.params.eventId);
    if (!ev) return res.status(404).json({ error: "Show not found." });
    const r = await db().prepare(`UPDATE crew_show_pings SET resolved_at=? WHERE id=? AND user_id=? AND event_id=? AND resolved_at IS NULL`).run(iso(Date.now()), String(req.params.pingId), req.user.id, ev.id);
    if (r && r.changes) await notifyCrew(ctx, req.user.id, ev, { kind: "found", from: from(req.user) });
    res.json(await snapshot(req, ev));
  });

  app.post("/api/show-crew/:eventId/leave", auth, async (req, res) => {
    const ev = await resolveEvent(db(), req.params.eventId);
    if (!ev) return res.status(404).json({ error: "Show not found." });
    if (!crewWindow(ev)) return res.status(409).json({ error: "This show doesn't have a start time yet." });
    // Tell the crew first (membership is computed live, so after leaving nobody is "in" it).
    await notifyCrew(ctx, req.user.id, ev, { kind: "leave", from: from(req.user) });
    await upsertStatus(db(), ev, req.user.id, { left_at: iso(Date.now()), note: "", note_at: null, lat: null, lng: null, accuracy: null, loc_at: null, sharing: 0 });
    if (isV2()) {
      await setShareFields(db(), ev, req.user.id, { share_until: null, background: 0, bg_token_hash: null, audience: "all" });
      await db().prepare(`DELETE FROM crew_show_audience WHERE event_id=? AND user_id=?`).run(ev.id, req.user.id);
      lastLoc.delete(req.user.id + "|" + ev.id);
    }
    await db().prepare(`DELETE FROM crew_show_pins WHERE event_id=? AND user_id=?`).run(ev.id, req.user.id);
    await db().prepare(`DELETE FROM crew_show_pings WHERE event_id=? AND user_id=?`).run(ev.id, req.user.id);
    res.json(await snapshot(req, ev));
  });

  app.post("/api/show-crew/:eventId/rejoin", auth, async (req, res) => {
    const ev = await loadActive(req, res, { allowLeft: true });
    if (!ev) return;
    await upsertStatus(db(), ev, req.user.id, { left_at: null });
    await notifyCrew(ctx, req.user.id, ev, { kind: "join", from: from(req.user) });
    res.json(await snapshot(req, ev));
  });

  const sweep = () => sweepExpired(db()).then((n) => { if (n) console.log("Find My Crew: cleared " + n + " expired row(s)."); }).catch((err) => console.error("crew sweep:", err.message || err));
  setTimeout(sweep, 15 * 1000).unref();
  setInterval(sweep, 10 * 60 * 1000).unref();
  return { sweep };
}

module.exports = {
  installShowCrew,
  migrateShowCrew,
  migrateShowCrewV2,
  v2FromEnv,
  relationMap,
  crewWindow,
  windowStatus,
  getCrewSnapshot,
  crewMemberIds,
  isCrewPair,
  getLastLocation,
  getCrewMemberStatus,
  crewNotifications,
  deleteUserCrewData,
  sweepExpired,
  notifyCrew,
  _time: { tzParts, zoned, nextSixAm },
};
