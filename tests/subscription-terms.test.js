"use strict";

// Item 7 subscription terms (Boston approved Dec 9 2026, 9:38 PM MT):
//   1. founding auto-roll: card on free Plus -> Stripe trial ending at plus_until, $4.99/mo founding price,
//      unticked consent logged, 7-day notice (all), 3-day notice (card only), missed notice = admin alert
//      + trial canceled (no conversion), all behind STRIPE_CHECKOUT
//   2. renewal reminders 60-30 days with retries + admin alert by 30 days; trial notices >= 3 days
//   4. STRIPE_TAX (off by default): automatic_tax + billing address collection
//   5. Privacy link on the paywall; /terms reminder sentence; /pricing founding paragraph
// Stripe is always a local fake. No real Stripe calls, no real keys.

process.env.DATABASE_URL = "";
process.env.SEED_ON_BOOT = "0";

const fs = require("fs");
const os = require("os");
const path = require("path");
const http = require("http");
const express = require("express");
const assert = require("node:assert/strict");
const { test, before, after, describe } = require("node:test");

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-subterms-"));
process.env.KANDI_SQLITE_PATH = path.join(tmpDir, "s.sqlite");

const { open } = require("../src/db");
const billing = require("../src/stripe-billing");
const sub = require("../src/subscription-compliance");
const policyPages = require("../src/policy-pages");
const plusPlans = require("../src/plus-plans");

const DAY = 86400000;
const PRICE = {
  plus_monthly: "price_plus_month_test",
  plus_yearly: "price_plus_year_test",
  plus_3mo: "price_plus_3mo_test",
  plus_6mo: "price_plus_6mo_test",
  founding_monthly: "price_founding_month_test",
};
const ENV_KEYS = ["STRIPE_SECRET_KEY", "STRIPE_PRICE_IDS", "STRIPE_WEBHOOK_SECRET", "KANDI_PUBLIC_URL", "STRIPE_CHECKOUT", "STRIPE_TAX"];

let db;
let seq = 0;

function fakeMail(opts = {}) {
  const sent = [];
  let fails = opts.failFirst || 0;
  return {
    sent,
    canSend: () => true,
    async sendMail(m) {
      if (fails > 0) { fails--; throw new Error("provider down"); }
      sent.push(m);
      return { sent: true, provider: "fake" };
    },
  };
}

function fakeStripe(opts = {}) {
  const calls = [];
  return {
    calls,
    checkout: {
      sessions: {
        create: async (p) => { calls.push(["create", p]); return { id: "cs_" + calls.length, url: "https://checkout.stripe.com/c/pay/cs_" + calls.length }; },
        expire: async (id) => { calls.push(["expire", id]); return { id, status: "expired" }; },
      },
    },
    subscriptions: {
      cancel: async (id, p) => {
        calls.push(["cancel", id, p]);
        if (opts.cancelFails) { const e = new Error("mock down"); e.type = "StripeAPIError"; e.statusCode = 500; throw e; }
        return { id, status: "canceled" };
      },
      update: async (id, p) => { calls.push(["update", id, p]); return { id }; },
      retrieve: async (id) => { calls.push(["retrieve", id]); return opts.sub || { id, status: "trialing", trial_end: opts.trialEnd, items: { data: [{ price: { id: PRICE.founding_monthly } }] } }; },
    },
    prices: { retrieve: async () => ({ unit_amount: 499, currency: "usd" }) },
  };
}

async function user(name, extra = {}) {
  seq++;
  const u = name + seq;
  await db.prepare(`INSERT INTO users (username, password_hash, name, age, email) VALUES (?,?,?,?,?)`).run(u, "x", u, 25, u + "@example.com");
  const row = await db.prepare(`SELECT * FROM users WHERE username=?`).get(u);
  for (const [k, v] of Object.entries(extra)) await db.prepare(`UPDATE users SET ${k}=? WHERE id=?`).run(v, row.id);
  return db.prepare(`SELECT * FROM users WHERE id=?`).get(row.id);
}

function setStripeEnv(extra = {}) {
  process.env.STRIPE_SECRET_KEY = "sk_test_fixture_not_real";
  process.env.STRIPE_PRICE_IDS = JSON.stringify(PRICE);
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_fixture_not_real";
  process.env.KANDI_PUBLIC_URL = "https://kandi.example";
  delete process.env.STRIPE_CHECKOUT;
  delete process.env.STRIPE_TAX;
  Object.assign(process.env, extra);
  billing.resetPriceCache();
}
function clearStripeEnv() { for (const k of ENV_KEYS) delete process.env[k]; billing.setStripeFactory(null); }

async function withServer(usersById, fn, getDb = () => db) {
  const app = express();
  app.use(express.json());
  billing.installStripeBilling({
    app,
    getDb,
    auth: async (req, _res, next) => { req.user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(req.headers["x-test-user"])); next(); },
    isNativeIosClient: () => false,
    publicUser: (u) => ({ id: Number(u.id) }),
  });
  const server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const port = server.address().port;
  const call = (method, p, userId, body) => new Promise((resolve, reject) => {
    const payload = body ? Buffer.from(JSON.stringify(body)) : null;
    const req = http.request({ hostname: "127.0.0.1", port, path: p, method, headers: Object.assign({ "x-test-user": String(userId) }, payload ? { "content-type": "application/json", "content-length": payload.length } : {}) }, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => resolve({ status: res.statusCode, json: JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") }));
    });
    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
  try { await fn(call); } finally { await new Promise((r) => server.close(r)); }
}

before(async () => { db = await open(); });
after(async () => {
  clearStripeEnv();
  try { if (db && db.close) await db.close(); } catch (_) {}
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch (_) {}
});

describe("1. founding auto-roll: consent and checkout", () => {
  test("founding terms + consent text state $4.99/mo, auto-renewal monthly from the free-Plus end date, and how to cancel", () => {
    const now = Date.parse("2026-12-09T12:00:00Z");
    const end = Date.parse("2027-03-09T19:00:00Z");
    const t = sub.termsFor("founding_monthly", { trialEnd: end, now });
    assert.equal(t.price, "$4.99");
    assert.match(t.consent, /^I agree to add my card now\. Starting March 9, 2027, my Raveheart\+ membership will cost \$4\.99\/mo \(plus any sales tax\) and renew automatically every month until I cancel\./);
    assert.match(t.consent, /Nothing is charged before March 9, 2027\./);
    assert.match(t.consent, /Settings > Membership > Cancel membership; if I cancel before March 9, 2027, I won't be charged\./);
    assert.match(t.text, /Free until March 9, 2027/);
    assert.ok(t.text.endsWith("Consent: " + t.consent), "the consent words are part of the logged terms text and hash");
    assert.equal(t.version, sub.SUBSCRIPTION_TERMS_VERSION);
    // Regular plans keep the existing consent words and no trial.
    const m = sub.termsFor("plus_monthly", { now });
    assert.equal(m.trial, null);
    assert.equal(m.consent, "I agree to these terms, including automatic renewal at $7.99 every month until I cancel.");
  });

  test("checkout: unticked box refused; card on free Plus uses trial_end = plus_until at the existing founding price and logs consent for that session", async () => {
    setStripeEnv();
    const stripe = fakeStripe();
    billing.setStripeFactory(() => stripe);
    const until = new Date(Date.now() + 30 * DAY).toISOString();
    const f = await user("fcard", { is_founder: 1, founding_number: 7, plus_until: until, subscription: "plus" });
    try {
      await withServer({}, async (call) => {
        const no = await call("POST", "/api/billing/checkout", f.id, { plan: "founding", interval: "founding" });
        assert.equal(no.status, 400);
        assert.equal(no.json.code, "consent_required");
        assert.match(no.json.terms.consent, /\$4\.99\/mo/);
        assert.equal(stripe.calls.filter((c) => c[0] === "create").length, 0, "no Stripe session without consent");

        const terms = await call("GET", "/api/billing/terms?plan=founding&interval=founding", f.id);
        assert.equal(terms.status, 200);
        assert.equal(terms.json.blocked, undefined);
        assert.ok(terms.json.terms.trial);

        const ok = await call("POST", "/api/billing/checkout", f.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(ok.status, 200);
        const [, params] = stripe.calls.find((c) => c[0] === "create");
        assert.equal(params.mode, "subscription");
        assert.equal(params.line_items[0].price, PRICE.founding_monthly, "existing founding price id, nothing created");
        assert.equal(params.subscription_data.trial_end, Math.floor(Date.parse(until) / 1000));
        assert.equal(params.subscription_data.trial_period_days, undefined);
        assert.equal(params.payment_method_collection, "always");
        assert.equal(params.automatic_tax, undefined, "STRIPE_TAX unset = no tax params");
        assert.equal(params.billing_address_collection, undefined);
        const consent = await db.prepare(`SELECT * FROM subscription_consents WHERE user_id=? ORDER BY id DESC`).get(f.id);
        assert.equal(consent.checkout_session_id, ok.json.id);
        assert.equal(consent.plan_key, "founding_monthly");
        assert.match(consent.terms_text, /Consent: I agree to add my card now\. Starting .+\$4\.99\/mo/);
        assert.equal(plusPlans.PLANS.founding_monthly.amount, 4.99, "price unchanged");
      });
    } finally { clearStripeEnv(); }
  });

  test("checkout stays closed while STRIPE_CHECKOUT=off", async () => {
    setStripeEnv({ STRIPE_CHECKOUT: "off" });
    const stripe = fakeStripe();
    billing.setStripeFactory(() => stripe);
    const f = await user("fclosed", { is_founder: 1, plus_until: new Date(Date.now() + 30 * DAY).toISOString() });
    try {
      await withServer({}, async (call) => {
        const r = await call("POST", "/api/billing/checkout", f.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(r.status, 503);
        assert.equal(r.json.code, "billing_disabled");
        assert.equal(stripe.calls.length, 0);
      });
    } finally { clearStripeEnv(); }
  });

  test("too close to the end, or already subscribed, cannot add a card", async () => {
    setStripeEnv();
    const stripe = fakeStripe();
    billing.setStripeFactory(() => stripe);
    const close = await user("fclose", { is_founder: 1, plus_until: new Date(Date.now() + 3.5 * DAY).toISOString() });
    const six = await user("fsix", { is_founder: 1, plus_until: new Date(Date.now() + 6 * DAY).toISOString() });
    const sixNotified = await user("fsixok", { is_founder: 1, plus_until: new Date(Date.now() + 6 * DAY).toISOString() });
    await db.prepare(`INSERT INTO subscription_notices (user_id, kind, period_key, channel, status, sent_at) VALUES (?,?,?,?,?,?)`).run(sixNotified.id, "founding_7day", sub.endKey(Date.parse(sixNotified.plus_until)), "email", "sent", new Date().toISOString());
    const subbed = await user("fsub", { is_founder: 1, plus_until: new Date(Date.now() + 30 * DAY).toISOString(), stripe_subscription_id: "sub_x", subscription_status: "trialing" });
    try {
      await withServer({}, async (call) => {
        let r = await call("POST", "/api/billing/checkout", close.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(r.status, 400); assert.equal(r.json.code, "free_plus_ending");
        const t = await call("GET", "/api/billing/terms?plan=founding&interval=founding", close.id);
        assert.equal(t.json.blocked.code, "free_plus_ending");
        r = await call("POST", "/api/billing/checkout", six.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(r.status, 400, "under 7 days without the 7-day notice");
        r = await call("POST", "/api/billing/checkout", sixNotified.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(r.status, 200, "under 7 days is fine once the 7-day notice went out");
        r = await call("POST", "/api/billing/checkout", subbed.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(r.status, 409); assert.equal(r.json.code, "already_subscribed");
        assert.equal(stripe.calls.filter((c) => c[0] === "create").length, 1);
      });
    } finally { clearStripeEnv(); }
  });

  test("if the consent can't be logged, the Stripe session is expired and no link is returned", async () => {
    setStripeEnv();
    const stripe = fakeStripe();
    billing.setStripeFactory(() => stripe);
    const f = await user("fnolog", { is_founder: 1, plus_until: new Date(Date.now() + 30 * DAY).toISOString() });
    const brokenDb = {
      driver: db.driver,
      prepare: (sql) => {
        if (/INSERT INTO subscription_consents/.test(sql)) return { run: async () => { throw new Error("db down"); } };
        return db.prepare(sql);
      },
    };
    try {
      await withServer({}, async (call) => {
        const r = await call("POST", "/api/billing/checkout", f.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(r.status, 500);
        assert.equal(r.json.url, undefined);
        assert.ok(stripe.calls.some((c) => c[0] === "expire"));
      }, () => brokenDb);
    } finally { clearStripeEnv(); }
  });

  test("webhook: a card trial with no logged consent for its session is canceled and the admin alerted; with consent it confirms", async () => {
    setStripeEnv();
    const end = Math.floor((Date.now() + 30 * DAY) / 1000);
    const stripe = fakeStripe({ trialEnd: end });
    billing.setStripeFactory(() => stripe);
    const mail = fakeMail();
    const env = { REPORT_ALERT_EMAIL: "alerts@example.com", KANDI_PUBLIC_URL: "https://kandi.example" };
    const config = billing.getConfig();
    try {
      const a = await user("whnoconsent", { is_founder: 1 });
      const evA = { type: "checkout.session.completed", data: { object: { id: "cs_none", mode: "subscription", customer: "cus_a", subscription: "sub_a", payment_status: "no_payment_required", metadata: { userId: String(a.id), plan: "founding", priceKey: "founding_monthly" } } } };
      const resA = await billing.handleStripeEvent(db, evA, config);
      await billing.afterStripeEvent(db, evA, resA, config, { env, mail });
      assert.deepEqual(stripe.calls.find((c) => c[0] === "cancel").slice(0, 2), ["cancel", "sub_a"]);
      const rowA = await db.prepare(`SELECT * FROM users WHERE id=?`).get(a.id);
      assert.equal(rowA.subscription_status, "canceled");
      assert.ok(mail.sent.some((m) => m.to === "alerts@example.com" && /no logged consent/.test(m.subject)));
      assert.equal(mail.sent.filter((m) => m.to === a.email).length, 0);

      const b = await user("whconsent", { is_founder: 1 });
      const t = sub.termsFor("founding_monthly", { trialEnd: end * 1000 });
      await sub.recordConsent(db, { user: b, terms: t, req: null, sessionId: "cs_ok" });
      const evB = { type: "checkout.session.completed", data: { object: { id: "cs_ok", mode: "subscription", customer: "cus_b", subscription: "sub_b", payment_status: "no_payment_required", metadata: { userId: String(b.id), plan: "founding", priceKey: "founding_monthly" } } } };
      const resB = await billing.handleStripeEvent(db, evB, config);
      await billing.afterStripeEvent(db, evB, resB, config, { env, mail });
      const rowB = await db.prepare(`SELECT * FROM users WHERE id=?`).get(b.id);
      assert.equal(rowB.subscription_status, "trialing", "Stripe's real status is kept so the trial notices see it");
      assert.equal(rowB.sub_trial_end, new Date(end * 1000).toISOString());
      assert.equal(stripe.calls.filter((c) => c[0] === "cancel").length, 1);
      assert.ok(mail.sent.some((m) => m.to === b.email && /subscription: terms and how to cancel/.test(m.subject)));
    } finally { clearStripeEnv(); }
  });
});

describe("1. founding auto-roll: notices and the no-convert safeguard", () => {
  const env = { REPORT_ALERT_EMAIL: "alerts@example.com" };
  const now = Date.parse("2026-12-10T12:00:00Z");

  test("no card: 7-day notice (price, date, how to add a card) only while checkout is open, once; never any Stripe call", async () => {
    const mail = fakeMail();
    const stripe = fakeStripe();
    const f = await user("nocard", { is_founder: 1, plus_until: new Date(now + 8 * DAY).toISOString() });
    const far = await user("nocardfar", { is_founder: 1, plus_until: new Date(now + 20 * DAY).toISOString() });
    let r = await sub.runNoticeSweep(db, { now, mail, env, stripe, checkoutOpen: false });
    assert.equal(mail.sent.filter((m) => m.to === f.email).length, 0, "STRIPE_CHECKOUT closed: nothing sent");
    r = await sub.runNoticeSweep(db, { now, mail, env, stripe, checkoutOpen: true });
    const got = mail.sent.filter((m) => m.to === f.email);
    assert.equal(got.length, 1);
    assert.equal(got[0].subject, "Your free Raveheart+ ends December 18, 2026");
    assert.match(got[0].text, /You haven't added a card, so nothing will be charged/);
    assert.match(got[0].text, /founding rate of \$4\.99\/mo \(plus any sales tax\)/);
    assert.match(got[0].text, /Add a card: https:\/\/raveheart\.app\/\?open=upgrade/);
    assert.match(got[0].text, /Cancel membership/);
    assert.equal(mail.sent.filter((m) => m.to === far.email).length, 0);
    assert.ok(r.founding >= 1);
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail, env, stripe, checkoutOpen: true });
    assert.equal(mail.sent.filter((m) => m.to === f.email).length, 1, "once per free period");
    assert.equal(stripe.calls.length, 0);
  });

  test("no card and the 7-day notice missed: admin alert only, no charge possible", async () => {
    const mail = fakeMail();
    const stripe = fakeStripe();
    const f = await user("nocardlate", { is_founder: 1, plus_until: new Date(now + 6 * DAY).toISOString() });
    await sub.runNoticeSweep(db, { now, mail, env, stripe, checkoutOpen: true });
    assert.equal(mail.sent.filter((m) => m.to === f.email).length, 0);
    const alerts = mail.sent.filter((m) => m.to === "alerts@example.com" && new RegExp("member " + f.id + " ").test(m.text));
    assert.equal(alerts.length, 1);
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail, env, stripe, checkoutOpen: true });
    assert.equal(mail.sent.filter((m) => m.to === "alerts@example.com" && new RegExp("member " + f.id + " ").test(m.text)).length, 1, "alerted once");
    assert.equal(stripe.calls.length, 0);
  });

  test("card added: 7-day then 3-day notice, each once, and the trial is left to convert", async () => {
    const mail = fakeMail();
    const stripe = fakeStripe();
    const end = now + 8.5 * DAY;
    const c = await user("card", { is_founder: 1, plus_until: new Date(end).toISOString(), stripe_subscription_id: "sub_card", subscription_status: "trialing", sub_price_key: "founding_monthly", sub_trial_end: new Date(Math.floor(end / 1000) * 1000).toISOString() });
    await sub.runNoticeSweep(db, { now, mail, env, stripe, checkoutOpen: false });
    let got = mail.sent.filter((m) => m.to === c.email);
    assert.equal(got.length, 1, "card notices still go out when checkout is closed");
    assert.equal(got[0].subject, "Your free Raveheart+ ends December 18, 2026: $4.99/mo after that");
    assert.match(got[0].text, /You added a card, so on December 18, 2026 your membership automatically renews at your founding rate of \$4\.99\/mo \(plus any sales tax\)/);
    assert.match(got[0].text, /Cancel before December 18, 2026 and you won't be charged/);
    await sub.runNoticeSweep(db, { now: now + 2 * DAY, mail, env, stripe });
    assert.equal(mail.sent.filter((m) => m.to === c.email).length, 1, "nothing between the two notices");
    await sub.runNoticeSweep(db, { now: now + 4 * DAY, mail, env, stripe });
    got = mail.sent.filter((m) => m.to === c.email);
    assert.equal(got.length, 2);
    assert.equal(got[1].subject, "Reminder: your first Raveheart+ charge is on December 18, 2026");
    assert.match(got[1].text, /your card will be charged \$4\.99 \(plus any sales tax\) on December 18, 2026/);
    await sub.runNoticeSweep(db, { now: now + 4 * DAY + 3600e3, mail, env, stripe });
    await sub.runNoticeSweep(db, { now: now + 6 * DAY, mail, env, stripe });
    assert.equal(mail.sent.filter((m) => m.to === c.email).length, 2, "each once");
    assert.equal(stripe.calls.length, 0, "on-time notices: no cancel");
    assert.equal(mail.sent.filter((m) => m.to === "alerts@example.com").length, 0);
  });

  test("the no-card 7-day notice for the same free period counts, so a member who then adds a card isn't emailed twice", async () => {
    const mail = fakeMail();
    const end = now + 8 * DAY;
    const u = await user("thenCard", { is_founder: 1, plus_until: new Date(end).toISOString() });
    await sub.runNoticeSweep(db, { now, mail, env, checkoutOpen: true });
    assert.equal(mail.sent.filter((m) => m.to === u.email).length, 1);
    await db.prepare(`UPDATE users SET stripe_subscription_id='sub_then', subscription_status='trialing', sub_price_key='founding_monthly', sub_trial_end=? WHERE id=?`).run(new Date(Math.floor(end / 1000) * 1000).toISOString(), u.id);
    await sub.runNoticeSweep(db, { now: now + 0.5 * DAY, mail, env, checkoutOpen: true, stripe: fakeStripe() });
    assert.equal(mail.sent.filter((m) => m.to === u.email).length, 1);
  });

  test("3-day notice missed: admin alerted and the trial canceled so it never converts; free Plus is untouched", async () => {
    const mail = fakeMail({ failFirst: 0 });
    const stripe = fakeStripe();
    const end = now + 2.9 * DAY;
    const until = new Date(end).toISOString();
    const c = await user("miss3", { is_founder: 1, plus_until: until, subscription: "plus", stripe_subscription_id: "sub_miss3", subscription_status: "trialing", sub_price_key: "founding_monthly", sub_trial_end: new Date(Math.floor(end / 1000) * 1000).toISOString() });
    await db.prepare(`INSERT INTO subscription_notices (user_id, kind, period_key, channel, status, sent_at) VALUES (?,?,?,?,?,?)`).run(c.id, "trial_7day", sub.endKey(end), "email", "sent", new Date(now - 5 * DAY).toISOString());
    const r = await sub.runNoticeSweep(db, { now, mail, env, stripe });
    assert.equal(r.canceled, 1);
    assert.deepEqual(stripe.calls[0], ["cancel", "sub_miss3", { invoice_now: false, prorate: false }]);
    const row = await db.prepare(`SELECT * FROM users WHERE id=?`).get(c.id);
    assert.equal(row.subscription_status, "canceled");
    assert.equal(row.plus_until, until, "free Plus just ends on its date");
    const memberMail = mail.sent.filter((m) => m.to === c.email);
    assert.equal(memberMail.length, 1, "no late reminder, only the 'you won't be charged' email");
    assert.match(memberMail[0].subject, /^Your free Raveheart\+ ends December 13, 2026: you won't be charged$/);
    assert.match(memberMail[0].text, /you won't be charged\./);
    assert.match(memberMail[0].text, /canceled the paid renewal that was set up with your card/);
    assert.match(memberMail[0].text, /keeps running until December 13, 2026/);
    const alert = mail.sent.filter((m) => m.to === "alerts@example.com");
    assert.equal(alert.length, 1);
    assert.match(alert[0].subject, /trial notice missed, subscription canceled/);
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail, env, stripe });
    assert.equal(stripe.calls.length, 1, "not canceled twice");
    assert.equal(mail.sent.filter((m) => m.to === c.email).length, 1, "member emailed once");
  });

  test("7-day notice missed (card, 6 days left): canceled; a failing cancel sends an URGENT alert once and retries", async () => {
    const mail = fakeMail();
    const end = now + 6 * DAY;
    const c = await user("miss7", { is_founder: 1, plus_until: new Date(end).toISOString(), stripe_subscription_id: "sub_miss7", subscription_status: "trialing", sub_price_key: "founding_monthly", sub_trial_end: new Date(Math.floor(end / 1000) * 1000).toISOString() });
    const broken = fakeStripe({ cancelFails: true });
    await sub.runNoticeSweep(db, { now, mail, env, stripe: broken });
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail, env, stripe: broken });
    const urgent = mail.sent.filter((m) => m.to === "alerts@example.com" && /URGENT/.test(m.subject) && /sub_miss7/.test(m.text));
    assert.equal(urgent.length, 1, "urgent alert once");
    assert.equal(broken.calls.filter((x) => x[0] === "cancel").length, 2, "cancel retried each sweep");
    const ok = fakeStripe();
    await sub.runNoticeSweep(db, { now: now + 7200e3, mail, env, stripe: ok });
    assert.equal(ok.calls.length, 1);
    assert.equal((await db.prepare(`SELECT subscription_status FROM users WHERE id=?`).get(c.id)).subscription_status, "canceled");
    const mm = mail.sent.filter((m) => m.to === c.email);
    assert.equal(mm.length, 1, "member told once, only after the cancel worked");
    assert.match(mm[0].subject, /you won't be charged$/);
  });

  test("no Stripe client at all: still alerts the admin to cancel by hand", async () => {
    const mail = fakeMail();
    const end = now + 2 * DAY;
    await user("nostripe", { is_founder: 1, plus_until: new Date(end).toISOString(), stripe_subscription_id: "sub_nostripe", subscription_status: "trialing", sub_price_key: "founding_monthly", sub_trial_end: new Date(Math.floor(end / 1000) * 1000).toISOString() });
    await sub.runNoticeSweep(db, { now, mail, env, stripe: null });
    assert.ok(mail.sent.some((m) => m.to === "alerts@example.com" && /URGENT/.test(m.subject) && /sub_nostripe/.test(m.text)));
  });
});

describe("2. renewal reminder 60-30 days, retries, admin alert", () => {
  const env = { REPORT_ALERT_EMAIL: "alerts@example.com" };
  const now = Date.parse("2026-12-10T12:00:00Z");

  test("sent anywhere from 60 to 30 days out for 3/6/12-month plans, not at 61 or for monthly", async () => {
    const mail = fakeMail();
    const at = async (name, key, days) => user(name, { subscription_status: "active", sub_price_key: key, sub_period_end: new Date(now + days * DAY).toISOString() });
    const u59 = await at("r59", "plus_3mo", 59);
    const u45 = await at("r45", "plus_6mo", 45);
    const u31 = await at("r31", "plus_yearly", 30.5);
    const u61 = await at("r61", "plus_yearly", 61);
    const m = await at("rm", "plus_monthly", 40);
    await sub.runNoticeSweep(db, { now, mail, env });
    const n = (u) => mail.sent.filter((x) => x.to === u.email).length;
    assert.equal(n(u59), 1); assert.equal(n(u45), 1); assert.equal(n(u31), 1);
    assert.equal(n(u61), 0); assert.equal(n(m), 0);
    await sub.runNoticeSweep(db, { now: now + DAY, mail, env });
    assert.equal(n(u59), 1, "idempotent: never twice");
    assert.equal(n(u61), 1, "61 -> 60 days: now inside the window");
    assert.equal(mail.sent.filter((x) => x.to === "alerts@example.com").length, 0);
  });

  test("a failed send is retried on later sweeps inside the window", async () => {
    const mail = fakeMail({ failFirst: 2 });
    const u = await user("rretry", { subscription_status: "active", sub_price_key: "plus_6mo", sub_period_end: new Date(now + 50 * DAY).toISOString() });
    await sub.runNoticeSweep(db, { now, mail, env });
    await sub.runNoticeSweep(db, { now: now + DAY, mail, env });
    assert.equal(mail.sent.filter((x) => x.to === u.email).length, 0);
    await sub.runNoticeSweep(db, { now: now + 10 * DAY, mail, env });
    assert.equal(mail.sent.filter((x) => x.to === u.email).length, 1);
    const row = await db.prepare(`SELECT status FROM subscription_notices WHERE user_id=? AND kind='renewal'`).get(u.id);
    assert.equal(row.status, "sent");
  });

  test("not sent by 30 days: admin alerted once; no alert once sent or when cancelling", async () => {
    const mail = fakeMail();
    const late = await user("rlate", { subscription_status: "active", sub_price_key: "plus_yearly", sub_period_end: new Date(now + 29 * DAY).toISOString() });
    const cx = await user("rcx", { subscription_status: "active", sub_price_key: "plus_yearly", sub_period_end: new Date(now + 29 * DAY).toISOString(), sub_cancel_at_period_end: 1 });
    await sub.runNoticeSweep(db, { now, mail, env });
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail, env });
    const alerts = mail.sent.filter((x) => x.to === "alerts@example.com");
    assert.equal(alerts.filter((a) => a.text.includes("member " + late.id + " ")).length, 1);
    assert.match(alerts[0].subject, /renewal notice not sent/);
    assert.equal(alerts.filter((a) => a.text.includes("member " + cx.id + " ")).length, 0);
    assert.equal(mail.sent.filter((x) => x.to === late.email).length, 0, "no late renewal email");
  });

  test("exported windows match the approved spec", () => {
    assert.deepEqual(sub.RENEWAL_NOTICE, { min: 30, max: 60 });
    assert.equal(sub.TRIAL_NOTICE.final.deadline, 3);
    assert.equal(sub.TRIAL_NOTICE.first.deadline, 7);
  });
});

describe("3. refunds and regular Plus unchanged", () => {
  test("regular Plus checkout has no trial; 3-business-day window unchanged", async () => {
    setStripeEnv();
    const stripe = fakeStripe();
    billing.setStripeFactory(() => stripe);
    const u = await user("regular", {});
    try {
      await withServer({}, async (call) => {
        const r = await call("POST", "/api/billing/checkout", u.id, { plan: "plus", interval: "monthly", consent: true });
        assert.equal(r.status, 200);
        const [, p] = stripe.calls.find((c) => c[0] === "create");
        assert.equal(p.subscription_data.trial_end, undefined);
        assert.equal(p.subscription_data.trial_period_days, undefined);
      });
    } finally { clearStripeEnv(); }
    assert.equal(sub.cancelWindowEnd("2026-12-04T20:00:00Z"), "2026-12-10T08:00:00.000Z");
  });
});

describe("4. STRIPE_TAX", () => {
  test("off by default; on adds automatic_tax, billing address collection, and customer address update", async () => {
    assert.equal(billing.taxEnabled({}), false);
    assert.equal(billing.getConfig({}).tax, false);
    assert.equal(billing.taxEnabled({ STRIPE_TAX: "off" }), false);
    assert.equal(billing.taxEnabled({ STRIPE_TAX: "on" }), true);
    setStripeEnv({ STRIPE_TAX: "on" });
    const stripe = fakeStripe();
    billing.setStripeFactory(() => stripe);
    const fresh = await user("taxnew", {});
    const known = await user("taxknown", { stripe_customer_id: "cus_known" });
    try {
      await withServer({}, async (call) => {
        await call("POST", "/api/billing/checkout", fresh.id, { plan: "plus", interval: "yearly", consent: true });
        await call("POST", "/api/billing/checkout", known.id, { plan: "plus", interval: "monthly", consent: true });
        const created = stripe.calls.filter((c) => c[0] === "create").map((c) => c[1]);
        assert.deepEqual(created[0].automatic_tax, { enabled: true });
        assert.equal(created[0].billing_address_collection, "required");
        assert.equal(created[0].customer_update, undefined);
        assert.deepEqual(created[1].customer_update, { address: "auto" });
      });
    } finally { clearStripeEnv(); }
    const t = sub.termsFor("plus_yearly");
    assert.match(t.text, /plus any sales tax/);
  });

  test("render.yaml does not set STRIPE_TAX or turn STRIPE_CHECKOUT on", () => {
    const y = fs.readFileSync(path.join(__dirname, "..", "render.yaml"), "utf8");
    assert.doesNotMatch(y, /STRIPE_TAX/);
  });
});

describe("5. paywall Privacy link, /terms and /pricing wording", () => {
  test("paywall shows Terms, Refund policy and Privacy, and the founding consent box links all three", () => {
    const js = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    assert.match(js, /<a href="\/terms#subscriptions" target="_blank" rel="noopener">Terms<\/a> · <a href="\/refund-policy" target="_blank" rel="noopener">Refund policy<\/a> · <a href="\/privacy" target="_blank" rel="noopener">Privacy<\/a>/);
    assert.match(js, /data-testid="sub-consent-links">\$\{policyLinks\}/);
    assert.match(js, /data-testid="sub-consent" \$\{agreed \? "checked" : ""\}/, "the box is unticked until the member ticks it");
  });

  test("/terms reminder sentence matches the 7-day and 3-day notices and the 60-30 day renewal window", () => {
    const html = fs.readFileSync(path.join(__dirname, "..", "public", "terms.html"), "utf8");
    assert.ok(html.includes("We email you at least 7 days before a founding members’ free Raveheart+ period ends and again at least 3 days before it ends, 30 to 60 days before a 3-month, 6-month, or yearly plan renews, and at least once a year for every plan."));
    assert.doesNotMatch(html, /free trial longer than a month/);
    assert.match(html, /Last updated December 10, 2026\./);
    assert.equal(require("../src/terms").TERMS_VERSION, "2026-12-10");
  });

  test("/pricing founding paragraph follows the checkout switch and never offers a card while checkout is closed", () => {
    const closed = policyPages.render("pricing.html", false, { STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_PRICE_IDS: JSON.stringify(PRICE), STRIPE_CHECKOUT: "off" });
    const unset = policyPages.render("pricing.html", false, {});
    const openHtml = policyPages.render("pricing.html", false, { STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_PRICE_IDS: JSON.stringify(PRICE) });
    for (const h of [closed, unset]) {
      assert.match(h, /isn’t available yet, because website checkout isn’t open/);
      assert.doesNotMatch(h, /until 4 days before/);
      assert.doesNotMatch(h, /checkout-(open|closed)/);
      assert.match(h, /they end on their own with no charge/);
    }
    assert.match(openHtml, /you can add a card at the founding rate of \$4\.99\/mo \(plus any sales tax\) until 4 days before your free Plus ends/);
    assert.match(openHtml, /we email you again at least 3 days before the first charge/);
    assert.match(openHtml, /we cancel the renewal, so your free Plus just ends and you’re not charged/);
    assert.doesNotMatch(openHtml, /isn’t available yet/);
    assert.doesNotMatch(openHtml, /checkout-(open|closed)/);
    assert.match(openHtml, /Last updated December 9, 2026/);
  });

  test("/pricing: founders keep $4.99 if they resubscribe, in both versions; no 'regular prices apply' line", () => {
    const closed = policyPages.render("pricing.html", false, {});
    const openHtml = policyPages.render("pricing.html", false, { STRIPE_SECRET_KEY: "sk_test_fixture", STRIPE_PRICE_IDS: JSON.stringify(PRICE) });
    assert.match(closed, /Founding members keep the \$4\.99\/mo rate if they cancel and later resubscribe\./);
    assert.match(openHtml, /founding members keep the \$4\.99\/mo rate if they cancel and later resubscribe\./);
    for (const h of [closed, openHtml, fs.readFileSync(path.join(__dirname, "..", "public", "pricing.html"), "utf8"), fs.readFileSync(path.join(__dirname, "..", "public", "terms.html"), "utf8")]) {
      assert.doesNotMatch(h, /regular prices above apply/);
      assert.doesNotMatch(h, /unless we say otherwise/);
    }
    // the code still lets a founder back in at the founding price
    assert.equal(plusPlans.foundingRateEligible({ is_founder: 1 }), true);
  });

  test("paywall banner: no 'applied automatically'; free Plus ends on its own unless they add a card and agree; card line only when checkout is open", () => {
    const js = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    assert.doesNotMatch(js, /applied automatically/);
    assert.match(js, /It ends on its own, with no charge, unless you add a card and agree to the terms\./);
    assert.match(js, /Adding a card to keep Plus at your founding rate of .* isn't available yet\./);
    assert.match(js, /canBuy\s*\n?\s*\? "It ends on its own, with no charge, unless/);
    assert.match(js, /keep it if you cancel and come back/);
  });
});

describe("follow-ups: referral months, auto-cancel email, no-end-date fallback", () => {
  const env = { REPORT_ALERT_EMAIL: "alerts@example.com", KANDI_PUBLIC_URL: "https://raveheart.app" };

  async function cardMember(name, endMs, extra = {}) {
    const iso = new Date(Math.floor(endMs / 1000) * 1000).toISOString();
    return user(name, Object.assign({ is_founder: 1, plus_until: iso, stripe_subscription_id: "sub_" + name, subscription_status: "trialing", subscription: "plus", sub_price_key: "founding_monthly", sub_trial_end: iso }, extra));
  }
  const rowOf = (id) => db.prepare(`SELECT * FROM users WHERE id=?`).get(id);

  test("4. referral months after a card: Stripe trial_end moves to the new free-Plus end; no proration; old date's notice log set aside; fresh 7-day and 3-day notices for the new date", async () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const oldEnd = now + 8 * DAY;
    const u = await cardMember("refx", oldEnd);
    const oldKey = sub.endKey(oldEnd);
    await db.prepare(`INSERT INTO subscription_notices (user_id, kind, period_key, channel, status, sent_at) VALUES (?,?,?,?,?,?)`).run(u.id, "trial_7day", oldKey, "email", "sent", new Date(now).toISOString());
    // referral reward adds a month
    const newEnd = Math.floor(Date.parse("2027-01-10T12:00:00Z") / 1000) * 1000;
    await db.prepare(`UPDATE users SET plus_until=? WHERE id=?`).run(new Date(newEnd).toISOString(), u.id);
    const stripe = fakeStripe();
    const r = await sub.syncTrialToFreePlus(db, u.id, { now, stripe, env, mail: fakeMail() });
    assert.equal(r.changed, true);
    const upd = stripe.calls.find((c) => c[0] === "update");
    assert.deepEqual(upd.slice(1), ["sub_refx", { trial_end: newEnd / 1000, proration_behavior: "none" }]);
    const row = await rowOf(u.id);
    assert.equal(row.sub_trial_end, new Date(newEnd).toISOString());
    const notices = await db.prepare(`SELECT kind, period_key FROM subscription_notices WHERE user_id=?`).all(u.id);
    assert.deepEqual(notices.map((n) => n.period_key), [oldKey + "|superseded"], "old per-period log set aside, not reused");
    // fresh notices for the new date
    const mail = fakeMail();
    await sub.runNoticeSweep(db, { now: newEnd - 8 * DAY, mail, env, stripe });
    assert.equal(mail.sent.filter((m) => m.to === u.email && /January 10, 2027/.test(m.subject)).length, 1, "new 7-day notice");
    await sub.runNoticeSweep(db, { now: newEnd - 4 * DAY, mail, env, stripe });
    assert.equal(mail.sent.filter((m) => m.to === u.email && /Reminder: your first Raveheart\+ charge is on January 10, 2027/.test(m.subject)).length, 1, "new 3-day notice");
    assert.equal(stripe.calls.filter((c) => c[0] === "cancel" && c[1] === "sub_refx").length, 0);
  });

  test("4. the Stripe update call is trial_end in seconds with no proration; addPlusMonths triggers it", async () => {
    const calls = [];
    const stripe = { subscriptions: { update: async (id, p) => { calls.push([id, p]); return { id }; }, cancel: async () => { throw new Error("no cancel expected"); } } };
    const now = Date.now();
    const u = await cardMember("refhook", now + 30 * DAY);
    const referrals = require("../src/referrals");
    const billingMod = require("../src/stripe-billing");
    billingMod.setStripeFactory(() => stripe);
    process.env.STRIPE_SECRET_KEY = "sk_test_fixture_not_real";
    process.env.STRIPE_PRICE_IDS = JSON.stringify(PRICE);
    try {
      const until = await referrals.addPlusMonths(db, u.id, 1);
      assert.equal(calls.length, 1);
      assert.equal(calls[0][0], "sub_refhook");
      assert.equal(calls[0][1].trial_end, Math.floor(Date.parse(until) / 1000));
      assert.equal(calls[0][1].proration_behavior, "none");
      assert.equal((await rowOf(u.id)).sub_trial_end, new Date(Math.floor(Date.parse(until) / 1000) * 1000).toISOString());
    } finally { clearStripeEnv(); }
  });

  test("4. a member without a card or trial isn't touched by referral months", async () => {
    const stripe = fakeStripe();
    const u = await user("refnocard", { is_founder: 1, plus_until: new Date(Date.now() + 30 * DAY).toISOString() });
    const r = await sub.syncTrialToFreePlus(db, u.id, { stripe, env, mail: fakeMail() });
    assert.equal(r.skipped, true);
    assert.equal(stripe.calls.length, 0);
  });

  test("4. extension fails: admin alerted, trial canceled (never charged early), member emailed; retried by the sweep if the cancel fails too", async () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const newEnd = now + 40 * DAY;
    const u = await cardMember("reffail", now + 20 * DAY);
    await db.prepare(`UPDATE users SET plus_until=? WHERE id=?`).run(new Date(newEnd).toISOString(), u.id);
    const mail = fakeMail();
    const failing = { calls: [], subscriptions: {
      update: async () => { const e = new Error("x"); e.type = "StripeAPIError"; e.statusCode = 500; throw e; },
      cancel: async (id) => { failing.calls.push(["cancel", id]); return { id }; } } };
    const r = await sub.syncTrialToFreePlus(db, u.id, { now, stripe: failing, env, mail });
    assert.equal(r.canceled, true);
    assert.equal((await rowOf(u.id)).subscription_status, "canceled");
    assert.ok(mail.sent.some((m) => m.to === "alerts@example.com" && /couldn't be extended, subscription canceled/.test(m.subject)));
    const mm = mail.sent.filter((m) => m.to === u.email);
    assert.equal(mm.length, 1);
    assert.match(mm[0].text, /keeps running until/);
    assert.match(mm[0].text, new RegExp(sub.endKey(newEnd) ? "January 19, 2027" : ""));

    // cancel also failing: URGENT alert once, hourly retry, status not changed
    const u2 = await cardMember("reffail2", now + 20 * DAY);
    await db.prepare(`UPDATE users SET plus_until=? WHERE id=?`).run(new Date(newEnd).toISOString(), u2.id);
    const mail2 = fakeMail();
    const broken = { subscriptions: { update: async () => { throw new Error("x"); }, cancel: async () => { const e = new Error("y"); e.statusCode = 500; throw e; } } };
    await sub.runNoticeSweep(db, { now, mail: mail2, env, stripe: broken });
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail: mail2, env, stripe: broken });
    assert.equal(mail2.sent.filter((m) => m.to === "alerts@example.com" && /URGENT/.test(m.subject) && /sub_reffail2/.test(m.text)).length, 1);
    assert.equal((await rowOf(u2.id)).subscription_status, "trialing");
    assert.equal(mail2.sent.filter((m) => m.to === u2.email).length, 0, "no member email until the cancel worked");
  });

  test("4. the hourly sweep also catches a trial whose free Plus was extended some other way", async () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const u = await cardMember("refsweep", now + 30 * DAY);
    const newEnd = Math.floor((now + 60 * DAY) / 1000) * 1000;
    await db.prepare(`UPDATE users SET plus_until=? WHERE id=?`).run(new Date(newEnd).toISOString(), u.id);
    const calls = [];
    const stripe = { subscriptions: { update: async (id, p) => { if (id === "sub_refsweep") calls.push(p.trial_end); return {}; } } };
    const r = await sub.runNoticeSweep(db, { now, mail: fakeMail(), env, stripe });
    assert.deepEqual(calls, [newEnd / 1000]);
    assert.equal((await rowOf(u.id)).sub_trial_end, new Date(newEnd).toISOString());
    assert.equal(r.canceled, 0);
  });

  test("5. auto-cancel from a missed notice emails the member once (subject and body)", async () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const u = await cardMember("autocx", now + 2 * DAY);
    const mail = fakeMail();
    await sub.runNoticeSweep(db, { now, mail, env, stripe: fakeStripe() });
    await sub.runNoticeSweep(db, { now: now + 3600e3, mail, env, stripe: fakeStripe() });
    const mm = mail.sent.filter((m) => m.to === u.email);
    assert.equal(mm.length, 1);
    assert.equal(mm[0].subject, "Your free Raveheart+ ends December 12, 2026: you won't be charged");
    assert.match(mm[0].text, /^Your free Raveheart\+ ends on December 12, 2026, and you won't be charged\./m);
    assert.match(mm[0].text, /We couldn't send you every reminder we promised before your first charge, so we canceled the paid renewal that was set up with your card\. Nothing will be charged\./);
  });

  test("6. no free-Plus end date: 90 days from the claim; no claim date: 90 days from now; never charged immediately", async () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const claim = "2026-11-01T00:00:00.000Z";
    const a = sub.freePlusEnd({ is_founder: 1, plus_until: null, created_at: claim }, now);
    assert.equal(a.fallback, true);
    assert.equal(a.end, Date.parse(claim) + 90 * DAY);
    const b = sub.freePlusEnd({ is_beta: 1, plus_until: "", beta_at: "2026-12-01T00:00:00.000Z", created_at: "2026-01-01" }, now);
    assert.equal(b.end, Date.parse("2026-12-01T00:00:00.000Z") + 90 * DAY, "beta claim = beta_at");
    const c = sub.freePlusEnd({ is_founder: 1, plus_until: null, created_at: null }, now);
    assert.equal(c.end, now + 90 * DAY);
    const old = sub.freePlusEnd({ is_founder: 1, plus_until: null, created_at: "2026-01-01T00:00:00Z" }, now);
    assert.equal(old.end, now + 90 * DAY, "claim + 90 already past: 90 days from now");
    assert.equal(sub.freePlusEnd({ is_founder: 1, plus_until: "2026-11-01T00:00:00Z" }, now).end, null, "a real past end date still means free Plus is over");
  });

  test("6. fallback date reaches Stripe, the consent box and the logged consent; the 7-day and 3-day rules still apply", async () => {
    setStripeEnv();
    const stripe = fakeStripe();
    billing.setStripeFactory(() => stripe);
    const claim = new Date(Date.now() - 20 * DAY).toISOString();
    const f = await user("fnodate", { is_founder: 1, plus_until: null, created_at: claim });
    const expectEnd = Date.parse(claim) + 90 * DAY;
    const tooClose = await user("fnodate2", { is_founder: 1, plus_until: null, created_at: new Date(Date.now() - 87 * DAY).toISOString() });
    try {
      await withServer({}, async (call) => {
        const t = await call("GET", "/api/billing/terms?plan=founding&interval=founding", f.id);
        assert.equal(t.json.blocked, undefined);
        assert.equal(t.json.terms.trial.endsAt, new Date(expectEnd).toISOString());
        const ok = await call("POST", "/api/billing/checkout", f.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(ok.status, 200);
        const [, p] = stripe.calls.find((c) => c[0] === "create");
        assert.equal(p.subscription_data.trial_end, Math.floor(expectEnd / 1000));
        const consent = await db.prepare(`SELECT * FROM subscription_consents WHERE user_id=?`).get(f.id);
        const d = sub.termsFor("founding_monthly", { trialEnd: expectEnd });
        assert.ok(consent.terms_text.includes(d.consent.match(/Starting ([A-Za-z]+ \d+, \d+)/)[1]), "the real date is in the logged consent");
        // 3 days left on the fallback date: still refused (4-day floor), never charged now
        const no = await call("POST", "/api/billing/checkout", tooClose.id, { plan: "founding", interval: "founding", consent: true });
        assert.equal(no.status, 400);
        assert.equal(no.json.code, "free_plus_ending");
        assert.equal(stripe.calls.filter((c) => c[0] === "create").length, 1);
      });
    } finally { clearStripeEnv(); }
  });

  test("6. a member who added a card on the fallback date gets the 7-day and 3-day emails with that date", async () => {
    const now = Date.parse("2026-12-10T12:00:00Z");
    const end = Math.floor((now + 8 * DAY) / 1000) * 1000;
    const u = await user("fbmail", { is_founder: 1, plus_until: null, stripe_subscription_id: "sub_fb", subscription_status: "trialing", sub_price_key: "founding_monthly", sub_trial_end: new Date(end).toISOString() });
    const mail = fakeMail();
    await sub.runNoticeSweep(db, { now, mail, env, stripe: fakeStripe() });
    await sub.runNoticeSweep(db, { now: now + 4 * DAY, mail, env, stripe: fakeStripe() });
    const got = mail.sent.filter((m) => m.to === u.email);
    assert.equal(got.length, 2);
    assert.match(got[0].subject, /December 18, 2026/);
    assert.match(got[1].subject, /charge is on December 18, 2026/);
  });
});
