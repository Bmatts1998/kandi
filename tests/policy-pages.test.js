"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.join(__dirname, "..");

function readPublic(name) {
  return fs.readFileSync(path.join(root, "public", name), "utf8");
}

function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-policy-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL"]) {
    delete env[k];
  }
  const child = spawn(process.execPath, [path.join(root, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => {
      if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); }
    }, 100);
  });
  return { child, base, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

describe("Stripe dating-services public policy pages", () => {
  test("terms prohibit human trafficking, sexual exploitation, and aiding abuse", () => {
    const html = readPublic("terms.html");
    assert.match(html, /human trafficking/i);
    assert.match(html, /sexual exploitation/i);
    assert.match(html, /aid, abet, or encourage abuse/i);
    assert.match(html, /Acceptable Use Policy/);
    assert.match(html, /href="\/pricing"/);
    assert.match(html, /href="\/refund-policy"/);
    assert.match(html, /<h2>Safety Buddy<\/h2>/);
    assert.match(html, /not an emergency service/);
    assert.doesNotMatch(html, /Raveheart is free to use in this version/);
  });

  test("acceptable use policy covers trafficking and abuse", () => {
    const html = readPublic("acceptable-use.html");
    assert.match(html, /Acceptable Use Policy/);
    assert.match(html, /human trafficking/i);
    assert.match(html, /sexual exploitation/i);
    assert.match(html, /aid, abet, or encourage abuse/i);
    assert.match(html, /illegal drugs/);
  });

  test("acceptable use policy has Boston's zero-tolerance CSAE and sexual violence sections (Stripe)", () => {
    const html = readPublic("acceptable-use.html");
    assert.match(html, /<h2>Zero tolerance: child sexual exploitation and abuse<\/h2>/);
    assert.match(html, /Raveheart prohibits child sexual exploitation and abuse \(CSAE\) of any kind\./);
    assert.match(html, /drawn, AI-generated or 'looks like a minor' content/);
    assert.match(html, /National Center for Missing &amp; Exploited Children \(NCMEC\)/);
    assert.match(html, /<h2>Zero tolerance: sexual violence<\/h2>/);
    assert.match(html, /including at meetups and events arranged through Raveheart/);
    assert.match(html, /\(report them at <a href="\/report-image">raveheart\.app\/report-image<\/a>\)/);
    assert.match(html, /RAINN hotline \(1-800-656-4673\)/);
  });

  test("privacy policy lists email collected at signup", () => {
    const html = readPublic("privacy.html");
    assert.match(html, /email address/);
    assert.doesNotMatch(html, /We do not collect your email address when you sign up/);
    assert.match(html, /do not sell your personal information/i);
    assert.match(html, /Safety Buddy/);
    assert.match(html, /Law Enforcement Protocols/);
  });

  test("contact page lists email and mailing address", () => {
    const html = readPublic("contact.html");
    assert.match(html, /raveheart\.app@gmail\.com/);
    assert.match(html, /227 N 250 E/);
    assert.match(html, /Salem, UT 84653/);
    assert.match(html, /Raveheart LLC/);
  });

  test("pricing page lists the published website rates", () => {
    const html = readPublic("pricing.html");
    assert.match(html, /\$7\.99\/mo/);
    assert.match(html, /\$19\.99/);
    assert.match(html, /\$34\.99/);
    assert.match(html, /\$69\.99\/yr/);
    assert.match(html, /\$4\.99\/mo/);
    assert.match(html, /first 3,000 members/);
    assert.match(html, /Stripe/);
  });

  test("refund policy matches Stripe website subscriptions", () => {
    const html = readPublic("refund-policy.html");
    assert.match(html, /Stripe/);
    assert.match(html, /Manage membership/);
    // Civ. 1694.1/1694.2: every buyer gets the 3-business-day cancellation with a full refund in 10 days.
    assert.doesNotMatch(html, /do not automatically refund/i);
    assert.match(html, /You, the buyer, may cancel this agreement, without any penalty or obligation/);
    assert.match(html, /refunded within 10 days/i);
    assert.match(html, /raveheart\.app@gmail\.com/);
    assert.match(html, /Apple/);
    assert.match(html, /delete your Raveheart account/i);
  });

  test("law enforcement protocols require process and allow emergency disclosure", () => {
    const html = readPublic("law-enforcement.html");
    assert.match(html, /legal@raveheart\.app/); // requests go to legal@ (Dec 10 2026)
    assert.match(html, /valid legal process/i);
    // Law Enforcement Guide (Boston approved via Launch & Trust Desk, Dec 9 2026 8:21 PM MT).
    assert.match(html, /<h1>Law Enforcement Guide<\/h1>/);
    assert.match(html, /Last updated December 10, 2026\./);
    assert.match(html, /subject line "Law Enforcement Request"\. For an emergency, use "EMERGENCY: Law Enforcement Request"\./);
    assert.match(html, /Utah Code 77-23c-104/);
    assert.match(html, /Utah Code 77-22-2\.5/);
    assert.match(html, /Content requires a search warrant from every agency\./);
    assert.match(html, /subpoena/i);
    assert.match(html, /emergency involving danger of death or serious physical injury/i);
    assert.match(html, /as soon as possible\. We don't guarantee response hours/);
    assert.match(html, /We notify a member when we receive legal process/);
    assert.doesNotMatch(html, /phone number \| /i);
    assert.doesNotMatch(html, /\[[^\]]*Decision[^\]]*\]/);
    assert.match(html, /call 911/);
    // Retention rows match the code (evidence hold + 365-day retention, Boston approved Dec 9 2026 8:31 PM MT).
    assert.match(html, /Deleted 365 days after the case or request closes, unless a law enforcement or legal hold is active\./);
    assert.doesNotMatch(html, /doesn't automatically delete these records/);
    assert.match(html, /<td>CSAM evidence holds<\/td>/);
    assert.match(html, /Kept 1 year after the report, longer while a law enforcement hold is active, then destroyed\./);
  });
});

describe("policy page routes are public HTML, not the app shell", () => {
  let srv;
  before(async () => {
    srv = startServer();
    await srv.ready;
  });
  after(() => { if (srv) srv.stop(); });

  const routes = [
    ["/terms", "Terms of Service"],
    ["/terms.html", "Terms of Service"],
    ["/privacy", "Privacy Policy"],
    ["/acceptable-use", "Acceptable Use Policy"],
    ["/aup", "Acceptable Use Policy"],
    ["/contact", "Contact"],
    ["/pricing", "Pricing"],
    ["/pricing.html", "Pricing"],
    ["/refund-policy", "Refund Policy"],
    ["/refund", "Refund Policy"],
    ["/refunds", "Refund Policy"],
    ["/law-enforcement", "Law Enforcement Guide"],
    ["/support", "Support"],
    ["/consumer-health-data", "Consumer Health Data Privacy Policy"],
    ["/security", "Security"],
    ["/accessibility", "Accessibility"],
  ];

  for (const [pathName, heading] of routes) {
    test("GET " + pathName + " serves " + heading, async () => {
      const res = await fetch(srv.base + pathName);
      assert.strictEqual(res.status, 200, pathName);
      const html = await res.text();
      assert.match(html, new RegExp("<h1>" + heading.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "</h1>"));
      assert.doesNotMatch(html, /Raveheart — Rave friends &amp; dating/);
    });
  }
});

describe("X. /.well-known/security.txt (RFC 9116)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => { if (srv) srv.stop(); });
  test("served as text/plain with Contact, Expires under a year out, Policy and Canonical", async () => {
    for (const p of ["/.well-known/security.txt", "/security.txt"]) {
      const res = await fetch(srv.base + p);
      assert.strictEqual(res.status, 200, p);
      assert.match(res.headers.get("content-type") || "", /^text\/plain/);
      const txt = await res.text();
      assert.match(txt, /^Contact: mailto:legal@raveheart\.app$/m);
      assert.match(txt, /^Policy: https:\/\/raveheart\.app\/security$/m);
      assert.match(txt, /^Canonical: https:\/\/raveheart\.app\/\.well-known\/security\.txt$/m);
      const exp = Date.parse(/^Expires: (.+)$/m.exec(txt)[1]);
      assert.ok(exp > Date.parse("2026-12-10") && exp - Date.parse("2026-12-10") < 366 * 864e5);
    }
  });
});

describe("AA. Unknown URLs get a real 404; app routes, SPA deep links, SW, /.well-known and static files keep working", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => { if (srv) srv.stop(); });
  test("unknown paths return the branded 404 page", async () => {
    for (const p of ["/nope", "/wp-login.php", "/terms/extra", "/admin/secret", "/u/a/b", "/.well-known/nothing"]) {
      const res = await fetch(srv.base + p, { redirect: "manual" });
      assert.strictEqual(res.status, 404, p);
      const html = await res.text();
      assert.match(html, /<h1>Page not found<\/h1>/, p);
      assert.match(html, /noindex/);
    }
  });
  test("SPA shell still served for / and client deep links", async () => {
    for (const p of ["/", "/index.html", "/?post=12", "/join", "/join/", "/invite", "/join/ABC123", "/join/ABC123/", "/s/42", "/u/someone", "/invite/abcdef12", "/claim/tok123", "/admin/reports", "/admin/verify", "/t/ABC"]) {
      const res = await fetch(srv.base + p, { redirect: "manual" });
      assert.ok(res.status === 200 || res.status === 302, p + " " + res.status);
      if (res.status === 200) assert.match(await res.text(), /<div id="app"/, p);
    }
  });
  test("pages, static files, SW, security.txt and health still respond 200", async () => {
    for (const p of ["/terms", "/privacy", "/safety", "/security", "/accessibility", "/consumer-health-data", "/offline", "/verify-email", "/reset-password", "/sw.js", "/app.js", "/manifest.webmanifest", "/.well-known/security.txt", "/healthz", "/api/health"]) {
      const res = await fetch(srv.base + p);
      assert.strictEqual(res.status, 200, p);
    }
    assert.strictEqual((await fetch(srv.base + "/api/does-not-exist")).status, 404);
  });
});
