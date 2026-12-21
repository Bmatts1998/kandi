"use strict";

/**
 * Raveheart+ website billing via Stripe Checkout (subscription mode).
 * Disabled until STRIPE_SECRET_KEY and STRIPE_PRICE_IDS are set.
 * Never expose Stripe or any outside-payment link inside the iOS or Android Capacitor apps.
 * Never log secrets or raw key material.
 */

const crypto = require("crypto");
const plusPlans = require("./plus-plans");
const iap = require("./iap");
const subCompliance = require("./subscription-compliance");
const mailer = require("./email");

const ACTIVE_STATUSES = new Set(["active", "trialing"]);
const KEEP_STATUSES = new Set(["active", "trialing", "past_due", "paused"]);
const DEFAULT_INTERVALS = ["monthly", "3mo", "6mo", "yearly"];

function parsePriceIds(raw) {
  if (!raw) return {};
  const text = String(raw).trim();
  if (!text) return {};
  let obj = null;
  if (text.startsWith("{")) {
    try { obj = JSON.parse(text); } catch (_) { obj = null; }
  }
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    obj = {};
    for (const part of text.split(/[,;\n]+/)) {
      const bit = part.trim();
      if (!bit) continue;
      const i = bit.indexOf(":");
      if (i <= 0) continue;
      obj[bit.slice(0, i).trim()] = bit.slice(i + 1).trim();
    }
  }
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = String(k || "").trim();
    const val = String(v || "").trim();
    if (key && val) out[key] = val;
  }
  return out;
}

// Website checkout switch. STRIPE_CHECKOUT=off closes NEW website purchases only
// (Dec 7, 2026: off until Stripe approves the account). Stripe keys stay in place,
// so webhooks, the customer portal, online cancellation/refunds and the
// subscription emails keep working for existing subscribers.
// Turn checkout back on: set STRIPE_CHECKOUT=on (or remove it) on Render.
function checkoutOpen(env = process.env) {
  return String(env.STRIPE_CHECKOUT || "").trim().toLowerCase() !== "off";
}

// Stripe Tax switch (Boston, Dec 9 2026). OFF by default and not set on Render: Raveheart LLC
// isn't registered for Utah sales tax yet. When STRIPE_TAX=on, Checkout turns on automatic_tax and
// collects the customer's billing address for tax. Price lines keep "plus any sales tax" either way.
function taxEnabled(env = process.env) {
  return ["on", "true", "1", "yes"].includes(String(env.STRIPE_TAX || "").trim().toLowerCase());
}

function getConfig(env = process.env) {
  const secretKey = String(env.STRIPE_SECRET_KEY || "").trim();
  const webhookSecret = String(env.STRIPE_WEBHOOK_SECRET || "").trim();
  const prices = parsePriceIds(env.STRIPE_PRICE_IDS);
  const publicUrl = String(env.KANDI_PUBLIC_URL || env.STRIPE_APP_URL || "").trim().replace(/\/$/, "");
  const hasPrices = Object.keys(prices).length > 0;
  return {
    secretKey,
    webhookSecret,
    prices,
    publicUrl,
    enabled: Boolean(secretKey && hasPrices),
    checkoutOpen: checkoutOpen(env),
    tax: taxEnabled(env),
  };
}

function planKey(plan, interval) {
  return plusPlans.resolvePlanKey(plan, interval);
}

function planFromPriceId(priceId, prices) {
  if (!priceId || !prices) return null;
  for (const [key, id] of Object.entries(prices)) {
    if (id === priceId) {
      if (key.startsWith("vip")) return "vip";
      if (key.startsWith("founding")) return "plus";
      if (key.startsWith("plus")) return "plus";
    }
  }
  return null;
}

function intervalFromPriceKey(key) {
  if (String(key).includes("yearly") || String(key).includes("year")) return "yearly";
  return "monthly";
}

function entitlementForStatus(status) {
  const s = String(status || "").toLowerCase();
  if (KEEP_STATUSES.has(s)) return true;
  return false;
}

function formatMoney(unitAmount, currency) {
  if (unitAmount == null || Number.isNaN(Number(unitAmount))) return null;
  const amount = Number(unitAmount) / 100;
  const cur = String(currency || "usd").toUpperCase();
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: cur }).format(amount);
  } catch (_) {
    return (cur === "USD" ? "$" : cur + " ") + amount.toFixed(2);
  }
}

function verifyStripeSignature(payload, header, secret, toleranceSec = 300) {
  if (!secret) {
    const err = new Error("Webhook secret is not configured.");
    err.code = "webhook_disabled";
    throw err;
  }
  const raw = Buffer.isBuffer(payload) ? payload : Buffer.from(payload || "", "utf8");
  const parts = String(header || "").split(",").map((p) => p.trim());
  let timestamp = "";
  const signatures = [];
  for (const part of parts) {
    const i = part.indexOf("=");
    if (i <= 0) continue;
    const k = part.slice(0, i);
    const v = part.slice(i + 1);
    if (k === "t") timestamp = v;
    if (k === "v1") signatures.push(v);
  }
  if (!timestamp || !signatures.length) {
    const err = new Error("Invalid Stripe-Signature header.");
    err.code = "bad_signature";
    throw err;
  }
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp));
  if (!Number.isFinite(Number(timestamp)) || age > toleranceSec) {
    const err = new Error("Stripe webhook timestamp is outside the allowed tolerance.");
    err.code = "bad_signature";
    throw err;
  }
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${timestamp}.`)
    .update(raw)
    .digest("hex");
  const expectedBuf = Buffer.from(expected, "utf8");
  const ok = signatures.some((sig) => {
    const got = Buffer.from(String(sig), "utf8");
    return got.length === expectedBuf.length && crypto.timingSafeEqual(got, expectedBuf);
  });
  if (!ok) {
    const err = new Error("Stripe webhook signature mismatch.");
    err.code = "bad_signature";
    throw err;
  }
  return true;
}

function foundingTrialDays(user, now = Date.now()) {
  if (!user) return null;
  const until = Date.parse(user.plus_until);
  const left = Number.isFinite(until) ? Math.ceil((until - now) / 86400000) : null;
  if (Number(user.is_founder)) {
    const cap = Number(user.is_beta) ? 366 : plusPlans.FOUNDING_TRIAL_DAYS;
    if (left == null) return cap;
    if (left >= 1) return Math.min(left, cap);
    return null;
  }
  if (Number(user.is_beta)) {
    if (left >= 1) return Math.min(left, 366);
    return null;
  }
  return null;
}

function publicPlans(config, { ios = false, hidePurchases = false, priceDetails = {}, isFounder = false, isBeta = false } = {}) {
  const appleIapOn = Boolean(ios && iap.iapEnabled());
  const hide = appleIapOn ? false : Boolean(ios || hidePurchases);
  const catalog = plusPlans.publicCatalog({
    ios,
    hidePurchases: hide,
    iapEnabled: appleIapOn,
    isFounder,
    isBeta,
    stripePrices: appleIapOn ? {} : priceDetails,
    stripeEnabled: appleIapOn ? false : Boolean(config && config.enabled && config.checkoutOpen !== false),
  });
  if (appleIapOn) {
    return {
      paymentsEnabled: true,
      store: "apple_iap",
      intervals: DEFAULT_INTERVALS,
      catalog,
      plans: {
        plus: { features: catalog.features, offers: catalog.plans },
      },
      founding: catalog.founding,
      yearlyConfirmed: true,
      note: "Subscriptions are billed through your Apple Account via App Store In-App Purchase. Manage or cancel anytime in iOS Settings.",
    };
  }
  if (hide) {
    return {
      paymentsEnabled: false,
      store: ios ? "iap_coming_soon" : "unavailable_in_app",
      intervals: DEFAULT_INTERVALS,
      catalog,
      plans: {
        plus: { features: catalog.features, offers: catalog.plans },
      },
      founding: catalog.founding,
      yearlyConfirmed: true,
      note: ios
        ? "Raveheart+ will be sold through Apple In-App Purchase."
        : "Raveheart+ isn't available to purchase in this version of the app.",
    };
  }
  const paymentsEnabled = Boolean(config && config.enabled && config.checkoutOpen !== false);
  return {
    paymentsEnabled,
    store: paymentsEnabled ? "stripe" : "disabled",
    intervals: DEFAULT_INTERVALS,
    catalog,
    plans: {
      plus: { features: catalog.features, offers: catalog.plans },
    },
    founding: catalog.founding,
    yearlyConfirmed: true,
    note: paymentsEnabled
      ? "Checkout is handled securely by Stripe. Cancel anytime from Manage membership."
      : "Raveheart+ plans are listed below. Website checkout turns on once payments are connected.",
  };
}

function publicBillingForUser(user, config, { ios = false, hidePurchases = false } = {}) {
  const appleIapOn = Boolean(ios && iap.iapEnabled());
  const hide = Boolean(ios || hidePurchases);
  const hasCustomer = Boolean(user && user.stripe_customer_id);
  const hasSub = Boolean(user && user.stripe_subscription_id);
  const hasApple = Boolean(user && user.apple_original_transaction_id);
  const live = hasSub && ["active", "trialing", "past_due"].includes(String((user && user.subscription_status) || ""));
  return {
    paymentsEnabled: appleIapOn ? true : (Boolean(config.enabled) && !hide && config.checkoutOpen !== false),
    iapEnabled: appleIapOn,
    managed: Boolean(config.enabled) && hasCustomer && !hide,
    status: user && user.subscription_status ? String(user.subscription_status) : null,
    cancelable: Boolean(config.enabled) && live && !hide && !Number(user.sub_cancel_at_period_end),
    cancelAtPeriodEnd: Boolean(user && Number(user.sub_cancel_at_period_end)),
    periodEnd: (user && user.sub_period_end) || null,
    trialEnd: (user && user.sub_trial_end) || null,
    priceKey: (user && user.sub_price_key) || null,
    store: hasApple ? "apple" : (hasSub ? "stripe" : null),
    appleProductId: (user && user.apple_product_id) || null,
    inRefundWindow: live && !hide ? subCompliance.inCancelWindow(user) : false,
  };
}

function requestOrigin(req, config) {
  if (config.publicUrl) return config.publicUrl;
  const proto = String((req.get && req.get("x-forwarded-proto")) || req.headers["x-forwarded-proto"] || req.protocol || "http")
    .split(",")[0]
    .trim();
  const host = String((req.get && req.get("x-forwarded-host")) || (req.get && req.get("host")) || req.headers["x-forwarded-host"] || req.headers.host || "")
    .split(",")[0]
    .trim();
  if (!host) return "";
  return `${proto}://${host}`;
}

async function findUserForStripe(db, { userId, customerId, subscriptionId }) {
  if (userId) {
    const row = await db.prepare(`SELECT * FROM users WHERE id=?`).get(Number(userId));
    if (row) return row;
  }
  if (subscriptionId) {
    const row = await db.prepare(`SELECT * FROM users WHERE stripe_subscription_id=?`).get(String(subscriptionId));
    if (row) return row;
  }
  if (customerId) {
    const row = await db.prepare(`SELECT * FROM users WHERE stripe_customer_id=?`).get(String(customerId));
    if (row) return row;
  }
  return null;
}

async function writeBilling(db, userId, fields) {
  const cols = [];
  const vals = [];
  const map = {
    subscription: "subscription",
    stripe_customer_id: "stripe_customer_id",
    stripe_subscription_id: "stripe_subscription_id",
    stripe_price_id: "stripe_price_id",
    subscription_status: "subscription_status",
  };
  for (const [key, col] of Object.entries(map)) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) {
      cols.push(`${col}=?`);
      vals.push(fields[key]);
    }
  }
  if (!cols.length) return;
  vals.push(userId);
  await db.prepare(`UPDATE users SET ${cols.join(", ")} WHERE id=?`).run(...vals);
}

function metadataUserId(...objs) {
  for (const obj of objs) {
    if (!obj) continue;
    const raw = (obj.metadata && (obj.metadata.userId || obj.metadata.user_id)) || obj.client_reference_id;
    if (raw != null && String(raw).trim() !== "") {
      const n = Number(raw);
      if (Number.isFinite(n) && n > 0) return n;
    }
  }
  return null;
}

function itemPriceId(sub) {
  const item = sub && sub.items && Array.isArray(sub.items.data) ? sub.items.data[0] : null;
  const price = item && item.price;
  if (!price) return (sub && sub.plan && sub.plan.id) || null;
  return typeof price === "string" ? price : price.id;
}

function applySubscriptionFields(user, sub, config, extra = {}) {
  const status = String((sub && sub.status) || extra.status || "").toLowerCase() || null;
  const priceId = itemPriceId(sub) || extra.priceId || null;
  const keep = entitlementForStatus(status);
  const plan = (extra.plan && (extra.plan === "vip" ? "vip" : "plus"))
    || planFromPriceId(priceId, config.prices)
    || (keep ? "plus" : null);
  const fields = {
    stripe_customer_id: (sub && (sub.customer && (typeof sub.customer === "string" ? sub.customer : sub.customer.id)))
      || extra.customerId
      || (user && user.stripe_customer_id)
      || null,
    stripe_subscription_id: (sub && sub.id) || extra.subscriptionId || (user && user.stripe_subscription_id) || null,
    stripe_price_id: priceId || (user && user.stripe_price_id) || null,
    subscription_status: status,
    subscription: keep ? (plan || "plus") : null,
  };
  return fields;
}

async function applyCheckoutSession(db, session, config) {
  if (!session || session.mode && session.mode !== "subscription") return { ok: false, reason: "not_subscription" };
  const customerId = typeof session.customer === "string" ? session.customer : session.customer && session.customer.id;
  const subscriptionId = typeof session.subscription === "string"
    ? session.subscription
    : session.subscription && session.subscription.id;
  const userId = metadataUserId(session);
  const user = await findUserForStripe(db, { userId, customerId, subscriptionId });
  if (!user) return { ok: false, reason: "user_not_found" };
  const paid = !session.payment_status || session.payment_status === "paid" || session.payment_status === "no_payment_required";
  const plan = (session.metadata && session.metadata.plan) || "plus";
  const priceId = session.metadata && session.metadata.priceKey
    ? config.prices[session.metadata.priceKey]
    : null;
  const status = paid ? "active" : "incomplete";
  const fields = applySubscriptionFields(user, typeof session.subscription === "object" ? session.subscription : null, config, {
    customerId,
    subscriptionId,
    plan: plan === "vip" ? "vip" : "plus",
    priceId,
    status,
  });
  if (!paid) fields.subscription = user.subscription || null;
  await writeBilling(db, user.id, fields);
  return { ok: true, userId: user.id, granted: Boolean(fields.subscription) };
}

async function applySubscriptionEvent(db, sub, config) {
  if (!sub || !sub.id) return { ok: false, reason: "no_subscription" };
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer && sub.customer.id;
  const userId = metadataUserId(sub);
  const user = await findUserForStripe(db, { userId, customerId, subscriptionId: sub.id });
  if (!user) return { ok: false, reason: "user_not_found" };
  const fields = applySubscriptionFields(user, sub, config, { customerId });
  await writeBilling(db, user.id, fields);
  return { ok: true, userId: user.id, granted: Boolean(fields.subscription), status: fields.subscription_status };
}

async function applyInvoicePaymentFailed(db, invoice, config) {
  const customerId = typeof invoice.customer === "string" ? invoice.customer : invoice.customer && invoice.customer.id;
  const subscriptionId = typeof invoice.subscription === "string"
    ? invoice.subscription
    : invoice.subscription && invoice.subscription.id;
  const user = await findUserForStripe(db, { customerId, subscriptionId });
  if (!user) return { ok: false, reason: "user_not_found" };
  // Keep access while Stripe retries; mark past_due so the portal can collect a new card.
  const keep = user.subscription || "plus";
  await writeBilling(db, user.id, {
    stripe_customer_id: customerId || user.stripe_customer_id,
    stripe_subscription_id: subscriptionId || user.stripe_subscription_id,
    subscription_status: "past_due",
    subscription: keep,
  });
  return { ok: true, userId: user.id, granted: true, status: "past_due" };
}

async function handleStripeEvent(db, event, config) {
  const type = event && event.type;
  const obj = event && event.data && event.data.object;
  if (!type || !obj) return { ok: false, reason: "invalid_event" };
  if (type === "checkout.session.completed") return applyCheckoutSession(db, obj, config);
  if (type === "customer.subscription.created" || type === "customer.subscription.updated" || type === "customer.subscription.deleted") {
    return applySubscriptionEvent(db, obj, config);
  }
  if (type === "invoice.payment_failed") return applyInvoicePaymentFailed(db, obj, config);
  return { ok: true, ignored: true, type };
}

function parseEventPayload(raw) {
  const text = Buffer.isBuffer(raw) ? raw.toString("utf8") : String(raw || "");
  return JSON.parse(text);
}

let stripeClient = null;
let stripeKeyUsed = "";
let stripeFactory = null;

function setStripeFactory(fn) {
  stripeFactory = fn;
  stripeClient = null;
  stripeKeyUsed = "";
}

function getStripe(config) {
  if (!config.secretKey) return null;
  if (stripeClient && stripeKeyUsed === config.secretKey) return stripeClient;
  if (stripeFactory) {
    stripeClient = stripeFactory(config.secretKey);
  } else {
    const Stripe = require("stripe");
    stripeClient = new Stripe(config.secretKey, { timeout: 20000 });
  }
  stripeKeyUsed = config.secretKey;
  return stripeClient;
}

const priceCache = { at: 0, details: {} };

async function loadPriceDetails(config) {
  if (!config.enabled) return {};
  if (priceCache.at && Date.now() - priceCache.at < 10 * 60 * 1000) return priceCache.details;
  const stripe = getStripe(config);
  if (!stripe || !stripe.prices || !stripe.prices.retrieve) return {};
  const details = {};
  for (const [key, id] of Object.entries(config.prices)) {
    try {
      const price = await stripe.prices.retrieve(id);
      details[key] = {
        amount: price.unit_amount,
        currency: price.currency,
        label: formatMoney(price.unit_amount, price.currency),
      };
    } catch (err) {
      console.error("Stripe price lookup failed for", key, err && err.message);
    }
  }
  priceCache.at = Date.now();
  priceCache.details = details;
  return details;
}

function resetPriceCache() {
  priceCache.at = 0;
  priceCache.details = {};
}

const BILLING_CANCEL_ERROR = "We couldn't cancel your membership. Please try again or email raveheart.app@gmail.com.";
const CANCELABLE_STATUSES = new Set(["active", "trialing", "past_due"]);

function stripeErrInfo(err) {
  // Never log err.message: Stripe auth errors can echo part of a key.
  return [err && err.type, err && err.code, err && err.statusCode].filter(Boolean).join(" ") || "error";
}
function stripeMissing(err) {
  return Boolean(err && (err.code === "resource_missing" || err.statusCode === 404));
}

// Cancels one subscription right away: no proration invoice, no final invoice, no more charges.
// Already canceled or already gone counts as done.
async function cancelOneSubscription(stripe, subId) {
  try {
    await stripe.subscriptions.cancel(subId, { invoice_now: false, prorate: false });
    return true;
  } catch (err) {
    if (stripeMissing(err)) return true;
    try {
      const sub = await stripe.subscriptions.retrieve(subId);
      if (sub && sub.status === "canceled") return true;
    } catch (err2) {
      if (stripeMissing(err2)) return true;
    }
    console.error("Stripe cancel on account delete failed:", stripeErrInfo(err));
    return false;
  }
}

// Account deletion: cancel billing BEFORE the user row is removed. Keeps the Stripe customer record.
// - stored subscription id: cancel it
// - no stored id but a customer id: list the customer's active / trialing / past_due subscriptions and cancel them all
// - Stripe not configured (or any cancel/list fails) while the user has a customer or subscription id: ok:false (the caller aborts)
// Returns { ok, canceled, skipped?, error? }. Never throws, never logs keys.
async function cancelStripeForUser(user, config) {
  const subId = user && user.stripe_subscription_id ? String(user.stripe_subscription_id) : "";
  const customerId = user && user.stripe_customer_id ? String(user.stripe_customer_id) : "";
  if (!subId && !customerId) return { ok: true, skipped: true, canceled: 0 };
  let stripe = null;
  try { stripe = config && config.secretKey ? getStripe(config) : null; } catch (err) { console.error("Stripe client failed:", stripeErrInfo(err)); }
  if (!stripe || !stripe.subscriptions) return { ok: false, canceled: 0, error: "stripe_not_configured" };
  let canceled = 0;
  if (subId) {
    if (!(await cancelOneSubscription(stripe, subId))) return { ok: false, canceled, error: "cancel_failed" };
    canceled += 1;
    return { ok: true, canceled };
  }
  const ids = [];
  try {
    let startingAfter = null;
    for (let page = 0; page < 10; page += 1) {
      const params = { customer: customerId, status: "all", limit: 100 };
      if (startingAfter) params.starting_after = startingAfter;
      const list = await stripe.subscriptions.list(params);
      const rows = (list && list.data) || [];
      for (const sub of rows) if (sub && sub.id && CANCELABLE_STATUSES.has(sub.status)) ids.push(String(sub.id));
      if (!(list && list.has_more) || !rows.length) break;
      startingAfter = rows[rows.length - 1].id;
    }
  } catch (err) {
    if (stripeMissing(err)) return { ok: true, canceled: 0 };
    console.error("Stripe subscription lookup on account delete failed:", stripeErrInfo(err));
    return { ok: false, canceled, error: "lookup_failed" };
  }
  for (const id of ids) {
    if (!(await cancelOneSubscription(stripe, id))) return { ok: false, canceled, error: "cancel_failed" };
    canceled += 1;
  }
  return { ok: true, canceled };
}

// Keeps renewal/trial dates in sync for the reminder emails and sends the
// retainable confirmation (terms + how to cancel) once checkout completes.
async function afterStripeEvent(db, event, result, config, { env = process.env, mail = mailer } = {}) {
  const type = event && event.type;
  const obj = event && event.data && event.data.object;
  if (!obj || !result || !result.userId) return;
  if (/^customer\.subscription\./.test(type)) {
    await subCompliance.syncFromStripe(db, result.userId, obj, config.prices);
    return;
  }
  if (type === "checkout.session.completed") {
    const stripe = getStripe(config);
    const subId = typeof obj.subscription === "string" ? obj.subscription : obj.subscription && obj.subscription.id;
    let sub = null;
    if (stripe && subId && stripe.subscriptions && stripe.subscriptions.retrieve) {
      try {
        sub = await stripe.subscriptions.retrieve(subId);
        await subCompliance.syncFromStripe(db, result.userId, sub, config.prices);
        // checkout.session.completed alone records "active"; keep Stripe's real status (e.g. trialing)
        // so the free-trial notices and the no-convert safeguard see the trial.
        if (sub && sub.status) {
          const current = await db.prepare(`SELECT * FROM users WHERE id=?`).get(result.userId);
          await writeBilling(db, result.userId, applySubscriptionFields(current, sub, config, {}));
        }
      } catch (err) { console.error("Stripe subscription sync failed:", err && err.message); }
    }
    let user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(result.userId);
    // Founding auto-roll: never let a card-on-file trial convert without the logged consent for
    // this exact checkout session. If it's missing, cancel the trial and alert the admin.
    const isTrial = (sub && sub.status === "trialing") || (user && user.subscription_status === "trialing");
    if (user && isTrial && user.stripe_subscription_id && obj.id) {
      const logged = await db.prepare(`SELECT id FROM subscription_consents WHERE user_id=? AND checkout_session_id=?`).get(result.userId, String(obj.id));
      if (!logged) {
        const r = await subCompliance.cancelTrialNoConvert(db, { user, stripe, now: Date.now() });
        await subCompliance.alertAdmin(db, { user, kind: "alert_trial_no_consent", periodKey: String(obj.id), env, mail,
          subject: r.ok ? "trial canceled: no logged consent" : "URGENT: cancel trial subscription by hand",
          text: "Checkout " + obj.id + " for member " + user.id + " started a free trial with a card, but no subscription consent is logged for it. " + (r.ok ? "The trial subscription was canceled so it will not charge." : "The automatic cancel failed (" + r.error + "). Cancel Stripe subscription " + user.stripe_subscription_id + " by hand.") });
        return;
      }
    }
    const consent = await db.prepare(`SELECT * FROM subscription_consents WHERE user_id=? ORDER BY id DESC LIMIT 1`).get(result.userId);
    const key = (obj.metadata && obj.metadata.priceKey) || (user && user.sub_price_key) || "plus_monthly";
    const fallback = subCompliance.termsFor(key, { trialDays: 0, env });
    const terms = consent && consent.terms_text
      ? Object.assign({}, fallback || {}, { lines: String(consent.terms_text).split("\n") })
      : fallback;
    if (!user || !terms) return;
    const base = String(env.KANDI_PUBLIC_URL || "https://raveheart.app").replace(/\/$/, "");
    await subCompliance.sendNotice(db, { user, kind: "confirmation", periodKey: String(obj.id || subId || Date.now()), msg: subCompliance.confirmationMessage({ terms, base, env }), env, mail });
  }
}

function createWebhookHandler(getDb) {
  return async function webhookHandler(req, res) {
    const config = getConfig();
    if (!config.enabled || !config.webhookSecret) {
      return res.status(503).json({ error: "Billing is not configured.", code: "billing_disabled" });
    }
    const payload = req.body;
    try {
      verifyStripeSignature(payload, req.headers["stripe-signature"] || req.get && req.get("stripe-signature"), config.webhookSecret);
    } catch (err) {
      const status = err.code === "webhook_disabled" ? 503 : 400;
      return res.status(status).json({ error: "Invalid webhook signature.", code: err.code || "bad_signature" });
    }
    let event;
    try {
      event = parseEventPayload(payload);
    } catch (_) {
      return res.status(400).json({ error: "Invalid webhook payload.", code: "bad_payload" });
    }
    try {
      const result = await handleStripeEvent(getDb(), event, config);
      if (result && result.reason === "user_not_found") {
        console.error("Stripe webhook user not found for event", event.type, event.id || "");
      }
      try { await afterStripeEvent(getDb(), event, result, config); } catch (err) { console.error("Stripe compliance hook failed:", err && err.message); }
      return res.json({ received: true });
    } catch (err) {
      console.error("Stripe webhook handler failed:", err && err.message);
      return res.status(500).json({ error: "Webhook processing failed." });
    }
  };
}

function mountStripeWebhook(app, getDb) {
  app.post("/api/stripe/webhook", expressRawJson(), createWebhookHandler(getDb));
}

function expressRawJson() {
  const express = require("express");
  return express.raw({ type: "application/json" });
}

function installStripeBilling({ app, getDb, auth, isNativeIosClient, hidePurchasesClient, publicUser }) {
  const isIos = (req) => Boolean(isNativeIosClient && isNativeIosClient(req));
  const shouldHidePurchases = (req) => Boolean(
    (hidePurchasesClient && hidePurchasesClient(req)) || isIos(req)
  );
  const blockedMessage = (req) => isIos(req)
    ? "Raveheart+ is coming soon and will be sold only through Apple In-App Purchase."
    : "Raveheart+ isn't available to purchase in the Android app.";

  app.get("/api/plans", async (req, res) => {
    const config = getConfig();
    const ios = isIos(req);
    const hide = shouldHidePurchases(req);
    let priceDetails = {};
    if (config.enabled && !hide) {
      try { priceDetails = await loadPriceDetails(config); } catch (_) { priceDetails = {}; }
    }
    res.json(publicPlans(config, { ios, hidePurchases: hide, priceDetails }));
  });

  app.post("/api/billing/checkout", auth, async (req, res) => {
    if (shouldHidePurchases(req)) {
      return res.status(403).json({
        error: blockedMessage(req),
        code: "plus_coming_soon",
      });
    }
    const config = getConfig();
    if (!config.enabled || !config.checkoutOpen) {
      return res.status(503).json({ error: "Raveheart+ payments are not available yet.", code: "billing_disabled" });
    }
    const plan = req.body && req.body.plan === "founding" ? "founding" : (req.body && req.body.plan === "vip" ? "vip" : "plus");
    const interval = (req.body && req.body.interval) || "monthly";
    const key = planKey(plan, interval);
    if (key === "founding_monthly" && !plusPlans.foundingRateEligible(req.user)) {
      return res.status(403).json({ error: "The founding rate is for founding members and beta testers.", code: "founders_only" });
    }
    const priceId = config.prices[key];
    if (!priceId) {
      return res.status(400).json({ error: "That plan is not available yet.", code: "price_unavailable" });
    }
    // Founding auto-roll (Boston, Dec 9 2026): a founding/beta member can add a card before their
    // free Plus ends. The Stripe trial ends exactly when free Plus ends (users.plus_until), at the
    // existing founding price. Free Plus that has already ended has no trial (charged today).
    let trialEnd = null;
    if (key === "founding_monthly") {
      if (req.user.stripe_subscription_id && ["active", "trialing", "past_due"].includes(String(req.user.subscription_status || ""))) {
        return res.status(409).json({ error: "You already have a Raveheart+ membership. Manage it in Settings > Membership.", code: "already_subscribed" });
      }
      const win = await subCompliance.cardAddWindow(getDb(), req.user);
      if (!win.ok) return res.status(400).json({ error: win.error, code: win.code });
      trialEnd = win.trialEnd;
    }
    // ROSCA / Cal. B&P 17602: the terms were shown next to the button and the member
    // ticked the (unchecked by default) consent box. No consent, no checkout.
    const terms = subCompliance.termsFor(key, { trialEnd });
    if (!subCompliance.consentGiven(req.body)) {
      return res.status(400).json({ error: "Please read the subscription terms and tick the box to agree before checkout.", code: "consent_required", terms });
    }
    const origin = requestOrigin(req, config);
    if (!origin) {
      return res.status(500).json({ error: "Could not build a checkout return URL." });
    }
    const stripe = getStripe(config);
    const sessionParams = {
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/?billing=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${origin}/?billing=cancel`,
      client_reference_id: String(req.user.id),
      metadata: { userId: String(req.user.id), plan, interval, priceKey: key },
      subscription_data: { metadata: { userId: String(req.user.id), plan, interval, priceKey: key } },
      allow_promotion_codes: true,
    };
    if (req.user.stripe_customer_id) sessionParams.customer = req.user.stripe_customer_id;
    // Founding/beta free Plus: the trial ends exactly when free Plus ends, so the free time never
    // stacks and nothing is charged before that date. No free Plus left = no trial.
    if (trialEnd) {
      sessionParams.subscription_data.trial_end = Math.floor(trialEnd / 1000);
      sessionParams.subscription_data.metadata.autoRoll = "founding";
      sessionParams.payment_method_collection = "always"; // the card is collected now (Stripe's default, made explicit)
    }
    // Stripe Tax, only when STRIPE_TAX=on (off by default).
    if (config.tax) {
      sessionParams.automatic_tax = { enabled: true };
      sessionParams.billing_address_collection = "required";
      if (sessionParams.customer) sessionParams.customer_update = { address: "auto" };
    }
    try {
      const session = await stripe.checkout.sessions.create(sessionParams);
      if (!session || !session.url) {
        return res.status(502).json({ error: "Checkout could not be started. Try again in a moment." });
      }
      // No logged consent, no checkout: if the consent can't be stored, the session is expired
      // and the member never gets the link.
      try {
        await subCompliance.recordConsent(getDb(), { user: req.user, terms, req, store: "stripe", sessionId: session.id });
      } catch (err) {
        console.error("consent record failed:", err && err.message);
        try { if (stripe.checkout.sessions.expire) await stripe.checkout.sessions.expire(session.id); } catch (err2) { console.error("Stripe session expire failed:", stripeErrInfo(err2)); }
        return res.status(500).json({ error: "Checkout could not be started. Try again in a moment." });
      }
      return res.json({ url: session.url, id: session.id });
    } catch (err) {
      console.error("Stripe checkout session failed:", err && err.message);
      return res.status(502).json({ error: "Checkout could not be started. Try again in a moment." });
    }
  });

  // The full offer terms for the plan the member picked, shown next to the buy button.
  app.get("/api/billing/terms", auth, async (req, res) => {
    if (shouldHidePurchases(req)) return res.status(403).json({ error: blockedMessage(req), code: "plus_coming_soon" });
    const plan = req.query.plan === "founding" || req.query.interval === "founding" ? "founding" : "plus";
    const key = planKey(plan, req.query.interval || "monthly");
    let trialEnd = null;
    let blocked = null;
    if (key === "founding_monthly" && plusPlans.foundingRateEligible(req.user)) {
      const win = await subCompliance.cardAddWindow(getDb(), req.user);
      if (win.ok) trialEnd = win.trialEnd; else blocked = { code: win.code, error: win.error };
    }
    const terms = subCompliance.termsFor(key, { trialEnd });
    if (!terms) return res.status(400).json({ error: "Unknown plan." });
    res.json(blocked ? { terms, blocked } : { terms });
  });

  // Online cancellation: one tap, no retention step, confirmation on screen and by email.
  app.post("/api/billing/cancel", auth, async (req, res) => {
    if (shouldHidePurchases(req)) return res.status(403).json({ error: blockedMessage(req), code: "plus_coming_soon" });
    const config = getConfig();
    const db = getDb();
    const user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
    if (!config.enabled || !user || !user.stripe_subscription_id) {
      return res.status(400).json({ error: "There's no paid membership to cancel.", code: "no_subscription" });
    }
    try {
      const out = await subCompliance.cancelMembership(db, {
        user, stripe: getStripe(config), config,
        base: requestOrigin(req, config) || "https://raveheart.app",
        alertAdmin: async (text) => {
          const to = String(process.env.REPORT_ALERT_EMAIL || require("./contact").contactEmail()).trim();
          try { if (mailer.canSend()) await mailer.sendMail({ to, subject: "Raveheart: refund needed", text, html: "<p>" + text + "</p>", tag: "refund-alert" }); } catch (_) {}
          console.error("[billing]", text);
        },
      });
      const fresh = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
      return res.json(Object.assign({}, out, { user: publicUser(fresh, { billing: publicBillingForUser(fresh, config, { ios: isIos(req), hidePurchases: shouldHidePurchases(req) }) }) }));
    } catch (err) {
      console.error("Stripe cancel failed:", err && err.message);
      return res.status(502).json({ error: "We couldn't cancel right now. Try again, or email " + require("./contact").contactEmail() + " and we'll cancel it for you." });
    }
  });

  app.post("/api/billing/portal", auth, async (req, res) => {
    if (shouldHidePurchases(req)) {
      return res.status(403).json({
        error: blockedMessage(req),
        code: "plus_coming_soon",
      });
    }
    const config = getConfig();
    if (!config.enabled) {
      return res.status(503).json({ error: "Raveheart+ payments are not available yet.", code: "billing_disabled" });
    }
    if (!req.user.stripe_customer_id) {
      return res.status(400).json({ error: "There's no membership to manage yet.", code: "no_customer" });
    }
    const origin = requestOrigin(req, config);
    const stripe = getStripe(config);
    try {
      const session = await stripe.billingPortal.sessions.create({
        customer: req.user.stripe_customer_id,
        return_url: `${origin}/?billing=portal`,
      });
      if (!session || !session.url) {
        return res.status(502).json({ error: "Could not open the membership portal." });
      }
      return res.json({ url: session.url });
    } catch (err) {
      console.error("Stripe portal session failed:", err && err.message);
      return res.status(502).json({ error: "Could not open the membership portal." });
    }
  });

  app.post("/api/billing/sync", auth, async (req, res) => {
    const config = getConfig();
    const db = getDb();
    if (!shouldHidePurchases(req) && config.enabled) {
      const sessionId = String((req.body && (req.body.sessionId || req.body.session_id)) || "").trim();
      if (sessionId) {
        try {
          const stripe = getStripe(config);
          const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ["subscription"] });
          const sessionUser = metadataUserId(session);
          if (sessionUser && Number(sessionUser) === Number(req.user.id)) {
            await applyCheckoutSession(db, session, config);
          }
        } catch (err) {
          console.error("Stripe billing sync failed:", err && err.message);
        }
      }
    }
    const user = await db.prepare(`SELECT * FROM users WHERE id=?`).get(req.user.id);
    res.json({
      user: publicUser(user, { billing: publicBillingForUser(user, config, { ios: isIos(req), hidePurchases: shouldHidePurchases(req) }) }),
    });
  });

  return { mountStripeWebhook, createWebhookHandler };
}

module.exports = {
  parsePriceIds,
  getConfig,
  checkoutOpen,
  taxEnabled,
  planKey,
  planFromPriceId,
  entitlementForStatus,
  formatMoney,
  verifyStripeSignature,
  publicPlans,
  foundingTrialDays,
  publicBillingForUser,
  requestOrigin,
  findUserForStripe,
  writeBilling,
  applyCheckoutSession,
  applySubscriptionEvent,
  applyInvoicePaymentFailed,
  handleStripeEvent,
  parseEventPayload,
  setStripeFactory,
  getStripe,
  loadPriceDetails,
  resetPriceCache,
  cancelStripeForUser,
  BILLING_CANCEL_ERROR,
  afterStripeEvent,
  installStripeBilling,
  mountStripeWebhook,
  createWebhookHandler,
  expressRawJson,
  ACTIVE_STATUSES,
  KEEP_STATUSES,
};
