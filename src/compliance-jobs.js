"use strict";

// Timers for compliance notices. Each run is cheap and idempotent.
//   - fraud-ban notices: every 10 minutes (24-hour deadline, see src/moderation.js)
//   - fraud cases (Spec A ladder + notice alerts): every 5 minutes (src/fraud-cases.js)
//   - subscription notices (trial 7-day/3-day, founding free-Plus 7-day, renewal 60-30 days,
//     annual reminder, missed-notice admin alerts): every hour

const subCompliance = require("./subscription-compliance");
const billing = require("./stripe-billing");

let timers = [];

function start({ getDb, moderation, fraudCases, env = process.env }) {
  stop();
  if (String(env.COMPLIANCE_JOBS || "").toLowerCase() === "off") return;
  const base = () => String(env.KANDI_PUBLIC_URL || "https://raveheart.app").replace(/\/$/, "");
  const fraud = async () => {
    try {
      const r = await moderation.fraudNoticeSweep();
      if (r && (r.rerun || r.retried || r.escalated)) console.log("[compliance] fraud sweep", JSON.stringify(r));
    } catch (err) { console.error("[compliance] fraud sweep failed:", err && err.message); }
  };
  const subs = async () => {
    try {
      // The no-card founding notice offers adding a card, so it only goes out while website
      // checkout is open (STRIPE_CHECKOUT). Trial notices and the no-convert cancel always run.
      const config = billing.getConfig(env);
      let stripe = null;
      try { stripe = config.secretKey ? billing.getStripe(config) : null; } catch (_) { stripe = null; }
      const r = await subCompliance.runNoticeSweep(getDb(), { base: base(), env, stripe, checkoutOpen: Boolean(config.enabled && config.checkoutOpen) });
      if (r && (r.trial || r.renewal || r.annual || r.founding || r.alerts || r.canceled)) console.log("[compliance] subscription notices", JSON.stringify(r));
    } catch (err) { console.error("[compliance] subscription sweep failed:", err && err.message); }
  };
  // Spec A.3.2: fraud-case ladder and notice alerts, every 5 minutes.
  const cases = async () => {
    if (!fraudCases) return;
    try {
      const r = await fraudCases.fraudCaseSweep();
      if (r && (r.s0 || r.s1 || r.s2 || r.s3 || r.s4 || r.s5 || r.rerun || r.alerts)) console.log("[compliance] fraud case sweep", JSON.stringify(r));
    } catch (err) { console.error("[compliance] fraud case sweep failed:", err && err.message); }
  };
  if (fraudCases) {
    console.log("[compliance] fraud case sweep scheduled every 5 minutes (automatic hold " + (fraudCases.config().holdAuto ? "ON" : "off") + ", responders configured: " + fraudCases.config().responders.size + ")");
    timers.push(setTimeout(cases, 45 * 1000));
    timers.push(setInterval(cases, 5 * 60 * 1000));
  }
  timers.push(setTimeout(fraud, 30 * 1000));
  timers.push(setInterval(fraud, 10 * 60 * 1000));
  timers.push(setTimeout(subs, 90 * 1000));
  timers.push(setInterval(subs, 60 * 60 * 1000));
  for (const t of timers) if (t && t.unref) t.unref();
}

function stop() {
  for (const t of timers) { clearTimeout(t); clearInterval(t); }
  timers = [];
}

module.exports = { start, stop };
