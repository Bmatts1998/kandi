"use strict";

// Friend requests: "Add friend" from the Invite screen and profiles.
//
// Rules (same spirit as follow-rules.js): no open people directory. You can search the
// people you're already connected with (matches, people you follow, people who follow you)
// and look up one member by their exact @username. Nothing is browsable or enumerable.
// A request has to be accepted by the other person; accepting makes you friends (a
// "friend" match), which unlocks chat, show invites and following. Blocks, bans, minors,
// locked and demo accounts are never shown or reachable.

const { isAdult } = require("./meetup");
const screeningNotice = require("./screening-notice");
const mailer = require("./email");
const followRules = require("./follow-rules");
const demoHide = require("./demo-hide");
const accessHide = require("./access-hide");
const { allowedModes, visibleInMode } = require("./meet-intent");

const DECLINE_COOLDOWN_MS = 30 * 24 * 3600 * 1000;
const MAX_PENDING_OUT = 25;
const MAX_PENDING_IN = 200;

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

function pair(a, b) { return Number(a) < Number(b) ? [Number(a), Number(b)] : [Number(b), Number(a)]; }

function compactPerson(publicUser, u, extra) {
  const p = publicUser(u);
  return Object.assign({
    id: p.id,
    name: p.name,
    username: p.username,
    age: p.age,
    photos: (p.photos || []).slice(0, 1),
    verified: Boolean(p.verified),
  }, extra || {});
}

function installFriendRequests({ app, getDb, auth, publicUser, blockedSet, broadcastToUser, blockIfSelfieRequired }) {
  const db = () => getDb();
  let ready = null;
  function ensureTables() {
    if (!ready) {
      ready = (async () => {
        await db().exec(`CREATE TABLE IF NOT EXISTS friend_requests (
          from_id INTEGER NOT NULL, to_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
          created_at TEXT, responded_at TEXT, PRIMARY KEY (from_id, to_id))`);
        // Additive: requests sent from the Here now list (src/show-friends.js) are marked so they
        // stay visible and answerable even when the pair isn't in each other's friends mode.
        try {
          await db().exec(db().driver === "postgres"
            ? `ALTER TABLE friend_requests ADD COLUMN IF NOT EXISTS via TEXT DEFAULT ''`
            : `ALTER TABLE friend_requests ADD COLUMN via TEXT DEFAULT ''`);
        } catch (_) { /* already there */ }
      })().catch((err) => { ready = null; throw err; });
    }
    return ready;
  }

  async function getUser(id) {
    return db().prepare(`SELECT * FROM users WHERE id=?`).get(Number(id));
  }
  async function matchBetween(a, b) {
    const [x, y] = pair(a, b);
    return db().prepare(`SELECT * FROM matches WHERE a_id=? AND b_id=?`).get(x, y);
  }
  async function requestRow(from, to) {
    return db().prepare(`SELECT * FROM friend_requests WHERE from_id=? AND to_id=?`).get(Number(from), Number(to));
  }

  // Can `me` and `other` become friends at all? (Never reveals why.)
  // relaxed (Here now only): skip the friends-mode / Show me checks. Blocks, bans, minors,
  // locked accounts, demo-vs-real and the 18+ rule always apply.
  function reachable(me, other, blocked, relaxed) {
    if (!me || !other) return false;
    if (Number(me.id) === Number(other.id)) return false;
    if (blocked.has(Number(other.id))) return false;
    if (!isAdult(me) || !isAdult(other)) return false;
    if (mailer.isLocked(other)) return false;
    // Demo accounts and real members never see each other.
    if (Boolean(Number(me.is_demo)) !== Boolean(Number(other.is_demo))) return false;
    if (relaxed) return true;
    // Friends mode has to be open on both sides.
    if (!allowedModes(me).includes("friends") || !allowedModes(other).includes("friends")) return false;
    return visibleInMode(me, other, "friends") && visibleInMode(other, me, "friends");
  }

  // One of: matched | pending_in | pending_out | can_add
  async function stateFor(me, other, blocked, opts) {
    if (demoHide.demoHiddenFrom(me, other) || accessHide.accessHiddenFrom(me, other)) return null; // sample profiles: App Review account only
    const m = await matchBetween(me.id, other.id);
    if (m) return { state: "matched", matchId: m.id, matchKind: m.match_kind || "" };
    const incRow = await requestRow(other.id, me.id);
    const outRow = await requestRow(me.id, other.id);
    const viaHere = (r) => r && r.status === "pending" && r.via === "here_now";
    if (!reachable(me, other, blocked, Boolean((opts && opts.relaxed) || viaHere(incRow) || viaHere(outRow)))) return null;
    const inc = incRow;
    if (inc && inc.status === "pending") return { state: "pending_in", requestFrom: Number(other.id) };
    const out = outRow;
    if (out) {
      const age = Date.now() - Date.parse(out.responded_at || out.created_at || 0);
      if (out.status === "pending") return { state: "pending_out" };
      // Declined: look like "sent" for a month so nobody can tell, and nobody can keep nagging.
      if (out.status === "declined" && Number.isFinite(age) && age < DECLINE_COOLDOWN_MS) return { state: "pending_out" };
    }
    if (await followRules.isUnmatchedPair(db(), me.id, other.id)) return { state: "pending_out" };
    return { state: "can_add" };
  }

  async function connectionIds(meId) {
    const rows = await db().prepare(`
      SELECT b_id AS id FROM matches WHERE a_id=?
      UNION SELECT a_id FROM matches WHERE b_id=?
      UNION SELECT following_id FROM follows WHERE follower_id=?
      UNION SELECT follower_id FROM follows WHERE following_id=?`).all(meId, meId, meId, meId);
    return new Set(rows.map((r) => Number(r.id)));
  }

  async function listRequests(me, blocked) {
    await ensureTables();
    const inRows = await db().prepare(`SELECT * FROM friend_requests WHERE to_id=? AND status='pending' ORDER BY created_at DESC LIMIT 60`).all(me.id);
    const outRows = await db().prepare(`SELECT * FROM friend_requests WHERE from_id=? AND status='pending' ORDER BY created_at DESC LIMIT 60`).all(me.id);
    const incoming = [];
    for (const r of inRows) {
      const u = await getUser(r.from_id);
      if (!u || !reachable(me, u, blocked, r.via === "here_now") || await matchBetween(me.id, u.id)) continue;
      incoming.push({ from: compactPerson(publicUser, u), at: r.created_at });
    }
    const outgoing = [];
    for (const r of outRows) {
      const u = await getUser(r.to_id);
      if (!u || !reachable(me, u, blocked, r.via === "here_now") || await matchBetween(me.id, u.id)) continue;
      outgoing.push({ to: compactPerson(publicUser, u), at: r.created_at });
    }
    return { incoming, outgoing };
  }

  app.get("/api/friends/requests", auth, async (req, res) => {
    const blocked = await blockedSet(req.user.id);
    const { incoming, outgoing } = await listRequests(req.user, blocked);
    res.json({ incoming, outgoing, incomingCount: incoming.length });
  });

  // Search: your own connections by name/username, or one exact @username. Never a directory.
  app.get("/api/friends/search", auth, async (req, res) => {
    await ensureTables();
    if (!rateOk("fsearch:" + req.user.id, 40, 10 * 60000)) return res.status(429).json({ error: "Slow down a little and try again in a few minutes." });
    const raw = String(req.query.q || "").trim().replace(/^@/, "").toLowerCase().slice(0, 40);
    if (raw.length < 2) return res.json({ people: [], minChars: 2 });
    const me = req.user;
    const blocked = await blockedSet(me.id);
    const conns = await connectionIds(me.id);
    const found = new Map();
    for (const id of conns) {
      const u = await getUser(id);
      if (!u) continue;
      if (!String(u.name || "").toLowerCase().includes(raw) && !String(u.username || "").toLowerCase().includes(raw)) continue;
      const st = await stateFor(me, u, blocked);
      if (!st) continue;
      found.set(Number(u.id), compactPerson(publicUser, u, st));
      if (found.size >= 15) break;
    }
    // Exact @username lookup for someone you're not connected to yet (3+ characters).
    let exact = false;
    if (raw.length >= 3 && /^[a-z0-9._-]+$/.test(raw)) {
      const u = await db().prepare(`SELECT * FROM users WHERE lower(username)=?`).get(raw);
      if (u && !found.has(Number(u.id))) {
        const st = await stateFor(me, u, blocked);
        if (st) { found.set(Number(u.id), compactPerson(publicUser, u, st)); exact = true; }
      }
    }
    const contactHidden = await require("./blocked-contacts").contactHiddenIds(db(), me);
    res.json({ people: Array.from(found.values()).filter((p) => !contactHidden.has(Number(p.id))), exact });
  });

  app.get("/api/friends/state/:userId", auth, async (req, res) => {
    await ensureTables();
    const other = await getUser(req.params.userId);
    if (!other) return res.json({ state: "none" });
    const st = await stateFor(req.user, other, await blockedSet(req.user.id));
    res.json(st || { state: "none" });
  });

  async function makeFriends(me, other) {
    const [a, b] = pair(me.id, other.id);
    let m = await matchBetween(a, b);
    if (!m) {
      const info = await db().prepare(`INSERT INTO matches (a_id, b_id, match_kind) VALUES (?,?,?)`).run(a, b, "friend");
      try { await followRules.clearUnmatched(db(), a, b); } catch (_) {}
      await require("./moderation").recordMatchContact(db(), a, b);
      m = await db().prepare(`SELECT * FROM matches WHERE id=?`).get(Number(info.lastInsertRowid));
    }
    await db().prepare(`DELETE FROM friend_requests WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?)`).run(a, b, b, a);
    return m;
  }

  app.post("/api/friends/request", auth, screeningNotice.memberComms({ selfieGate: blockIfSelfieRequired }), async (req, res) => {
    await ensureTables();
    if (blockIfSelfieRequired && blockIfSelfieRequired(req, res)) return;
    const me = req.user;
    let toId = Number(req.body && req.body.userId);
    const rawCode = req.body && (req.body.code || req.body.referralCode);
    if (rawCode != null && String(rawCode).trim()) {
      const { normalizeCode } = require("./referrals");
      const code = normalizeCode(rawCode);
      if (!code || code.length < 4) return res.status(400).json({ error: "That invite code isn't valid." });
      const inviter = await db().prepare(`SELECT * FROM users WHERE referral_code=?`).get(code);
      if (!inviter) return res.status(404).json({ error: "That invite code isn't valid." });
      if (Number(inviter.id) === Number(me.id)) return res.status(400).json({ error: "That's your invite link." });
      toId = Number(inviter.id);
    }
    if (!Number.isInteger(toId) || toId < 1 || toId === Number(me.id)) return res.status(400).json({ error: "Pick someone to add." });
    const out = await sendRequest(me, toId);
    res.status(out.status).json(out.body);
  });

  // Shared by "Add friend", invite codes, Scan to add and Here now. Returns { status, body }.
  async function sendRequest(me, toId, opts) {
    // Utah 13-67-103: any caller (Add friend, invite code, Scan, Here now) needs the
    // current screening-notice acknowledgement (and no protective hold).
    const refused = screeningNotice.checkUser(me);
    if (refused) return refused;
    await ensureTables();
    // Spec A.4: an account on a protective hold can't send requests from any caller.
    if (me && me.hold_at) return { status: 403, body: require("./fraud-cases").holdError() };
    toId = Number(toId);
    if (!Number.isInteger(toId) || toId < 1 || toId === Number(me.id)) return { status: 400, body: { error: "Pick someone to add." } };
    if (!rateOk("freq-h:" + me.id, 10, 3600000) || !rateOk("freq-d:" + me.id, 30, 86400000)) {
      return { status: 429, body: { error: "That's a lot of friend requests. Try again later." } };
    }
    const other = await getUser(toId);
    const blocked = await blockedSet(me.id);
    const relaxed = Boolean(opts && opts.relaxed);
    const st = other ? await stateFor(me, other, blocked, { relaxed }) : null;
    if (!st) return { status: 404, body: { error: "That person isn't available." } };
    const ok = (body) => ({ status: 200, body: Object.assign({ ok: true }, body) });
    if (st.state === "matched") return ok({ state: "matched", matchId: st.matchId, person: compactPerson(publicUser, other) });
    if (st.state === "pending_out") return ok({ state: "pending_out", person: compactPerson(publicUser, other) });
    if (st.state === "pending_in") {
      // They already asked you; adding them back is accepting.
      const m = await makeFriends(me, other);
      broadcastToUser(other.id, { type: "match", user: publicUser(me), matchId: m.id, matchKind: "friend" });
      return ok({ state: "matched", matchId: m.id, person: compactPerson(publicUser, other) });
    }
    const pendingOut = await db().prepare(`SELECT COUNT(*) AS c FROM friend_requests WHERE from_id=? AND status='pending'`).get(me.id);
    if (Number(pendingOut && pendingOut.c) >= MAX_PENDING_OUT) {
      return { status: 429, body: { error: "You have a lot of requests waiting. Wait for some to be answered." } };
    }
    const pendingIn = await db().prepare(`SELECT COUNT(*) AS c FROM friend_requests WHERE to_id=? AND status='pending'`).get(other.id);
    if (Number(pendingIn && pendingIn.c) >= MAX_PENDING_IN) return ok({ state: "pending_out", person: compactPerson(publicUser, other) });
    await db().prepare(`DELETE FROM friend_requests WHERE from_id=? AND to_id=?`).run(me.id, other.id);
    const via = relaxed && !reachable(me, other, blocked) ? "here_now" : "";
    await db().prepare(`INSERT INTO friend_requests (from_id, to_id, status, created_at, via) VALUES (?,?,?,?,?)`).run(me.id, other.id, "pending", new Date().toISOString(), via);
    broadcastToUser(other.id, { type: "friend-request", from: compactPerson(publicUser, me) });
    return ok({ state: "pending_out", person: compactPerson(publicUser, other) });
  }

  // Accepting creates a match and notifies; declining ends contact and stays open.
  function isAcceptBody(req) {
    const b = req.body || {};
    return Boolean(b.accept === true || b.accept === "true" || b.response === "accept");
  }

  app.post("/api/friends/requests/:fromId/respond", auth, screeningNotice.memberComms({ selfieGate: blockIfSelfieRequired, when: isAcceptBody }), async (req, res) => {
    await ensureTables();
    const me = req.user;
    const fromId = Number(req.params.fromId);
    const row = Number.isInteger(fromId) ? await requestRow(fromId, me.id) : null;
    if (!row || row.status !== "pending") return res.status(404).json({ error: "That request isn't there anymore." });
    const accept = isAcceptBody(req);
    if (!accept) {
      await db().prepare(`UPDATE friend_requests SET status='declined', responded_at=? WHERE from_id=? AND to_id=?`).run(new Date().toISOString(), fromId, me.id);
      return res.json({ ok: true, state: "declined" });
    }
    if (blockIfSelfieRequired && blockIfSelfieRequired(req, res)) return;
    const other = await getUser(fromId);
    const blocked = await blockedSet(me.id);
    if (!other || !reachable(me, other, blocked, row.via === "here_now")) return res.status(404).json({ error: "That person isn't available." });
    const m = await makeFriends(me, other);
    broadcastToUser(other.id, { type: "match", user: publicUser(me), matchId: m.id, matchKind: "friend" });
    res.json({ ok: true, state: "matched", matchId: m.id, person: compactPerson(publicUser, other) });
  });

  app.delete("/api/friends/request/:toId", auth, async (req, res) => {
    await ensureTables();
    await db().prepare(`DELETE FROM friend_requests WHERE from_id=? AND to_id=? AND status='pending'`).run(req.user.id, Number(req.params.toId));
    res.json({ ok: true });
  });

  // Entries for the Notifications list.
  async function notifications(meId, { blockedSet: blockedFn } = {}) {
    await ensureTables();
    const blocked = await (blockedFn || blockedSet)(meId);
    const rows = await db().prepare(`SELECT from_id, created_at FROM friend_requests WHERE to_id=? AND status='pending' ORDER BY created_at DESC LIMIT 20`).all(meId);
    const out = [];
    for (const r of rows) {
      if (blocked.has(Number(r.from_id))) continue;
      out.push({ kind: "friend_request", fromId: Number(r.from_id), at: r.created_at });
    }
    return out;
  }

  // Cleanup when an account is deleted.
  async function deleteUserData(userId) {
    await ensureTables();
    await db().prepare(`DELETE FROM friend_requests WHERE from_id=? OR to_id=?`).run(Number(userId), Number(userId));
  }

  return { ensureTables, notifications, deleteUserData, sendRequest, stateFor, compact: (u, extra) => compactPerson(publicUser, u, extra) };
}

module.exports = { installFriendRequests };
