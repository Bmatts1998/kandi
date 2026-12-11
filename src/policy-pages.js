"use strict";

// Public policy pages (terms, support, pricing, refunds, ...). The same HTML file serves the
// website and the iOS/Android shells. Blocks inside the file are audience-specific:
//   <!--web--> ... <!--/web-->        website only (Stripe, web prices, Android notes)
//   <!--native--> ... <!--/native-->  store apps only (in-app wording)
// App Store rule 3.1.1/3.1.3: nothing inside the iOS app may mention or link to outside
// payment, so the store apps never receive the web blocks, the Pricing link, or the Pricing page.
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "public");
const cache = new Map();

const PAGES = {
  "/privacy": "privacy.html",
  "/terms": "terms.html",
  "/safety": "safety.html",
  "/support": "support.html",
  "/acceptable-use": "acceptable-use.html",
  "/aup": "acceptable-use.html",
  "/contact": "contact.html",
  "/pricing": "pricing.html",
  "/refund-policy": "refund-policy.html",
  "/refund": "refund-policy.html",
  "/refunds": "refund-policy.html",
  "/law-enforcement": "law-enforcement.html",
  "/report-image": "report-image.html",
  "/copyright": "copyright.html",
  "/delete-account": "delete-account.html",
  "/consumer-health-data": "consumer-health-data.html",
  "/security": "security.html",
  "/accessibility": "accessibility.html",
};
const PATHS = [];
for (const p of Object.keys(PAGES)) { PATHS.push(p); PATHS.push(p + ".html"); }

function load(file) {
  if (!cache.has(file) || process.env.NODE_ENV !== "production") {
    cache.set(file, fs.readFileSync(path.join(dir, file), "utf8"));
  }
  return cache.get(file);
}

function forAudience(html, native) {
  const drop = native ? "web" : "native";
  const keep = native ? "native" : "web";
  let out = html.replace(new RegExp("<!--" + drop + "-->[\\s\\S]*?<!--/" + drop + "-->\\n?", "g"), "");
  out = out.replace(new RegExp("<!--/?" + keep + "-->\\n?", "g"), "");
  if (native) {
    out = out.replace(/\s*·\s*<a href="\/pricing">Pricing<\/a>/g, "").replace(/<a href="\/pricing">Pricing<\/a>\s*·\s*/g, "");
  }
  return out;
}

// Pricing: <!--checkout-open--> / <!--checkout-closed--> blocks follow the live website-checkout
// switch (Stripe configured and STRIPE_CHECKOUT not "off"), so the page never offers adding a card
// while checkout is closed.
function forCheckout(html, open) {
  const drop = open ? "checkout-closed" : "checkout-open";
  const keep = open ? "checkout-open" : "checkout-closed";
  let out = html.replace(new RegExp("[ \\t]*<!--" + drop + "-->[\\s\\S]*?<!--/" + drop + "-->\\n?", "g"), "");
  out = out.replace(new RegExp("[ \\t]*<!--/?" + keep + "-->\\n?", "g"), "");
  return out;
}

function websiteCheckoutOpen(env = process.env) {
  const c = require("./stripe-billing").getConfig(env);
  return Boolean(c.enabled && c.checkoutOpen);
}

function render(file, native, env = process.env) { return forCheckout(forAudience(load(file), Boolean(native)), websiteCheckoutOpen(env)); }

function install(app, isNativeRequest) {
  // App Store and Play Store "data deletion" URLs people commonly look for all land on one page.
  app.get(["/account-deletion", "/account-deletion.html", "/data-deletion", "/data-deletion.html"], (req, res) => {
    res.redirect(301, "/delete-account");
  });
  app.get(PATHS, (req, res) => {
    const clean = req.path.replace(/\.html$/, "");
    const native = isNativeRequest(req);
    // Pricing is a website-only page: in the store apps send people to Support.
    if (native && (clean === "/pricing")) return res.redirect(302, "/support");
    const file = PAGES[clean];
    res.set("Vary", "Cookie, User-Agent, X-Kandi-Client");
    res.set("Cache-Control", "private, no-cache");
    res.type("html").send(render(file, native));
  });
}

module.exports = { install, render, forAudience, forCheckout, websiteCheckoutOpen, PAGES };
