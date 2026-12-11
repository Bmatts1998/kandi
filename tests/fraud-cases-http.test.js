"use strict";

// Spec A over HTTP: the protective hold (hidden, every guarded endpoint 403 account_on_hold,
// login/delete still work, no notices), the responder permission matrix (/api/responder/* only),
// the required fraud question on report-queue bans and admin delete (S-U6), unban note.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const fraudLib = require("../src/fraud-cases");

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-fch-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", ...extraEnv };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL", "FRAUD_HOLD_AUTO", "FRAUD_RESPONDER_USERNAMES"]) {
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
    for (const line of raw) { const pair = String(line || "").split(";")[0]; const i = pair.indexOf("="); if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}
async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", { username, password: "test-pass-123", name: username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: r.data.user.id, username };
}
async function matchUp(a, b) {
  await a.c("POST", "/api/like", { userId: b.id, type: "photo", targetId: "0", mode: "friends" });
  const r = await b.c("POST", "/api/like", { userId: a.id, type: "photo", targetId: "0", mode: "friends" });
  assert.equal(r.data.matched, true, JSON.stringify(r.data));
}

// Spec B.3 "G" rows (concrete example paths) and some exempt ones.
const GUARDED = [
  "/api/chats/5", "/api/chats/5/disappear", "/api/groups/1/messages", "/api/groups/1/invite", "/api/groups/1/join", "/api/groups/1/requests/2/accept",
  "/api/posts/1/comments", "/api/posts/1/like", "/api/users/5/follow", "/api/stories/1/reply", "/api/like", "/api/friends/request",
  "/api/friends/scan", "/api/events/e1/here-now/add", "/api/events/e1/invite", "/api/events/invites/3/respond", "/api/matches/1/meet",
  "/api/trades/offers/AB12/join", "/api/trades/offers/AB12/event", "/api/trades/offers/AB12/ready", "/api/show-crew/e1/note", "/api/show-crew/e1/pins",
];
const EXEMPT = ["/api/chats/5/read", "/api/matches/5/unmatch", "/api/block", "/api/report", "/api/report/misconduct", "/api/show-crew/e1/lost", "/api/safety", "/api/notifications/seen", "/api/me/notices", "/api/logout", "/api/trades/offers"];

describe("Spec A over HTTP", () => {
  let srv; let admin; let helper; let target; let victim; let matched;
  before(async () => {
    srv = startServer({ NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", KANDI_ADMINS: "fcadmin", FRAUD_RESPONDER_USERNAMES: "fchelper", INVITE_ONLY: "0", COMPLIANCE_JOBS: "off" });
    await srv.ready;
    admin = await signup(srv.base, "fcadmin");
    helper = await signup(srv.base, "fchelper");
    target = await signup(srv.base, "fctarget");
    victim = await signup(srv.base, "fcvictim");
    matched = await signup(srv.base, "fcmatched");
    await matchUp(target, victim);
    await matchUp(target, matched);
    await target.c("POST", "/api/chats/" + victim.id, { text: "send me a gift card" });
  });
  after(() => srv && srv.stop());

  test("hold guard covers every Spec B.3 G route and none of the exempt ones", () => {
    for (const p of GUARDED) assert.ok(fraudLib.holdBlocks({ method: "POST", originalUrl: p, body: {} }), "guarded: " + p);
    assert.ok(fraudLib.holdBlocks({ method: "POST", originalUrl: "/api/friends/requests/4/respond", body: { accept: true } }), "accept guarded");
    assert.ok(!fraudLib.holdBlocks({ method: "POST", originalUrl: "/api/friends/requests/4/respond", body: { accept: false } }), "decline not guarded");
    for (const p of EXEMPT) assert.ok(!fraudLib.holdBlocks({ method: "POST", originalUrl: p, body: {} }), "exempt: " + p);
    assert.ok(!fraudLib.holdBlocks({ method: "GET", originalUrl: "/api/chats/5", body: {} }), "reading own chats allowed");
  });

  let caseId;
  test("a scam report opens a case visible to admin and responder, not to members", async () => {
    const r = await victim.c("POST", "/api/report/misconduct", { username: "fctarget", reason: "Scam or asking for money", details: "asked for a gift card" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const list = await helper.c("GET", "/api/responder/cases");
    assert.equal(list.status, 200, JSON.stringify(list.data));
    assert.equal(list.data.role, "responder");
    const c = list.data.cases.find((x) => x.target.id === target.id);
    assert.ok(c, "case listed");
    caseId = c.id;
    assert.equal((await victim.c("GET", "/api/responder/cases")).status, 404);
    assert.equal((await admin.c("GET", "/api/responder/cases")).data.role, "admin");
  });

  test("responder permission matrix: no /api/admin/*, no member emails, unknown case 404", async () => {
    for (const [m, u, b] of [
      ["GET", "/api/admin/reports"], ["GET", "/api/admin/verifications"], ["POST", "/api/admin/users/" + target.id + "/unban", { note: "x" }],
      ["DELETE", "/api/admin/users/" + target.id, { confirm: "fctarget", fraudRisk: true }], ["POST", "/api/admin/users/" + target.id + "/age-check", { action: "clear" }],
      ["GET", "/api/admin/takedowns"], ["POST", "/api/admin/fraud-cases", { targetId: target.id }], ["POST", "/api/admin/cases/" + caseId + "/le-delay", { until: "2027-01-01", note: "police" }],
      ["POST", "/api/admin/fraud-cases/" + caseId + "/close", { note: "x" }], ["POST", "/api/admin/fraud-cases/" + caseId + "/correction", {}],
    ]) {
      const r = await helper.c(m, u, b);
      assert.ok(r.status === 404 || r.status === 403, m + " " + u + " -> " + r.status);
    }
    const d = await helper.c("GET", "/api/responder/cases/" + caseId);
    assert.equal(d.status, 200);
    assert.ok(!/@example\.com/.test(JSON.stringify(d.data)), "no member emails in the case view");
    assert.ok(!d.data.case.events, "responder doesn't get the raw audit log");
    assert.equal((await helper.c("GET", "/api/responder/cases/99999")).status, 404);
  });

  test("hold: hidden, guarded endpoints 403 account_on_hold, login/me still work, no notices, no ban", async () => {
    let r = await helper.c("POST", "/api/responder/cases/" + caseId + "/hold", { on: true, note: "need more info" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    for (const p of GUARDED) {
      const g = await target.c("POST", p, { text: "hi", userId: victim.id, comment: "x" });
      assert.equal(g.status, 403, p + " " + JSON.stringify(g.data));
      assert.equal(g.data.code, "account_on_hold", p);
      assert.ok(!/fraud/i.test(g.data.error), "neutral message");
    }
    assert.equal((await target.c("GET", "/api/me")).status, 200, "can still see own account");
    assert.equal((await target.c("GET", "/api/matches")).status, 200, "can see own matches");
    assert.equal((await target.c("GET", "/api/chats/" + victim.id)).status, 200, "can read own chats");
    const relog = await client(srv.base)("POST", "/api/login", { username: "fctarget", password: "test-pass-123" });
    assert.equal(relog.status, 200, "login still works");
    const disc = await victim.c("GET", "/api/discover");
    assert.ok(!JSON.stringify(disc.data).includes("\"fctarget\""), "hidden from Discover");
    const chats = await victim.c("GET", "/api/matches");
    assert.ok(!JSON.stringify(chats.data).includes("\"fctarget\""), "hidden from the chats list");
    assert.equal((await victim.c("GET", "/api/me")).data.user.notices.fraudNotices.length, 0, "a hold sends no notices");
    r = await helper.c("POST", "/api/responder/cases/" + caseId + "/preserve");
    assert.equal(r.status, 200);
  });

  test("replies are template-only and unapproved templates send nothing", async () => {
    let r = await helper.c("POST", "/api/responder/cases/" + caseId + "/reply", { recipientId: victim.id, template: "T1", text: "hello" });
    assert.equal(r.status, 400);
    r = await helper.c("POST", "/api/responder/cases/" + caseId + "/reply", { recipientId: victim.id, template: "T1" });
    assert.equal(r.status, 409);
    assert.equal(r.data.code, "template_not_approved");
  });

  test("responder decision needs the fraud answer; a fraud ban notifies messaged AND matched members", async () => {
    let r = await helper.c("POST", "/api/responder/cases/" + caseId + "/decision", { decision: "fraud_ban", note: "asked for gift cards twice" });
    assert.equal(r.status, 400);
    r = await helper.c("POST", "/api/responder/cases/" + caseId + "/decision", { decision: "fraud_ban", fraudRisk: false, note: "asked for gift cards twice" });
    assert.equal(r.status, 400);
    r = await helper.c("POST", "/api/responder/cases/" + caseId + "/decision", { decision: "fraud_ban", fraudRisk: true, note: "asked for gift cards twice" });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.case.state, "fraud_ban");
    assert.ok(r.data.case.fraudBanInitiatedAt);
    assert.equal((await victim.c("GET", "/api/me")).data.user.notices.fraudNotices.length, 1, "messaged member notified");
    // FRAUD_NOTIFY_MATCH_ONLY unset (off): the match-only member gets no in-app notice and is logged as held.
    assert.equal((await matched.c("GET", "/api/me")).data.user.notices.fraudNotices.length, 0, "matched-only member held (wording not approved)");
    const relog = await client(srv.base)("POST", "/api/login", { username: "fctarget", password: "test-pass-123" });
    assert.equal(relog.data.code, "banned");
    // Responder can't unban; admin unban of a fraud ban needs a note.
    assert.equal((await helper.c("POST", "/api/admin/users/" + target.id + "/unban", { note: "oops" })).status, 404);
    assert.equal((await admin.c("POST", "/api/admin/users/" + target.id + "/unban", {})).status, 400);
    const ad = await admin.c("GET", "/api/responder/cases/" + caseId);
    const evs = ad.data.case.events.map((e) => e.event);
    for (const e of ["case_opened", "recipients_frozen", "alert_s0_sent", "hold_placed", "evidence_frozen", "decision_recorded", "fraud_ban_initiated", "notice_created", "notice_match_only_held", "responder_action_notified_boston"]) assert.ok(evs.includes(e), "audit has " + e);
    const heldRec = (ad.data.case.recipients || []).find((x) => Number(x.userId) === Number(matched.id));
    assert.equal(heldRec && heldRec.status, "held, wording not approved", JSON.stringify(ad.data.case.recipients));
    assert.ok(evs.filter((e) => e === "responder_action_notified_boston").length >= 3, "Boston told about every responder action: " + evs.join(","));
  });

  test("S-U6: report-queue ban and admin delete require the fraud answer; a fraud delete notifies first", async () => {
    const s2 = await signup(srv.base, "fcscam2");
    const v2 = await signup(srv.base, "fcvict2");
    const m2 = await signup(srv.base, "fcmatch2");
    await matchUp(s2, v2); await matchUp(s2, m2);
    await s2.c("POST", "/api/chats/" + v2.id, { text: "zelle me" });
    const rep = await v2.c("POST", "/api/report/misconduct", { username: "fcscam2", reason: "Harassment or threats", details: "He was rude to me in chat" });
    let r = await admin.c("POST", "/api/admin/reports/" + rep.data.reportId, { action: "ban", note: "x" });
    assert.equal(r.status, 400, JSON.stringify(rep.data) + JSON.stringify(r.data));
    assert.equal(r.data.code, "fraud_risk_required");
    r = await admin.c("DELETE", "/api/admin/users/" + s2.id, { confirm: "fcscam2" });
    assert.equal(r.status, 400);
    assert.equal(r.data.code, "fraud_risk_required");
    r = await admin.c("DELETE", "/api/admin/users/" + s2.id, { confirm: "fcscam2", fraudRisk: true });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal((await m2.c("GET", "/api/me")).data.user.notices.fraudNotices.length, 0, "matched-only member held (FRAUD_NOTIFY_MATCH_ONLY off)");
    const n = (await v2.c("GET", "/api/me")).data.user.notices.fraudNotices;
    assert.equal(n.length, 1);
    assert.equal(n[0].bannedUsername, "fcscam2", "stored username used");
  });

  test("a held account can't self-delete (blocked); an admin delete still works", async () => {
    const s3 = await signup(srv.base, "fcheld3");
    const opened = await admin.c("POST", "/api/admin/fraud-cases", { targetId: s3.id, source: "manual", note: "inbox report" });
    assert.equal(opened.status, 200, JSON.stringify(opened.data));
    await admin.c("POST", "/api/responder/cases/" + opened.data.case.id + "/hold", { on: true, note: "check" });
    const r = await s3.c("DELETE", "/api/account", { username: "fcheld3", confirm: "DELETE" });
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.equal(r.data.code, "deletion_blocked");
    const r2 = await admin.c("DELETE", "/api/admin/users/" + s3.id, { confirm: "fcheld3", fraudRisk: false });
    assert.equal(r2.status, 200, JSON.stringify(r2.data));
    assert.equal((await s3.c("GET", "/api/me")).status, 401, "account is gone after the admin delete");
  });
});
