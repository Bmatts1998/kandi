"use strict";

const { test, describe } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const O = require("../src/lineup-overrides");
const L = require("../src/lineup");
const { eventKey } = require("../src/event-key");

const ROOT = path.join(__dirname, "..");
const real = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "lineup-overrides.json"), "utf8")).overrides;
const noLog = () => {};

function show(over) {
  return { id: "x", name: "Show", venue: "Sky SLC", startsAt: "2026-12-12T21:00:00-07:00", artists: [], headliners: [], lineup: [], raw: null, ...over };
}

describe("lineup overrides file", () => {
  test("every checked-in entry has a source URL and an approval, and none is ignored", () => {
    const logs = [];
    const loaded = O.loadOverrides(path.join(ROOT, "data", "lineup-overrides.json"), (m) => logs.push(m));
    assert.deepEqual(logs, []);
    assert.equal(loaded.length, real.length);
    for (const e of real) {
      assert.match(e.source, /^https:\/\//);
      assert.equal(e.approvedBy, "Boston Mattsson");
      assert.equal(e.approvedOn, "2026-12-05");
    }
  });

  test("an entry without a source or approval is ignored, not applied", () => {
    assert.ok(O.validateEntry({ type: "suppressArtist", eventId: "a", artist: "Z", approvedBy: "B", approvedOn: "2026-12-05" }));
    assert.ok(O.validateEntry({ type: "suppressArtist", eventId: "a", artist: "Z", source: "https://x.test/a" }));
    assert.equal(O.validateEntry({ type: "suppressArtist", eventId: "a", artist: "Z", source: "https://x.test/a", approvedBy: "B", approvedOn: "2026-12-05" }), "");
  });

  test("the cancelled Eptic show is gone from the curated list", () => {
    const curated = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "slc-events-2026.json"), "utf8")).events;
    assert.ok(!curated.some((e) => e.id === "eptic-marquis-2026-12-05"));
  });
});

describe("applyOverrides", () => {
  test("Seth David at EVE keeps the official three-set timetable, including Caveo at 9 PM", () => {
    const ev = show({ id: "seth-david-rbass-eve-2026-12-05", name: "Echelon presents Seth David's R&BASS Tour", venue: "EVE SLC", startsAt: "2026-12-05T21:00:00-07:00", artists: ["Seth David", "Schmux"], lineup: [], raw: { timetable: [{ artist: "Seth David", start: "9:00 PM" }] } });
    const out = O.applyOverrides([ev], real);
    assert.equal(ev.raw, null);
    assert.deepEqual(ev.artists, ["Caveo", "Schmux", "Seth David"]);
    assert.equal(ev.lineup.length, 3);
    assert.deepEqual(ev.lineup[0], { artist: "Caveo", stage: "", startsAt: "2026-12-05T21:00:00-07:00", endsAt: "2026-12-05T22:15:00-07:00" });
    assert.equal(ev.lineup[1].startsAt, "2026-12-05T22:15:00-07:00");
    assert.equal(ev.lineup[1].endsAt, "2026-12-05T23:30:00-07:00");
    assert.equal(ev.lineup[2].artist, "Seth David");
    assert.equal(ev.lineup[2].startsAt, "2026-12-05T23:45:00-07:00");
    assert.equal(ev.lineup[2].endsAt, "2026-12-06T01:15:00-07:00");
    assert.ok(!real.some((e) => e.type === "suppressArtist" && /caveo/i.test(e.artist || "")));
    const starts = L.startTimesOf(ev.lineup);
    assert.equal(L.isPlaceholderTime(ev.lineup[0].startsAt, ev.startsAt, starts), false);
    assert.ok(out.some((l) => /pinned 3 set times/.test(l)));
  });

  test("Homesick becomes HOMESIXCK and is not duplicated", () => {
    const ev = show({ id: "midnight-tyrannosaurus-soundwell-2026-12-12", name: "Midnight Tyrannosaurus", venue: "Soundwell", artists: ["Midnight Tyrannosaurus", "Homesick", "HOMESIXCK", "Rondo"] });
    O.applyOverrides([ev], real);
    assert.deepEqual(ev.artists, ["Midnight Tyrannosaurus", "HOMESIXCK", "Rondo"]);
  });

  test("Candy Land keeps all seven official times, including the 8 PM opener, over a shorter source list", () => {
    const ev = show({ id: "candy-land-redfoot-red-lotus-2026-12-11", name: "Candy Land 2.0: Black Licorice", venue: "Red Lotus Entertainment", startsAt: "2026-12-11T20:00:00-07:00", artists: ["Chaidi", "Desertfawx", "Faebae"], raw: { timetable: [{ artist: "Chaidi", start: "8:00 PM" }] } });
    O.applyOverrides([ev], real);
    assert.equal(ev.raw, null);
    assert.deepEqual(ev.artists, ["Chaidi", "Desertfawx", "Faebae", "Hannyx", "Rene Lopez", "Aiirbear", "Audeamus"]);
    assert.equal(ev.lineup.length, 7);
    assert.equal(ev.lineup[0].startsAt, "2026-12-11T20:00:00-07:00");
    assert.equal(ev.lineup[4].startsAt, "2026-12-12T00:00:00-07:00");
    assert.equal(ev.lineup[6].startsAt, "2026-12-12T02:00:00-07:00");
    // The same rule the importer and the app use keeps Chaidi's 8 PM.
    const starts = L.startTimesOf(ev.lineup);
    assert.equal(L.isPlaceholderTime(ev.lineup[0].startsAt, ev.startsAt, starts), false);
  });

  test("a variant listing of Planet Perreo merges into the stored show; the EventLive link is kept", () => {
    const variant = show({ id: "altura-planet-perreo-sky-2026-12-12", name: "Altura Presents: Planet Perreo", artists: ["Dirty Dave"] });
    const other = show({ id: "other", name: "Different Night", artists: ["Someone"] });
    O.applyOverrides([variant, other], real);
    assert.equal(variant.id, "planet-perreo-sky-2026-12-12");
    assert.equal(variant.eventKey, "planet perreo|sky slc|2026-12-12");
    assert.equal(variant.name, "Planet Perreo");
    assert.deepEqual(variant.artists, ["Dirty Dave", "J Woodz", "Davey Dave", "King Martinez"]);
    assert.equal(variant.ticketUrl, "https://www.eventliveus.com/event/10646/altura-presents-planet-perreo");
    assert.equal(other.id, "other");
    assert.deepEqual(other.artists, ["Someone"]);
  });

  test("a source ticket link is not replaced by the pinned one", () => {
    const ev = show({ id: "z", name: "Planet Perreo", ticketUrl: "https://skyslc.com/event/planet-perreo/", ticketSeller: "Sky SLC" });
    O.applyOverrides([ev], real);
    assert.equal(ev.ticketUrl, "https://skyslc.com/event/planet-perreo/");
  });

  test("a different day or venue is never treated as Planet Perreo", () => {
    const a = show({ id: "a", name: "Planet Perreo", startsAt: "2026-12-19T21:00:00-07:00" });
    const b = show({ id: "b", name: "Planet Perreo", venue: "EVE SLC" });
    O.applyOverrides([a, b], real);
    assert.equal(a.id, "a");
    assert.equal(b.id, "b");
  });

  test("matching works by stored eventKey when a source id differs", () => {
    const ev = show({ id: "some-source-id", name: "Midnight Tyrannosaurus", venue: "Soundwell", artists: ["Homesick"] });
    assert.equal(eventKey(ev), "midnight tyrannosaurus|soundwell|2026-12-12");
    O.applyOverrides([ev], real);
    assert.deepEqual(ev.artists, ["HOMESIXCK"]);
  });
});

describe("overrides through the importer's lineup sync", () => {
  const { DatabaseSync } = require("node:sqlite");
  const sets = require("../src/sets");

  function memDb() {
    const db = new DatabaseSync(":memory:");
    db.exec(`CREATE TABLE sets_lineup (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT NOT NULL, artist TEXT NOT NULL, stage TEXT DEFAULT '', starts_at TEXT DEFAULT '', ends_at TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'approved', source TEXT NOT NULL DEFAULT 'admin', suggested_by INTEGER, import_key TEXT DEFAULT '', sort_order INTEGER DEFAULT 0, created_at TEXT DEFAULT '', updated_at TEXT DEFAULT '', role TEXT DEFAULT '');
      CREATE TABLE sets_catching (user_id INTEGER, set_id INTEGER, UNIQUE(user_id, set_id));`);
    return db;
  }
  const rows = (db, id) => db.prepare("SELECT artist, starts_at FROM sets_lineup WHERE event_id=? ORDER BY sort_order").all(id).map((r) => [r.artist, r.starts_at]);

  test("a shorter Candy Land source list does not drop or blank the pinned timetable, and a rerun is stable", async () => {
    const db = memDb();
    const start = "2026-12-11T20:00:00-07:00";
    const mk = () => ({ id: "candy-land-redfoot-red-lotus-2026-12-11", name: "Candy Land 2.0: Black Licorice", venue: "Red Lotus Entertainment", startsAt: start, artists: ["Chaidi", "Desertfawx", "Faebae"], headliners: [], lineup: [], raw: null });
    for (let i = 0; i < 2; i++) {
      const ev = mk();
      O.applyOverrides([ev], real);
      await sets.syncImportedSets(db, [ev]);
    }
    const got = rows(db, "candy-land-redfoot-red-lotus-2026-12-11");
    assert.equal(got.length, 7);
    assert.deepEqual(got[0], ["Chaidi", "2026-12-11T20:00:00-07:00"]);
    assert.deepEqual(got[3], ["Hannyx", "2026-12-11T23:00:00-07:00"]);
    assert.deepEqual(got[6], ["Audeamus", "2026-12-12T02:00:00-07:00"]);
  });

  test("a shorter Seth David source list still gets Caveo plus the official times, and HOMESIXCK replaces Homesick", async () => {
    const db = memDb();
    const seth = { id: "seth-david-rbass-eve-2026-12-05", name: "Echelon presents Seth David's R&BASS Tour", venue: "EVE SLC", startsAt: "2026-12-05T21:00:00-07:00", artists: ["Seth David", "Schmux"], headliners: [], lineup: [], raw: null };
    const mt = { id: "midnight-tyrannosaurus-soundwell-2026-12-12", name: "Midnight Tyrannosaurus", venue: "Soundwell", startsAt: "2026-12-12T21:00:00-07:00", artists: ["Midnight Tyrannosaurus", "Homesick", "Rondo"], headliners: [], lineup: [], raw: null };
    O.applyOverrides([seth, mt], real);
    await sets.syncImportedSets(db, [seth, mt]);
    assert.deepEqual(rows(db, seth.id), [
      ["Caveo", "2026-12-05T21:00:00-07:00"],
      ["Schmux", "2026-12-05T22:15:00-07:00"],
      ["Seth David", "2026-12-05T23:45:00-07:00"],
    ]);
    assert.deepEqual(rows(db, mt.id).map((r) => r[0]), ["Midnight Tyrannosaurus", "HOMESIXCK", "Rondo"]);
  });
});

describe("EventLive ticket link", () => {
  test("the Planet Perreo link passes the allowlist, so the ticket refresh keeps it", () => {
    const T = require("../src/ticket-links");
    const url = "https://www.eventliveus.com/event/10646/altura-presents-planet-perreo";
    const best = T.chooseTicketLink([url, url]);
    assert.equal(best && best.url, url);
    assert.equal(best && best.seller, "EventLive");
  });
});
