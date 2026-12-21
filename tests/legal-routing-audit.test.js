"use strict";

// Legal/public page copy + routing audit fixes (Boston approved, Dec 17 2026).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.join(__dirname, "..");

const ROUTES = [
  "/terms", "/privacy", "/refund-policy", "/copyright", "/support", "/safety", "/contact",
  "/delete-account", "/report-image", "/acceptable-use", "/consumer-health-data", "/pricing",
  "/law-enforcement", "/accessibility", "/security",
];

function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-legal-routing-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL"]) delete env[k];
  const child = spawn(process.execPath, [path.join(root, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
  return { child, base, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

async function get(base, p) {
  const res = await fetch(base + p, { redirect: "manual" });
  const body = await res.text();
  return { status: res.status, location: res.headers.get("location"), body };
}

describe("legal/public page routing and copy audit", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => { if (srv) srv.stop(); });

  test("all 15 canonical legal/public routes return 200", async () => {
    for (const p of ROUTES) {
      const r = await get(srv.base, p);
      assert.equal(r.status, 200, p);
    }
  });

  test("trailing-slash variants 301 to the canonical path", async () => {
    for (const p of ROUTES) {
      const r = await get(srv.base, p + "/");
      assert.equal(r.status, 301, p + "/");
      assert.equal(r.location, p, p + "/");
    }
  });

  test("uppercase and mixed-case variants (with or without trailing slash) 301 to the canonical path", async () => {
    for (const p of ROUTES) {
      for (const v of [p.toUpperCase(), p.toUpperCase() + "/", "/" + p[1].toUpperCase() + p.slice(2), "/" + p[1].toUpperCase() + p.slice(2) + "/"]) {
        const r = await get(srv.base, v);
        assert.equal(r.status, 301, v);
        assert.equal(r.location, p, v);
      }
    }
    for (const [v, p] of [["/TERMS", "/terms"], ["/Privacy", "/privacy"], ["/TERMS/", "/terms"]]) {
      const r = await get(srv.base, v);
      assert.equal(r.status, 301, v);
      assert.equal(r.location, p, v);
    }
  });

  test("query strings are preserved on redirects", async () => {
    const r = await get(srv.base, "/TERMS/?utm_source=x&a=1");
    assert.equal(r.status, 301);
    assert.equal(r.location, "/terms?utm_source=x&a=1");
  });

  test("aliases with slash/case variants 301 to their own lowercase path; .html pages still 200", async () => {
    for (const [v, p] of [["/aup/", "/aup"], ["/AUP", "/aup"], ["/refund/", "/refund"], ["/REFUNDS/", "/refunds"], ["/Terms.html", "/terms.html"], ["/terms.html/", "/terms.html"]]) {
      const r = await get(srv.base, v);
      assert.equal(r.status, 301, v);
      assert.equal(r.location, p, v);
    }
    for (const p of ["/aup", "/refund", "/refunds", "/terms.html"]) assert.equal((await get(srv.base, p)).status, 200, p);
  });

  test("/dmca variants 301 to /copyright", async () => {
    for (const v of ["/dmca", "/dmca/", "/DMCA", "/DMCA/"]) {
      const r = await get(srv.base, v);
      assert.equal(r.status, 301, v);
      assert.equal(r.location, "/copyright", v);
    }
  });

  test("existing routes are unaffected: account-deletion redirect, API, health, app shell, 404s", async () => {
    const ad = await get(srv.base, "/account-deletion");
    assert.equal(ad.status, 301);
    assert.equal(ad.location, "/delete-account");
    assert.equal((await get(srv.base, "/api/health")).status, 200);
    assert.equal((await get(srv.base, "/")).status, 200);
    assert.equal((await get(srv.base, "/terms//")).status, 404);
    assert.equal((await get(srv.base, "/no-such-page")).status, 404);
  });

  test("/copyright drops the stale Copyright Office Gmail sentence and shows Dec 17, 2026", async () => {
    const r = await get(srv.base, "/copyright");
    assert.equal(r.status, 200);
    assert.ok(!r.body.includes("Our designated agent registration with the U.S. Copyright Office lists raveheart.app@gmail.com"));
    assert.ok(!r.body.includes("which also reaches us"));
    assert.ok(r.body.includes("Last updated December 17, 2026."));
    assert.ok(!r.body.includes("Last updated December 10, 2026."));
    assert.ok(r.body.includes("mailto:copyright@raveheart.app"));
  });

  test("/consumer-health-data links to the current Nevada AG complaints page", async () => {
    const r = await get(srv.base, "/consumer-health-data");
    assert.equal(r.status, 200);
    assert.ok(r.body.includes('href="https://www.ag.nv.gov/complaints-faqs"'));
    assert.ok(!r.body.includes("ag.nv.gov/Complaints/File_Complaint/"));
  });

  test("/contact names raveheart.app@gmail.com in the support line", async () => {
    const r = await get(srv.base, "/contact");
    assert.equal(r.status, 200);
    assert.match(r.body, /<p>Use <a href="mailto:raveheart\.app@gmail\.com">raveheart\.app@gmail\.com<\/a> for support, billing and refund questions, and deletion requests\./);
    assert.ok(!r.body.includes("Use this address for support"));
  });

  test("SW cache is kandi-v134; NAV_V2 off and TERMS_VERSION unchanged", () => {
    const sw = fs.readFileSync(path.join(root, "public", "sw.js"), "utf8");
    assert.ok(sw.includes('const CACHE = "kandi-v134"'));
    assert.ok(fs.readFileSync(path.join(root, "src", "terms.js"), "utf8").includes('const TERMS_VERSION = "2026-12-10"'));
    assert.ok(fs.readFileSync(path.join(root, "src", "server.js"), "utf8").includes('navV2: process.env.NAV_V2 === "1"'));
  });
});
