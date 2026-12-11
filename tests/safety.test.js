"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const safety = require("../src/safety");

// Optional: run this file against a Postgres TEST BRANCH instead of sqlite.
//   SAFETY_PG_ENV_FILE=/path/to/file-with-DATABASE_URL node --test tests/safety.test.js
// Never point it at production: it creates users and safety nights.
const PG_ENV_FILE = process.env.SAFETY_PG_ENV_FILE || "";
const PG_URL = PG_ENV_FILE ? fs.readFileSync(PG_ENV_FILE, "utf8").trim().replace(/^DATABASE_URL=/, "") : "";
const PG_SUFFIX = PG_URL ? "_" + Date.now().toString(36).slice(-5) : "";

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-safety-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", ...extraEnv };
  delete env.DATABASE_URL;
  if (PG_URL) Object.assign(env, { DATABASE_URL: PG_URL, PG_DRIVER: "neon-serverless", KANDI_SELFIE_GATE: "off", KANDI_SAFETY_SWEEP_MS: "3600000" });
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), PG_URL ? 300000 : 60000);
    const iv = setInterval(() => {
      if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); }
    }, 100);
  });
  return { child, base, dir, ready, log: () => out, stop: () => { if (PG_URL) console.log("[server log tail]\n" + out.split("\n").slice(-25).map((l) => l.slice(0, 220)).join("\n")); child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  function cookieHeader() {
    return Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
  }
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const existing = cookieHeader();
    if (existing) headers.Cookie = existing;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

function signupBody(username, name) {
  username += PG_SUFFIX;
  return { username, password: "test-pass-123", name: name || "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" };
}

let pgShared = null;
async function openDb(file) {
  if (PG_URL) {
    // One shared Postgres connection (opening runs the migrations, which is slow over WebSocket); never closed here.
    if (!pgShared) {
      process.env.DATABASE_URL = PG_URL;
      process.env.PG_DRIVER = "neon-serverless";
      const resolved = require.resolve("../src/db");
      delete require.cache[resolved];
      pgShared = await require("../src/db").open();
    }
    return Object.create(pgShared, { close: { value: async () => {} } });
  }
  process.env.KANDI_SQLITE_PATH = file;
  delete process.env.DATABASE_URL;
  const resolved = require.resolve("../src/db");
  delete require.cache[resolved];
  const { open } = require("../src/db");
  return open();
}

// The server ends a night at 8:00 AM local, so a 2-hour interval started at 6 AM would be rejected.
// Run the HTTP tests in a zone where it is evening right now so they do not depend on the box clock.
const EVENING_TZ = (() => {
  for (const tz of ["America/Denver", "America/Los_Angeles", "America/Chicago", "America/New_York", "Europe/London", "Asia/Tokyo", "Australia/Sydney", "Pacific/Honolulu", "Asia/Dubai", "America/Sao_Paulo"]) {
    const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hour12: false }).format(new Date())) % 24;
    if (hour >= 18 && hour <= 22) return tz;
  }
  return "America/Denver";
})();

describe("safety schedule helpers", () => {
  test("nextMorningEnd is 8am local the following morning after 8am", () => {
    // 9:30pm MT on Nov 27, 2026 is 4:30am UTC on Nov 28
    const start = Date.parse("2026-11-28T04:30:00Z");
    const end = safety.nextMorningEnd(start, "America/Denver");
    assert.equal(new Date(end).toISOString(), "2026-11-28T15:00:00.000Z"); // 8am MT
  });

  test("a check started at 2am ends at 8am the same morning", () => {
    const start = Date.parse("2026-11-28T09:00:00Z"); // 2am MT
    const end = safety.nextMorningEnd(start, "America/Denver");
    assert.equal(new Date(end).toISOString(), "2026-11-28T15:00:00.000Z");
  });

  test("invalid time zones fall back to America/Denver", () => {
    assert.equal(safety.validTimeZone("Not/A_Zone"), "America/Denver");
    assert.equal(safety.validTimeZone("Pacific/Honolulu"), "Pacific/Honolulu");
  });
});

describe("safety check-in HTTP + missed logic", () => {
  let srv, owner, buddy, stranger, evId;

  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" });
    await srv.ready;
    owner = client(srv.base);
    buddy = client(srv.base);
    stranger = client(srv.base);
    const a = await owner("POST", "/api/signup", signupBody("safe_owner", "Nova"));
    const b = await buddy("POST", "/api/signup", signupBody("safe_buddy", "Hex"));
    const c = await stranger("POST", "/api/signup", signupBody("safe_stranger", "Riot"));
    assert.equal(a.status, 200, JSON.stringify(a.data));
    assert.equal(b.status, 200, JSON.stringify(b.data));
    assert.equal(c.status, 200, JSON.stringify(c.data));
    owner.id = a.data.user.id;
    buddy.id = b.data.user.id;
    stranger.id = c.data.user.id;

    const ev = await owner("POST", "/api/like", { userId: buddy.id, type: "photo", targetId: "0" });
    assert.equal(ev.status, 200, JSON.stringify(ev.data));
    const match = await buddy("POST", "/api/like", { userId: owner.id, type: "photo", targetId: "0" });
    assert.equal(match.status, 200, JSON.stringify(match.data));
    assert.ok(match.data.matched, "expected a match so they can be buddies");

    // Make a show they can attach the check to, using the sqlite file directly.
    const db = await openDb(srv.dir + "/k.sqlite");
    evId = "safety-test-show";
    await db.prepare(`INSERT OR REPLACE INTO events (id, name, city, date_label, venue, starts_at, status) VALUES (?,?,?,?,?,?,?)`)
      .run(evId, "Test Rave", "Salt Lake City", "Tonight", "The Depot", new Date(Date.now() + 3600000).toISOString(), "active");
    if (typeof db.close === "function") await db.close();
  });

  after(() => { if (srv) srv.stop(); });

  test("starting a check requires an eligible buddy and is not paywalled", async () => {
    const none = await owner("POST", "/api/safety", { scheduleKind: "interval", intervalMinutes: 120, buddyIds: [] });
    assert.equal(none.status, 400);
    const notFriend = await owner("POST", "/api/safety", { scheduleKind: "interval", intervalMinutes: 120, buddyIds: [stranger.id] });
    assert.equal(notFriend.status, 400);

    const buddies = await owner("GET", "/api/safety/buddies");
    assert.equal(buddies.status, 200);
    assert.ok((buddies.data.people || []).some((p) => Number(p.id) === Number(buddy.id)));
    assert.ok(!(buddies.data.people || []).some((p) => Number(p.id) === Number(stranger.id)));

    const started = await owner("POST", "/api/safety", {
      scheduleKind: "interval",
      intervalMinutes: 120,
      buddyIds: [buddy.id],
      eventId: evId,
      locationNote: "rail, left side",
      timezone: EVENING_TZ,
    });
    assert.equal(started.status, 200, JSON.stringify(started.data));
    assert.ok(started.data.check && started.data.check.id);
    assert.equal(started.data.check.status, "active");
    assert.equal(started.data.check.locationNote, "rail, left side");
    assert.ok(String(started.data.disclaimer || started.data.check.disclaimer).toLowerCase().includes("not an emergency"));
    assert.match(started.data.disclaimer, /Safety Buddy/);
    assert.ok((started.data.check.buddies || []).some((p) => Number(p.id) === Number(buddy.id)));

    const again = await owner("POST", "/api/safety", { scheduleKind: "interval", intervalMinutes: 120, buddyIds: [buddy.id] });
    assert.equal(again.status, 409);

    const incoming = await buddy("GET", "/api/safety");
    assert.equal(incoming.status, 200);
    assert.ok((incoming.data.incoming || []).some((a) => a.kind === "safety_started"));
    assert.ok((incoming.data.incoming || []).some((a) => /Nova/.test(a.text)));
    assert.ok((incoming.data.incoming || []).some((a) => /Safety Buddy/.test(a.text)), "start alert is worded as Safety Buddy");
  });

  test("I'm good moves the next interval due time", async () => {
    const cur = await owner("GET", "/api/safety");
    const check = cur.data.check;
    assert.ok(check);
    const db = await openDb(srv.dir + "/k.sqlite");
    const soon = new Date(Date.now() + 2 * 60 * 1000).toISOString();
    await db.prepare(`UPDATE safety_checks SET due_at=? WHERE id=?`).run(soon, check.id);
    if (typeof db.close === "function") await db.close();
    const ok = await owner("POST", "/api/safety/" + check.id + "/checkin", { locationNote: "by the Ferris wheel" });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
    const after = Date.parse(ok.data.check.dueAt);
    assert.ok(after - Date.now() > 60 * 60 * 1000, "due time should reset to about the next interval, got " + ok.data.check.dueAt);
    assert.ok(ok.data.check.lastCheckinAt, "expected lastCheckinAt");
    assert.equal(ok.data.check.locationNote, "by the Ferris wheel");
  });

  test("a missed check-in plus grace alerts buddies once (idempotent)", async () => {
    const cur = await owner("GET", "/api/safety");
    const check = cur.data.check;
    const db = await openDb(srv.dir + "/k.sqlite");
    const due = new Date(Date.now() - 20 * 60 * 1000).toISOString();
    await db.prepare(`UPDATE safety_checks SET due_at=?, grace_minutes=15, missed_window=NULL WHERE id=?`).run(due, check.id);

    const first = await safety.processDueChecks(db, Date.now());
    assert.ok(first.missed >= 1, "expected a missed alert, got " + JSON.stringify(first));
    const second = await safety.processDueChecks(db, Date.now());
    assert.equal(second.missed, 0, "second sweep must be idempotent: " + JSON.stringify(second));
    if (typeof db.close === "function") await db.close();

    const inbox = await buddy("GET", "/api/safety");
    const missed = (inbox.data.incoming || []).filter((a) => a.kind === "safety_missed");
    assert.equal(missed.length, 1, JSON.stringify(inbox.data.incoming));
    assert.match(missed[0].text, /missed a Safety Buddy check-in/i);
    assert.match(missed[0].text, /Ferris wheel|rail|Test Rave/i);
    assert.ok(missed[0].eventLabel);

    const notifs = await buddy("GET", "/api/notifications");
    assert.ok((notifs.data.notifications || []).some((n) => n.kind === "safety_missed" && /Nova/.test((n.user && n.user.name) || "") || /missed/.test(n.text || "")),
      JSON.stringify(notifs.data.notifications));
  });

  test("I need help alerts buddies immediately and 911 is advertised", async () => {
    const cur = await owner("GET", "/api/safety");
    const help = await owner("POST", "/api/safety/" + cur.data.check.id + "/help", { locationNote: "lost near bathrooms" });
    assert.equal(help.status, 200, JSON.stringify(help.data));
    assert.equal(help.data.emergency.href, "tel:911");
    assert.ok(/911/.test(help.data.disclaimer) || /911/.test(JSON.stringify(help.data)));
    const inbox = await buddy("GET", "/api/safety");
    const alerts = (inbox.data.incoming || []).filter((a) => a.kind === "safety_help");
    assert.ok(alerts.length >= 1);
    assert.match(alerts[0].text, /need help/i);
    assert.match(alerts[0].text, /bathrooms/i);
  });

  test("blocks stop new alerts, and the owner can end the check", async () => {
    const cur = await owner("GET", "/api/safety");
    await buddy("POST", "/api/block", { userId: owner.id, reason: "test" });
    const help = await owner("POST", "/api/safety/" + cur.data.check.id + "/help", { locationNote: "still lost" });
    assert.equal(help.status, 200);
    assert.equal(help.data.alerted, 0);

    const ended = await owner("POST", "/api/safety/" + cur.data.check.id + "/end", {});
    assert.equal(ended.status, 200, JSON.stringify(ended.data));
    const after = await owner("GET", "/api/safety");
    assert.equal(after.data.check, null);
  });

  test("a check past ends_at is auto-ended the next morning", async () => {
    // Unblock so they can be buddies again, then start a fresh check and expire it.
    await buddy("POST", "/api/blocks/" + owner.id + "/unblock", {});
    await owner("POST", "/api/like", { userId: buddy.id, type: "photo", targetId: "0" });
    const rematch = await buddy("POST", "/api/like", { userId: owner.id, type: "photo", targetId: "0" });
    assert.ok(rematch.data.matched || rematch.status === 200, JSON.stringify(rematch.data));
    const started = await owner("POST", "/api/safety", {
      scheduleKind: "interval",
      intervalMinutes: 30,
      buddyIds: [buddy.id],
      eventId: evId,
      timezone: EVENING_TZ,
    });
    assert.equal(started.status, 200, JSON.stringify(started.data));
    const db = await openDb(srv.dir + "/k.sqlite");
    const past = new Date(Date.now() - 60 * 1000).toISOString();
    await db.prepare(`UPDATE safety_checks SET ends_at=? WHERE id=?`).run(past, started.data.check.id);
    const result = await safety.processDueChecks(db, Date.now());
    assert.ok(result.ended >= 1, JSON.stringify(result));
    const row = await db.prepare(`SELECT status, ended_reason FROM safety_checks WHERE id=?`).get(started.data.check.id);
    assert.equal(row.status, "ended");
    assert.equal(row.ended_reason, "morning");
    if (typeof db.close === "function") await db.close();
    const mine = await owner("GET", "/api/safety");
    assert.equal(mine.data.check, null);
  });
});


describe("Safety Buddy upgrade: venue, Made it home, wipe, reminders, share links", () => {
  let srv, owner, buddy, evId;
  const dbFile = () => srv.dir + "/k.sqlite";

  async function resetNight() {
    const mine = await owner("GET", "/api/safety");
    if (mine.data.check) await owner("POST", "/api/safety/" + mine.data.check.id + "/end", {});
  }

  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" });
    await srv.ready;
    owner = client(srv.base);
    buddy = client(srv.base);
    const a = await owner("POST", "/api/signup", signupBody("sb_owner", "Jordan Rivers"));
    const b = await buddy("POST", "/api/signup", signupBody("sb_buddy", "Maya Chen"));
    assert.equal(a.status, 200, JSON.stringify(a.data));
    assert.equal(b.status, 200, JSON.stringify(b.data));
    owner.id = a.data.user.id;
    buddy.id = b.data.user.id;
    await owner("POST", "/api/like", { userId: buddy.id, type: "photo", targetId: "0" });
    const match = await buddy("POST", "/api/like", { userId: owner.id, type: "photo", targetId: "0" });
    assert.ok(match.data.matched);
    const db = await openDb(dbFile());
    evId = "sb-test-show";
    if (PG_URL) evId = "complex-1489836"; // a real upcoming show already on the test branch: Rockwell at The Complex
    else await db.prepare(`INSERT OR REPLACE INTO events (id, name, city, date_label, venue, address, starts_at, status) VALUES (?,?,?,?,?,?,?,?)`)
      .run(evId, "Sample Rave", "Salt Lake City", "Fri, Dec 4", "Rockwell at The Complex", "536 W 100 S, Salt Lake City, UT 84101", new Date(Date.now() + 3600000).toISOString(), "active");
    if (typeof db.close === "function") await db.close();
  });
  after(() => { if (srv) srv.stop(); });

  async function startNight(extra) {
    const r = await owner("POST", "/api/safety", Object.assign({
      scheduleKind: "interval", intervalMinutes: 120, buddyIds: [buddy.id], eventId: evId,
      locationNote: "rail, left side", shareGps: true, lat: 40.76, lng: -111.9, timezone: EVENING_TZ,
    }, extra || {}));
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.check;
  }

  test("the active night and the buddy's alert carry the venue card from the event address", async () => {
    const check = await startNight();
    assert.equal(check.venue.name, "Rockwell at The Complex");
    assert.match(check.venue.address, /536 W 100 S/);
    assert.match(check.venue.mapsUrl, /^https:\/\/maps\.apple\.com\/\?q=/);
    const inbox = await buddy("GET", "/api/safety");
    const started = inbox.data.incoming.find((x) => x.kind === "safety_started");
    assert.ok(started && started.venue && /536 W 100 S/.test(started.venue.address));
    await resetNight();
  });

  test("Made it home tells the buddy, wipes the member's location, and clears the buddy's copy right away", async () => {
    const check = await startNight();
    await owner("POST", "/api/safety/" + check.id + "/help", { locationNote: "by the bar", shareGps: true, lat: 40.7601, lng: -111.9001 });
    let inbox = await buddy("GET", "/api/safety");
    const help = inbox.data.incoming.find((x) => x.kind === "safety_help");
    assert.ok(help && help.lat != null && help.mapsUrl, "help alert has the location while the night is on");
    assert.doesNotMatch(help.text, /40\.76/, "coordinates never go in alert text");

    const end = await owner("POST", "/api/safety/" + check.id + "/end", { reason: "home" });
    assert.equal(end.status, 200);
    assert.equal(end.data.reason, "home");

    inbox = await buddy("GET", "/api/safety");
    const done = inbox.data.incoming.find((x) => x.kind === "safety_ended");
    assert.match(done.text, /made it home/i);
    const after = inbox.data.incoming.find((x) => x.kind === "safety_help");
    assert.equal(after.lat, null);
    assert.equal(after.locationNote, "");
    assert.doesNotMatch(after.text, /Last location/);

    const db = await openDb(dbFile());
    const row = await db.prepare(`SELECT * FROM safety_checks WHERE id=?`).get(check.id);
    assert.equal(row.status, "ended");
    assert.equal(row.ended_reason, "home");
    assert.equal(row.lat, null);
    assert.equal(row.lng, null);
    assert.equal(row.location_note, "");
    assert.equal(Number(row.share_gps), 0);
    assert.ok(row.wiped_at);
    if (typeof db.close === "function") await db.close();
  });

  test("a morning auto-end wipes the check but the buddy's alert keeps location for 24 hours, then it is wiped", async () => {
    const check = await startNight();
    await owner("POST", "/api/safety/" + check.id + "/help", { locationNote: "by the bar", shareGps: true, lat: 40.7601, lng: -111.9001 });
    const db = await openDb(dbFile());
    await db.prepare(`UPDATE safety_checks SET ends_at=? WHERE id=?`).run(new Date(Date.now() - 1000).toISOString(), check.id);
    const r = await safety.processDueChecks(db, Date.now());
    assert.ok(r.ended >= 1);
    let row = await db.prepare(`SELECT * FROM safety_checks WHERE id=?`).get(check.id);
    assert.equal(row.lat, null);
    assert.equal(row.location_note, "");
    let alert = await db.prepare(`SELECT * FROM safety_alerts WHERE check_id=? AND kind='safety_help'`).get(check.id);
    assert.ok(alert.lat != null, "buddy copy still has the location right after a morning end");

    // 23h later: still there. 25h later: gone, including the text and the in-app notification.
    await safety.processDueChecks(db, Date.now() + 23 * 3600 * 1000);
    alert = await db.prepare(`SELECT * FROM safety_alerts WHERE check_id=? AND kind='safety_help'`).get(check.id);
    assert.ok(alert.lat != null);
    const later = await safety.processDueChecks(db, Date.now() + 25 * 3600 * 1000);
    assert.ok(later.scrubbed >= 1, JSON.stringify(later));
    alert = await db.prepare(`SELECT * FROM safety_alerts WHERE check_id=? AND kind='safety_help'`).get(check.id);
    assert.equal(alert.lat, null);
    assert.equal(alert.location_note, "");
    assert.doesNotMatch(alert.body, /Last location/);
    const notif = await db.prepare(`SELECT * FROM safety_notifications WHERE check_id=? AND kind='safety_help'`).get(check.id);
    assert.equal(notif.lat, null);
    assert.doesNotMatch(notif.text, /Last location/);
    if (typeof db.close === "function") await db.close();
  });

  test("older nights that ended before this rule get their location wiped by the sweeper", async () => {
    const db = await openDb(dbFile());
    await db.prepare(`
      INSERT INTO safety_checks (user_id, event_id, event_key, event_label, schedule_kind, interval_minutes, due_at, grace_minutes, ends_at, timezone, status, location_note, lat, lng, share_gps, created_at, ended_at, ended_reason)
      VALUES (?,?,?,?,?,?,?,?,?,?, 'ended', ?,?,?,?,?,?,?)
    `).run(owner.id, "", "", "", "interval", 60, new Date().toISOString(), 15, new Date().toISOString(), "America/Denver", "legacy note", 40.1, -111.1, 1, new Date().toISOString(), new Date().toISOString(), "user");
    await safety.processDueChecks(db, Date.now());
    const legacy = await db.prepare(`SELECT * FROM safety_checks WHERE location_note='' AND ended_reason='user' AND status='ended' AND wiped_at IS NOT NULL ORDER BY id DESC LIMIT 1`).get();
    assert.ok(legacy && legacy.lat == null);
    if (typeof db.close === "function") await db.close();
  });

  test("You good? reminders: once at due time, once as a last call, once per due time", async () => {
    const check = await startNight();
    const sent = [];
    const hooks = { broadcastToUser: (uid, payload) => sent.push({ uid, payload }) };
    const db = await openDb(dbFile());
    const mine = () => sent.filter((s) => Number(s.uid) === Number(owner.id) && s.payload.kind === "safety_due");

    await db.prepare(`UPDATE safety_checks SET due_at=?, grace_minutes=15 WHERE id=?`).run(new Date(Date.now() - 60 * 1000).toISOString(), check.id);
    let r = await safety.processDueChecks(db, Date.now(), hooks);
    assert.equal(r.reminders, 1);
    assert.equal(mine().length, 1);
    assert.equal(mine()[0].payload.stage, 1);
    assert.match(mine()[0].payload.text, /You good\?/);
    r = await safety.processDueChecks(db, Date.now(), hooks);
    assert.equal(r.reminders, 0, "idempotent within the same window");

    await db.prepare(`UPDATE safety_checks SET due_at=? WHERE id=?`).run(new Date(Date.now() - 11 * 60 * 1000).toISOString(), check.id);
    await db.prepare(`UPDATE safety_checks SET reminder_for=?, reminder_stage=1 WHERE id=?`).run(new Date(Date.now() - 11 * 60 * 1000).toISOString(), check.id);
    const dueRow = await db.prepare(`SELECT due_at FROM safety_checks WHERE id=?`).get(check.id);
    await db.prepare(`UPDATE safety_checks SET reminder_for=? WHERE id=?`).run(dueRow.due_at, check.id);
    r = await safety.processDueChecks(db, Date.now(), hooks);
    assert.equal(r.reminders, 1);
    assert.equal(mine()[1].payload.stage, 2);
    assert.match(mine()[1].payload.text, /Last call/);
    r = await safety.processDueChecks(db, Date.now(), hooks);
    assert.equal(r.reminders, 0);
    assert.equal(sent.filter((s) => s.payload.kind === "safety_missed").length, 0, "no buddy alert yet inside the grace period");

    // I'm good moves due time forward; the next due time gets its own reminder.
    if (typeof db.close === "function") await db.close();
    await owner("POST", "/api/safety/" + check.id + "/checkin", {});
    const db2 = await openDb(dbFile());
    await db2.prepare(`UPDATE safety_checks SET due_at=? WHERE id=?`).run(new Date(Date.now() - 30 * 1000).toISOString(), check.id);
    r = await safety.processDueChecks(db2, Date.now(), hooks);
    assert.equal(r.reminders, 1);
    assert.equal(mine().length, 3);
    if (typeof db2.close === "function") await db2.close();
    await resetNight();
  });

  test("safety pushes are short and carry no location", () => {
    const push = require("../src/push");
    const help = push.describeEvent({ type: "safety", kind: "safety_help", checkId: 7, locationNote: "by the bar", lat: 1, lng: 2, from: { id: 3, name: "Jordan Rivers" } });
    assert.equal(help.body, "Jordan needs help. Open Raveheart.");
    assert.equal(help.data.type, "safety");
    assert.equal(help.data.checkId, "7");
    assert.doesNotMatch(JSON.stringify(help), /by the bar|"lat"/);
    assert.match(push.describeEvent({ type: "safety", kind: "safety_missed", checkId: 7, from: { id: 3, name: "Jordan Rivers" } }).body, /missed a check-in/);
    assert.match(push.describeEvent({ type: "safety", kind: "safety_ended", reason: "home", checkId: 7, from: { id: 3, name: "Jordan" } }).body, /made it home/);
    assert.equal(push.describeEvent({ type: "safety", kind: "safety_ended", reason: "morning", checkId: 7, from: { id: 3, name: "Jordan" } }), null);
    const due = push.describeEvent({ type: "safety", kind: "safety_due", stage: 1, checkId: 7 });
    assert.equal(due.title, "You good?");
    assert.equal(due.actorId, 0, "the reminder goes to the member themselves");
    assert.equal(push.describeEvent({ type: "safety", kind: "safety_due", stage: 2, checkId: 7 }).title, "Last call: you good?");
  });

  test("a night can start with no in-app buddy when the member will share a link", async () => {
    const none = await owner("POST", "/api/safety", { scheduleKind: "interval", intervalMinutes: 120, buddyIds: [] });
    assert.equal(none.status, 400);
    const check = await startNight({ buddyIds: [], linkOnly: true });
    assert.deepEqual(check.buddies, []);
    await resetNight();
  });

  test("share link: one night, hashed at rest, shows status and location only on a miss or help, dies at the end", async () => {
    const check = await startNight();
    const anon = client(srv.base);

    // Only the owner can make links.
    const notMine = await buddy("POST", "/api/safety/" + check.id + "/links", {});
    assert.equal(notMine.status, 404);
    const made = await owner("POST", "/api/safety/" + check.id + "/links", {});
    assert.equal(made.status, 200, JSON.stringify(made.data));
    assert.match(made.data.url, /\/sb\/[A-Za-z0-9_-]{43}$/);
    assert.equal(made.data.check.shareLinks.count, 1);
    const token = made.data.url.split("/sb/")[1];

    // The page itself is served with noindex and no-store, no login.
    const page = await fetch(srv.base + "/sb/" + token);
    assert.equal(page.status, 200);
    assert.match(page.headers.get("x-robots-tag") || "", /noindex/);
    assert.match(page.headers.get("cache-control") || "", /no-store/);
    assert.match(await page.text(), /Safety Buddy/);

    // Token is stored only as a hash.
    const db = await openDb(dbFile());
    const rows = await db.prepare(`SELECT * FROM safety_links WHERE check_id=?`).all(check.id);
    assert.equal(rows.length, 1);
    assert.notEqual(rows[0].token_hash, token);
    assert.equal(rows[0].token_hash.length, 64);

    // Normal state: first name, venue, but no location.
    let v = await anon("GET", "/api/safety-link/" + token);
    assert.equal(v.status, 200, JSON.stringify(v.data));
    assert.equal(v.data.state, "ok");
    assert.equal(v.data.name, "Jordan");
    assert.equal(v.data.venue.name, "Rockwell at The Complex");
    assert.equal(v.data.locationNote, "");
    assert.equal(v.data.mapsUrl, null);
    assert.ok(!("lat" in v.data) && !("lng" in v.data));
    const viewed = await owner("GET", "/api/safety");
    assert.ok(viewed.data.check.shareLinks.lastViewedAt, "owner can see that the link was opened");

    // A missed check-in shows the note and the GPS link.
    await db.prepare(`UPDATE safety_checks SET due_at=?, grace_minutes=15, missed_window=NULL WHERE id=?`).run(new Date(Date.now() - 20 * 60 * 1000).toISOString(), check.id);
    await safety.processDueChecks(db, Date.now());
    v = await anon("GET", "/api/safety-link/" + token);
    assert.equal(v.data.state, "missed");
    assert.equal(v.data.locationNote, "rail, left side");
    assert.match(v.data.mapsUrl, /maps\.google\.com/);

    // Checking in clears it; help flips it to help.
    await owner("POST", "/api/safety/" + check.id + "/checkin", {});
    v = await anon("GET", "/api/safety-link/" + token);
    assert.equal(v.data.state, "ok");
    await owner("POST", "/api/safety/" + check.id + "/help", { locationNote: "lost" });
    v = await anon("GET", "/api/safety-link/" + token);
    assert.equal(v.data.state, "help");

    // Bad tokens are plain 404s.
    assert.equal((await anon("GET", "/api/safety-link/nope")).status, 404);
    assert.equal((await anon("GET", "/api/safety-link/" + "A".repeat(43))).status, 404);

    // Stop sharing kills it without ending the night.
    await owner("POST", "/api/safety/" + check.id + "/links/revoke", {});
    v = await anon("GET", "/api/safety-link/" + token);
    assert.equal(v.data.state, "ended");
    assert.doesNotMatch(JSON.stringify(v.data), /lost|rail|maps\./);

    // A fresh link dies with the night; "home" says so and nothing else.
    const again = await owner("POST", "/api/safety/" + check.id + "/links", {});
    const token2 = again.data.url.split("/sb/")[1];
    assert.equal((await anon("GET", "/api/safety-link/" + token2)).data.state, "help");
    await owner("POST", "/api/safety/" + check.id + "/end", { reason: "home" });
    v = await anon("GET", "/api/safety-link/" + token2);
    assert.equal(v.status, 200);
    assert.equal(v.data.state, "ended");
    assert.match(v.data.message, /made it home/);
    assert.doesNotMatch(JSON.stringify(v.data), /lost|rail|maps\.|Rockwell/);
    if (typeof db.close === "function") await db.close();
  });

  test("at most five links per night", async () => {
    const check = await startNight();
    for (let i = 0; i < 5; i++) {
      const r = await owner("POST", "/api/safety/" + check.id + "/links", {});
      assert.equal(r.status, 200);
    }
    const sixth = await owner("POST", "/api/safety/" + check.id + "/links", {});
    assert.equal(sixth.status, 400);
    await resetNight();
  });

  test("privacy policy and terms describe Safety Buddy and no longer say there is no GPS", () => {
    const privacy = fs.readFileSync(path.join(__dirname, "..", "public", "privacy.html"), "utf8");
    const terms = fs.readFileSync(path.join(__dirname, "..", "public", "terms.html"), "utf8");
    assert.match(privacy, /Safety Buddy/);
    assert.match(privacy, /24 hours/);
    assert.match(privacy, /8:00 AM/);
    assert.match(privacy, /do not collect their phone number/);
    assert.doesNotMatch(privacy, /not GPS, SMS, or live location/);
    assert.match(terms, /<h2>Safety Buddy<\/h2>/);
    assert.match(terms, /not an emergency service/);
    assert.doesNotMatch(terms, /not GPS or live location/);
  });

  test("the iOS location strings name both features; background is opt-in Find My Crew only", () => {
    const plist = fs.readFileSync(path.join(__dirname, "..", "mobile", "ios", "App", "App", "Info.plist"), "utf8");
    const m = plist.match(/NSLocationWhenInUseUsageDescription<\/key>\s*<string>([^<]+)<\/string>/);
    assert.ok(m, "usage string present");
    assert.match(m[1], /Find My Crew/);
    assert.match(m[1], /Safety Buddy/);
    assert.match(m[1], /never a history/);
    // Find My Crew Phase 1: "Keep sharing when Raveheart is closed" is optional and ends with the share.
    const always = plist.match(/NSLocationAlwaysAndWhenInUseUsageDescription<\/key>\s*<string>([^<]+)<\/string>/);
    assert.ok(always, "Always string present");
    assert.match(always[1], /^Only if you choose Keep sharing when Raveheart is closed/);
    assert.match(always[1], /6 AM after the show/);
    const modes = plist.match(/UIBackgroundModes<\/key>\s*<array>([\s\S]*?)<\/array>/);
    assert.ok(modes, "background modes declared");
    assert.deepEqual([...modes[1].matchAll(/<string>([^<]+)<\/string>/g)].map((x) => x[1]), ["location"]);
  });
});
