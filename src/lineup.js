"use strict";

// Show lineup box (DAT-92): pure helpers shared by the server, the importer, and tests.
// Rules:
//  - Never invent set times. A set time that equals the show's start/doors time is a
//    placeholder from an old importer rule, so it reads as "untimed" — unless it is
//    the first slot of a posted timetable with several distinct official times.
//  - One lineup entry per artist, in billing order (headliners first).

const TZ = "America/Denver";

function ms(iso) {
  const t = Date.parse(iso || "");
  return Number.isFinite(t) ? t : NaN;
}

// Collect start times from a lineup (starts_at or startsAt).
function startTimesOf(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.map((r) => {
    if (typeof r === "string") return r;
    return (r && (r.starts_at || r.startsAt)) || "";
  }).filter(Boolean);
}

// True when a set's start time is really just the show's own start time, and
// it is not part of a posted timetable. A lone time that equals the show start,
// or a list where every time equals the show start, is a leftover placeholder.
// When several official times are posted and at least one differs from the show
// start, the first slot is a real set and should show.
function isPlaceholderTime(setStartsAt, eventStartsAt, siblingStarts) {
  if (!setStartsAt || !eventStartsAt) return false;
  const a = ms(setStartsAt);
  const b = ms(eventStartsAt);
  if (!(Number.isFinite(a) && Number.isFinite(b) && a === b)) return false;
  const times = startTimesOf(siblingStarts).map(ms).filter(Number.isFinite);
  if (times.length >= 2 && times.some((t) => t !== b)) return false;
  return true;
}

// Imported rows only: a person (admin or member) who typed a time meant it.
// siblingRows is the rest of that show's lineup, used to tell a real first
// slot in a posted timetable from a lone placeholder.
function cleanSetTimes(row, eventStartsAt, siblingRows) {
  const src = String(row && row.source || "");
  if (src !== "import") return { starts_at: row.starts_at || "", ends_at: row.ends_at || "" };
  if (isPlaceholderTime(row.starts_at, eventStartsAt, siblingRows)) return { starts_at: "", ends_at: "" };
  return { starts_at: row.starts_at || "", ends_at: row.ends_at || "" };
}

function normName(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const NOT_ARTIST_RE = /^(tba|tbd|tbc|tba\.?|to be announced|special guests?|guests?|more tba|more to be announced|and more|doors|support|lineup|set times?)$/i;

function splitNames(text) {
  let s = String(text || "")
    .replace(/<artist[^>]*>/gi, "")
    .replace(/<\/artist>/gi, "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/&amp;/g, "&");
  s = s.replace(/^\s*(with\s+)?(special\s+guests?|support(?:ing)?(?:\s+acts?)?|guests?|feat(?:uring)?\.?|ft\.?|w\/|with)\s*[:\-–]?\s*/i, "");
  const parts = s.split(/\r?\n|\s+[-–—]\s+|,|\s\+\s|\s\/\s|\s•\s|\s·\s|;|\sw\/\s/i);
  const out = [];
  const seen = new Set();
  for (let p of parts) {
    p = p.replace(/\s+/g, " ").trim();
    if (!p || NOT_ARTIST_RE.test(p) || p.length > 80) continue;
    const key = normName(p);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

// AEG/AXS "title" object -> { headliners, support }.
function aegArtists(title) {
  const t = title || {};
  const heads = [];
  const hrefRe = /<a\b[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  const html = String(t.headliners || "");
  while ((m = hrefRe.exec(html))) {
    const nm = m[1].replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
    if (nm) heads.push(nm);
  }
  if (!heads.length) {
    const txt = String(t.headlinersText || "").replace(/&amp;/g, "&").trim();
    if (txt) heads.push(...splitNames(txt));
  }
  const support = splitNames(t.supportingText || t.supporting || "");
  return { headliners: dedupe(heads.filter((n) => !looksLikeTourTitle(n))), support: dedupe(support.filter((n) => !looksLikeTourTitle(n))) };
}

// Promoters sometimes list the tour name as a second "headliner" ("Suicide Silence: REMINDERS OF HELL TOUR").
function looksLikeTourTitle(name) {
  return /\btour\b/i.test(name) || /\bpresents?\b/i.test(name) || /:\s/.test(name);
}

function dedupe(list) {
  const out = [];
  const seen = new Set();
  for (const a of list || []) {
    const key = normName(typeof a === "string" ? a : a && a.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(typeof a === "string" ? a : a.name);
  }
  return out;
}

// Resident Advisor `lineup` free text -> names.
function raLineupNames(text) {
  const raw = String(text || "");
  const lines = raw.split(/\r?\n/);
  const names = [];
  for (const line of lines) {
    const clean = line.replace(/<[^>]+>/g, " ").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!clean) continue;
    if (/\s-\s/.test(clean) || /,/.test(clean)) names.push(...splitNames(clean));
    else if (!NOT_ARTIST_RE.test(clean) && clean.length <= 80) names.push(clean);
  }
  return dedupe(names);
}

// Venue pages (Sky SLC, Soundwell): extra names printed between the title and "Start Time".
function venuePageSupport(html, title, venue) {
  const text = String(html || "")
    .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, "")
    .replace(/<[^>]+>/g, "\n")
    .replace(/&amp;/g, "&").replace(/&#8217;|&rsquo;/g, "’").replace(/&#39;/g, "'").replace(/&nbsp;/g, " ");
  const lines = text.split(/\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const startIdx = lines.findIndex((l) => /^(start time|doors|show|age limits?)\b/i.test(l));
  if (startIdx <= 0) return [];
  const t = normName(title);
  let titleIdx = -1;
  for (let i = startIdx - 1; i >= 0; i--) {
    const n = normName(lines[i]);
    if (n && t && (n === t || n.includes(t) || t.includes(n))) { titleIdx = i; break; }
  }
  if (titleIdx < 0 || startIdx - titleIdx > 4) return [];
  const between = lines.slice(titleIdx + 1, startIdx).filter((l) => !/^(get tickets|buy|sold out|tickets?|events?)$/i.test(l));
  const skip = new Set(["slc", "ut", "salt lake city", "utah", normName(venue)].filter(Boolean));
  return dedupe(between.flatMap((l) => (l.length > 90 ? [] : splitNames(l)))).filter((n) => !skip.has(normName(n)) && normName(n) !== t);
}

// Union of artist lists, headliners first, order kept, no duplicates.
function mergeArtistLists(...lists) {
  const out = [];
  const seen = new Set();
  for (const list of lists) {
    for (const a of list || []) {
      const name = typeof a === "string" ? a : a && (a.name || a.artist);
      const key = normName(name);
      if (!key || seen.has(key)) continue;
      // "Virtual Riot & Blanke" already covered by its parts: skip the combined form.
      out.push(name);
      seen.add(key);
    }
  }
  // Drop a combined entry ("A & B", "A + B") when every part is already listed alone.
  // "Suicide Silence: REMINDERS OF HELL TOUR" / "CG5 Presents: The GAMER Tour" -> the artist before the colon.
  const seenPre = new Set();
  const pre = [];
  for (const name of out) {
    let n = name;
    if (looksLikeTourTitle(n)) {
      const head = String(n).split(":")[0].replace(/\s+presents?$/i, "").trim();
      if (!head || looksLikeTourTitle(head) || head === n) continue;
      n = head;
    }
    const k = normName(n);
    if (!k || seenPre.has(k)) continue;
    seenPre.add(k);
    pre.push(n);
  }
  return pre.filter((name) => {
    const parts = String(name).split(/\s+(?:&|\+|and|x)\s+/i).map(normName).filter(Boolean);
    if (parts.length < 2) return true;
    const others = new Set(pre.filter((o) => o !== name).map(normName));
    return !parts.every((p) => others.has(p));
  });
}

// ---- Bulk entry (admin): lines like
//   "Peekaboo | Energi Field | 10:05 PM | 11:20 PM"
//   "10:05 PM - 11:20 PM Peekaboo @ Energi Field"
//   "Day 2" / "2026-08-09"  (switches the day for the lines below)
const TIME_RE = /(\d{1,2}(?::\d{2})?\s*(?:a\.?m\.?|p\.?m\.?)|(?:[01]?\d|2[0-3]):[0-5]\d)/gi;

function parseBulkLine(line) {
  let s = String(line || "").replace(/\u00a0/g, " ").trim();
  if (!s) return null;
  const times = [];
  s = s.replace(TIME_RE, (m) => { times.push(m.replace(/\s+/g, " ").trim()); return "\u0001"; });
  s = s.replace(/\u0001\s*(?:-|–|—|to|until)\s*\u0001/gi, "\u0001\u0001");
  s = s.replace(/\u0001/g, " ");
  let artist = "";
  let stage = "";
  const cols = s.split(/\t|\s\|\s|\|/).map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
  let parts = cols;
  if (parts.length < 2) {
    const at = s.split(/\s@\s|\sat\s/i).map((c) => c.replace(/\s+/g, " ").trim()).filter(Boolean);
    if (at.length >= 2) parts = at;
    else {
      const commas = s.split(/,\s*/).map((c) => c.trim()).filter(Boolean);
      if (commas.length === 2 && times.length) parts = commas;
    }
  }
  const strip = (x) => x.replace(/^[-–—:@,\s]+|[-–—:@,\s]+$/g, "").trim();
  artist = strip(parts[0] || "");
  stage = strip(parts[1] || "");
  if (!artist) return null;
  return { artist, stage, start: times[0] || "", end: times[1] || "" };
}

function parseBulkSets(text) {
  const out = [];
  const errors = [];
  let dayOffset = 0;
  let isoDay = "";
  for (const raw of String(text || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const dm = line.match(/^day\s*(\d{1,2})\b[\s:.-]*$/i);
    if (dm) { dayOffset = Math.max(0, Number(dm[1]) - 1); isoDay = ""; continue; }
    const im = line.match(/^(\d{4}-\d{2}-\d{2})[\s:.-]*$/);
    if (im) { isoDay = im[1]; dayOffset = 0; continue; }
    const row = parseBulkLine(line);
    if (!row) { errors.push({ line, reason: "Couldn't find an artist name." }); continue; }
    out.push({ ...row, dayOffset, isoDay });
  }
  return { rows: out, errors };
}

// ---- "Tell me when set times post" ----
// A person taps Notify me on a show with no set times. As soon as that show has at least one
// real (non-placeholder) set time on an approved row, each subscriber gets one push, and a
// matching in-app notification (see lineupNotifications). Runs on a timer and when an admin
// saves times, so importer-supplied times are picked up too.
function createLineupNotifier({ getDb, push, log, intervalMs }) {
  const db = () => getDb();
  log = log || ((...a) => console.log("[lineup]", ...a));
  let timer = null;
  let kickTimer = null;
  let running = false;

  async function runOnce(now) {
    if (running) return { skipped: "busy" };
    running = true;
    let sent = 0;
    try {
      const { eventIsListed } = require("./event-end");
      const pending = await db().prepare(`SELECT user_id, event_id FROM lineup_notify WHERE notified_at IS NULL OR notified_at=''`).all();
      const byEvent = new Map();
      for (const r of pending) {
        if (!byEvent.has(r.event_id)) byEvent.set(r.event_id, []);
        byEvent.get(r.event_id).push(Number(r.user_id));
      }
      for (const [eventId, users] of byEvent) {
        const ev = await db().prepare(`SELECT * FROM events WHERE id=?`).get(eventId);
        if (!ev || String(ev.status || "active") === "removed" || !eventIsListed(ev, now || Date.now())) continue;
        const rows = await db().prepare(`SELECT * FROM sets_lineup WHERE event_id=? AND status='approved'`).all(eventId);
        const timed = rows.filter((r) => cleanSetTimes(r, ev.starts_at, rows).starts_at);
        if (!timed.length) continue;
        for (const uid of users) {
          const stamp = new Date(now || Date.now()).toISOString();
          const r = await db().prepare(`UPDATE lineup_notify SET notified_at=? WHERE user_id=? AND event_id=? AND (notified_at IS NULL OR notified_at='')`).run(stamp, uid, eventId);
          if (!r || !r.changes) continue;
          sent += 1;
          try {
            if (push && typeof push.notify === "function") {
              await push.notify(uid, { type: "lineup-times", eventId, eventName: ev.name }, { online: false });
            }
          } catch (err) { log("push failed:", err && err.message || err); }
        }
      }
    } catch (err) {
      log("notifier error:", err && err.message || err);
    } finally {
      running = false;
    }
    return { sent };
  }

  function kick(delay) {
    if (kickTimer) return;
    kickTimer = setTimeout(() => { kickTimer = null; runOnce().catch(() => {}); }, delay == null ? 400 : delay);
    if (kickTimer.unref) kickTimer.unref();
  }
  function start() {
    if (timer) return;
    timer = setInterval(() => { runOnce().catch(() => {}); }, intervalMs || 10 * 60 * 1000);
    if (timer.unref) timer.unref();
    kick(5000);
  }
  function stop() {
    if (timer) clearInterval(timer);
    if (kickTimer) clearTimeout(kickTimer);
    timer = null; kickTimer = null;
  }
  return { runOnce, kick, start, stop };
}

// In-app fallback (and history): one notification per show whose set times were posted for me.
async function lineupNotifications(db, userId) {
  try {
    const rows = await db.prepare(`
      SELECT n.event_id, n.notified_at, e.name AS event_name
      FROM lineup_notify n JOIN events e ON e.id=n.event_id
      WHERE n.user_id=? AND n.notified_at IS NOT NULL AND n.notified_at != ''
      ORDER BY n.notified_at DESC LIMIT 20
    `).all(Number(userId));
    return rows.map((r) => ({ kind: "lineup_times", fromId: 0, at: r.notified_at, eventId: r.event_id, eventName: r.event_name || "" }));
  } catch (_) {
    return [];
  }
}


// Pull per-artist times only from a page that clearly publishes a timetable
// (a "Set times" / "Timetable" heading, or a table with artist + time columns).
// Doors / show-start alone never count. Never invent or guess.
const SET_TIMES_HEADING_RE = /(?:^|\n|<h[1-6][^>]*>|<p[^>]*>|<strong[^>]*>|<b[^>]*>)\s*(set\s*times?|time\s*tables?|timetables?|running\s*order|stage\s*times?)\s*(?:[:.\-–—]|<|$)/i;

function cellText(html) {
  return String(html || "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|\u00a0/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSetTimesFromHtml(html, ev) {
  const raw = String(html || "");
  if (!raw.trim()) return [];
  const stripped = raw.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ");
  const plain = cellText(stripped);
  const hasHeading = SET_TIMES_HEADING_RE.test(plain);
  const out = [];
  const seen = new Set();
  const push = (row) => {
    if (!row || !row.artist) return;
    if (NOT_ARTIST_RE.test(row.artist) || /^(doors|start time|show start|end time)$/i.test(row.artist)) return;
    const key = normName(row.artist) + "|" + (row.start || "") + "|" + (row.stage || "");
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ artist: row.artist, stage: row.stage || "", start: row.start || "", end: row.end || "" });
  };

  const tables = stripped.match(/<table[\s\S]*?<\/table>/gi) || [];
  for (const table of tables) {
    const trs = table.match(/<tr[\s\S]*?<\/tr>/gi) || [];
    if (!trs.length) continue;
    const headerCells = (trs[0].match(/<t[hd][\s\S]*?<\/t[hd]>/gi) || []).map(cellText);
    const header = headerCells.map((h) => h.toLowerCase());
    const timeIdx = header.findIndex((h) => /\b(time|start|begins?)\b/.test(h) && !/\b(door|ticket|sale|age)\b/.test(h));
    const artistIdx = header.findIndex((h) => /\b(artist|act|dj|performer|name|talent)\b/.test(h));
    const stageIdx = header.findIndex((h) => /\b(stage|room|area|venue|booth)\b/.test(h));
    const endIdx = header.findIndex((h) => /\b(end|finish|until)\b/.test(h));
    if (timeIdx < 0 || artistIdx < 0) continue;
    for (const tr of trs.slice(1)) {
      const cells = (tr.match(/<t[hd][\s\S]*?<\/t[hd]>/gi) || []).map(cellText);
      if (!cells[artistIdx]) continue;
      const parsed = parseBulkLine([
        cells[artistIdx],
        stageIdx >= 0 ? cells[stageIdx] : "",
        cells[timeIdx] || "",
        endIdx >= 0 ? cells[endIdx] : "",
      ].filter(Boolean).join(" | "));
      if (parsed) push({ ...parsed, stage: parsed.stage || (stageIdx >= 0 ? cells[stageIdx] : "") });
    }
  }

  if (hasHeading) {
    // Text after the first timetable heading, until the next all-caps section or a far break.
    const idx = plain.search(SET_TIMES_HEADING_RE);
    const chunk = idx >= 0 ? plain.slice(idx, idx + 2500) : "";
    const lines = chunk.split(/(?<=\w)\s+(?=[A-Z0-9])/).join("\n").split(/\n+/);
    // Also split on obvious row breaks
    const blob = chunk.replace(/\s{2,}/g, "\n");
    const parsed = parseBulkSets(blob);
    for (const row of parsed.rows || []) {
      if (row.start) push(row);
    }
  }

  // Only accept a scrape if at least one row has a time, and not every time is a lone doors/show-start copy.
  const timed = out.filter((r) => r.start);
  if (!timed.length) return [];
  return out;
}

module.exports = {
  createLineupNotifier,
  lineupNotifications,
  extractSetTimesFromHtml,
  TZ,
  isPlaceholderTime,
  cleanSetTimes,
  startTimesOf,
  normName,
  splitNames,
  aegArtists,
  raLineupNames,
  venuePageSupport,
  mergeArtistLists,
  parseBulkLine,
  parseBulkSets,
  dedupe,
  looksLikeTourTitle,
};
