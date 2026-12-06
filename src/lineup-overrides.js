"use strict";

// Checked-in lineup overrides (data/lineup-overrides.json).
//
// The importer rebuilds every show's artists and set times from its sources on each run. When a
// person has approved a correction that the sources do not (yet) carry, an entry here re-applies it
// after the sources are merged, so the next import does not undo it. Every entry records the
// official page it came from and who approved it and when.
//
// Entry types:
//   suppressArtist  { artist }                      drop an artist the official page does not list
//   renameArtist    { from, to }                    fix a spelling the sources get wrong
//   pinTimetable    { sets: [{ artist, startsAt }] } official clock times that a shorter source list must not drop
//   eventAlias      { name, venue, date, aliases }  other names a source may use for the same show, so it
//                                                   is not duplicated; optional artists/ticketUrl are kept
//
// An entry finds its show by eventId or eventKey (the stored values). Entries without a source URL
// or an approval are ignored with a warning, never applied.

const fs = require("node:fs");
const path = require("node:path");
const { eventKey, eventDateKey, normalizeKeyPart } = require("./event-key");
const lineup = require("./lineup");

const OVERRIDES_PATH = path.join(__dirname, "..", "data", "lineup-overrides.json");
const TYPES = new Set(["suppressArtist", "renameArtist", "pinTimetable", "eventAlias"]);

function validateEntry(e) {
  if (!e || typeof e !== "object") return "not an object";
  if (!TYPES.has(e.type)) return "unknown type " + JSON.stringify(e.type);
  if (!e.eventId && !e.eventKey) return "needs eventId or eventKey";
  if (!/^https:\/\/\S+$/.test(String(e.source || ""))) return "needs an https source URL";
  if (!e.approvedBy || !/^\d{4}-\d{2}-\d{2}$/.test(String(e.approvedOn || ""))) return "needs approvedBy and approvedOn (YYYY-MM-DD)";
  if (e.type === "suppressArtist" && !e.artist) return "needs artist";
  if (e.type === "renameArtist" && !(e.from && e.to)) return "needs from and to";
  if (e.type === "pinTimetable") {
    const sets = Array.isArray(e.sets) ? e.sets : [];
    if (!sets.length || !sets.every((s) => s && s.artist && Number.isFinite(Date.parse(s.startsAt || "")))) return "needs sets with artist and startsAt";
  }
  if (e.type === "eventAlias" && !(e.name && e.venue && /^\d{4}-\d{2}-\d{2}$/.test(String(e.date || "")))) return "needs name, venue, and date";
  return "";
}

function loadOverrides(file, log) {
  const p = file || OVERRIDES_PATH;
  log = log || ((...a) => console.log(...a));
  if (!fs.existsSync(p)) return [];
  let data;
  try { data = JSON.parse(fs.readFileSync(p, "utf8")); } catch (err) {
    log("lineup overrides: unreadable (" + err.message + "), none applied");
    return [];
  }
  const list = Array.isArray(data) ? data : (data && data.overrides) || [];
  const ok = [];
  list.forEach((e, i) => {
    const bad = validateEntry(e);
    if (bad) log("lineup overrides: entry " + i + " ignored: " + bad);
    else ok.push(e);
  });
  return ok;
}

const keyOf = (ev) => ev.eventKey || eventKey(ev);
const same = (a, b) => lineup.normName(a) === lineup.normName(b);

function matchesEntry(ev, e) {
  return (e.eventId && ev.id === e.eventId) || (e.eventKey && keyOf(ev) === e.eventKey);
}

function dedupeNames(list) {
  const seen = new Set();
  const out = [];
  for (const n of list) {
    const k = lineup.normName(n);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out;
}

function mapNames(ev, fn) {
  ev.artists = dedupeNames(fn(ev.artists || []));
  ev.headliners = dedupeNames(fn(ev.headliners || []));
  ev.lineup = (Array.isArray(ev.lineup) ? ev.lineup : []).filter((s) => {
    const name = s && (s.artist || s.name || s.title);
    return fn([name]).length > 0;
  }).map((s) => {
    const name = s.artist || s.name || s.title;
    const out = fn([name])[0];
    return out === name ? s : { ...s, artist: out };
  });
}

// An alias show: same day and venue, and a name that is the canonical name or contains it, or is
// one of the listed aliases.
function aliasMatches(ev, e) {
  if (eventDateKey(ev.startsAt) !== e.date) return false;
  const v = normalizeKeyPart(ev.venue);
  const ev2 = normalizeKeyPart(e.venue);
  if (!v || !ev2 || !(v === ev2 || v.includes(ev2) || ev2.includes(v))) return false;
  const name = normalizeKeyPart(ev.name);
  const canon = normalizeKeyPart(e.name);
  if (canon && name.includes(canon)) return true;
  return (e.aliases || []).some((a) => normalizeKeyPart(a) === name);
}

// Mutates events in place. Returns a list of what was applied, for the import log.
function applyOverrides(events, entries) {
  const applied = [];
  // Aliases first: they settle which stored show a variant listing belongs to.
  const ordered = (entries || []).slice().sort((a, b) => (b.type === "eventAlias") - (a.type === "eventAlias"));
  for (const e of ordered) {
    for (const ev of events || []) {
      if (!ev) continue;
      if (e.type === "eventAlias") {
        if (!matchesEntry(ev, e) && !aliasMatches(ev, e)) continue;
        const wasOther = ev.id !== e.eventId || (e.eventKey && keyOf(ev) !== e.eventKey);
        if (e.eventId) ev.id = e.eventId;
        if (e.eventKey) ev.eventKey = e.eventKey;
        if (e.name) ev.name = e.name;
        if (Array.isArray(e.artists) && e.artists.length) ev.artists = dedupeNames([].concat(e.artists, ev.artists || []));
        if (e.ticketUrl && !ev.ticketUrl) { ev.ticketUrl = e.ticketUrl; ev.ticketSeller = e.ticketSeller || ev.ticketSeller || ""; }
        applied.push("alias " + (e.eventId || e.eventKey) + (wasOther ? " (merged a variant listing)" : ""));
        continue;
      }
      if (!matchesEntry(ev, e)) continue;
      if (e.type === "suppressArtist") {
        const before = (ev.artists || []).length + (ev.headliners || []).length + (ev.lineup || []).length;
        mapNames(ev, (names) => names.filter((n) => n && !same(n, e.artist)));
        const after = (ev.artists || []).length + (ev.headliners || []).length + (ev.lineup || []).length;
        if (after !== before) applied.push("suppressed " + e.artist + " on " + ev.id);
      } else if (e.type === "renameArtist") {
        let hit = false;
        mapNames(ev, (names) => names.map((n) => { if (n && same(n, e.from) && n !== e.to) { hit = true; return e.to; } return n; }));
        if (hit) applied.push("renamed " + e.from + " -> " + e.to + " on " + ev.id);
      } else if (e.type === "pinTimetable") {
        const pinned = e.sets.map((s) => ({ artist: s.artist, stage: s.stage || "", startsAt: s.startsAt, endsAt: s.endsAt || "" }));
        ev.lineup = pinned;
        ev.raw = null; // a source timetable must not outrank the pinned official one
        ev.artists = dedupeNames(pinned.map((s) => s.artist).concat(ev.artists || []));
        applied.push("pinned " + pinned.length + " set times on " + ev.id);
      }
    }
  }
  return applied;
}

module.exports = { OVERRIDES_PATH, validateEntry, loadOverrides, applyOverrides };
