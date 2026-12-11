"use strict";

// App Store / Utah safety fixes: sticky under-18 age block, report validation,
// reports that survive account deletion with evidence, the admin moderation
// queue (dismiss / warn / ban), the Utah fraud-ban notice, notices, and the
// founding counter releasing a deleted founder's slot.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-mod-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL"]) {
    if (!(k in (extraEnv || {}))) delete env[k];
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { child, base, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  return async function call(method, url, body) {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}

async function matchAndChat(a, b) {
  let r = await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  r = await b.c("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0", mode: "friends" });
  assert.equal(r.data.matched, true, JSON.stringify(r.data));
}

describe("moderation and safety fixes", () => {
  let srv;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_ADMINS: "modadmin" });
    await srv.ready;
  });
  after(() => srv && srv.stop());

  test("under-18 age result is sticky: later 18+ or declined submissions don't unblock", async () => {
    const m = await signup(srv.base, "minor1");
    const watcher = await signup(srv.base, "minorwatch1");
    const seesMinor = async () => ((await watcher.c("GET", "/api/discover")).data.people || []).some((p) => Number(p.id) === Number(m.id));
    let r = await m.c("POST", "/api/age-check", { status: "sharing", lowerBound: 13, upperBound: 15 });
    assert.equal(await seesMinor(), false, "an under-18 account is hidden from Discover");
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "age_blocked");
    r = await m.c("POST", "/api/age-check", { status: "sharing", lowerBound: 18 });
    assert.equal(r.status, 403, "fabricated 18+ must not unblock");
    assert.equal(r.data.ageCheck.status, "under18");
    assert.equal(r.data.ageCheck.locked, true);
    r = await m.c("POST", "/api/age-check", { status: "declined" });
    assert.equal(r.status, 403, "declined must not unblock");
    r = await m.c("POST", "/api/age-check", { status: "unavailable" });
    assert.equal(r.status, 403);
    assert.equal((await m.c("GET", "/api/discover")).status, 403);
    // Only an admin can clear it.
    const admin = await signup(srv.base, "modadmin");
    assert.equal((await m.c("POST", "/api/admin/users/" + m.id + "/age-check", { action: "clear" })).status, 403);
    r = await admin.c("POST", "/api/admin/users/" + m.id + "/age-check", { action: "clear" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await m.c("GET", "/api/discover")).status, 200);
  });

  test("an under-18 account is hidden from other people's Discover", async () => {
    const m = await signup(srv.base, "minor2");
    const w = await signup(srv.base, "minorwatch2");
    const sees = async () => ((await w.c("GET", "/api/discover")).data.people || []).some((p) => Number(p.id) === Number(m.id));
    assert.equal(await sees(), true);
    await m.c("POST", "/api/age-check", { status: "sharing", lowerBound: 13, upperBound: 15 });
    assert.equal(await sees(), false);
    assert.equal((await w.c("GET", "/api/users/" + m.id)).status, 404);
  });

  test("declined and unavailable stay usable and are asked again only after the re-ask limit", async () => {
    const u = await signup(srv.base, "decliner1");
    let r = await u.c("POST", "/api/age-check", { status: "declined" });
    assert.equal(r.status, 200);
    assert.equal(r.data.ageCheck.needsCheck, false, "declined: not asked again for 12 months");
    r = await u.c("POST", "/api/age-check", { status: "unavailable", reason: "plugin_timeout" });
    assert.equal(r.data.ageCheck.needsCheck, false, "passing reason: not asked again for 30 days");
    r = await u.c("POST", "/api/age-check", { status: "unavailable", reason: "ios_version" });
    assert.equal(r.data.ageCheck.needsCheck, true, "device/build reason: the app asks once per app version");
    r = await u.c("POST", "/api/age-check", { status: "sharing", lowerBound: 18 });
    assert.equal(r.data.ageCheck.needsCheck, false);
  });

  test("report validation: self-report 400, unknown user 404 with no row saved", async () => {
    const a = await signup(srv.base, "reporter0");
    const admin = client(srv.base);
    await admin("POST", "/api/login", { username: "modadmin", password: "test-pass-123" });
    const before = (await admin("GET", "/api/admin/reports?status=all")).data.reports.length;
    let r = await a.c("POST", "/api/report", { userId: a.id, reason: "Fake or misleading" });
    assert.equal(r.status, 400);
    r = await a.c("POST", "/api/report", { userId: 999999, reason: "Fake or misleading" });
    assert.equal(r.status, 404);
    r = await a.c("POST", "/api/report", { userId: "abc" });
    assert.equal(r.status, 400);
    const afterCount = (await admin("GET", "/api/admin/reports?status=all")).data.reports.length;
    assert.equal(afterCount, before, "no orphan rows");
  });

  test("report keeps chat evidence, survives the reported account's deletion, and shows in the admin queue", async () => {
    const a = await signup(srv.base, "victim1");
    const b = await signup(srv.base, "creep1");
    await matchAndChat(a, b);
    let r = await b.c("POST", "/api/chats/" + a.id, { text: "send me $200 on cashapp" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const msgId = r.data.message.id;
    r = await a.c("POST", "/api/report", { userId: b.id, reason: "Scam or asking for money", messageId: msgId });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.ok(r.data.reportId);
    const reportId = r.data.reportId;
    // Non-admins can't see the queue.
    assert.equal((await a.c("GET", "/api/admin/reports")).status, 404);
    // Reported user deletes their account.
    r = await b.c("DELETE", "/api/account", { username: "creep1", confirm: "DELETE" });
    assert.equal(r.status, 200);
    const admin = client(srv.base);
    await admin("POST", "/api/login", { username: "modadmin", password: "test-pass-123" });
    r = await admin("GET", "/api/admin/reports");
    assert.equal(r.status, 200);
    const rep = r.data.reports.find((x) => x.id === reportId);
    assert.ok(rep, "report kept after deletion");
    assert.equal(rep.kind, "message");
    assert.equal(rep.target.username, "creep1");
    assert.ok(rep.target.deletedAt);
    assert.ok(rep.evidence.messages.some((m) => /cashapp/.test(m.text)), "chat evidence snapshot");
    assert.equal(rep.evidence.message.id, msgId);
    assert.equal(rep.evidence.profile.username, "creep1");
    // Can't ban a deleted account; dismiss closes it.
    assert.equal((await admin("POST", "/api/admin/reports/" + reportId, { action: "ban" })).status, 409);
    r = await admin("POST", "/api/admin/reports/" + reportId, { action: "dismiss", note: "account gone" });
    assert.equal(r.status, 200);
    assert.equal(r.data.report.status, "dismissed");
  });

  test("warn shows a notice; fraud ban blocks login, hides the account, and notifies everyone it messaged (15 U.S.C. 45g superset)", async () => {
    const admin = client(srv.base);
    await admin("POST", "/api/login", { username: "modadmin", password: "test-pass-123" });
    const scam = await signup(srv.base, "scammer1");
    const replied = await signup(srv.base, "replier1");
    const silent = await signup(srv.base, "silent1");
    await matchAndChat(scam, replied);
    await matchAndChat(scam, silent);
    await scam.c("POST", "/api/chats/" + replied.id, { text: "hey cutie" });
    await replied.c("POST", "/api/chats/" + scam.id, { text: "hi!" });
    await scam.c("POST", "/api/chats/" + silent.id, { text: "hey" });
    let r = await silent.c("POST", "/api/report", { userId: scam.id, reason: "Scam or asking for money" });
    const reportId = r.data.reportId;
    r = await admin("POST", "/api/admin/reports/" + reportId, { action: "warn", note: "No money requests." });
    assert.equal(r.status, 200);
    let me = await scam.c("GET", "/api/me");
    assert.equal(me.data.user.notices.warning.note, "No money requests.");
    r = await admin("POST", "/api/admin/reports/" + reportId, { action: "ban", fraudRisk: true, note: "Romance scam" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.fraudNotices, 2, "every member who received a message gets the notice, replied or not");
    const gone = await scam.c("GET", "/api/me");
    assert.ok(gone.status === 401 || gone.data.code === "banned", "sessions end on ban");
    const relog = await client(srv.base)("POST", "/api/login", { username: "scammer1", password: "test-pass-123" });
    assert.equal(relog.status, 403);
    assert.equal(relog.data.code, "banned");
    me = await replied.c("GET", "/api/me");
    const notes = me.data.user.notices.fraudNotices;
    assert.equal(notes.length, 1);
    assert.equal(notes[0].bannedUsername, "scammer1");
    assert.ok(/^https:\/\//.test(notes[0].helpUrl));
    assert.ok(notes[0].lastMessageAt, "notice carries the last message time");
    assert.equal((await silent.c("GET", "/api/me")).data.user.notices.fraudNotices.length, 1, "received-only member is notified too");
    r = await replied.c("POST", "/api/me/notices", { fraudNoticeId: notes[0].id });
    assert.equal(r.data.notices.fraudNotices.length, 0);
    // Banned account is hidden from Discover.
    const d = await replied.c("GET", "/api/discover");
    assert.ok(!JSON.stringify(d.data).includes("\"scammer1\""));
  });

  test("safety + screening notices are recorded; misconduct form works without a profile", async () => {
    const u = await signup(srv.base, "noticer1");
    let me = await u.c("GET", "/api/me");
    assert.equal(me.data.user.notices.safetyNoticeAt, null);
    assert.equal(me.data.user.notices.screeningNoticeAt, null);
    let r = await u.c("POST", "/api/me/notices", { safety: true, screening: true, screeningVersion: "v2" });
    assert.ok(r.data.notices.safetyNoticeAt);
    assert.ok(r.data.notices.screeningNoticeAt);
    r = await u.c("POST", "/api/report/misconduct", { username: "@someone_offapp", details: "Assaulted me after a show we met through Raveheart.", reason: "Sexual or dating violence" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await u.c("POST", "/api/report/misconduct", { details: "x" });
    assert.equal(r.status, 400);
    // Significant Change API results: only final answers stick.
    r = await u.c("POST", "/api/significant-change", { id: "2026-12-test", status: "unavailable" });
    assert.equal(r.data.final, false);
    me = await u.c("GET", "/api/me");
    assert.equal(me.data.user.notices.significantChange, null);
    r = await u.c("POST", "/api/significant-change", { id: "2026-12-test", status: "acknowledged" });
    assert.equal(r.data.final, true);
    me = await u.c("GET", "/api/me");
    assert.equal(me.data.user.notices.significantChange.id, "2026-12-test");
  });

  test("post report goes into the queue with a post snapshot", async () => {
    const a = await signup(srv.base, "postrep1");
    const b = await signup(srv.base, "poster1");
    let r = await b.c("POST", "/api/posts", { caption: "buy my stuff" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    r = await a.c("POST", "/api/posts/" + r.data.post.id + "/report", { reason: "Spam" });
    assert.equal(r.status, 200);
    const admin = client(srv.base);
    await admin("POST", "/api/login", { username: "modadmin", password: "test-pass-123" });
    const rep = (await admin("GET", "/api/admin/reports")).data.reports.find((x) => x.id === r.data.reportId);
    assert.equal(rep.kind, "post");
    assert.equal(rep.evidence.post.caption, "buy my stuff");
  });

  test("founding counter releases a deleted founder's slot", async () => {
    let s = (await client(srv.base)("GET", "/api/plus/founding")).data;
    const start = s.claimed;
    const f = await signup(srv.base, "founderx1");
    s = (await client(srv.base)("GET", "/api/plus/founding")).data;
    assert.equal(s.claimed, start + 1);
    const r = await f.c("DELETE", "/api/account", { username: "founderx1", confirm: "DELETE" });
    assert.equal(r.status, 200);
    s = (await client(srv.base)("GET", "/api/plus/founding")).data;
    assert.equal(s.claimed, start, "slot released");
    // Numbers keep increasing; a new founder never reuses a number.
    const first = (await f.c("GET", "/api/me")).data; // deleted: 401
    assert.equal(first.user, undefined);
    const g = await signup(srv.base, "foundery1");
    const me = await g.c("GET", "/api/me");
    assert.ok(me.data.user.founding.isFounder);
    assert.ok(me.data.user.founding.foundingNumber > start + 1, "founder numbers are never reused");
  });
});
