"use strict";

// App Store Review 3.1.1 / 3.1.3: nothing inside the iOS (or Android) app may mention or link to
// outside payment. Policy pages are rendered per audience; the website keeps its Stripe wording.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const policy = require("../src/policy-pages");

const root = path.join(__dirname, "..");
const PAGES = ["privacy", "terms", "safety", "support", "acceptable-use", "contact", "refund-policy", "law-enforcement", "pricing"];

let child, base, dir, out = "";
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ioscomp-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL"]) delete env[k];
  child = spawn(process.execPath, [path.join(root, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  base = "http://127.0.0.1:" + port;
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
});
after(() => { if (child) child.kill(); if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const IOS = { "X-Kandi-Client": "ios" };
const IOS_COOKIE = { Cookie: "rh_native=ios" };
const PAY_WORDS = /stripe|checkout|manage membership|\$\d+\.\d\d|website plans?|web prices|raveheart\.app\/pricing|href="\/pricing"/i;

// Boston (Dec 9 2026, 8:08 PM MT): the Stripe and website-subscription sentences in Privacy
// "Retention and deletion" (Fixes 4 and 7) now show in the store apps too. Only these exact sentences
// are exempt; every other outside-payment mention on the store-app pages is still a failure.
const APPROVED_IN_APPS = {
  privacy: [
    "Billing records held by Stripe stay with Stripe under its own policy.",
    "If you have a website subscription, we cancel it when your account is deleted.",
  ],
};
function withoutApproved(name, html) {
  let out = html;
  for (const t of APPROVED_IN_APPS[name] || []) {
    assert.ok(out.includes(t), "/" + name + " should carry the approved sentence: " + t);
    out = out.split(t).join("");
  }
  return out;
}

describe("policy pages in the store apps", () => {
  for (const [label, headers] of [["X-Kandi-Client: ios", IOS], ["rh_native cookie", IOS_COOKIE]]) {
    for (const name of PAGES.filter((n) => n !== "pricing")) {
      test(`/${name} for ${label} has no outside-payment wording or Pricing link`, async () => {
        const res = await fetch(base + "/" + name, { headers });
        assert.strictEqual(res.status, 200);
        const html = await res.text();
        assert.doesNotMatch(withoutApproved(name, html), PAY_WORDS);
        assert.doesNotMatch(html, /<!--\/?(web|native)-->/);
        assert.match(String(res.headers.get("vary")), /Cookie/i);
      });
    }
    test(`/terms.html (static path) is covered too for ${label}`, async () => {
      const html = await (await fetch(base + "/terms.html", { headers })).text();
      assert.doesNotMatch(html, PAY_WORDS);
    });
    test(`/pricing for ${label} redirects to /support`, async () => {
      const res = await fetch(base + "/pricing", { headers, redirect: "manual" });
      assert.strictEqual(res.status, 302);
      assert.strictEqual(res.headers.get("location"), "/support");
      const res2 = await fetch(base + "/pricing.html", { headers, redirect: "manual" });
      assert.strictEqual(res2.status, 302);
    });
  }

  test("Android shell gets the same store-app variant", async () => {
    const html = await (await fetch(base + "/terms", { headers: { "X-Kandi-Client": "android" } })).text();
    assert.doesNotMatch(html, PAY_WORDS);
  });

  test("the website keeps Stripe checkout wording, prices and the Pricing page", async () => {
    const terms = await (await fetch(base + "/terms")).text();
    assert.match(terms, /Stripe/);
    assert.match(terms, /href="\/pricing"/);
    assert.doesNotMatch(terms, /<!--\/?(web|native)-->/);
    const support = await (await fetch(base + "/support")).text();
    assert.match(support, /Stripe/);
    const refund = await (await fetch(base + "/refund-policy")).text();
    assert.match(refund, /Stripe customer portal/);
    const pricing = await fetch(base + "/pricing", { redirect: "manual" });
    assert.strictEqual(pricing.status, 200);
    assert.match(await pricing.text(), /\$7\.99\/mo/);
  });

  test("an iOS API call leaves the rh_native cookie so later page loads are store-app pages", async () => {
    const res = await fetch(base + "/api/health", { headers: IOS });
    const cookie = res.headers.get("set-cookie") || "";
    assert.match(cookie, /rh_native=ios/);
    assert.match(cookie, /SameSite=Lax/);
    const plain = await fetch(base + "/api/health");
    assert.doesNotMatch(plain.headers.get("set-cookie") || "", /rh_native/);
  });

  test("the store-app variants keep the legal essentials (refund, contact, deletion/appeal)", async () => {
    const refund = await (await fetch(base + "/refund-policy", { headers: IOS })).text();
    assert.match(refund, /Apple/);
    assert.match(refund, /raveheart\.app@gmail\.com/);
    const terms = await (await fetch(base + "/terms", { headers: IOS })).text();
    assert.match(terms, /<h2>Subscriptions<\/h2>/);
    assert.match(terms, /in-app purchase system/);
  });

  test("forAudience strips only the matching blocks", () => {
    const html = "a<!--web-->W<!--/web-->b<!--native-->N<!--/native-->c";
    assert.strictEqual(policy.forAudience(html, true), "abNc");
    assert.strictEqual(policy.forAudience(html, false), "aWbc");
  });
});
