"use strict";

// Sample (is_demo=1) profiles must be invisible to every real member and visible only to Apple's
// App Review account ("appreview"). Rows are never deleted or changed.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const demoHide = require("../src/demo-hide");

function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-demo-hide-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL"]) delete env[k];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { child, base: "http://127.0.0.1:" + port, dbPath: path.join(dir, "k.sqlite"), ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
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

async function signup(base, username, name) {
  const c = client(base);
  const r = await c("POST", "/api/signup", {
    username, password: "test-pass-123", name: name || username,
    age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both",
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: Number(r.data.user.id), username };
}

const ids = (list) => (list || []).map((p) => Number(p.id));
const rawDb = (srv, fn) => { const raw = new DatabaseSync(srv.dbPath); raw.exec("PRAGMA foreign_keys = ON;"); try { return fn(raw); } finally { raw.close(); } };

describe("sample profiles are hidden from real members, visible to the review account", () => {
  let srv, member, review, liker, matched, demoRowsBefore;
  const eventId = "dh-show";
  let crewId, postId;

  before(async () => {
    srv = startServer();
    await srv.ready;
    member = await signup(srv.base, "dh_member", "Real Member");
    review = await signup(srv.base, "appreview", "Riley Park");
    // Two sample profiles (made through signup, then flagged is_demo=1 so every column is valid).
    liker = await signup(srv.base, "dh_liker", "Demo Liker");
    matched = await signup(srv.base, "dh_matched", "Demo Matched");
    const starts = new Date(Date.now() + 86400000).toISOString();
    const ends = new Date(Date.now() + 2 * 86400000).toISOString();
    rawDb(srv, (raw) => {
      raw.prepare(`UPDATE users SET is_demo=1, share_token='demo-share-token-1' WHERE id IN (?,?)`).run(liker.id, matched.id);
      raw.prepare(`
        INSERT INTO events (id, event_key, name, city, date_label, venue, genres, artists, emoji, color, is_example, category, starts_at, ends_at, status, time_tba)
        VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?,?,'active',0)
      `).run(eventId, eventId, "Demo Hide Show", "Salt Lake City", "Tomorrow", "The Complex", "[]", "[]", "🎧", "", "rave", starts, ends);
      for (const uid of [member.id, review.id, liker.id, matched.id]) {
        raw.prepare(`INSERT INTO event_going (user_id, event_id, event_key) VALUES (?,?,?)`).run(uid, eventId, eventId);
      }
      for (const viewer of [member.id, review.id]) {
        raw.prepare(`INSERT INTO likes (from_id, to_id, target_type, target_id, comment) VALUES (?,?,?,?,?)`).run(liker.id, viewer, "photo", "0", "Welcome to the floor.");
        const [a, b] = viewer < matched.id ? [viewer, matched.id] : [matched.id, viewer];
        const info = raw.prepare(`INSERT INTO matches (a_id, b_id) VALUES (?,?)`).run(a, b);
        raw.prepare(`INSERT INTO messages (match_id, from_id, text) VALUES (?,?,?)`).run(Number(info.lastInsertRowid), matched.id, "hey from a sample profile");
      }
      const post = raw.prepare(`INSERT INTO posts (user_id, caption) VALUES (?,?)`).run(matched.id, "sample post");
      postId = Number(post.lastInsertRowid);
      const crew = raw.prepare(`INSERT INTO crews (name, created_by, is_demo, join_mode) VALUES (?,?,1,'public')`).run("Sample Crew", matched.id);
      crewId = Number(crew.lastInsertRowid);
      raw.prepare(`INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,'owner')`).run(crewId, matched.id);
      demoRowsBefore = JSON.stringify(raw.prepare(`SELECT * FROM users WHERE is_demo=1 ORDER BY id`).all());
    });
  });
  after(() => { srv && srv.stop(); });

  test("review account is identified by username, and only that account", () => {
    assert.equal(demoHide.canSeeDemos({ username: "appreview" }), true);
    assert.equal(demoHide.canSeeDemos({ username: "AppReview" }), true);
    // The fresh iOS 1.3 review account gets the same treatment; look-alikes do not.
    assert.equal(demoHide.canSeeDemos({ username: "applereview" }), true);
    assert.equal(demoHide.canSeeDemos({ username: "AppleReview" }), true);
    assert.equal(demoHide.canSeeDemos({ username: "applereview2" }), false);
    assert.equal(demoHide.canSeeDemos({ username: "apple_review" }), false);
    assert.equal(demoHide.demoHiddenFrom({ username: "applereview" }, { is_demo: 1 }), false);
    assert.equal(demoHide.canSeeDemos({ username: "someone" }), false);
    assert.equal(demoHide.canSeeDemos(null), false);
    assert.equal(demoHide.demoHiddenFrom({ username: "someone" }, { is_demo: 1 }), true);
    assert.equal(demoHide.demoHiddenFrom({ username: "someone" }, { is_demo: 0 }), false);
    assert.equal(demoHide.demoHiddenFrom({ username: "appreview" }, { is_demo: 1 }), false);
    assert.equal(demoHide.demoHiddenFrom(null, { is_demo: 1 }), true);
  });

  test("Discover", async () => {
    const m = await member.c("GET", "/api/discover");
    assert.equal(m.status, 200);
    assert.ok(!ids(m.data.people).includes(liker.id) && !ids(m.data.people).includes(matched.id), "member sees a sample profile in Discover");
    assert.ok(ids(m.data.people).includes(review.id), "real members still show up");
    const r = await review.c("GET", "/api/discover");
    assert.ok(ids(r.data.people).includes(liker.id), "review account must see sample profiles in Discover");
  });

  test("likes received and notifications", async () => {
    const m = await member.c("GET", "/api/likes-received");
    assert.equal(m.data.count, 0, "member must not see sample likes");
    const r = await review.c("GET", "/api/likes-received");
    assert.equal(r.data.count, 1, "review account sees the sample like");
    const nm = await member.c("GET", "/api/notifications");
    const named = (nm.data.notifications || []).filter((n) => n.user && [liker.id, matched.id].includes(Number(n.user.id)));
    assert.equal(named.length, 0, "member notifications mention a sample profile");
    const nr = await review.c("GET", "/api/notifications");
    assert.ok((nr.data.notifications || []).some((n) => n.user && Number(n.user.id) === matched.id), "review account notified of sample match");
  });

  test("matches and chats (including auto-replies)", async () => {
    const m = await member.c("GET", "/api/matches");
    assert.equal((m.data.matches || []).filter((x) => Number(x.user.id) === matched.id).length, 0);
    const r = await review.c("GET", "/api/matches");
    assert.equal((r.data.matches || []).filter((x) => Number(x.user.id) === matched.id).length, 1);
    assert.equal((await member.c("GET", "/api/chats/" + matched.id)).status, 403);
    assert.equal((await member.c("POST", "/api/chats/" + matched.id, { text: "hi" })).status, 403);
    assert.equal((await review.c("GET", "/api/chats/" + matched.id)).status, 200);
    const un = await member.c("GET", "/api/chat/unread");
    assert.equal(un.data.total, 0, "unread count includes a sample chat");
    const unr = await review.c("GET", "/api/chat/unread");
    assert.equal(unr.data.total, 1);
  });

  test("likes, passes, reports and profile lookups can't reach a sample profile", async () => {
    assert.equal((await member.c("POST", "/api/like", { userId: liker.id, type: "photo", targetId: "0" })).status, 400);
    assert.equal((await member.c("POST", "/api/pass", { userId: liker.id })).status, 404);
    assert.equal((await member.c("POST", "/api/report", { userId: liker.id, reason: "x" })).status, 404);
    assert.equal((await member.c("GET", "/api/users/" + liker.id)).status, 404);
    assert.equal((await member.c("POST", "/api/users/" + liker.id + "/follow", {})).status, 404);
    assert.equal((await review.c("GET", "/api/users/" + liker.id)).status, 200);
    assert.equal((await review.c("POST", "/api/pass", { userId: liker.id })).status, 200);
    const guest = client(srv.base);
    assert.equal((await guest("GET", "/api/share/" + "dh_liker?k=demo-share-token-1")).status, 404);
    assert.equal((await member.c("GET", "/api/share/dh_liker?k=demo-share-token-1")).status, 404);
    assert.equal((await review.c("GET", "/api/share/dh_liker?k=demo-share-token-1")).status, 200);
  });

  test("shows: going lists and live", async () => {
    const m = await member.c("GET", "/api/events/" + eventId);
    assert.equal(m.status, 200);
    const mg = ids(m.data.event.going);
    assert.ok(!mg.includes(liker.id) && !mg.includes(matched.id), "member sees sample profiles going");
    assert.ok(mg.includes(review.id));
    const list = await member.c("GET", "/api/events");
    const ev = list.data.events.find((e) => e.id === eventId);
    assert.ok(!ids(ev.going).includes(matched.id));
    assert.equal(ev.goingCount, 2);
    const lv = await member.c("GET", "/api/live?eventId=" + eventId);
    assert.ok(!ids(lv.data.nearby).includes(matched.id));
    const r = await review.c("GET", "/api/events/" + eventId);
    assert.ok(ids(r.data.event.going).includes(matched.id), "review account sees sample profiles going");
    const rl = await review.c("GET", "/api/live?eventId=" + eventId);
    assert.ok(ids(rl.data.nearby).includes(matched.id));
  });

  test("posts, feed and comments", async () => {
    const m = await member.c("GET", "/api/feed/popular");
    assert.ok(!(m.data.posts || []).some((p) => Number(p.id) === postId), "member sees a sample post");
    assert.equal((await member.c("GET", "/api/posts/" + postId)).status, 404);
    assert.equal((await member.c("GET", "/api/posts/" + postId + "/comments")).status, 403);
    assert.equal((await member.c("POST", "/api/posts/" + postId + "/comments", { text: "hi" })).status, 403);
    assert.equal((await member.c("POST", "/api/posts/" + postId + "/like")).status, 403);
    assert.equal((await review.c("GET", "/api/posts/" + postId)).status, 200);
    const r = await review.c("GET", "/api/feed/popular");
    assert.ok((r.data.posts || []).some((p) => Number(p.id) === postId), "review account sees the sample post");
  });

  test("friends search and state", async () => {
    const s = await member.c("GET", "/api/friends/search?q=dh_matched");
    assert.equal((s.data.people || []).length, 0);
    const st = await member.c("GET", "/api/friends/state/" + matched.id);
    assert.equal(st.data.state, "none");
    const rq = await member.c("POST", "/api/friends/request", { userId: matched.id });
    assert.equal(rq.status, 404);
  });

  test("crews: sample crews are hidden", async () => {
    const m = await member.c("GET", "/api/groups");
    assert.ok(!(m.data.discover || []).some((c) => c.id === crewId));
    assert.equal((await member.c("GET", "/api/groups/" + crewId)).status, 404);
    assert.equal((await member.c("POST", "/api/groups/" + crewId + "/join", {})).status, 404);
    const r = await review.c("GET", "/api/groups");
    assert.ok((r.data.discover || []).some((c) => c.id === crewId), "review account sees the sample crew");
    assert.equal((await review.c("GET", "/api/groups/" + crewId)).status, 200);
  });

  test("new sign-ups no longer get welcome likes from sample profiles", async () => {
    const fresh = await signup(srv.base, "dh_fresh", "Fresh Face");
    const n = rawDb(srv, (raw) => raw.prepare(`SELECT COUNT(*) AS c FROM likes WHERE to_id=? AND from_id IN (?,?)`).get(fresh.id, liker.id, matched.id).c);
    assert.equal(Number(n), 0);
  });

  test("sample profile rows are untouched", () => {
    const after = rawDb(srv, (raw) => JSON.stringify(raw.prepare(`SELECT * FROM users WHERE is_demo=1 ORDER BY id`).all()));
    assert.equal(after, demoRowsBefore);
  });
});

describe("the fresh applereview account gets the same review treatment as appreview", () => {
  let srv, member, review, fresh, liker, matched;

  before(async () => {
    srv = startServer();
    await srv.ready;
    member = await signup(srv.base, "ar_member", "Real Member");
    review = await signup(srv.base, "appreview", "Riley Park");
    fresh = await signup(srv.base, "applereview", "Apple Review");
    liker = await signup(srv.base, "ar_liker", "Demo Liker");
    matched = await signup(srv.base, "ar_matched", "Demo Matched");
    rawDb(srv, (raw) => {
      raw.prepare("UPDATE users SET is_demo=1 WHERE id IN (?,?)").run(liker.id, matched.id);
      for (const viewer of [member.id, review.id, fresh.id]) {
        raw.prepare("INSERT INTO likes (from_id, to_id, target_type, target_id, comment) VALUES (?,?,?,?,?)").run(liker.id, viewer, "photo", "0", "Welcome to the floor.");
        const [a, b] = viewer < matched.id ? [viewer, matched.id] : [matched.id, viewer];
        const info = raw.prepare("INSERT INTO matches (a_id, b_id) VALUES (?,?)").run(a, b);
        raw.prepare("INSERT INTO messages (match_id, from_id, text) VALUES (?,?,?)").run(Number(info.lastInsertRowid), matched.id, "hey from a sample profile");
      }
    });
  });
  after(() => { srv && srv.stop(); });

  test("applereview sees sample profiles in Discover, likes, matches and chat; appreview still does; members don't", async () => {
    for (const acct of [review, fresh]) {
      const d = await acct.c("GET", "/api/discover");
      assert.equal(d.status, 200);
      assert.ok(ids(d.data.people).includes(liker.id), acct.username + " must see sample profiles in Discover");
      const l = await acct.c("GET", "/api/likes-received");
      assert.equal(l.data.count, 1, acct.username + " sees the sample like");
      const m = await acct.c("GET", "/api/matches");
      assert.equal((m.data.matches || []).filter((x) => Number(x.user.id) === matched.id).length, 1, acct.username + " sees the sample match");
      assert.equal((await acct.c("GET", "/api/chats/" + matched.id)).status, 200);
      assert.equal((await acct.c("GET", "/api/users/" + liker.id)).status, 200);
    }
    const d = await member.c("GET", "/api/discover");
    assert.ok(!ids(d.data.people).includes(liker.id) && !ids(d.data.people).includes(matched.id));
    assert.equal((await member.c("GET", "/api/likes-received")).data.count, 0);
    assert.equal((await member.c("GET", "/api/chats/" + matched.id)).status, 403);
  });

  test("applereview can like a sample profile and it matches", async () => {
    const r = await fresh.c("POST", "/api/like", { userId: liker.id, type: "photo", targetId: "0" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const m = await fresh.c("GET", "/api/matches");
    assert.equal((m.data.matches || []).filter((x) => Number(x.user.id) === liker.id).length, 1, "liking back the sample liker makes a match");
  });

  test("applereview is a review account for founding: excluded, never a founder", () => {
    const founding = require("../src/founding");
    assert.equal(founding.isReviewAccount({ username: "applereview" }), true);
    assert.equal(founding.isReviewAccount({ username: "appreview" }), true);
    assert.equal(founding.isFoundingExcluded({ username: "applereview" }), true);
    const row = rawDb(srv, (raw) => raw.prepare("SELECT is_founder, founding_number FROM users WHERE id=?").get(fresh.id));
    assert.equal(Number(row.is_founder) || 0, 0);
    assert.equal(row.founding_number, null);
  });
});

describe("sample profiles don't change real members' raver badges", () => {
  test("assignBadges ignores is_demo rows, so the tiers match the ranking without them", () => {
    const engagement = require("../src/engagement");
    const real = [
      { id: 1, engagement_score: 31.67, engagement_hidden: 0, follower_count: 0 },
      { id: 2, engagement_score: 20, engagement_hidden: 0, follower_count: 0 },
      { id: 3, engagement_score: 2.67, engagement_hidden: 0, follower_count: 0 },
      { id: 4, engagement_score: 1.66, engagement_hidden: 0, follower_count: 0 },
    ];
    const demos = [90, 91, 92, 93].map((id) => ({ id, engagement_score: 8, engagement_hidden: 0, follower_count: 0, is_demo: 1 }));
    const before = engagement.assignBadges(real);
    const after = engagement.assignBadges([...real, ...demos]);
    for (const r of real) assert.equal(after.get(r.id), before.get(r.id), "badge for real user " + r.id + " changed");
    for (const d of demos) assert.equal(after.has(d.id), false, "sample profile got a badge");
  });
});
