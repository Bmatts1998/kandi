"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const L = require("../src/lineup");
const sets = require("../src/sets");

const START = "2027-03-20T22:00:00-06:00";

describe("lineup helpers", () => {
  test("a set time equal to the show start is a placeholder", () => {
    assert.equal(L.isPlaceholderTime(START, START), true);
    assert.equal(L.isPlaceholderTime("2027-03-20T22:00:00-06:00", "2027-03-21T04:00:00Z"), true);
    assert.equal(L.isPlaceholderTime("2027-03-20T23:30:00-06:00", START), false);
    assert.equal(L.isPlaceholderTime("", START), false);
  });

  test("cleanSetTimes only blanks imported rows; typed times are respected", () => {
    const imp = { source: "import", starts_at: START, ends_at: "2027-03-21T00:00:00-06:00" };
    assert.deepEqual(L.cleanSetTimes(imp, START), { starts_at: "", ends_at: "" });
    const admin = { source: "admin", starts_at: START, ends_at: "" };
    assert.equal(L.cleanSetTimes(admin, START).starts_at, START);
    const real = { source: "import", starts_at: "2027-03-20T23:30:00-06:00", ends_at: "" };
    assert.equal(L.cleanSetTimes(real, START).starts_at, "2027-03-20T23:30:00-06:00");
  });

  test("a first slot that equals the show start still shows in a posted timetable", () => {
    const nine = "2027-03-20T23:00:00-06:00";
    const ten = "2027-03-21T00:00:00-06:00";
    const times = [START, nine, ten];
    assert.equal(L.isPlaceholderTime(START, START, times), false);
    assert.equal(L.isPlaceholderTime(nine, START, times), false);
    const rows = times.map((t) => ({ source: "import", starts_at: t, ends_at: "" }));
    assert.equal(L.cleanSetTimes(rows[0], START, rows).starts_at, START);
    assert.equal(L.cleanSetTimes(rows[1], START, rows).starts_at, nine);
  });

  test("a lone time or all times equal to the show start stay placeholders", () => {
    assert.equal(L.isPlaceholderTime(START, START, [START]), true);
    assert.equal(L.isPlaceholderTime(START, START, [START, START, START]), true);
    const same = [START, START].map((t) => ({ source: "import", starts_at: t, ends_at: "" }));
    assert.equal(L.cleanSetTimes(same[0], START, same).starts_at, "");
  });

  test("AEG headliners and supporting text become separate artists", () => {
    const r = L.aegArtists({
      headliners: '<a href="/a">Virtual Riot</a> &amp; <a href="/b">Blanke</a>',
      supportingText: "Aydo8, BENNY, ELL",
    });
    assert.deepEqual(r.headliners, ["Virtual Riot", "Blanke"]);
    assert.ok(r.support.includes("Aydo8") && r.support.includes("BENNY"), JSON.stringify(r.support));
  });

  test("a tour title listed as a headliner is not an artist", () => {
    const r = L.aegArtists({ headliners: '<a>Suicide Silence</a> <a>Suicide Silence: REMINDERS OF HELL TOUR</a>', supportingText: "Emmure, AngelMaker" });
    assert.deepEqual(r.headliners, ["Suicide Silence"]);
    assert.deepEqual(r.support, ["Emmure", "AngelMaker"]);
  });

  test("splitNames drops TBA filler and de-duplicates", () => {
    assert.deepEqual(L.splitNames("Special Guests: Yheti, TBA, yheti, Toadface"), ["Yheti", "Toadface"]);
  });

  test("mergeArtistLists keeps billing order and drops a combined form", () => {
    const out = L.mergeArtistLists(["Virtual Riot", "Blanke"], ["Virtual Riot & Blanke", "Aydo8"], ["blanke", "ELL"]);
    assert.deepEqual(out, ["Virtual Riot", "Blanke", "Aydo8", "ELL"]);
  });

  test("mergeArtistLists drops tour-title pseudo artists already stored on events", () => {
    assert.deepEqual(L.mergeArtistLists(["Suicide Silence", "Suicide Silence: REMINDERS OF HELL TOUR", "Emmure"]), ["Suicide Silence", "Emmure"]);
    assert.deepEqual(L.mergeArtistLists(["Suicide Silence: REMINDERS OF HELL TOUR"]), ["Suicide Silence"]);
    assert.deepEqual(L.mergeArtistLists(["CG5 Presents: The GAMER Tour"]), ["CG5"]);
  });

  test("venue page support acts between the title and start time", () => {
    const html = "<h1>Yheti</h1><h2>Aydo8</h2><h2>BENNY</h2><div>Start Time</div><div>8:00 PM</div>";
    assert.deepEqual(L.venuePageSupport(html, "Yheti", "Sky SLC"), ["Aydo8", "BENNY"]);
    assert.deepEqual(L.venuePageSupport("<p>nothing here</p>", "Yheti", "Sky SLC"), []);
  });

  test("bulk lines parse artist, stage, and times in several shapes", () => {
    let r = L.parseBulkLine("Peekaboo | Energi Field | 10:05 PM | 11:20 PM");
    assert.deepEqual(r, { artist: "Peekaboo", stage: "Energi Field", start: "10:05 PM", end: "11:20 PM" });
    r = L.parseBulkLine("10:05 PM - 11:20 PM Peekaboo @ Energi Field");
    assert.equal(r.artist, "Peekaboo");
    assert.equal(r.stage, "Energi Field");
    assert.equal(r.start, "10:05 PM");
    assert.equal(r.end, "11:20 PM");
    r = L.parseBulkLine("Aydo8");
    assert.deepEqual(r, { artist: "Aydo8", stage: "", start: "", end: "" });
    r = L.parseBulkLine("Blanke, Main, 11:30 PM-1:00 AM");
    assert.equal(r.artist, "Blanke");
    assert.equal(r.stage, "Main");
    assert.equal(r.end, "1:00 AM");
    const day = L.parseBulkSets("Day 2\nPeekaboo | A | 9 PM");
    assert.equal(day.rows[0].dayOffset, 1);
  });

  test("lineupFromArtists makes one row per artist and never a set time", () => {
    const rows = sets.lineupFromArtists({ artists: ["Virtual Riot", "Blanke", "Aydo8"], headliners: ["Virtual Riot", "Blanke"], startsAt: START });
    assert.equal(rows.length, 3);
    assert.ok(rows.every((r) => r.startsAt === ""));
    assert.equal(rows.find((r) => r.artist === "Aydo8").role, "support");
    assert.equal(rows[0].role, "headliner");
  });

  test("lineup summary reports status, count, and multi-stage", () => {
    const ev = { id: "e1", artists: ["A", "B", "C", "D"] };
    let s = sets.buildLineupSummary(ev, [{ artist: "A" }], new Map());
    assert.equal(s.status, "artists");
    assert.equal(s.artistCount, 4);
    assert.match(s.summary, /^A · B · C \+1$/);
    assert.equal(s.notifyMe, undefined);
    s = sets.buildLineupSummary(ev, [{ artist: "A", startsAt: "x", stage: "Main" }, { artist: "B", startsAt: "y", stage: "Cave" }], new Map());
    assert.equal(s.status, "posted");
    assert.equal(s.timedCount, 2);
    assert.equal(s.multiStage, true);
    assert.equal(sets.buildLineupSummary({ id: "e2", artists: [] }, [], new Map()).status, "none");
  });

  test("extractSetTimesFromHtml only accepts a published timetable, never doors/show start", () => {
    const ev = { startsAt: START };
    const table = `
      <h2>Set times</h2>
      <table>
        <tr><th>Artist</th><th>Stage</th><th>Time</th><th>End</th></tr>
        <tr><td>ELL</td><td>Main</td><td>9:00 PM</td><td>10:00 PM</td></tr>
        <tr><td>BENNY</td><td>Main</td><td>10:00 PM</td><td>11:30 PM</td></tr>
        <tr><td>BISCITS</td><td>Main</td><td>11:30 PM</td><td>1:00 AM</td></tr>
      </table>`;
    const rows = L.extractSetTimesFromHtml(table, ev);
    assert.equal(rows.length, 3, JSON.stringify(rows));
    assert.equal(rows[0].artist, "ELL");
    assert.equal(rows[0].start, "9:00 PM");
    assert.equal(rows[2].artist, "BISCITS");
    assert.equal(rows[2].end, "1:00 AM");

    const doorsOnly = "<h1>BISCITS</h1><p>Start Time: 9:00 pm</p><p>Doors at 9:00 pm</p><p>BENNY, ELL</p>";
    assert.deepEqual(L.extractSetTimesFromHtml(doorsOnly, ev), []);
  });
});

function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-lineup-"));
  const dbPath = path.join(dir, "k.sqlite");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbPath, SEED_ON_BOOT: "0", NODE_ENV: "production" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL"]) delete env[k];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
  return { base, dbPath, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const h = { "Content-Type": "application/json" };
    const c = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (c) h.Cookie = c;
    const res = await fetch(base + url, { method, headers: h, body: body ? JSON.stringify(body) : undefined });
    for (const line of (res.headers.getSetCookie ? res.headers.getSetCookie() : [])) {
      const pair = String(line).split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}
const signup = (u) => ({ username: u, password: "test-pass-123", name: u, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: u + "@example.com", meetIntent: "both" });

function seed(dbPath) {
  const raw = new DatabaseSync(dbPath);
  raw.exec("PRAGMA foreign_keys = ON;");
  const future = new Date(Date.now() + 5 * 86400000);
  future.setUTCHours(4, 0, 0, 0); // 10 PM Denver (MST) / 9 PM MDT: any fixed instant is fine
  const iso = future.toISOString();
  const ins = raw.prepare(`INSERT INTO events (id, event_key, name, city, date_label, venue, genres, artists, emoji, color, is_example, category, starts_at, ends_at, status, time_tba)
    VALUES (?,?,?,?,?,?,?,?,?,?,0,'rave',?,?,'active',0)`);
  ins.run("lu-vr", "lu-vr", "Virtual Riot", "Salt Lake City", "Soon", "Sky SLC", "[]", JSON.stringify(["Virtual Riot", "Blanke", "Aydo8", "BENNY", "ELL"]), "🎧", "", iso, new Date(future.getTime() + 4 * 3600000).toISOString());
  ins.run("lu-empty", "lu-empty", "Mystery Night", "Salt Lake City", "Soon", "The Complex", "[]", "[]", "🎧", "", iso, new Date(future.getTime() + 4 * 3600000).toISOString());
  // Legacy bad data: combined row + placeholder time (what prod looked like before the fix).
  const old = raw.prepare(`INSERT INTO sets_lineup (event_id, artist, stage, starts_at, ends_at, status, source, import_key, sort_order) VALUES (?,?,?,?,?,'approved','import',?,0)`);
  old.run("lu-vr", "Virtual Riot & Blanke", "", iso, "", "legacy1");
  raw.close();
  return iso;
}

describe("show lineup API", () => {
  let srv; let startIso;
  before(async () => { srv = startServer(); await srv.ready; startIso = seed(srv.dbPath); });
  after(() => srv && srv.stop());

  test("resync gives one row per artist, no placeholder times; cards expose a lineup summary", async () => {
    const boston = client(srv.base);
    let r = await boston("POST", "/api/signup", signup("boston"));
    assert.equal(r.status, 200, r.data.error);
    r = await boston("POST", "/api/admin/lineups/resync", {});
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await boston("GET", "/api/events/lu-vr/sets");
    assert.equal(r.status, 200);
    const names = r.data.sets.map((s) => s.artist);
    assert.deepEqual(names.slice().sort(), ["Aydo8", "BENNY", "Blanke", "ELL", "Virtual Riot"].sort());
    assert.ok(r.data.sets.every((s) => !s.startsAt), "no set shows the show start time");
    assert.equal(r.data.lineup.status, "artists");
    assert.equal(r.data.lineup.artistCount, 5);

    r = await boston("GET", "/api/events");
    const vr = (r.data.events || []).find((e) => e.id === "lu-vr");
    assert.ok(vr && vr.lineup, "event cards carry lineup summary");
    assert.equal(vr.lineup.status, "artists");
    const empty = (r.data.events || []).find((e) => e.id === "lu-empty");
    assert.equal(empty.lineup.status, "none");
  });

  test("a resync keeps headliner/support roles set by the importer", async () => {
    const boston = client(srv.base);
    await boston("POST", "/api/login", { username: "boston", password: "test-pass-123" });
    const raw = new DatabaseSync(srv.dbPath);
    raw.prepare(`UPDATE sets_lineup SET role='headliner' WHERE event_id='lu-vr' AND artist='Virtual Riot'`).run();
    raw.close();
    await boston("POST", "/api/admin/lineups/resync", {});
    const r = await boston("GET", "/api/events/lu-vr/sets");
    assert.equal(r.data.sets.find((s) => s.artist === "Virtual Riot").role, "headliner");
  });

  test("imported timetable times show, survive a resync, and cannot be edited by hand", async () => {
    const boston = client(srv.base);
    await boston("POST", "/api/login", { username: "boston", password: "test-pass-123" });
    let r = await boston("GET", "/api/events/lu-vr/sets");
    const aydo = r.data.sets.find((s) => s.artist === "Aydo8");
    assert.ok(aydo && aydo.id);
    r = await boston("PUT", "/api/admin/sets/" + aydo.id, { stage: "Main", startsAt: "9:00 PM", endsAt: "10:00 PM" });
    assert.ok([404, 405].includes(r.status), "admin time edits are gone: " + r.status);
    r = await boston("POST", "/api/admin/events/lu-vr/sets/bulk", { text: "Aydo8 | Main | 9:00 PM | 10:00 PM\n" });
    assert.ok([404, 405].includes(r.status));
    r = await boston("POST", "/api/admin/events/lu-vr/sets", { artist: "New Opener", startsAt: "8:00 PM" });
    assert.ok([404, 405].includes(r.status));
    r = await boston("POST", "/api/events/lu-vr/sets", { artist: "New Opener", startsAt: "8:00 PM" });
    assert.equal(r.status, 403);

    const start = new Date(Date.parse(startIso) + 90 * 60000).toISOString();
    const end = new Date(Date.parse(startIso) + 150 * 60000).toISOString();
    const raw = new DatabaseSync(srv.dbPath);
    raw.prepare(`UPDATE sets_lineup SET stage='Main', starts_at=?, ends_at=? WHERE event_id='lu-vr' AND artist='Aydo8'`).run(start, end);
    raw.close();
    r = await boston("GET", "/api/events/lu-vr/sets");
    const timed = r.data.sets.find((s) => s.artist === "Aydo8");
    assert.ok(timed.startsAt, JSON.stringify(timed));
    assert.equal(r.data.lineup.status, "posted");
    await boston("POST", "/api/admin/lineups/resync", {});
    r = await boston("GET", "/api/events/lu-vr/sets");
    const again = r.data.sets.find((s) => s.artist === "Aydo8");
    assert.ok(again.startsAt, "real imported times survive a resync with no new timetable");
    assert.equal(r.data.sets.filter((s) => s.artist === "Aydo8").length, 1);
  });

  test("members can't reach admin lineup tools or edit times", async () => {
    const anon = client(srv.base);
    let r = await anon("POST", "/api/events/lu-vr/lineup-notify", { on: true });
    assert.ok([401, 404].includes(r.status));
    const m = client(srv.base);
    await m("POST", "/api/signup", signup("lumember"));
    r = await m("POST", "/api/admin/lineups/resync", {});
    assert.ok([401, 403, 404].includes(r.status));
    r = await m("POST", "/api/admin/events/lu-vr/sets/bulk", { text: "X" });
    assert.ok([401, 403, 404].includes(r.status));
    r = await m("POST", "/api/events/lu-vr/sets", { artist: "X", startsAt: "9:00 PM" });
    assert.equal(r.status, 403);
  });
});
