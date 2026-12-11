"use strict";

// After-date check-in, Hinge style (Boston approved Dec 10 2026, legal re-check "Ideas" / decision 9).
// Optional in-app prompt after a Safety Buddy night ends or after a show you planned to meet a match at
// is over: "How did it go? Report anything that felt off." The prompt links to the existing report flow.
//
// Behind AFTER_DATE_CHECKIN=1. Off by default: with the flag off nothing is queried, no table is
// created, /api/me carries afterDateCheckin: null and the routes answer 404.
//
// Sources (each is offered once, within 48 hours):
//   - safety: a Safety Buddy check of yours that ended (made it home, canceled, or the 8 AM end).
//   - meetup: a match with a meet plan (matches.meet_event_key) for a show that is now over (src/event-end.js).
// Answers ("dismiss" or "report") are stored in after_date_checkins so the same prompt isn't shown again.

const { eventOverAt } = require("./event-end");

const WINDOW_MS = 48 * 60 * 60 * 1000;
const PROMPT = "How did it go? Report anything that felt off.";
const ACTIONS = new Set(["dismiss", "report"]);
const TYPES = new Set(["safety", "meetup"]);

function enabled(env) {
  return String((env || process.env).AFTER_DATE_CHECKIN || "").trim() === "1";
}

function isPg(db) { return db && db.driver === "postgres"; }

const ready = new WeakMap();
async function ensureTable(db) {
  if (ready.get(db)) return;
  const pg = isPg(db);
  await db.exec(`CREATE TABLE IF NOT EXISTS after_date_checkins (
    user_id INTEGER NOT NULL${pg ? " REFERENCES users(id) ON DELETE CASCADE" : ""},
    source_type TEXT NOT NULL,
    source_id TEXT NOT NULL,
    action TEXT NOT NULL,
    created_at TEXT ${pg ? "DEFAULT (NOW()::text)" : "DEFAULT (datetime('now'))"},
    PRIMARY KEY (user_id, source_type, source_id)
  )`);
  ready.set(db, true);
}

function ms(iso) {
  const t = Date.parse(String(iso || ""));
  return Number.isFinite(t) ? t : null;
}

async function answered(db, userId, type, id) {
  const row = await db.prepare(`SELECT 1 AS x FROM after_date_checkins WHERE user_id=? AND source_type=? AND source_id=?`).get(userId, type, String(id));
  return Boolean(row);
}

// The one prompt to show now, or null.
async function pendingFor(db, user, opts) {
  const o = opts || {};
  if (!enabled(o.env) || !db || !user || !user.id) return null;
  await ensureTable(db);
  const now = o.now != null ? o.now : Date.now();
  const since = now - WINDOW_MS;

  let checks = [];
  try {
    checks = await db.prepare(`SELECT id, event_label, ended_at, ended_reason FROM safety_checks WHERE user_id=? AND status='ended' AND ended_at IS NOT NULL ORDER BY ended_at DESC LIMIT 5`).all(user.id);
  } catch (_) { checks = []; }
  for (const c of checks) {
    const t = ms(c.ended_at);
    if (t == null || t < since || t > now) continue;
    if (await answered(db, user.id, "safety", c.id)) continue;
    return { type: "safety", id: String(c.id), label: c.event_label || "", prompt: PROMPT };
  }

  let plans = [];
  try {
    plans = await db.prepare(`SELECT m.id, m.a_id, m.b_id, m.meet_event_key FROM matches m WHERE (m.a_id=? OR m.b_id=?) AND m.meet_event_key IS NOT NULL AND m.meet_event_key <> '' ORDER BY m.id DESC LIMIT 20`).all(user.id, user.id);
  } catch (_) { plans = []; }
  for (const p of plans) {
    const ev = await db.prepare(`SELECT * FROM events WHERE event_key=? OR id=? LIMIT 1`).get(p.meet_event_key, p.meet_event_key);
    const over = eventOverAt(ev);
    if (over == null || over > now || over < since) continue;
    if (await answered(db, user.id, "meetup", p.id)) continue;
    const otherId = Number(p.a_id) === Number(user.id) ? p.b_id : p.a_id;
    const other = await db.prepare(`SELECT id, username, name FROM users WHERE id=?`).get(otherId);
    return { type: "meetup", id: String(p.id), label: (ev && ev.name) || "", otherName: (other && other.name) || "", otherUsername: (other && other.username) || "", prompt: PROMPT };
  }
  return null;
}

async function record(db, userId, type, id, action) {
  await ensureTable(db);
  const sql = isPg(db)
    ? `INSERT INTO after_date_checkins (user_id, source_type, source_id, action) VALUES (?,?,?,?) ON CONFLICT (user_id, source_type, source_id) DO NOTHING`
    : `INSERT OR IGNORE INTO after_date_checkins (user_id, source_type, source_id, action) VALUES (?,?,?,?)`;
  await db.prepare(sql).run(userId, type, String(id), action);
}

function install({ app, getDb, auth }) {
  app.get("/api/after-date-checkin", auth, async (req, res) => {
    if (!enabled()) return res.status(404).json({ error: "Not found." });
    res.json({ checkin: await pendingFor(getDb(), req.user) });
  });
  app.post("/api/after-date-checkin/:type/:id", auth, async (req, res) => {
    if (!enabled()) return res.status(404).json({ error: "Not found." });
    const type = String(req.params.type || "");
    const id = String(req.params.id || "").slice(0, 40);
    const action = String((req.body && req.body.action) || "");
    if (!TYPES.has(type) || !/^\d+$/.test(id) || !ACTIONS.has(action)) return res.status(400).json({ error: "Bad request." });
    const db = getDb();
    // Only your own Safety Buddy night or your own match.
    const own = type === "safety"
      ? await db.prepare(`SELECT id FROM safety_checks WHERE id=? AND user_id=?`).get(Number(id), req.user.id)
      : await db.prepare(`SELECT id FROM matches WHERE id=? AND (a_id=? OR b_id=?)`).get(Number(id), req.user.id, req.user.id);
    if (!own) return res.status(404).json({ error: "Not found." });
    await record(db, req.user.id, type, id, action);
    res.json({ ok: true });
  });
}

module.exports = { enabled, pendingFor, record, install, ensureTable, PROMPT, WINDOW_MS };
