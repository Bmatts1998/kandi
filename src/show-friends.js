"use strict";

// Add a friend at a show (DAT: show-friends).
//
// 1) Scan to add. Every member has a personal friend code, shown in the app as a QR.
//    The QR holds plain text, "RAVEHEART-FRIEND:<code>", not a web link, so a phone's
//    camera app can't open a profile or page from it. Only the in-app scanner reads it,
//    and scanning sends a friend request right away. Resetting the code makes a new one
//    and the old one stops working immediately. Codes work anywhere (not tied to a show).
//
// 2) Here now. Members who said "I'm going" to a show can turn on "Show me in Here now"
//    for that show. Only people who turned it on appear, and you have to be visible
//    yourself to see the list. Nothing about location is stored or shared: the list only
//    says "here at this show". Visibility is off by default and ends automatically:
//      - at the show's end (same rule as everywhere else, src/event-end.js eventOverAt:
//        ends_at, else start + 8 h, else 6 AM MT the morning after a time-TBA date), or
//      - if the show has no start or end time at all, at the next 6 AM Mountain after
//        you turned it on.
//    The list opens 2 hours before a timed start (6 AM MT on the day for time-TBA shows).
//
// Both parts reuse the friend-request rules (src/friend-requests.js): 18+ only, blocks in
// either direction, banned / under-18 accounts, demo vs real and the selfie gate. Scan to add
// also follows the friends mode / Show me filter. Here now does NOT (dating-only members appear
// and can be added; the request is marked via='here_now' so the other side sees and can answer it).
// Blocked people never appear and can't add each other.

const crypto = require("crypto");
const screeningNotice = require("./screening-notice");
const { isAdult, resolveEvent } = require("./meetup");
const { eventKey } = require("./event-key");
const { eventOverAt, eventIsOver, parseEventTime, nextSixAm } = require("./event-end");

const HOUR = 3600 * 1000;
const QR_PREFIX = "RAVEHEART-FRIEND:";
const CODE_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const CODE_LEN = 10;
const OPEN_BEFORE_START_MS = 2 * HOUR;

function randomCode() {
  const bytes = crypto.randomBytes(CODE_LEN);
  let out = "";
  for (let i = 0; i < CODE_LEN; i++) out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return out;
}

// Accepts the QR text ("RAVEHEART-FRIEND:ABC..."), or the bare code. Anything else is null.
function parseFriendPayload(raw) {
  let s = String(raw == null ? "" : raw).trim();
  if (!s) return null;
  const up = s.toUpperCase();
  if (up.startsWith(QR_PREFIX)) s = s.slice(QR_PREFIX.length);
  else if (/[:/]/.test(s)) return null;
  const code = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (code.length !== CODE_LEN) return null;
  for (const ch of code) if (!CODE_ALPHABET.includes(ch)) return null;
  return code;
}

function qrPayload(code) { return QR_PREFIX + code; }

// When the Here now list is open for a show: { from, until } in epoch ms (either may be null).
function hereNowWindow(ev, now) {
  if (!ev) return null;
  const t = now != null ? now : Date.now();
  const startRaw = ev.starts_at != null && ev.starts_at !== "" ? ev.starts_at : ev.startsAt;
  const start = parseEventTime(startRaw);
  const tba = Number(ev.time_tba) === 1 || ev.time_tba === true;
  let from = null;
  if (Number.isFinite(start.ms)) {
    if (start.dateOnly || tba) from = nextSixAm(start.ms - 18 * HOUR); // 6 AM MT on the show date
    else from = start.ms - OPEN_BEFORE_START_MS;
  }
  let until = eventOverAt(ev);
  if (until == null) until = nextSixAm(t); // no start or end time: fallback
  return { from, until };
}

function hereNowStatus(ev, now) {
  const t = now != null ? now : Date.now();
  if (!ev || ev.is_example || ["removed", "past"].includes(String(ev.status || "active"))) return { open: false, reason: "gone" };
  if (eventIsOver(ev, t)) return { open: false, reason: "ended" };
  const w = hereNowWindow(ev, t);
  if (w.from != null && t < w.from) return { open: false, reason: "not_yet", opensAt: new Date(w.from).toISOString(), endsAt: new Date(w.until).toISOString() };
  return { open: true, endsAt: new Date(w.until).toISOString() };
}

async function ensureTables(db) {
  if (!db) return;
  if (db.__showFriendsReady) return db.__showFriendsReady;
  const isPg = db.driver === "postgres";
  db.__showFriendsReady = (async () => {
    if (isPg) {
      await db.exec(`CREATE TABLE IF NOT EXISTS friend_codes (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        code TEXT NOT NULL UNIQUE,
        created_at TEXT DEFAULT (NOW()::text)
      )`);
      await db.exec(`CREATE TABLE IF NOT EXISTS here_now (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_id TEXT NOT NULL,
        event_key TEXT DEFAULT '',
        visible_until TEXT NOT NULL,
        created_at TEXT DEFAULT (NOW()::text),
        PRIMARY KEY (user_id, event_id)
      )`);
    } else {
      await db.exec(`CREATE TABLE IF NOT EXISTS friend_codes (
        user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        code TEXT NOT NULL UNIQUE,
        created_at TEXT DEFAULT (datetime('now'))
      )`);
      await db.exec(`CREATE TABLE IF NOT EXISTS here_now (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        event_id TEXT NOT NULL,
        event_key TEXT DEFAULT '',
        visible_until TEXT NOT NULL,
        created_at TEXT DEFAULT (datetime('now')),
        PRIMARY KEY (user_id, event_id)
      )`);
    }
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_here_now_event ON here_now(event_id)`);
    await db.exec(`CREATE INDEX IF NOT EXISTS idx_here_now_key ON here_now(event_key)`);
  })().catch((err) => { db.__showFriendsReady = null; throw err; });
  return db.__showFriendsReady;
}

const hits = new Map();
function rateOk(key, max, windowMs) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (list.length >= max) return false;
  list.push(now);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return true;
}

function installShowFriends({ app, getDb, auth, blockedSet, friendRequests, blockIfSelfieRequired }) {
  const db = () => getDb();

  async function codeFor(userId, { reset } = {}) {
    await ensureTables(db());
    const row = await db().prepare(`SELECT code FROM friend_codes WHERE user_id=?`).get(Number(userId));
    if (row && row.code && !reset) return row.code;
    for (let i = 0; i < 6; i++) {
      const code = randomCode();
      try {
        if (row) await db().prepare(`UPDATE friend_codes SET code=?, created_at=? WHERE user_id=?`).run(code, new Date().toISOString(), Number(userId));
        else await db().prepare(`INSERT INTO friend_codes (user_id, code, created_at) VALUES (?,?,?)`).run(Number(userId), code, new Date().toISOString());
        return code;
      } catch (_) { /* unique collision: try another */ }
    }
    throw new Error("Couldn't make a code. Try again.");
  }

  function adultOnly(req, res) {
    if (!isAdult(req.user)) { res.status(403).json({ error: "Raveheart is 18+ only." }); return false; }
    return true;
  }

  // ---- Scan to add ----
  app.get("/api/friend-code", auth, async (req, res) => {
    if (!adultOnly(req, res)) return;
    const code = await codeFor(req.user.id);
    res.json({ code, payload: qrPayload(code) });
  });

  app.post("/api/friend-code/reset", auth, async (req, res) => {
    if (!adultOnly(req, res)) return;
    if (!rateOk("fcode-reset:" + req.user.id, 10, 3600000)) return res.status(429).json({ error: "Try again in a little while." });
    const code = await codeFor(req.user.id, { reset: true });
    res.json({ ok: true, code, payload: qrPayload(code) });
  });

  app.post("/api/friends/scan", auth, screeningNotice.memberComms({ selfieGate: blockIfSelfieRequired }), async (req, res) => {
    if (!adultOnly(req, res)) return;
    if (blockIfSelfieRequired && blockIfSelfieRequired(req, res)) return;
    await ensureTables(db());
    if (!rateOk("fscan:" + req.user.id, 30, 10 * 60000)) return res.status(429).json({ error: "Slow down a little and try again in a few minutes." });
    const code = parseFriendPayload(req.body && (req.body.payload || req.body.code));
    if (!code) return res.status(400).json({ error: "That isn't a Raveheart friend code.", code: "not_raveheart" });
    const row = await db().prepare(`SELECT user_id FROM friend_codes WHERE code=?`).get(code);
    if (!row) return res.status(404).json({ error: "That code doesn't work anymore. Ask them to show their code again.", code: "invalid_code" });
    if (Number(row.user_id) === Number(req.user.id)) return res.status(400).json({ error: "That's your own code.", code: "own_code" });
    const out = await friendRequests.sendRequest(req.user, row.user_id);
    res.status(out.status).json(Object.assign({ via: "scan" }, out.body));
  });

  // ---- Here now ----
  async function goingRow(userId, ev) {
    const key = ev.event_key || eventKey(ev);
    return db().prepare(`SELECT user_id FROM event_going WHERE user_id=? AND (event_id=? OR (event_key<>'' AND event_key=?))`).get(Number(userId), ev.id, key);
  }

  async function myVisibility(userId, ev, now) {
    const key = ev.event_key || eventKey(ev);
    const row = await db().prepare(`SELECT * FROM here_now WHERE user_id=? AND (event_id=? OR (event_key<>'' AND event_key=?))`).get(Number(userId), ev.id, key);
    if (!row) return null;
    const until = Math.min(Date.parse(row.visible_until) || 0, hereNowWindow(ev, now).until);
    if (!(until > now)) return null;
    return { until };
  }

  async function sweepExpired() {
    try { await db().prepare(`DELETE FROM here_now WHERE visible_until < ?`).run(new Date(Date.now() - 60000).toISOString()); } catch (_) {}
  }

  async function listHere(me, ev, now) {
    const key = ev.event_key || eventKey(ev);
    const rows = await db().prepare(`
      SELECT h.visible_until, u.* FROM here_now h
      JOIN users u ON u.id = h.user_id
      JOIN event_going g ON g.user_id = h.user_id AND (g.event_id = h.event_id OR (g.event_key <> '' AND g.event_key = h.event_key))
      WHERE (h.event_id=? OR (h.event_key<>'' AND h.event_key=?)) AND h.user_id<>?`).all(ev.id, key, Number(me.id));
    const blocked = await blockedSet(me.id);
    const winUntil = hereNowWindow(ev, now).until;
    const seen = new Set();
    const people = [];
    for (const u of rows) {
      const id = Number(u.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const until = Math.min(Date.parse(u.visible_until) || 0, winUntil);
      if (!(until > now)) continue;
      if (blocked.has(id) || !isAdult(u)) continue;
      // Here now doesn't follow the friends Show me filter (dating-only members appear too);
      // blocks, 18+, banned/under-18, locked and demo-vs-real rules still apply.
      const st = await friendRequests.stateFor(me, u, blocked, { relaxed: true });
      if (!st) continue;
      // Only "here at this show": no spot, no distance, no location of any kind.
      people.push(friendRequests.compact(u, { state: st.state, here: "Here at this show" }));
    }
    people.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    return people;
  }

  async function loadEvent(req, res) {
    const ev = await resolveEvent(db(), req.params.id);
    if (!ev || ev.is_example || String(ev.status || "active") === "removed") {
      res.status(404).json({ error: "Event not found." });
      return null;
    }
    return ev;
  }

  app.get("/api/events/:id/here-now", auth, async (req, res) => {
    if (!adultOnly(req, res)) return;
    await ensureTables(db());
    const ev = await loadEvent(req, res);
    if (!ev) return;
    const now = Date.now();
    sweepExpired();
    const status = hereNowStatus(ev, now);
    const going = Boolean(await goingRow(req.user.id, ev));
    const mine = going && status.open ? await myVisibility(req.user.id, ev, now) : null;
    const out = {
      eventId: ev.id,
      eventName: ev.name || "",
      venue: ev.venue || "",
      going,
      open: status.open,
      reason: status.reason || "",
      opensAt: status.opensAt || "",
      endsAt: status.endsAt || "",
      visible: Boolean(mine),
      visibleUntil: mine ? new Date(mine.until).toISOString() : "",
      people: [],
    };
    // You have to be visible to see who else is here.
    if (mine) out.people = await listHere(req.user, ev, now);
    res.json(out);
  });

  app.post("/api/events/:id/here-now", auth, async (req, res) => {
    if (!adultOnly(req, res)) return;
    await ensureTables(db());
    const ev = await loadEvent(req, res);
    if (!ev) return;
    const visible = Boolean(req.body && (req.body.visible === true || req.body.visible === "true" || req.body.visible === 1));
    const key = ev.event_key || eventKey(ev);
    if (!visible) {
      await db().prepare(`DELETE FROM here_now WHERE user_id=? AND (event_id=? OR (event_key<>'' AND event_key=?))`).run(req.user.id, ev.id, key);
      return res.json({ ok: true, visible: false });
    }
    if (blockIfSelfieRequired && blockIfSelfieRequired(req, res)) return;
    const now = Date.now();
    const status = hereNowStatus(ev, now);
    if (!status.open) {
      if (status.reason === "ended") return res.status(410).json({ error: "This show has already ended.", code: "event_ended" });
      return res.status(409).json({ error: "Here now opens closer to the show.", code: "not_yet", opensAt: status.opensAt });
    }
    if (!(await goingRow(req.user.id, ev))) return res.status(409).json({ error: "Tap I'm going on this show first.", code: "not_going" });
    const until = new Date(hereNowWindow(ev, now).until).toISOString();
    await db().prepare(`DELETE FROM here_now WHERE user_id=? AND (event_id=? OR (event_key<>'' AND event_key=?))`).run(req.user.id, ev.id, key);
    await db().prepare(`INSERT INTO here_now (user_id, event_id, event_key, visible_until, created_at) VALUES (?,?,?,?,?)`).run(req.user.id, ev.id, key, until, new Date(now).toISOString());
    res.json({ ok: true, visible: true, visibleUntil: until });
  });

  app.post("/api/events/:id/here-now/add", auth, screeningNotice.memberComms({ selfieGate: blockIfSelfieRequired }), async (req, res) => {
    if (!adultOnly(req, res)) return;
    if (blockIfSelfieRequired && blockIfSelfieRequired(req, res)) return;
    await ensureTables(db());
    const ev = await loadEvent(req, res);
    if (!ev) return;
    const now = Date.now();
    const toId = Number(req.body && req.body.userId);
    if (!(await myVisibility(req.user.id, ev, now))) return res.status(409).json({ error: "Turn on Here now to add people at this show.", code: "not_visible" });
    const people = await listHere(req.user, ev, now);
    if (!people.some((p) => Number(p.id) === toId)) return res.status(404).json({ error: "That person isn't available." });
    const out = await friendRequests.sendRequest(req.user, toId, { relaxed: true });
    res.status(out.status).json(Object.assign({ via: "here_now" }, out.body));
  });

  async function deleteUserData(userId) {
    await ensureTables(db());
    await db().prepare(`DELETE FROM here_now WHERE user_id=?`).run(Number(userId));
    await db().prepare(`DELETE FROM friend_codes WHERE user_id=?`).run(Number(userId));
  }

  async function leaveShow(userId, ev) {
    try {
      await ensureTables(db());
      const key = ev.event_key || eventKey(ev);
      await db().prepare(`DELETE FROM here_now WHERE user_id=? AND (event_id=? OR (event_key<>'' AND event_key=?))`).run(Number(userId), ev.id, key);
    } catch (_) {}
  }

  return { deleteUserData, leaveShow, codeFor };
}

module.exports = {
  installShowFriends,
  parseFriendPayload,
  qrPayload,
  hereNowWindow,
  hereNowStatus,
  ensureTables,
  QR_PREFIX,
  CODE_LEN,
};
