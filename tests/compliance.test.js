"use strict";

// Utah/California compliance build (Dec 7, 2026):
//   - fraud-ban notices: recipients (sent or received, 1:1 and group), superset content,
//     per-channel delivery log, retry and 24-hour escalation
//   - subscription terms, consent record, trial/renewal/annual/fee-change notices,
//     3-business-day cancellation window, online cancellation with refund
//   - CAN-SPAM unsubscribe + footer, marketing gated on a real postal address
//   - age data never leaves for third parties (Stripe checkout params, email bodies)

const { test, describe, before } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-compliance-"));
process.env.KANDI_SQLITE_PATH = path.join(dir, "c.sqlite");
delete process.env.DATABASE_URL;

const { open } = require("../src/db");
const moderationLib = require("../src/moderation");
const sub = require("../src/subscription-compliance");
const prefs = require("../src/email-prefs");
const contact = require("../src/contact");

function fakeMail(opts = {}) {
  const sent = [];
  let fails = opts.failFirst || 0;
  return {
    sent,
    canSend: () => opts.canSend !== false,
    normalizeEmail: (e) => String(e || "").trim().toLowerCase(),
    async sendMail(m) {
      if (fails > 0) { fails--; throw new Error("provider down"); }
      sent.push(m);
      return { sent: true, provider: "fake", id: "m" + sent.length };
    },
  };
}

let db;
let seq = 0;
async function user(name, extra = {}) {
  seq++;
  const u = name + seq;
  await db.prepare(`INSERT INTO users (username, password_hash, name, age, email) VALUES (?,?,?,?,?)`).run(u, "x", u, 25, u + "@example.com");
  const row = await db.prepare(`SELECT * FROM users WHERE username=?`).get(u);
  for (const [k, v] of Object.entries(extra)) await db.prepare(`UPDATE users SET ${k}=? WHERE id=?`).run(v, row.id);
  return db.prepare(`SELECT * FROM users WHERE id=?`).get(row.id);
}
async function match(a, b) {
  await db.prepare(`INSERT INTO matches (a_id, b_id) VALUES (?,?)`).run(a.id, b.id);
  return db.prepare(`SELECT * FROM matches WHERE a_id=? AND b_id=?`).get(a.id, b.id);
}
async function msg(m, from, text, at) {
  await db.prepare(`INSERT INTO messages (match_id, from_id, text, created_at) VALUES (?,?,?,?)`).run(m.id, from.id, text, at || "2026-12-07 03:15:00");
}

before(async () => { db = await open(); });

describe("fraud-ban notices (Utah 13-67-105 + 15 U.S.C. 45g)", () => {
  test("people who blocked, reported, or unmatched before the ban are still found (chat_contacts)", async () => {
    const mod = moderationLib.createModeration({ getDb: () => db, notifyPush: async () => ({}) });
    const scam = await user("ghost");
    const blocker = await user("blocker");
    const m = await match(blocker, scam);
    await msg(m, scam, "send me a gift card", "2026-12-06 22:00:00");
    await moderationLib.rememberChatContact(db, m.id);
    await db.prepare(`DELETE FROM messages WHERE match_id=?`).run(m.id);
    await db.prepare(`DELETE FROM matches WHERE id=?`).run(m.id);
    const rec = await mod.fraudRecipients(scam.id);
    const hit = rec.find((r) => Number(r.userId || r.user_id || r.id) === Number(blocker.id));
    assert.ok(hit, "blocker kept as a recipient: " + JSON.stringify(rec));
  });

  // FRAUD_NOTIFY_MATCH_ONLY (default off): match-only notices are held until Boston approves the wording.
  for (const flag of [undefined, "on"]) {
  test("notifies everyone who messaged or got a message from the banned account, logs every channel (FRAUD_NOTIFY_MATCH_ONLY " + (flag || "unset") + ")", async () => {
    const pushes = [];
    const mail = fakeMail();
    // The module reads mailer from src/email; swap canSend/sendMail for this test.
    const email = require("../src/email");
    const orig = { canSend: email.canSend, sendMail: email.sendMail };
    email.canSend = mail.canSend; email.sendMail = mail.sendMail;
    try {
      const env = { NODE_ENV: "test" };
      if (flag) env.FRAUD_NOTIFY_MATCH_ONLY = flag;
      const mod = moderationLib.createModeration({
        getDb: () => db, isAdminUser: () => false, publicBase: () => "https://raveheart.app",
        notifyPush: async (uid, payload) => { pushes.push({ uid, payload }); return uid % 2 ? { sent: 1 } : { skipped: "off" }; },
        env,
      });
      const scam = await user("scam");
      const replied = await user("replied");
      const receivedOnly = await user("received");
      const wroteFirst = await user("wrote");
      const matchedNoMsgs = await user("quiet");
      const groupMate = await user("group");
      let m = await match(scam, replied); await msg(m, scam, "hi"); await msg(m, replied, "hey", "2026-12-07 04:00:00");
      m = await match(scam, receivedOnly); await msg(m, scam, "send me a gift card");
      m = await match(wroteFirst, scam); await msg(m, wroteFirst, "hello?");
      await match(scam, matchedNoMsgs);
      await db.prepare(`INSERT INTO crews (name, created_by) VALUES (?,?)`).run("Crew", groupMate.id);
      const crew = await db.prepare(`SELECT id FROM crews ORDER BY id DESC LIMIT 1`).get();
      await db.prepare(`INSERT INTO crew_members (crew_id, user_id) VALUES (?,?),(?,?)`).run(crew.id, groupMate.id, crew.id, scam.id);
      await db.prepare(`INSERT INTO crew_messages (crew_id, from_id, text) VALUES (?,?,?)`).run(crew.id, scam.id, "dm me");

      const sent = await mod.fraudBanNotify(scam);
      const ids = sent.map((s) => s.userId).sort((a, b) => a - b);
      const messaged = [replied.id, receivedOnly.id, wroteFirst.id, groupMate.id].sort((a, b) => a - b);
      const matchNotices = async () => db.prepare(`SELECT * FROM fraud_notices WHERE user_id=? AND banned_id=?`).all(matchedNoMsgs.id, scam.id);
      const heldEvents = async () => (await db.prepare(`SELECT * FROM fraud_case_events WHERE event='notice_match_only_held'`).all())
        .filter((e) => { const d = JSON.parse(e.detail || "{}"); return Number(d.recipientId) === Number(matchedNoMsgs.id) && Number(d.bannedId) === Number(scam.id); });
      if (!flag) {
        // Flag off (unset): the match-only member is logged and held, not emailed, pushed or shown in the app.
        assert.deepEqual(ids, messaged);
        assert.equal(sent.heldMatchOnly.length, 1);
        assert.equal(sent.heldMatchOnly[0].userId, matchedNoMsgs.id);
        assert.equal((await matchNotices()).length, 0, "no notice row, so no in-app notice");
        assert.equal((await mod.fraudNoticesFor(matchedNoMsgs.id)).length, 0);
        assert.equal(mail.sent.filter((x) => x.to === matchedNoMsgs.email).length, 0, "not emailed");
        assert.equal(pushes.filter((p) => p.uid === matchedNoMsgs.id).length, 0, "not pushed");
        const d = await db.prepare(`SELECT * FROM fraud_notice_deliveries WHERE user_id=? AND banned_id=?`).all(matchedNoMsgs.id, scam.id);
        assert.equal(d.length, 0, "no delivery rows (neither delivered nor failed)");
        const ev = await heldEvents();
        assert.equal(ev.length, 1, "case event log shows the match-only member as held");
        assert.equal(JSON.parse(ev[0].detail).status, "held, wording not approved");
      } else {
        // Flag on: S-U4 (Hinge model, Spec A.6): a match with no messages IS notified.
        assert.deepEqual(ids, [replied.id, receivedOnly.id, wroteFirst.id, matchedNoMsgs.id, groupMate.id].sort((a, b) => a - b));
        assert.ok(ids.includes(matchedNoMsgs.id), "a match with no messages is notified");
        assert.equal(sent.find((x) => x.userId === matchedNoMsgs.id).source, "match");
        assert.equal((sent.heldMatchOnly || []).length, 0);
        assert.equal((await heldEvents()).length, 0);

        // Match-only recipients get the approved Dec 7 wording without the last-message sentence.
        const mq = mail.sent.find((x) => x.to === matchedNoMsgs.email);
        assert.ok(mq, "email to the match-only member");
        assert.ok(new RegExp("Raveheart has banned the member @" + scam.username).test(mq.text));
        assert.ok(!/You last exchanged messages/.test(mq.text), "no last-message sentence for a match-only member");
        assert.ok(/trying to defraud members/.test(mq.text) && /raveheart\.app\/safety/.test(mq.text));
      }
      const n = flag ? 5 : 4;
      const deliveries = await db.prepare(`SELECT * FROM fraud_notice_deliveries WHERE banned_id=?`).all(scam.id);
      assert.equal(deliveries.filter((d) => d.channel === "in_app" && d.status === "sent").length, n);
      assert.equal(deliveries.filter((d) => d.channel === "email" && d.status === "sent").length, n);
      assert.equal(deliveries.filter((d) => d.channel === "push").length, n, "push attempt logged for each");
      assert.equal(pushes.length, n);

      const e = mail.sent.find((x) => x.to === replied.email);
      assert.ok(e, "email to the member who replied");
      assert.equal(e.subject, "Safety notice about someone you messaged on Raveheart");
      for (const re of [new RegExp("Raveheart has banned the member @" + scam.username + " \\(profile ID " + scam.id + "\\)\\."), /You last exchanged messages with them on Dec \d+, 2026, [\d:]+ [AP]M MT\./, /trying to defraud members/, /Never send cash, gift cards, crypto or any other form of money, or personal financial information \(bank, card or account details\), to anyone you meet on Raveheart, no matter what reason they give\./, /Learn how to spot and avoid romance scams: raveheart\.app\/safety\./, /contact us at raveheart\.app@gmail\.com and consider reporting it to the FTC at reportfraud\.ftc\.gov\./, /\u2014 Raveheart LLC, 227 N 250 E, Salem, UT 84653$/]) {
        assert.ok(re.test(e.text), "content has " + re);
      }
      assert.ok(/9:00 PM/.test(e.text) || /Dec 6, 2026, 9:00 PM/.test(e.text), "last message time in Mountain Time: " + e.text);

      const notices = await mod.fraudNoticesFor(receivedOnly.id);
      assert.equal(notices.length, 1);
      assert.ok(notices[0].lastMessageAt && notices[0].contactEmail);

      // Idempotent: a second run (e.g. sweeper) doesn't double-send.
      await mod.fraudBanNotify(scam);
      assert.equal(mail.sent.filter((x) => x.to === replied.email).length, 1);
      if (!flag) assert.equal((await heldEvents()).length, 1, "held entry logged once");
    } finally { email.canSend = orig.canSend; email.sendMail = orig.sendMail; }
  });
  }

  test("sweeper re-runs unfinished bans, retries failed email, and escalates before the deadline", async () => {
    const email = require("../src/email");
    const orig = { canSend: email.canSend, sendMail: email.sendMail };
    const mail = fakeMail({ failFirst: 1 });
    email.canSend = mail.canSend; email.sendMail = mail.sendMail;
    try {
      const mod = moderationLib.createModeration({ getDb: () => db, isAdminUser: () => false, publicBase: () => "https://raveheart.app", notifyPush: async () => ({ sent: 0 }), env: { NODE_ENV: "test" } });
      const scam = await user("scam");
      const victim = await user("victim");
      const m = await match(scam, victim); await msg(m, scam, "wire me $500");
      // Banned for fraud but the notify run never happened (server restarted mid-ban).
      const bannedAt = new Date().toISOString();
      await db.prepare(`UPDATE users SET banned_at=?, ban_fraud=1 WHERE id=?`).run(bannedAt, scam.id);
      let r = await mod.fraudNoticeSweep();
      assert.ok(r.rerun >= 1, JSON.stringify(r));
      // The re-run's email failed once. Spec A.8 backoff: the first retry is due ~10 minutes later.
      let d = await db.prepare(`SELECT * FROM fraud_notice_deliveries WHERE banned_id=? AND channel='email'`).get(scam.id);
      assert.equal(d.status, "failed", "not retried before the 10-minute backoff");
      r = await mod.fraudNoticeSweep(Date.now() + 11 * 60e3);
      d = await db.prepare(`SELECT * FROM fraud_notice_deliveries WHERE banned_id=? AND channel='email'`).get(scam.id);
      assert.equal(d.status, "sent", "retried inside the 24h window");
      assert.equal(Number(d.attempts), 2);

      // No mail provider at all: escalate to admins 20h after the ban.
      email.canSend = () => false;
      const scam2 = await user("scam");
      const v2 = await user("victim");
      const m2 = await match(scam2, v2); await msg(m2, scam2, "crypto?");
      await db.prepare(`UPDATE users SET banned_at=?, ban_fraud=1 WHERE id=?`).run(new Date(Date.now() - 21 * 3600e3).toISOString(), scam2.id);
      await mod.fraudBanNotify(await db.prepare(`SELECT * FROM users WHERE id=?`).get(scam2.id));
      r = await mod.fraudNoticeSweep();
      assert.ok(r.escalated >= 1, JSON.stringify(r));
      const n = await db.prepare(`SELECT * FROM fraud_notices WHERE banned_id=?`).get(scam2.id);
      assert.ok(n.escalated_at);
    } finally { email.canSend = orig.canSend; email.sendMail = orig.sendMail; }
  });
});

describe("subscription compliance (ROSCA, Cal. B&P 17602, Utah 13-70, Civ. 1694.1-2)", () => {
  test("terms show price, period, auto-renewal, trial conversion, cancel, and the 3-day right first", () => {
    const t = sub.termsFor("founding_monthly", { trialDays: 90, now: Date.parse("2026-12-07T12:00:00Z") });
    assert.match(t.lines[0], /^Raveheart LLC, cancellations: .+ You, the buyer, may cancel this agreement, without any penalty or obligation/);
    assert.match(t.lines[0], /refunded within 10 days/);
    assert.match(t.text, /Free until March 7, 2027 \(90 days\)\. Then \$4\.99 every month unless you cancel/);
    assert.match(t.text, /renews automatically every month at \$4\.99/);
    assert.match(t.text, /Cancel anytime online/);
    const y = sub.termsFor("plus_yearly");
    assert.match(y.text, /\$69\.99 charged today, then \$69\.99 every year/);
    assert.equal(sub.termsFor("plus_3mo").price, "$19.99");
  });

  test("prices are unchanged by this build", () => {
    const plans = require("../src/plus-plans").PLANS;
    assert.deepEqual([plans.founding_monthly.amount, plans.plus_monthly.amount, plans.plus_3mo.amount, plans.plus_6mo.amount, plans.plus_yearly.amount], [4.99, 7.99, 19.99, 34.99, 69.99]);
    assert.equal(require("../src/plus-plans").FOUNDING_TRIAL_DAYS, 90);
  });

  test("consent must be explicit", () => {
    assert.equal(sub.consentGiven({}), false);
    assert.equal(sub.consentGiven({ consent: false }), false);
    assert.equal(sub.consentGiven({ consent: true }), true);
  });

  test("trial notice 7-9 days out, renewal 60-30 days out for >45-day plans, annual reminder, once each", async () => {
    const mail = fakeMail();
    const now = Date.parse("2026-12-07T12:00:00Z");
    const day = 86400000;
    const trial = await user("trial", { stripe_subscription_id: "sub_t1", subscription_status: "trialing", sub_price_key: "founding_monthly", sub_trial_end: new Date(now + 8 * day).toISOString(), sub_started_at: new Date(now - 80 * day).toISOString() });
    const trialFar = await user("trialfar", { stripe_subscription_id: "sub_t2", subscription_status: "trialing", sub_price_key: "founding_monthly", sub_trial_end: new Date(now + 40 * day).toISOString() });
    const yearly = await user("yearly", { subscription_status: "active", sub_price_key: "plus_yearly", sub_period_end: new Date(now + 38 * day).toISOString(), sub_started_at: new Date(now - 327 * day).toISOString() });
    const monthly = await user("monthly", { subscription_status: "active", sub_price_key: "plus_monthly", sub_period_end: new Date(now + 20 * day).toISOString(), sub_started_at: new Date(now - 370 * day).toISOString() });
    const sixTooEarly = await user("six", { subscription_status: "active", sub_price_key: "plus_6mo", sub_period_end: new Date(now + 61 * day).toISOString() });
    const canceled = await user("cxl", { subscription_status: "active", sub_price_key: "plus_yearly", sub_period_end: new Date(now + 35 * day).toISOString(), sub_cancel_at_period_end: 1 });
    const r = await sub.runNoticeSweep(db, { now, mail, env: {} });
    const to = (u) => mail.sent.filter((m) => m.to === u.email);
    assert.equal(to(trial).length, 1); assert.match(to(trial)[0].text, /free Raveheart\+ ends on December 15, 2026/); assert.match(to(trial)[0].text, /\$4\.99\/mo/); assert.match(to(trial)[0].text, /Cancel/);
    assert.equal(to(trialFar).length, 0, "not more than 9 days ahead");
    assert.equal(to(yearly).length, 1); assert.match(to(yearly)[0].text, /automatically renew on January 14, 2027/); assert.match(to(yearly)[0].text, /Annual reminder/);
    assert.equal(to(monthly).length, 1, "annual reminder for a monthly plan after a year"); assert.match(to(monthly)[0].subject, /yearly/);
    assert.equal(to(sixTooEarly).length, 0, "renewal reminder not more than 60 days ahead");
    assert.equal(to(canceled).length, 0, "no renewal reminder once canceled");
    assert.ok(r.trial >= 1 && r.renewal >= 1 && r.annual >= 1);
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail, env: {} });
    assert.equal(to(trial).length, 1, "sent once per period");
    const log = await db.prepare(`SELECT * FROM subscription_notices WHERE user_id=?`).all(trial.id);
    assert.equal(log[0].status, "sent");
  });

  test("fee-change notice only 7-30 days ahead; dry run by default; never changes a price", async () => {
    const mail = fakeMail();
    const now = Date.parse("2026-12-07T12:00:00Z");
    const s1 = await user("feesub", { subscription_status: "active", sub_price_key: "plus_3mo" });
    assert.equal((await sub.announceFeeChange(db, { planKey: "plus_3mo", newAmount: 24.99, effectiveAt: "2026-12-10T12:00:00Z", now, mail })).ok, false);
    assert.equal((await sub.announceFeeChange(db, { planKey: "plus_3mo", newAmount: 24.99, effectiveAt: "2027-01-20T12:00:00Z", now, mail })).ok, false);
    const dry = await sub.announceFeeChange(db, { planKey: "plus_3mo", newAmount: 24.99, effectiveAt: "2026-12-21T12:00:00Z", now, mail });
    assert.equal(dry.dryRun, true); assert.equal(mail.sent.length, 0);
    const real = await sub.announceFeeChange(db, { planKey: "plus_3mo", newAmount: 24.99, effectiveAt: "2026-12-21T12:00:00Z", now, mail, dryRun: false, env: {} });
    assert.equal(real.sent, 1);
    assert.match(mail.sent[0].text, /changing from \$19\.99 to \$24\.99/); assert.match(mail.sent[0].text, /cancel/i);
    assert.equal(mail.sent[0].to, s1.email);
    assert.equal(require("../src/plus-plans").PLANS.plus_3mo.amount, 19.99);
  });

  test("3-business-day window skips weekends and holidays", () => {
    assert.equal(sub.cancelWindowEnd("2026-12-04T20:00:00Z"), "2026-12-10T08:00:00.000Z"); // Fri -> Mon, Tue, Wed
    assert.equal(sub.cancelWindowEnd("2026-12-23T20:00:00Z"), "2026-12-30T08:00:00.000Z"); // Wed -> Thu, (Fri 25 holiday), Mon, Tue
  });

  test("online cancellation: inside the window ends now and refunds; after it stops renewal", async () => {
    const mail = fakeMail();
    const calls = [];
    const stripe = {
      subscriptions: {
        cancel: async (id) => { calls.push(["cancel", id]); return { id, status: "canceled" }; },
        update: async (id, p) => { calls.push(["update", id, p]); return { id, cancel_at_period_end: true, current_period_end: 1800000000 }; },
      },
      charges: { list: async () => ({ data: [{ id: "ch_1", paid: true, refunded: false, created: Math.floor(Date.parse("2026-12-07T13:00:00Z") / 1000) }] }) },
      refunds: { create: async (p) => { calls.push(["refund", p.charge]); return { id: "re_1" }; } },
    };
    const now = Date.parse("2026-12-08T12:00:00Z");
    const fresh = await user("fresh", { stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", subscription: "plus", subscription_status: "active", sub_price_key: "plus_monthly", sub_started_at: "2026-12-07T13:00:00Z" });
    let r = await sub.cancelMembership(db, { user: fresh, stripe, now, mail, env: {} });
    assert.equal(r.refunded, true); assert.equal(r.immediate, true);
    assert.deepEqual(calls.slice(0, 2), [["cancel", "sub_1"], ["refund", "ch_1"]]);
    assert.match(mail.sent[0].text, /refunded your payment in full/);
    const after = await db.prepare(`SELECT subscription, subscription_status FROM users WHERE id=?`).get(fresh.id);
    assert.equal(after.subscription, null);

    const old = await user("old", { stripe_subscription_id: "sub_2", stripe_customer_id: "cus_2", subscription: "plus", subscription_status: "active", sub_price_key: "plus_yearly", sub_started_at: "2026-10-01T00:00:00Z" });
    r = await sub.cancelMembership(db, { user: old, stripe, now, mail, env: {} });
    assert.equal(r.immediate, false); assert.equal(r.refunded, false);
    assert.deepEqual(calls[calls.length - 1], ["update", "sub_2", { cancel_at_period_end: true }]);
    assert.match(mail.sent[1].text, /You keep Raveheart\+ until/);
  });
});

describe("CAN-SPAM marketing guard", () => {
  test("marketing stays off until MARKETING_EMAIL=on; footer has unsubscribe + the LLC address", async () => {
    assert.equal(contact.mailingAddress({}), "Raveheart LLC, 227 N 250 E, Salem, UT 84653");
    assert.equal(prefs.marketingAllowed({}), false, "MARKETING_EMAIL unset");
    const mail = fakeMail();
    let r = await prefs.sendMarketing(db, { to: "a@example.com", subject: "x", text: "x", html: "x", base: "https://raveheart.app", env: {}, mail });
    assert.equal(r.sent, false); assert.equal(r.reason, "marketing_off"); assert.equal(mail.sent.length, 0);
    const env = { MARKETING_EMAIL: "on", KANDI_MAILING_ADDRESS: "PO Box 1, Salem, UT 84653", KANDI_SECRET: "s" };
    r = await prefs.sendMarketing(db, { to: "b@example.com", subject: "News", text: "hi", html: "<p>hi</p>", base: "https://raveheart.app", env, mail });
    assert.equal(r.sent, true);
    const m = mail.sent[0];
    assert.match(m.text, /advertisement/); assert.match(m.text, /Unsubscribe: https:\/\/raveheart\.app\/unsubscribe\?e=b%40example\.com&t=[0-9a-f]{32}/); assert.match(m.text, /PO Box 1/);
    assert.match(m.headers["List-Unsubscribe"], /unsubscribe/); assert.equal(m.headers["List-Unsubscribe-Post"], "List-Unsubscribe=One-Click");
    const tok = prefs.unsubscribeToken("b@example.com", env);
    assert.equal(prefs.verifyToken("B@Example.com", tok, env), true);
    assert.equal(prefs.verifyToken("c@example.com", tok, env), false);
    await prefs.suppress(db, "b@example.com");
    r = await prefs.sendMarketing(db, { to: "b@example.com", subject: "News", text: "hi", html: "<p>hi</p>", base: "https://raveheart.app", env, mail });
    assert.equal(r.reason, "unsubscribed");
  });
});

describe("age data stays first-party", () => {
  test("Stripe checkout params carry no age or birthdate", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "src", "stripe-billing.js"), "utf8");
    const block = src.slice(src.indexOf("const sessionParams = {"), src.indexOf("if (req.user.stripe_customer_id) sessionParams.customer"));
    assert.ok(block.length > 50);
    assert.ok(!/age|birth|dob/i.test(block.replace(/metadata|priceKey|message/gi, "")), block);
  });
  test("outbound vendor calls never send age fields", () => {
    for (const f of ["media-scan.js", "push.js", "email.js", "spotify.js", "object-store.js"]) {
      const src = fs.readFileSync(path.join(__dirname, "..", "src", f), "utf8");
      assert.ok(!/date_of_birth|dateOfBirth|age_check_(lower|upper|status)/.test(src), f + " references age fields");
    }
  });
  test("fraud and billing emails contain no age", async () => {
    const t = moderationLib.fraudNoticeText({ id: 9, username: "x", age: 31, date_of_birth: "1995-01-01" }, "https://raveheart.app", { lastMessageAt: "2026-12-07T03:00:00Z" });
    assert.ok(!/31|1995/.test(t.text));
  });
});

describe("website checkout switch and Apple refunds (Boston, Dec 7 10:11 PM MT)", () => {
  const billing = require("../src/stripe-billing");
  const keys = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PRICE_IDS: "plus_monthly:price_a" };
  test("STRIPE_CHECKOUT=off closes new website checkout but keeps Stripe configured", () => {
    assert.equal(billing.getConfig(keys).checkoutOpen, true, "unset = open");
    assert.equal(billing.getConfig(Object.assign({ STRIPE_CHECKOUT: "on" }, keys)).checkoutOpen, true);
    const off = billing.getConfig(Object.assign({ STRIPE_CHECKOUT: "off" }, keys));
    assert.equal(off.checkoutOpen, false);
    assert.equal(off.enabled, true, "keys still usable for webhooks, portal, cancel");
    assert.equal(billing.publicPlans(off, {}).paymentsEnabled, false);
    assert.equal(billing.publicPlans(off, {}).store, "disabled");
    assert.equal(billing.publicPlans(billing.getConfig(keys), {}).paymentsEnabled, true);
    const sub = { stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1", subscription_status: "active" };
    const b = billing.publicBillingForUser(sub, off, {});
    assert.equal(b.paymentsEnabled, false);
    assert.equal(b.managed, true, "existing subscriber can still manage");
    assert.equal(b.cancelable, true, "existing subscriber can still cancel online");
    assert.equal(b.store, "stripe");
  });

  test("refund and terms wording: Stripe automatic refund, Apple refund steps with reportaproblem link", () => {
    const refund = fs.readFileSync(path.join(__dirname, "..", "public", "refund-policy.html"), "utf8");
    assert.match(refund, /When you cancel a website \(Stripe\) subscription in the app inside this period, we end it right away and refund the payment automatically/);
    assert.ok((refund.match(/href="https:\/\/reportaproblem\.apple\.com"/g) || []).length >= 2, "web + native Apple steps");
    assert.match(refund, /id="apple-refunds"/);
    const terms = fs.readFileSync(path.join(__dirname, "..", "public", "terms.html"), "utf8");
    assert.match(terms, /If you bought through Apple In-App Purchase, Apple handles the refund/);
    const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    assert.match(app, /b\.store === "apple"/);
    assert.equal(require("../src/terms").TERMS_VERSION, "2026-12-10", "terms version covers the child-safety policy and legal holds");
  });
});
