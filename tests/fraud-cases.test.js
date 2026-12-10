"use strict";

// Spec A (Boston approved Dec 8, 2026, 7:21 and 7:23 PM MT): fraud cases, the escalation
// ladder, the protective hold, recordBan(), recipients (messaged OR matched), notice retries and
// alerts, the audit log and retention. Module-level tests with a fake clock (A.12).

const { test, describe, before, beforeEach } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-fraudcases-"));
process.env.KANDI_SQLITE_PATH = path.join(dir, "f.sqlite");
delete process.env.DATABASE_URL;

const { open } = require("../src/db");
const moderationLib = require("../src/moderation");
const fraudLib = require("../src/fraud-cases");
const email = require("../src/email");

const H = 3600e3;
let db;
let seq = 0;
const mail = { sent: [], fail: 0 };
email.canSend = () => true;
email.sendMail = async (m) => { if (mail.fail > 0) { mail.fail--; throw new Error("provider down"); } mail.sent.push(m); return { sent: true, provider: "fake", id: "m" + mail.sent.length }; };

async function user(name, extra = {}) {
  seq++;
  const u = name + seq;
  await db.prepare(`INSERT INTO users (username, password_hash, name, age, email) VALUES (?,?,?,?,?)`).run(u, "x", u, 25, u + "@example.com");
  const row = await db.prepare(`SELECT * FROM users WHERE username=?`).get(u);
  for (const [k, v] of Object.entries(extra)) await db.prepare(`UPDATE users SET ${k}=? WHERE id=?`).run(v, row.id);
  return db.prepare(`SELECT * FROM users WHERE id=?`).get(row.id);
}
async function match(a, b) {
  const lo = Math.min(a.id, b.id); const hi = Math.max(a.id, b.id);
  await db.prepare(`INSERT INTO matches (a_id, b_id) VALUES (?,?)`).run(lo, hi);
  const m = await db.prepare(`SELECT * FROM matches WHERE a_id=? AND b_id=?`).get(lo, hi);
  await moderationLib.recordMatchContact(db, lo, hi, m.created_at);
  return m;
}
async function msg(m, from, text, at) {
  await db.prepare(`INSERT INTO messages (match_id, from_id, text, created_at) VALUES (?,?,?,?)`).run(m.id, from.id, text, at || "2026-12-07 03:15:00");
}
async function report(mod, reporter, target, reason, extra = {}) {
  return mod.createReport(Object.assign({ reporter, target, reason, kind: "profile" }, extra));
}

let clock = Date.parse("2026-12-08T20:00:00Z");
const pushes = [];
function build(env = {}) {
  const E = Object.assign({ NODE_ENV: "test", REPORT_ALERT_EMAIL: "alerts@example.com" }, env);
  const isAdminUser = (u) => Boolean(u && (Number(u.is_admin) === 1 || u.username === "boston"));
  const isFraudResponder = (u) => fraudLib.responderNames(E).has(String((u && u.username) || "").toLowerCase());
  const notifyPush = async (uid, payload) => { pushes.push({ uid, payload }); return { sent: 1 }; };
  const mod = moderationLib.createModeration({ getDb: () => db, isAdminUser, notifyPush, publicBase: () => "https://raveheart.app", env: E });
  const fc = fraudLib.createFraudCases({ getDb: () => db, isAdminUser, isFraudResponder, notifyPush, publicBase: () => "https://raveheart.app", env: E, moderation: mod, deleteSessions: async () => {}, now: () => clock });
  mod.setHooks({ onReport: (row) => fc.maybeOpenFraudCase(row), onDelivery: (d) => fc.onDelivery(d), rerunForCase: (u, t) => fc.rerunForCase(u, t), onMatchOnlyHeld: (x) => fc.onMatchOnlyHeld(x) });
  return { mod, fc, E };
}
async function events(caseId) { return db.prepare(`SELECT * FROM fraud_case_events WHERE case_id=? ORDER BY id`).all(caseId); }
async function count(caseId, ev) { return (await events(caseId)).filter((e) => e.event === ev).length; }

before(async () => { db = await open(); await user("boston", { is_admin: 1 }); });
beforeEach(() => { mail.sent.length = 0; mail.fail = 0; pushes.length = 0; });

describe("fraud cases (Spec A)", () => {
  test("1. a scam report opens exactly one case; a second report attaches without moving T0; admin/demo never", async () => {
    const { mod, fc } = build();
    const t = await user("t1"); const r1 = await user("r1"); const r2 = await user("r2");
    await report(mod, r1, t, "Scam or asking for money");
    const c1 = await fc.activeCaseFor(t.id);
    assert.ok(c1, "case opened");
    clock += 60e3;
    await report(mod, r2, t, "Harassment or threats");
    const all = await db.prepare(`SELECT * FROM fraud_cases WHERE target_id=?`).all(t.id);
    assert.equal(all.length, 1);
    assert.equal(all[0].opened_at, c1.opened_at, "T0 unchanged");
    assert.equal(JSON.parse(all[0].trigger_report_ids).length, 2);
    const admin = await user("adm", { is_admin: 1 }); const demo = await user("demo", { is_demo: 1 });
    await report(mod, r1, admin, "Scam or asking for money");
    await report(mod, r1, demo, "Scam or asking for money");
    assert.equal(await fc.activeCaseFor(admin.id), undefined);
    assert.equal(await fc.activeCaseFor(demo.id), undefined);
    // Misconduct keyword opens; a non-fraud reason alone does not.
    const t2 = await user("t2");
    await report(mod, r1, t2, "Misconduct", { kind: "misconduct", details: "He asked me to send money by Zelle" });
    assert.ok(await fc.activeCaseFor(t2.id));
    const t3 = await user("t3");
    await report(mod, r1, t3, "Harassment or threats");
    assert.equal(await fc.activeCaseFor(t3.id), undefined);
    // Never bans by itself.
    assert.equal((await db.prepare(`SELECT banned_at FROM users WHERE id=?`).get(t2.id)).banned_at, null);
  });

  test("2-3. ladder: S0 once, S1 T+4h, S2 T+8h (no responder logged), S3 is a reminder when hold auto is off, S4 every 4h, stops after a decision", async () => {
    const { mod, fc } = build();
    const t = await user("lad"); const r = await user("rep");
    const start = clock;
    await report(mod, r, t, "Scam or asking for money");
    const c = await fc.activeCaseFor(t.id);
    assert.equal(await count(c.id, "alert_s0_sent"), 1);
    assert.ok(mail.sent.some((m) => /fraud case #\d+ opened/.test(m.subject)), "S0 email");
    await fc.fraudCaseSweep(start + 60e3);
    assert.equal(await count(c.id, "alert_s0_sent"), 1, "rerun doesn't duplicate S0");
    await fc.fraudCaseSweep(start + 4 * H + 1);
    assert.equal(await count(c.id, "reminder_s1"), 1);
    await fc.fraudCaseSweep(start + 4 * H + 2);
    assert.equal(await count(c.id, "reminder_s1"), 1);
    await fc.fraudCaseSweep(start + 8 * H + 1);
    assert.equal(await count(c.id, "no_responder_configured"), 1);
    await fc.fraudCaseSweep(start + 12 * H + 1);
    assert.equal(await count(c.id, "reminder_s3_hold_off"), 1);
    const u = await db.prepare(`SELECT hold_at, banned_at, ban_fraud FROM users WHERE id=?`).get(t.id);
    assert.equal(u.hold_at, null, "no automatic hold while FRAUD_HOLD_AUTO is off (default)");
    assert.equal((await fc.getCase(c.id)).state, "open");
    await fc.fraudCaseSweep(start + 14 * H);
    assert.equal(await count(c.id, "reminder_s4"), 0);
    await fc.fraudCaseSweep(start + 16 * H + 2);
    assert.equal(await count(c.id, "reminder_s4"), 1);
    await fc.fraudCaseSweep(start + 20 * H + 3);
    assert.equal(await count(c.id, "reminder_s4"), 2);
    await fc.fraudCaseSweep(start + 24 * H + 4);
    assert.equal(await count(c.id, "day1_flag_s5"), 1);
    const before = await count(c.id, "reminder_s4");
    await fc.recordBan({ targetId: t.id, fraudRisk: false, note: "rude, not money fraud", actorId: 1, caseId: c.id });
    await fc.fraudCaseSweep(start + 40 * H);
    assert.equal(await count(c.id, "reminder_s4"), before, "no reminders after the decision");
  });

  test("3b. S2 goes to the configured responder; S3 places a hold only when FRAUD_HOLD_AUTO=on; hold sends no notices", async () => {
    const helper = await user("helper");
    const { mod, fc } = build({ FRAUD_RESPONDER_USERNAMES: helper.username, FRAUD_HOLD_AUTO: "on" });
    const t = await user("held"); const r = await user("rep");
    const other = await user("chatty");
    const m = await match(t, other); await msg(m, t, "send me crypto");
    const start = clock;
    await report(mod, r, t, "Scam or asking for money");
    const c = await fc.activeCaseFor(t.id);
    await fc.fraudCaseSweep(start + 8 * H + 1);
    assert.equal(await count(c.id, "fallback_alert_s2"), 1);
    assert.ok(mail.sent.some((x) => x.to === helper.email && /needs a decision/.test(x.subject)), "responder emailed at their own address");
    await fc.fraudCaseSweep(start + 12 * H + 1);
    assert.equal(await count(c.id, "hold_auto_placed"), 1);
    const u = await db.prepare(`SELECT * FROM users WHERE id=?`).get(t.id);
    assert.ok(u.hold_at);
    assert.equal(u.banned_at, null, "hold sets no banned_at");
    assert.equal(Number(u.ban_fraud || 0), 0, "hold sets no ban_fraud");
    assert.equal((await db.prepare(`SELECT COUNT(*) AS c FROM fraud_notices WHERE banned_id=?`).get(t.id)).c, 0, "no 105 notices");
    assert.ok(!mail.sent.some((x) => x.to === other.email), "no member email from a hold");
    assert.equal(await count(c.id, "evidence_frozen") >= 1, true);
  });

  test("hold is off by default when FRAUD_HOLD_AUTO is unset or anything but on", () => {
    assert.equal(fraudLib.config({}).holdAuto, false);
    assert.equal(fraudLib.config({ FRAUD_HOLD_AUTO: "off" }).holdAuto, false);
    assert.equal(fraudLib.config({ FRAUD_HOLD_AUTO: "maybe" }).holdAuto, false);
    assert.equal(fraudLib.config({}).responders.size, 0);
  });

  test("5. evidence freeze survives unmatch and account deletion; files held", async () => {
    const { mod, fc } = build();
    const t = await user("ev"); const v = await user("victim");
    const m = await match(t, v);
    await msg(m, t, "wire me 500");
    await db.prepare(`INSERT INTO chat_files (id, user_id, match_id, mime, data, created_at) VALUES (?,?,?,?,?,?)`).run("cf-ev-1", t.id, m.id, "image/jpeg", "", new Date().toISOString()).catch(() => {});
    await db.prepare(`UPDATE messages SET media_id='cf-ev-1' WHERE match_id=?`).run(m.id);
    const c = await fc.openCase({ target: t, source: "manual", reportIds: [], actorId: 1, role: "admin" });
    await fc.freezeEvidence(c.id, { actorId: 1, role: "admin", why: "preserve" });
    // Unmatch afterwards: messages and match gone from live tables.
    await moderationLib.rememberChatContact(db, m.id);
    await db.prepare(`DELETE FROM messages WHERE match_id=?`).run(m.id);
    await db.prepare(`DELETE FROM matches WHERE id=?`).run(m.id);
    const ev = await db.prepare(`SELECT * FROM fraud_case_evidence WHERE case_id=? AND kind='message'`).all(c.id);
    assert.equal(ev.length, 1);
    assert.match(JSON.parse(ev[0].data).text, /wire me/);
    const f = await db.prepare(`SELECT held FROM chat_files WHERE id='cf-ev-1'`).get();
    if (f) assert.equal(Number(f.held), 1, "chat file held");
    // Target deletes their account: recipients and evidence stay.
    await fc.onAccountDeleting(t);
    await db.prepare(`DELETE FROM users WHERE id=?`).run(t.id);
    await fc.onAccountDeleted(t);
    assert.ok((await db.prepare(`SELECT COUNT(*) AS c FROM fraud_case_recipients WHERE case_id=?`).get(c.id)).c >= 1);
    assert.equal((await db.prepare(`SELECT COUNT(*) AS c FROM fraud_case_evidence WHERE case_id=? AND kind='message'`).get(c.id)).c, 1);
    assert.ok((await db.prepare(`SELECT COUNT(*) AS c FROM chat_contacts WHERE other_id=?`).get(t.id)).c >= 1, "contacts kept while a case exists");
  });

  test("7. recordBan: fraudRisk required; fraud_ban_initiated_at set once and never moved; not-fraud sends nothing", async () => {
    const { fc } = build();
    const t = await user("rb"); const v = await user("v");
    const m = await match(t, v); await msg(m, t, "gift card pls");
    await assert.rejects(() => fc.recordBan({ targetId: t.id, note: "x", actorId: 1 }), (e) => e.status === 400);
    const first = clock;
    const r = await fc.recordBan({ targetId: t.id, fraudRisk: true, note: "romance scam", actorId: 1 });
    assert.equal(r.fraud, true);
    const u1 = await db.prepare(`SELECT * FROM users WHERE id=?`).get(t.id);
    assert.equal(u1.fraud_ban_initiated_at, new Date(first).toISOString());
    const c = await fc.getCase(r.caseId);
    assert.equal(c.fraud_ban_initiated_at, u1.fraud_ban_initiated_at);
    assert.equal(c.notice_deadline_at, new Date(first + 24 * H).toISOString());
    // Unban then re-ban later: the clock does not move.
    await db.prepare(`UPDATE users SET banned_at=NULL, ban_fraud=0 WHERE id=?`).run(t.id);
    clock += 5 * H;
    await fc.recordBan({ targetId: t.id, fraudRisk: true, note: "re-ban", actorId: 1 });
    const u2 = await db.prepare(`SELECT * FROM users WHERE id=?`).get(t.id);
    assert.equal(u2.fraud_ban_initiated_at, u1.fraud_ban_initiated_at);
    assert.equal((await fc.getCase(r.caseId)).fraud_ban_initiated_at, u1.fraud_ban_initiated_at);
    // Not fraud: no notices, judgment logged.
    const t2 = await user("rb2"); const v2 = await user("v2");
    const m2 = await match(t2, v2); await msg(m2, t2, "hi");
    mail.sent.length = 0;
    const r2 = await fc.recordBan({ targetId: t2.id, fraudRisk: false, note: "spam links", actorId: 1 });
    assert.equal(r2.notices, 0);
    assert.equal((await db.prepare(`SELECT COUNT(*) AS c FROM fraud_notices WHERE banned_id=?`).get(t2.id)).c, 0);
    assert.equal(mail.sent.length, 0);
    const ev = await db.prepare(`SELECT * FROM fraud_case_events WHERE event='decision_recorded' ORDER BY id DESC LIMIT 1`).get();
    assert.match(ev.detail, /recorded as not fraud-risk/);
  });

  test("8. recipients: matched only, messaged, crew, blocked, unmatched earlier all notified; deleted members skipped", async () => {
    const { fc } = build();
    const t = await user("rx");
    const matchedOnly = await user("mo"); await match(t, matchedOnly);
    const messaged = await user("ms"); const m1 = await match(t, messaged); await msg(m1, messaged, "hello", "2026-12-08 01:00:00");
    const crewMate = await user("cm");
    await db.prepare(`INSERT INTO crews (name, created_by) VALUES (?,?)`).run("C", crewMate.id);
    const crew = await db.prepare(`SELECT id FROM crews ORDER BY id DESC LIMIT 1`).get();
    await db.prepare(`INSERT INTO crew_members (crew_id, user_id) VALUES (?,?),(?,?)`).run(crew.id, crewMate.id, crew.id, t.id);
    await db.prepare(`INSERT INTO crew_messages (crew_id, from_id, text) VALUES (?,?,?)`).run(crew.id, t.id, "dm me");
    const blocker = await user("bl"); const mb = await match(t, blocker); await msg(mb, t, "venmo me");
    await db.prepare(`INSERT INTO blocks (user_id, blocked_id, reason) VALUES (?,?,?)`).run(blocker.id, t.id, "");
    await moderationLib.rememberChatContact(db, mb.id);
    await db.prepare(`DELETE FROM messages WHERE match_id=?`).run(mb.id); await db.prepare(`DELETE FROM matches WHERE id=?`).run(mb.id);
    const unmatched = await user("um"); const mu = await match(t, unmatched);
    await moderationLib.rememberChatContact(db, mu.id); await db.prepare(`DELETE FROM matches WHERE id=?`).run(mu.id);
    const gone = await user("gone"); await match(t, gone);
    const c = await fc.openCase({ target: t, source: "manual", reportIds: [], skipAlert: true });
    await db.prepare(`DELETE FROM users WHERE id=?`).run(gone.id);
    const res = await fc.recordBan({ targetId: t.id, fraudRisk: true, note: "scam ring", actorId: 1, caseId: c.id });
    const notified = new Set((await db.prepare(`SELECT user_id FROM fraud_notices WHERE banned_id=?`).all(t.id)).map((x) => Number(x.user_id)));
    // FRAUD_NOTIFY_MATCH_ONLY is unset (off): match-only members are on the frozen list as held, not notified.
    for (const who of [messaged, crewMate, blocker]) assert.ok(notified.has(Number(who.id)), who.username + " notified");
    for (const who of [matchedOnly, unmatched]) assert.ok(!notified.has(Number(who.id)), who.username + " held, not notified");
    assert.ok(!notified.has(Number(gone.id)));
    const rec = await db.prepare(`SELECT * FROM fraud_case_recipients WHERE case_id=?`).all(c.id);
    assert.equal(rec.find((x) => Number(x.user_id) === Number(gone.id)).status, "skipped_deleted");
    assert.equal(rec.find((x) => Number(x.user_id) === Number(matchedOnly.id)).source, "match");
    assert.equal(rec.find((x) => Number(x.user_id) === Number(unmatched.id)).source, "match");
    assert.equal(rec.filter((x) => x.status === "active").length, res.notices);
    for (const who of [matchedOnly, unmatched]) assert.equal(rec.find((x) => Number(x.user_id) === Number(who.id)).status, "held, wording not approved");
    const held = (await events(c.id)).filter((e) => e.event === "notice_match_only_held").map((e) => Number(JSON.parse(e.detail).recipientId)).sort();
    assert.deepEqual(held, [matchedOnly.id, unmatched.id].map(Number).sort(), "case log shows the match-only members as held");
    assert.equal(mail.sent.filter((x) => x.to === matchedOnly.email || x.to === unmatched.email).length, 0, "match-only members not emailed");

    // Alerts at +30m/+2h/+20h/+23h/+24h don't count held match-only members as undelivered.
    clock += 25 * 3600e3;
    await fc.fraudCaseSweep(clock);
    const alertEvs = (await events(c.id)).filter((e) => /^alert_\d/.test(e.event));
    for (const e of alertEvs) { const d = JSON.parse(e.detail || "{}"); assert.ok(!d.unfinished, e.event + " counts held as unfinished: " + e.detail); }

    // Flag turned on within... (after the deadline here: stays held, nothing auto-sent).
    const on = build({ FRAUD_NOTIFY_MATCH_ONLY: "on" });
    await on.fc.fraudCaseSweep(clock);
    assert.equal(mail.sent.filter((x) => x.to === matchedOnly.email).length, 0, "not auto-sent after the deadline");
  });

  test("8b. FRAUD_NOTIFY_MATCH_ONLY=on: match-only members are emailed; turning it on inside the window releases held ones", async () => {
    clock = Date.parse("2026-12-08T20:00:00Z");
    const on = build({ FRAUD_NOTIFY_MATCH_ONLY: "on" });
    const t = await user("ron");
    const mo = await user("rmo"); await match(t, mo);
    const ms = await user("rms"); const m1 = await match(t, ms); await msg(m1, ms, "hello");
    const c = await on.fc.openCase({ target: t, source: "manual", reportIds: [], skipAlert: true });
    await on.fc.recordBan({ targetId: t.id, fraudRisk: true, note: "scam", actorId: 1, caseId: c.id });
    const e = mail.sent.find((x) => x.to === mo.email);
    // Matched-only: approved Dec 7 wording without the last-message sentence (variants are on hold).
    assert.ok(e && /Raveheart has banned the member/.test(e.text) && !/You last exchanged/.test(e.text));

    // Held first (flag off), then the flag is turned on inside the 24-hour window: the sweep sends it.
    const off = build();
    const t2 = await user("roff");
    const mo2 = await user("rmo2"); await match(t2, mo2);
    const c2 = await off.fc.openCase({ target: t2, source: "manual", reportIds: [], skipAlert: true });
    await off.fc.recordBan({ targetId: t2.id, fraudRisk: true, note: "scam", actorId: 1, caseId: c2.id });
    let rec = await db.prepare(`SELECT * FROM fraud_case_recipients WHERE case_id=?`).all(c2.id);
    assert.equal(rec.find((x) => Number(x.user_id) === Number(mo2.id)).status, "held, wording not approved");
    assert.equal(mail.sent.filter((x) => x.to === mo2.email).length, 0);
    clock += 2 * 3600e3;
    await on.fc.fraudCaseSweep(clock);
    assert.equal(mail.sent.filter((x) => x.to === mo2.email).length, 1, "released and emailed inside the window");
    rec = await db.prepare(`SELECT * FROM fraud_case_recipients WHERE case_id=?`).all(c2.id);
    assert.equal(rec.find((x) => Number(x.user_id) === Number(mo2.id)).status, "active");
    assert.equal((await events(c2.id)).filter((x) => x.event === "notice_match_only_released").length, 1);
  });

  test("9. proposed variants A/B carry every required element (stub, test switch only)", () => {
    const banned = { id: 42, username: "scammy" };
    const a = moderationLib.fraudNoticeVariant("A", banned, { lastMessageAt: "2026-12-07T04:00:00Z", contactEmail: "support@example.com" });
    const b = moderationLib.fraudNoticeVariant("B", banned, { matchedAt: "2026-12-06T04:00:00Z", contactEmail: "support@example.com" });
    for (const v of [a, b]) {
      assert.match(v.text, /removed the member @scammy \(profile ID 42\) for suspected fraud/);
      assert.match(v.text, /false identity or trying to defraud members/);
      assert.match(v.text, /Never send cash, gift cards, crypto/);
      assert.match(v.text, /raveheart\.app\/safety/);
      assert.match(v.text, /support@example\.com/);
    }
    assert.match(a.text, /You last exchanged messages with them on Dec 6, 2026/);
    assert.match(b.text, /You matched with them on Dec 5, 2026/);
    assert.equal(b.subject, "Safety notice about someone you matched with on Raveheart");
    // Live wording stays the approved Dec 7 text: v2 is ignored in production.
    assert.equal(moderationLib.noticeWordingMode({ FRAUD_NOTICE_WORDING: "v2" }), "approved");
    assert.equal(moderationLib.noticeWordingMode({ FRAUD_NOTICE_WORDING: "v2-test", NODE_ENV: "production" }), "approved");
    assert.equal(moderationLib.FRAUD_NOTICE_VARIANTS_APPROVED, false);
  });

  test("10. retries on schedule, alerts +30m/+2h/+20h/+23h/+24h once, extension needs a reason, LE delay holds then releases; S-U5 no-email alerts", async () => {
    const { mod, fc } = build();
    const t = await user("al"); const v = await user("alv"); const noMail = await user("nomail", { email: "" });
    const m = await match(t, v); await msg(m, t, "cash app me");
    const m2 = await match(t, noMail); await msg(m2, t, "hey");
    mail.fail = 1;
    const start = clock;
    const r = await fc.recordBan({ targetId: t.id, fraudRisk: true, note: "scam", actorId: 1 });
    const c = await fc.getCase(r.caseId);
    // S-U5: immediate alert when a recipient has no email.
    assert.ok(mail.sent.some((x) => /has no email/.test(x.subject)), "no-email alert right away");
    const d0 = await db.prepare(`SELECT d.* FROM fraud_notice_deliveries d JOIN fraud_notices n ON n.id=d.notice_id WHERE n.user_id=? AND d.channel='email'`).get(v.id);
    assert.equal(d0.status, "failed");
    // The moderation module stamps notice/delivery created_at with the real clock, while the
    // case deadline comes from the fake clock. Put the stamps on the fake clock so the retry
    // schedule (10 min after the first attempt) and the deadline share one timeline.
    const fakeIso = new Date(start).toISOString();
    await db.prepare(`UPDATE fraud_notices SET created_at=? WHERE id=?`).run(fakeIso, d0.notice_id);
    await db.prepare(`UPDATE fraud_notice_deliveries SET created_at=?, updated_at=? WHERE id=?`).run(fakeIso, fakeIso, d0.id);
    await mod.fraudNoticeSweep(start + 5 * 60e3);
    assert.equal((await db.prepare(`SELECT status FROM fraud_notice_deliveries WHERE id=?`).get(d0.id)).status, "failed", "not before 10 min");
    await mod.fraudNoticeSweep(start + 11 * 60e3);
    assert.equal((await db.prepare(`SELECT status FROM fraud_notice_deliveries WHERE id=?`).get(d0.id)).status, "sent", "retried at ~10 min");
    // Alerts: notices started, so +30m does not fire; the no-email member keeps it unfinished.
    await fc.fraudCaseSweep(start + 31 * 60e3);
    assert.equal(await count(c.id, "alert_30m"), 0);
    await fc.fraudCaseSweep(start + 2 * H + 1);
    assert.equal(await count(c.id, "alert_2h"), 1);
    await fc.fraudCaseSweep(start + 20 * H + 1);
    await fc.fraudCaseSweep(start + 20 * H + 2);
    assert.equal(await count(c.id, "alert_20h"), 1, "once");
    const e20 = (await events(c.id)).find((e) => e.event === "alert_20h");
    assert.equal(JSON.parse(e20.detail).noEmail, 1, "S-U5: no email counts as unfinished at 20h: " + e20.detail);
    await fc.fraudCaseSweep(start + 23 * H + 1);
    await fc.fraudCaseSweep(start + 24 * H + 1);
    assert.equal(await count(c.id, "alert_23h"), 1);
    assert.equal(await count(c.id, "alert_24h"), 1);
    assert.equal((await fc.extendNotice(c.id, { reason: "", actorId: 1, role: "admin" })).status, 400);
    const ext = await fc.extendNotice(c.id, { reason: "Mail provider outage all day", actorId: 1, role: "admin" });
    assert.ok(ext.ok);
    assert.ok(Date.parse(ext.deadline) > start + 3 * 24 * H - 24 * H, "deadline moved to end of day 3 MT");
    assert.ok(Date.parse(ext.deadline) < start + 4 * 24 * H + 1);
    assert.equal((await db.prepare(`SELECT deadline_at FROM fraud_notices WHERE user_id=? AND banned_id=?`).get(v.id, t.id)).deadline_at, ext.deadline);
    // No retries after the deadline unless extended.
    const t2 = await user("late"); const v2 = await user("latev");
    const m3 = await match(t2, v2); await msg(m3, t2, "zelle");
    mail.fail = 1;
    await fc.recordBan({ targetId: t2.id, fraudRisk: true, note: "scam", actorId: 1 });
    const d2 = await db.prepare(`SELECT d.* FROM fraud_notice_deliveries d JOIN fraud_notices n ON n.id=d.notice_id WHERE n.user_id=? AND d.channel='email'`).get(v2.id);
    // Same fake-clock alignment, so this check fails only if the deadline stops retries.
    await db.prepare(`UPDATE fraud_notices SET created_at=? WHERE id=?`).run(fakeIso, d2.notice_id);
    await db.prepare(`UPDATE fraud_notice_deliveries SET created_at=?, updated_at=? WHERE id=?`).run(fakeIso, fakeIso, d2.id);
    await mod.fraudNoticeSweep(start + 25 * H);
    assert.equal((await db.prepare(`SELECT status, attempts FROM fraud_notice_deliveries WHERE id=?`).get(d2.id)).status, "failed", "no retry after the deadline");
    // LE delay: notices held, then released.
    const t3 = await user("le"); const v3 = await user("lev");
    const m4 = await match(t3, v3); await msg(m4, t3, "crypto");
    const c3 = await fc.openCase({ target: t3, source: "manual", reportIds: [], skipAlert: true });
    await fc.setLeDelay(c3.id, { until: new Date(clock + 48 * H).toISOString(), note: "Detective asked, case 123", actorId: 1 });
    await fc.recordBan({ targetId: t3.id, fraudRisk: true, note: "scam", actorId: 1, caseId: c3.id });
    assert.equal((await db.prepare(`SELECT COUNT(*) AS c FROM fraud_notices WHERE banned_id=?`).get(t3.id)).c, 0, "held during the delay");
    await fc.fraudCaseSweep(clock + 47 * H);
    assert.equal((await db.prepare(`SELECT COUNT(*) AS c FROM fraud_notices WHERE banned_id=?`).get(t3.id)).c, 0);
    await fc.fraudCaseSweep(clock + 48 * H + 1);
    assert.equal((await db.prepare(`SELECT COUNT(*) AS c FROM fraud_notices WHERE banned_id=?`).get(t3.id)).c, 1, "released after the delay");
  });

  test("11. audit log rows carry actor, role and clock, and never an email address", async () => {
    const rows = await db.prepare(`SELECT * FROM fraud_case_events`).all();
    assert.ok(rows.length > 20);
    for (const r of rows) {
      assert.ok(r.actor_role && r.at && r.clock, "actor role, time and clock");
      const clockSnap = JSON.parse(r.clock);
      assert.ok(clockSnap.now);
      assert.ok(!/@example\.com/.test(String(r.detail || "")), "no email in " + r.event);
    }
    assert.equal(fraudLib.scrub("ping a@b.com now"), "ping [email] now");
    // No code path updates or deletes audit rows.
    const src = fs.readFileSync(path.join(__dirname, "..", "src", "fraud-cases.js"), "utf8") + fs.readFileSync(path.join(__dirname, "..", "src", "moderation.js"), "utf8") + fs.readFileSync(path.join(__dirname, "..", "src", "server.js"), "utf8");
    assert.ok(!/(UPDATE|DELETE FROM)\s+fraud_case_events/i.test(src));
  });

  test("12. retention: close + 365 days, police hold recorded, nothing deleted", async () => {
    const { fc } = build();
    const t = await user("ret");
    const c = await fc.openCase({ target: t, source: "manual", reportIds: [], skipAlert: true });
    const r = await fc.closeCase(c.id, { note: "done", actorId: 1 });
    assert.equal(r.retainUntil, new Date(clock + 365 * 24 * H).toISOString());
    await fc.setPoliceHold(c.id, { on: true, actorId: 1 });
    assert.equal(Number((await fc.getCase(c.id)).police_hold), 1);
    assert.ok(await fc.getCase(c.id), "case kept");
    assert.equal(fraudLib.config({ TAKEDOWN_RETENTION_DAYS: "400" }).retentionDays, 400);
  });

  test("13. match capture: creating a match writes a match contact; unmatch keeps it; backfill picks up existing matches", async () => {
    const a = await user("ma"); const b = await user("mb");
    const lo = Math.min(a.id, b.id); const hi = Math.max(a.id, b.id);
    await db.prepare(`INSERT INTO matches (a_id, b_id) VALUES (?,?)`).run(lo, hi);
    assert.equal((await db.prepare(`SELECT COUNT(*) AS c FROM chat_contacts WHERE user_id=? AND other_id=?`).get(a.id, b.id)).c, 0);
    const n = await fraudLib.backfillMatchContacts(db);
    assert.ok(n >= 2);
    const row = await db.prepare(`SELECT * FROM chat_contacts WHERE user_id=? AND other_id=?`).get(a.id, b.id);
    assert.equal(row.kind, "match");
    assert.ok(row.matched_at);
    assert.equal(await fraudLib.backfillMatchContacts(db), 0, "idempotent, inserts only");
    const c = await user("mc"); const d = await user("md");
    const m = await match(c, d);
    assert.equal((await db.prepare(`SELECT kind FROM chat_contacts WHERE user_id=? AND other_id=?`).get(c.id, d.id)).kind, "match");
    await moderationLib.rememberChatContact(db, m.id);
    await db.prepare(`DELETE FROM matches WHERE id=?`).run(m.id);
    assert.ok(await db.prepare(`SELECT * FROM chat_contacts WHERE user_id=? AND other_id=?`).get(d.id, c.id), "kept after unmatch");
  });

  test("responder reply templates and the correction email are stubs (not approved)", () => {
    assert.equal(fraudLib.REPLY_TEMPLATES.T1.approved, false);
    assert.equal(fraudLib.REPLY_TEMPLATES.T2.approved, false);
    assert.equal(fraudLib.CORRECTION_TEMPLATE.approved, false);
  });

  test("end of day 3 MT for the 3-day window", () => {
    // Ban Dec 8, 2026 1:00 PM MT -> end of Dec 11 MT = Dec 12 06:59:59.999Z (MST, UTC-7).
    const t = Date.parse("2026-12-08T20:00:00Z");
    assert.equal(new Date(fraudLib.endOfMtDayPlus(t, 3)).toISOString(), "2026-12-12T06:59:59.999Z");
  });
});
