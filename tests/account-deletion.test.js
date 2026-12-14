"use strict";

// Delete-account page (/delete-account), its redirects and footer links, the Apple subscription note on
// the in-app delete sheet, and Stripe cancel-before-delete (self-delete and admin delete). Local server +
// temp SQLite + a fake Stripe client (tests/mock-stripe-preload.js). No real Stripe, no production accounts.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const root = path.join(__dirname, "..");
const readPublic = (name) => fs.readFileSync(path.join(root, "public", name), "utf8");
const billing = require("../src/stripe-billing");
const policyPages = require("../src/policy-pages");

function startServer({ mode, stripeKey, gated, extraEnv } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-delacct-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const logPath = path.join(dir, "stripe.log");
  const env = {
    ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0",
    NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", INVITE_ONLY: "0", SCREENING_NOTICE_ENFORCE: "off",
    MOCK_STRIPE_MODE: mode || "ok", MOCK_STRIPE_LOG: logPath, ...(extraEnv || {}),
  };
  delete env.DATABASE_URL;
  if (gated) delete env.INVITE_ONLY;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "KANDI_PUBLIC_URL", "STRIPE_SECRET_KEY", "RAVEHEART_STRIPE_SECRET_KEY", "STRIPE_PRICE_IDS"]) delete env[k];
  if (stripeKey) env.STRIPE_SECRET_KEY = stripeKey;
  const args = stripeKey ? ["--require", path.join(__dirname, "mock-stripe-preload.js")] : [];
  const child = spawn(process.execPath, [...args, path.join(root, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  const stripeLog = () => (fs.existsSync(logPath) ? fs.readFileSync(logPath, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []);
  return { base: "http://127.0.0.1:" + port, dbPath: path.join(dir, "k.sqlite"), ready, output: () => out, stripeLog, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  const jar = new Map();
  const call = async (method, url, body) => {
    const headers = { "Content-Type": "application/json" };
    const cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
    if (cookie) headers.Cookie = cookie;
    const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
    for (const line of raw) {
      const pair = String(line || "").split(";")[0];
      const i = pair.indexOf("=");
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  return call;
}

async function signup(base, username) {
  const c = client(base);
  const r = await c("POST", "/api/signup", {
    username, password: "test-pass-123", name: "Del " + username, age: 25, dateOfBirth: "2001-01-15",
    zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: username + "@example.com", meetIntent: "both",
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return { c, id: Number(r.data.user.id), username };
}

const rawDb = (srv, fn) => { const raw = new DatabaseSync(srv.dbPath); raw.exec("PRAGMA foreign_keys = ON;"); try { return fn(raw); } finally { raw.close(); } };
const setBilling = (srv, id, customer, sub) => rawDb(srv, (raw) => raw.prepare(`UPDATE users SET stripe_customer_id=?, stripe_subscription_id=? WHERE id=?`).run(customer, sub, id));
const userExists = (srv, id) => rawDb(srv, (raw) => Boolean(raw.prepare(`SELECT id FROM users WHERE id=?`).get(id)));
const del = (u) => u.c("DELETE", "/api/account", { username: u.username, confirm: "DELETE" });

describe("/delete-account page", () => {
  const html = readPublic("delete-account.html");

  test("names the app and developer, has every section and the exact steps", () => {
    assert.match(html, /<title>Delete your Raveheart account/);
    assert.match(html, /<h1>Delete your Raveheart account<\/h1>/);
    assert.match(html, /Raveheart, by Raveheart LLC/);
    assert.match(html, /Last updated December 9, 2026\./);
    for (const h of ["In the app", "On the web", "By email", "What is deleted", "What is kept", "Billing"]) assert.match(html, new RegExp("<h2>" + h + "</h2>"));
    assert.match(html, /Open the You tab, tap Settings, then tap Delete account\. Type your username and DELETE to confirm\./);
    assert.match(html, /newer versions of the app the tab is called Profile, and Settings is the gear icon/);
    assert.match(html, /Sign in at <a href="https:\/\/raveheart\.app\/">raveheart\.app<\/a> and use Delete account/);
    assert.match(html, /Email <a href="mailto:raveheart\.app@gmail\.com[^"]*">raveheart\.app@gmail\.com<\/a> from the email on your account with the subject “Delete my account”; we’ll confirm and delete within 30 days\./);
  });

  test("kept list says what the code does and no more", () => {
    assert.match(html, /as long as needed for safety review and legal reasons/);
    assert.match(html, /up to 365 days after the case or request is closed, or longer if law enforcement asks us to hold them/);
    assert.match(html, /legal and tax purposes/);
    assert.match(html, /Billing records held by Stripe stay with Stripe under its own policy/);
    assert.match(html, /device and browser caches/);
    assert.match(html, /Deleting your account doesn’t cancel an App Store subscription\. Cancel it in Settings, Apple ID, Subscriptions\./);
  });

  test("store apps see the same Stripe and website billing wording as the website (Boston, Dec 9 2026)", () => {
    const web = policyPages.render("delete-account.html", false);
    const native = policyPages.render("delete-account.html", true);
    for (const h of [web, native]) {
      assert.match(h, /Billing records held by Stripe stay with Stripe under its own policy\./);
      assert.match(h, /If you have a subscription you bought on the website \(through Stripe\), we cancel it when you delete your account/);
    }
    assert.match(native, /Deleting your account doesn’t cancel an App Store subscription\. Cancel it in Settings, Apple ID, Subscriptions\./);
    assert.doesNotMatch(native, /<!--/);
  });

  test("is registered with the other policy pages", () => {
    assert.equal(policyPages.PAGES["/delete-account"], "delete-account.html");
  });

  test("every policy-page footer that links Copyright also links Delete account", () => {
    let checked = 0;
    for (const f of fs.readdirSync(path.join(root, "public")).filter((n) => n.endsWith(".html"))) {
      const h = readPublic(f);
      if (!h.includes('<a href="/copyright">Copyright</a>')) continue;
      checked += 1;
      assert.match(h, /<a href="\/delete-account">Delete account<\/a>/, f + " footer");
    }
    assert.ok(checked >= 13, "footers checked: " + checked);
  });

  test("privacy Retention and deletion carries the approved sentences and links the page", () => {
    const h = policyPages.render("privacy.html", false); // website view: the Stripe billing sentence shows on the web (Dec 14 2026)
    const sec = h.slice(h.indexOf("<h2>Retention and deletion</h2>"), h.indexOf("<h2>Cookies</h2>"));
    const plain = sec.replace(/<!--\/?web-->/g, "").replace(/<a [^>]*>([^<]*)<\/a>/g, "$1");
    for (const t of [
      "open the You tab, tap Settings, then tap Delete account, then type your username and DELETE to confirm. You can also sign in at raveheart.app and delete your account there, or email raveheart.app@gmail.com (see raveheart.app/delete-account).",
      "Safety reports and their evidence are kept as long as needed for the review and for safety or legal reasons.",
      "Fraud-case records and intimate-image takedown records, including evidence, are kept for up to 365 days after the case or request is closed, or longer if law enforcement asks us to hold them.",
      "We keep records of your subscription consent for legal and tax purposes. Billing records held by Stripe stay with Stripe under its own policy.",
      "A safety report can include the email address on the reported account.",
      "Copies of photos may remain for a short time in device or browser caches after deletion.",
      "If you have a website subscription, we cancel it when your account is deleted. Deleting your account doesn't cancel an App Store subscription.",
      "If an account is banned, we keep a one-way coded copy of its email and username so it can't rejoin.",
    ]) assert.ok(plain.includes(t), "missing: " + t);
    assert.match(sec, /<a href="\/delete-account">raveheart\.app\/delete-account<\/a>/);
    assert.match(h, /Last updated December 14, 2026\./);
  });

  test("store apps get the same privacy deletion text, with the website-subscription sentence and no Stripe (Dec 14 2026)", () => {
    const native = policyPages.render("privacy.html", true);
    const sec = native.slice(native.indexOf("<h2>Retention and deletion</h2>"), native.indexOf("<h2>Cookies</h2>"));
    assert.match(sec, /We keep records of your subscription consent for legal and tax purposes\. Billing records held by our payment processor stay with that processor under its own policy\./);
    assert.doesNotMatch(sec, /Stripe/);
    assert.match(sec, /If you have a website subscription, we cancel it when your account is deleted\. Deleting your account doesn't cancel an App Store subscription\./);
    assert.doesNotMatch(sec, /<!--/);
    assert.doesNotMatch(sec, /payment notices/);
    assert.match(sec, /Deleting your account doesn't cancel an App Store subscription\./);
    assert.match(sec, /so it can't rejoin/);
  });

  test("terms: Safety Buddy says up to 20 people and the date is updated", () => {
    const h = readPublic("terms.html");
    assert.match(h, /Safety Buddy lets you pick up to 20 people to look out for you for a night\./);
    assert.doesNotMatch(h, /pick one person/);
    assert.match(h, /Last updated December 10, 2026\./);
  });

  test("the page lists the ban blocklist, the group handover and the banned-account note", () => {
    assert.match(html, /one-way coded copy of its email and username so it can’t rejoin/);
    assert.match(html, /passes to another member: first the admin who has been in the group longest/);
    assert.match(html, /banned or on a safety hold, it can’t be deleted in the app/);
  });

  test("app-screen footer lines in app.js do not get the link", () => {
    const js = readPublic("app.js");
    assert.doesNotMatch(js, /delete-account"[^`]*>Delete account<\/a>/);
    assert.equal((js.match(/href="\/delete-account"/g) || []).length, 0);
  });

  test("the in-app delete sheet carries the Apple subscription note", () => {
    const js = readPublic("app.js");
    const i = js.indexOf('if (o.type === "deleteAccount")');
    assert.ok(i > 0);
    const sheet = js.slice(i, js.indexOf('if (o.type === "likeLimit")', i));
    assert.match(sheet, /Deleting your account doesn't cancel an App Store subscription\. Cancel it in Settings, Apple ID, Subscriptions\./);
    assert.match(sheet, /Delete your account\?/);
  });
});

describe("cancelStripeForUser (fake Stripe)", () => {
  const cfg = { secretKey: "sk_test_placeholder_not_real", enabled: true };
  function fake({ failIds = [], retrieveStatus = "active", list } = {}) {
    const calls = [];
    const client = {
      subscriptions: {
        async list(p) { calls.push(["list", p]); return list || { has_more: false, data: [{ id: "s1", status: "active" }, { id: "s2", status: "trialing" }, { id: "s3", status: "past_due" }, { id: "s4", status: "canceled" }, { id: "s5", status: "incomplete" }] }; },
        async cancel(id, p) { calls.push(["cancel", id, p]); if (failIds.includes(id)) { const e = new Error("boom"); e.statusCode = 500; throw e; } return { id }; },
        async retrieve(id) { calls.push(["retrieve", id]); return { id, status: retrieveStatus }; },
      },
    };
    return { calls, client };
  }
  after(() => billing.setStripeFactory(null));

  test("stored subscription id: cancels it right away with no proration or final invoice", async () => {
    const f = fake(); billing.setStripeFactory(() => f.client);
    const r = await billing.cancelStripeForUser({ stripe_subscription_id: "sub_1", stripe_customer_id: "cus_1" }, cfg);
    assert.equal(r.ok, true);
    assert.deepEqual(f.calls, [["cancel", "sub_1", { invoice_now: false, prorate: false }]]);
  });

  test("missing subscription id: lists the customer and cancels active, trialing and past_due only", async () => {
    const f = fake(); billing.setStripeFactory(() => f.client);
    const r = await billing.cancelStripeForUser({ stripe_customer_id: "cus_2" }, cfg);
    assert.equal(r.ok, true);
    assert.equal(r.canceled, 3);
    assert.equal(f.calls[0][0], "list");
    assert.equal(f.calls[0][1].customer, "cus_2");
    assert.deepEqual(f.calls.filter((c) => c[0] === "cancel").map((c) => c[1]), ["s1", "s2", "s3"]);
    assert.ok(f.calls.filter((c) => c[0] === "cancel").every((c) => c[2].invoice_now === false && c[2].prorate === false));
  });

  test("a failed cancel returns ok:false (the delete aborts) and stops", async () => {
    const f = fake({ failIds: ["s2"] }); billing.setStripeFactory(() => f.client);
    const r = await billing.cancelStripeForUser({ stripe_customer_id: "cus_3" }, cfg);
    assert.equal(r.ok, false);
    assert.ok(!f.calls.some((c) => c[0] === "cancel" && c[1] === "s3"));
  });

  test("a subscription that is already canceled counts as done", async () => {
    const f = fake({ failIds: ["sub_9"], retrieveStatus: "canceled" }); billing.setStripeFactory(() => f.client);
    assert.equal((await billing.cancelStripeForUser({ stripe_subscription_id: "sub_9" }, cfg)).ok, true);
  });

  test("lookup failure, and Stripe not configured, abort when the user has billing ids", async () => {
    const bad = { subscriptions: { async list() { throw new Error("down"); } } };
    billing.setStripeFactory(() => bad);
    assert.equal((await billing.cancelStripeForUser({ stripe_customer_id: "cus_4" }, cfg)).ok, false);
    assert.equal((await billing.cancelStripeForUser({ stripe_customer_id: "cus_4" }, { secretKey: "", enabled: false })).ok, false);
    assert.equal((await billing.cancelStripeForUser({ stripe_subscription_id: "sub_4" }, { secretKey: "", enabled: false })).ok, false);
  });

  test("no billing ids: nothing to cancel, delete may go ahead, Stripe not needed", async () => {
    const r = await billing.cancelStripeForUser({ id: 1 }, { secretKey: "", enabled: false });
    assert.equal(r.ok, true);
    assert.equal(r.skipped, true);
  });
});

describe("/delete-account over HTTP (invite gate ON)", () => {
  let srv;
  before(async () => { srv = startServer({ gated: true }); await srv.ready; });
  after(() => { srv && srv.stop(); });

  test("the page is public and signed out", async () => {
    for (const p of ["/delete-account", "/delete-account.html"]) {
      const r = await fetch(srv.base + p);
      assert.equal(r.status, 200, p);
      const body = await r.text();
      assert.match(body, /<h1>Delete your Raveheart account<\/h1>/);
      assert.match(body, /Raveheart, by Raveheart LLC/);
    }
  });

  test("/account-deletion and /data-deletion redirect with a 301", async () => {
    for (const p of ["/account-deletion", "/data-deletion"]) {
      const r = await fetch(srv.base + p, { redirect: "manual" });
      assert.equal(r.status, 301, p);
      assert.equal(r.headers.get("location"), "/delete-account", p);
    }
  });

  test("the store apps get the page with the Stripe wording", async () => {
    const r = await fetch(srv.base + "/delete-account", { headers: { "X-Kandi-Client": "ios" } });
    const body = await r.text();
    assert.equal(r.status, 200);
    assert.match(body, /Billing records held by Stripe stay with Stripe under its own policy\./);
    assert.match(body, /website \(through Stripe\)/);
    assert.match(body, /App Store subscription/);
    assert.doesNotMatch(body, /<!--/);
  });
});

describe("delete flow over HTTP: Stripe is cancelled before the user row is removed", () => {
  let ok, fail, none;
  before(async () => {
    ok = startServer({ mode: "ok", stripeKey: "sk_test_placeholder_not_real" });
    fail = startServer({ mode: "fail", stripeKey: "sk_test_placeholder_not_real" });
    none = startServer({});
    await Promise.all([ok.ready, fail.ready, none.ready]);
  });
  after(() => { for (const s of [ok, fail, none]) s && s.stop(); });

  test("no stored subscription id: lists the customer, cancels all live subscriptions, then deletes", async () => {
    const u = await signup(ok.base, "del_cus_only");
    setBilling(ok, u.id, "cus_only_1", null);
    const r = await del(u);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const log = ok.stripeLog();
    assert.equal(log[0].call, "list");
    assert.equal(log[0].params.customer, "cus_only_1");
    assert.deepEqual(log.filter((l) => l.call === "cancel").map((l) => l.id), ["sub_active", "sub_trial", "sub_pastdue"]);
    assert.ok(log.filter((l) => l.call === "cancel").every((l) => l.params.invoice_now === false && l.params.prorate === false));
    assert.equal(userExists(ok, u.id), false);
  });

  test("stored subscription id: cancels that one and deletes", async () => {
    const u = await signup(ok.base, "del_sub_id");
    setBilling(ok, u.id, "cus_sub_1", "sub_direct_1");
    const before = ok.stripeLog().length;
    assert.equal((await del(u)).status, 200);
    const log = ok.stripeLog().slice(before);
    assert.deepEqual(log.map((l) => l.call + ":" + (l.id || "")), ["cancel:sub_direct_1"]);
    assert.equal(userExists(ok, u.id), false);
  });

  test("a member with no billing is deleted without touching Stripe", async () => {
    const u = await signup(ok.base, "del_no_billing");
    const before = ok.stripeLog().length;
    assert.equal((await del(u)).status, 200);
    assert.equal(ok.stripeLog().length, before);
    assert.equal(userExists(ok, u.id), false);
  });

  test("a failed cancel aborts: clear error, account and data stay, still signed in", async () => {
    const u = await signup(fail.base, "del_fail_cancel");
    setBilling(fail, u.id, "cus_fail_1", "sub_fail_1");
    const r = await del(u);
    assert.equal(r.status, 502);
    assert.equal(r.data.error, "We couldn't cancel your membership. Please try again or email raveheart.app@gmail.com.");
    assert.equal(userExists(fail, u.id), true);
    assert.equal((await u.c("GET", "/api/me")).status, 200);
    assert.ok(!/sk_test/.test(fail.output()), "no key in server output");
  });

  test("Stripe not configured while the member has a customer id: abort, nothing deleted", async () => {
    const u = await signup(none.base, "del_unconfigured");
    setBilling(none, u.id, "cus_x", null);
    const r = await del(u);
    assert.equal(r.status, 502);
    assert.match(r.data.error, /We couldn't cancel your membership/);
    assert.equal(userExists(none, u.id), true);
  });

  test("admin delete uses the same rule: a failed cancel leaves the account and records no ban", async () => {
    const admin = await signup(fail.base, "del_admin_a");
    rawDb(fail, (raw) => raw.prepare(`UPDATE users SET is_admin=1 WHERE id=?`).run(admin.id));
    const target = await signup(fail.base, "del_admin_t");
    setBilling(fail, target.id, "cus_adm_1", "sub_adm_1");
    const r = await admin.c("DELETE", "/api/admin/users/" + target.id, { confirm: target.username, fraudRisk: false });
    assert.equal(r.status, 502, JSON.stringify(r.data));
    assert.match(r.data.error, /couldn't cancel/i);
    assert.equal(userExists(fail, target.id), true);
    assert.equal(rawDb(fail, (raw) => raw.prepare(`SELECT banned_at FROM users WHERE id=?`).get(target.id).banned_at), null);
  });

  test("admin delete with a working Stripe cancels once, then deletes", async () => {
    const admin = await signup(ok.base, "del_admin_b");
    rawDb(ok, (raw) => raw.prepare(`UPDATE users SET is_admin=1 WHERE id=?`).run(admin.id));
    const target = await signup(ok.base, "del_admin_u");
    setBilling(ok, target.id, "cus_adm_2", "sub_adm_2");
    const before = ok.stripeLog().length;
    const r = await admin.c("DELETE", "/api/admin/users/" + target.id, { confirm: target.username, fraudRisk: false });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(ok.stripeLog().slice(before).map((l) => l.call + ":" + l.id), ["cancel:sub_adm_2"]);
    assert.equal(userExists(ok, target.id), false);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Boston, Dec 9 2026: ban bypass, Rave group handover, leftovers on delete.

const banBlocklist = require("../src/ban-blocklist");
const SECRET = "test-only-blocklist-secret-0123456789";

function sqliteAdapter(raw) {
  return {
    exec: async (sql) => raw.exec(sql),
    prepare: (sql) => ({
      run: async (...a) => raw.prepare(sql).run(...a),
      get: async (...a) => raw.prepare(sql).get(...a),
      all: async (...a) => raw.prepare(sql).all(...a),
    }),
  };
}

describe("ban blocklist (unit)", () => {
  const env = { BAN_BLOCKLIST_SECRET: SECRET };
  test("hashes are keyed, normalized, kind-separated and one-way", () => {
    const h1 = banBlocklist.hashOf("email", "  Some.One@Example.COM ", env);
    assert.equal(h1, banBlocklist.hashOf("email", "some.one@example.com", env));
    assert.match(h1, /^[0-9a-f]{64}$/);
    assert.notEqual(h1, banBlocklist.hashOf("username", "some.one@example.com", env));
    assert.notEqual(h1, banBlocklist.hashOf("email", "some.one@example.com", { BAN_BLOCKLIST_SECRET: SECRET + "x" }));
    assert.ok(!h1.includes("example"));
  });

  test("fails safe with no secret: nothing stored, nothing blocked, no crash", async () => {
    const raw = new DatabaseSync(":memory:");
    const db = sqliteAdapter(raw);
    assert.equal(banBlocklist.hashOf("email", "a@b.co", {}), null);
    assert.equal(banBlocklist.hashOf("email", "a@b.co", { BAN_BLOCKLIST_SECRET: "short" }), null);
    assert.equal((await banBlocklist.recordBan(db, { email: "a@b.co", username: "abc" }, {})).disabled, true);
    assert.equal((await banBlocklist.isBlocked(db, { email: "a@b.co" }, {})).blocked, false);
    assert.equal((await banBlocklist.backfill(db, {})).disabled, true);
  });

  test("recordBan then isBlocked; backfill covers current bans but not takedown suspensions; idempotent", async () => {
    const raw = new DatabaseSync(":memory:");
    raw.exec(`CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, email TEXT, banned_at TEXT, takedown_suspended_id INTEGER)`);
    raw.prepare(`INSERT INTO users VALUES (1,'banned_one','Banned.One@Example.com','2026-12-01',NULL)`).run();
    raw.prepare(`INSERT INTO users VALUES (2,'suspended_one','susp@example.com','2026-12-01',5)`).run();
    raw.prepare(`INSERT INTO users VALUES (3,'fine_one','fine@example.com',NULL,NULL)`).run();
    const db = sqliteAdapter(raw);
    assert.equal((await banBlocklist.backfill(db, env)).users, 1);
    assert.equal((await banBlocklist.backfill(db, env)).users, 1);
    assert.equal(raw.prepare(`SELECT COUNT(*) c FROM ban_blocklist`).get().c, 2);
    assert.equal((await banBlocklist.isBlocked(db, { email: "banned.one@example.com" }, env)).blocked, true);
    assert.equal((await banBlocklist.isBlocked(db, { username: "BANNED_ONE " }, env)).blocked, true);
    assert.equal((await banBlocklist.isBlocked(db, { email: "susp@example.com", username: "suspended_one" }, env)).blocked, false);
    assert.equal((await banBlocklist.isBlocked(db, { email: "fine@example.com", username: "fine_one" }, env)).blocked, false);
    const dump = JSON.stringify(raw.prepare(`SELECT * FROM ban_blocklist`).all());
    assert.ok(!/banned|example/i.test(dump), "table holds only hashes");
  });
});

describe("ban bypass, group handover and leftovers over HTTP", () => {
  let srv, plain;
  before(async () => {
    srv = startServer({ extraEnv: { BAN_BLOCKLIST_SECRET: SECRET } });
    plain = startServer({});
    await Promise.all([srv.ready, plain.ready]);
  });
  after(() => { for (const s of [srv, plain]) s && s.stop(); });

  const makeAdmin = async (s, name) => { const a = await signup(s.base, name); rawDb(s, (raw) => raw.prepare(`UPDATE users SET is_admin=1 WHERE id=?`).run(a.id)); return a; };

  test("a banned account can't delete itself in the app; the message is the approved one", async () => {
    const u = await signup(srv.base, "ban_self_del");
    rawDb(srv, (raw) => raw.prepare(`UPDATE users SET banned_at=?, ban_reason='x' WHERE id=?`).run(new Date().toISOString(), u.id));
    const r = await del(u);
    assert.equal(r.status, 403);
    assert.equal(r.data.error, "This account can't be deleted in the app right now. Email raveheart.app@gmail.com to request deletion.");
    assert.equal(userExists(srv, u.id), true);
  });

  test("fraud-banned and held accounts are blocked too, and /api/me tells the app", async () => {
    const f = await signup(srv.base, "ban_fraud_del");
    rawDb(srv, (raw) => raw.prepare(`UPDATE users SET fraud_ban_initiated_at=? WHERE id=?`).run(new Date().toISOString(), f.id));
    assert.equal((await del(f)).status, 403);
    assert.equal(userExists(srv, f.id), true);
    const h = await signup(srv.base, "ban_held_del");
    assert.equal((await h.c("GET", "/api/me")).data.deletionBlocked, false);
    rawDb(srv, (raw) => raw.prepare(`UPDATE users SET hold_at=? WHERE id=?`).run(new Date().toISOString(), h.id));
    assert.equal((await h.c("GET", "/api/me")).data.deletionBlocked, true);
    const r = await del(h);
    assert.equal(r.status, 403);
    assert.equal(r.data.code, "deletion_blocked");
    assert.equal(userExists(srv, h.id), true);
  });

  test("the app's delete sheet shows the message instead of the form for those accounts", () => {
    const js = readPublic("app.js");
    assert.match(js, /state\.deletionBlocked = Boolean\(data\.deletionBlocked\)/);
    const i = js.indexOf('if (o.type === "deleteAccount")');
    const sheet = js.slice(i, js.indexOf('if (o.type === "likeLimit")', i));
    assert.match(sheet, /if \(state\.deletionBlocked\)/);
    assert.match(sheet, /This account can't be deleted in the app right now\. Email .*raveheart\.app@gmail\.com.* to request deletion\./);
  });

  test("admin delete still works on a banned account, and the ban goes on the blocklist", async () => {
    const admin = await makeAdmin(srv, "bl_admin");
    const t = await signup(srv.base, "bl_target");
    rawDb(srv, (raw) => raw.prepare(`UPDATE users SET banned_at=? WHERE id=?`).run(new Date().toISOString(), t.id));
    const r = await admin.c("DELETE", "/api/admin/users/" + t.id, { confirm: t.username, fraudRisk: false });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(userExists(srv, t.id), false);
    // entries stay after the banned account is deleted, and hold only hashes
    const rows = rawDb(srv, (raw) => raw.prepare(`SELECT kind, hash FROM ban_blocklist`).all());
    assert.ok(rows.some((x) => x.kind === "email") && rows.some((x) => x.kind === "username"));
    assert.ok(!/bl_target/.test(JSON.stringify(rows)));
    assert.ok(rows.some((x) => x.hash === banBlocklist.hashOf("username", "bl_target", { BAN_BLOCKLIST_SECRET: SECRET })));
  });

  test("signup with a banned email or username gets one generic refusal; fresh details work", async () => {
    const body = (o) => ({ password: "test-pass-123", name: "Re Join", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", meetIntent: "both", ...o });
    const c = client(srv.base);
    const sameName = await c("POST", "/api/signup", body({ username: "bl_target", email: "other_new@example.com" }));
    const sameEmail = await c("POST", "/api/signup", body({ username: "bl_brand_new", email: "BL_Target@Example.com" }));
    for (const r of [sameName, sameEmail]) {
      assert.equal(r.status, 403, JSON.stringify(r.data));
      assert.equal(r.data.error, "We can't create an account with these details.");
      assert.equal(r.data.code, "signup_unavailable");
    }
    const fresh = await client(srv.base)("POST", "/api/signup", body({ username: "bl_brand_new", email: "bl_brand_new@example.com" }));
    assert.equal(fresh.status, 200, JSON.stringify(fresh.data));
  });

  test("changing an email to a banned one is refused", async () => {
    const u = await signup(srv.base, "bl_changer");
    const r = await u.c("POST", "/api/me/email", { email: "bl_target@example.com" });
    assert.equal(r.status, 403, JSON.stringify(r.data));
    assert.equal(r.data.code, "signup_unavailable");
    const ok = await u.c("POST", "/api/me/email", { email: "bl_changer2@example.com" });
    assert.equal(ok.status, 200, JSON.stringify(ok.data));
  });

  test("with no secret configured the ban still works and signups are not blocked (fails safe)", async () => {
    const admin = await makeAdmin(plain, "pl_admin");
    const t = await signup(plain.base, "pl_target");
    assert.equal((await admin.c("DELETE", "/api/admin/users/" + t.id, { confirm: t.username, fraudRisk: false })).status, 200);
    const again = await signup(plain.base, "pl_target");
    assert.ok(again.id);
  });

  test("deleting a group's creator hands the group to the longest-standing admin", async () => {
    const owner = await signup(srv.base, "cr_owner_a");
    const early = await signup(srv.base, "cr_member_a");
    const adm1 = await signup(srv.base, "cr_admin_a1");
    const adm2 = await signup(srv.base, "cr_admin_a2");
    const crewId = rawDb(srv, (raw) => {
      const id = Number(raw.prepare(`INSERT INTO crews (name, created_by) VALUES ('Handover A', ?)`).run(owner.id).lastInsertRowid);
      const m = raw.prepare(`INSERT INTO crew_members (crew_id, user_id, role, created_at) VALUES (?,?,?,?)`);
      m.run(id, owner.id, "owner", "2026-01-01"); m.run(id, early.id, "member", "2026-01-02");
      m.run(id, adm1.id, "admin", "2026-02-01"); m.run(id, adm2.id, "admin", "2026-03-01");
      return id;
    });
    assert.equal((await del(owner)).status, 200);
    const after = rawDb(srv, (raw) => ({
      crew: raw.prepare(`SELECT created_by FROM crews WHERE id=?`).get(crewId),
      roles: Object.fromEntries(raw.prepare(`SELECT user_id, role FROM crew_members WHERE crew_id=?`).all(crewId).map((r) => [r.user_id, r.role])),
    }));
    assert.equal(after.crew.created_by, adm1.id);
    assert.deepEqual(after.roles, { [early.id]: "member", [adm1.id]: "owner", [adm2.id]: "admin" });
  });

  test("with no admin the longest-standing member takes over and becomes owner", async () => {
    const owner = await signup(srv.base, "cr_owner_b");
    const m1 = await signup(srv.base, "cr_member_b1");
    const m2 = await signup(srv.base, "cr_member_b2");
    const crewId = rawDb(srv, (raw) => {
      const id = Number(raw.prepare(`INSERT INTO crews (name, created_by) VALUES ('Handover B', ?)`).run(owner.id).lastInsertRowid);
      const m = raw.prepare(`INSERT INTO crew_members (crew_id, user_id, role, created_at) VALUES (?,?,?,?)`);
      m.run(id, owner.id, "owner", "2026-01-01"); m.run(id, m2.id, "member", "2026-02-02"); m.run(id, m1.id, "member", "2026-02-01");
      return id;
    });
    assert.equal((await del(owner)).status, 200);
    const after = rawDb(srv, (raw) => ({
      created_by: raw.prepare(`SELECT created_by FROM crews WHERE id=?`).get(crewId).created_by,
      roles: Object.fromEntries(raw.prepare(`SELECT user_id, role FROM crew_members WHERE crew_id=?`).all(crewId).map((r) => [r.user_id, r.role])),
    }));
    assert.equal(after.created_by, m1.id);
    assert.deepEqual(after.roles, { [m1.id]: "owner", [m2.id]: "member" });
  });

  test("a group nobody else is in is deleted with its messages; groups other people created are untouched", async () => {
    const owner = await signup(srv.base, "cr_owner_c");
    const other = await signup(srv.base, "cr_other_c");
    const ids = rawDb(srv, (raw) => {
      const solo = Number(raw.prepare(`INSERT INTO crews (name, created_by) VALUES ('Solo', ?)`).run(owner.id).lastInsertRowid);
      raw.prepare(`INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,'owner')`).run(solo, owner.id);
      raw.prepare(`INSERT INTO crew_messages (crew_id, from_id, text) VALUES (?,?,'hi')`).run(solo, owner.id);
      const theirs = Number(raw.prepare(`INSERT INTO crews (name, created_by) VALUES ('Theirs', ?)`).run(other.id).lastInsertRowid);
      raw.prepare(`INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,'owner')`).run(theirs, other.id);
      raw.prepare(`INSERT INTO crew_members (crew_id, user_id, role) VALUES (?,?,'member')`).run(theirs, owner.id);
      return { solo, theirs };
    });
    assert.equal((await del(owner)).status, 200);
    rawDb(srv, (raw) => {
      assert.equal(raw.prepare(`SELECT COUNT(*) c FROM crews WHERE id=?`).get(ids.solo).c, 0);
      assert.equal(raw.prepare(`SELECT COUNT(*) c FROM crew_messages WHERE crew_id=?`).get(ids.solo).c, 0);
      assert.equal(raw.prepare(`SELECT COUNT(*) c FROM crews WHERE id=?`).get(ids.theirs).c, 1);
      assert.equal(raw.prepare(`SELECT COUNT(*) c FROM crew_members WHERE crew_id=?`).get(ids.theirs).c, 1);
    });
  });

  test("leftovers are cleaned up; subscription consents and report-evidence chat files stay", async () => {
    const me = await signup(srv.base, "lo_me");
    const other = await signup(srv.base, "lo_other");
    const third = await signup(srv.base, "lo_third");
    await me.c("POST", "/api/like", { userId: other.id, type: "photo", targetId: "0" });
    await other.c("POST", "/api/like", { userId: me.id, type: "photo", targetId: "0" });
    const now = new Date().toISOString();
    rawDb(srv, (raw) => {
      const matchId = raw.prepare(`SELECT id FROM matches WHERE a_id=? OR b_id=?`).get(me.id, me.id).id;
      const cf = raw.prepare(`INSERT INTO chat_files (id, user_id, match_id, mime, data, held) VALUES (?,?,?,?,?,?)`);
      cf.run("lo-file-other", other.id, matchId, "image/png", "x", 0);
      cf.run("lo-file-me", me.id, matchId, "image/png", "x", 0);
      cf.run("lo-file-held", other.id, matchId, "image/png", "x", 1);
      raw.prepare(`INSERT INTO subscription_notices (user_id, kind, period_key) VALUES (?,?,?)`).run(me.id, "renewal", "p1");
      raw.prepare(`INSERT INTO subscription_consents (user_id, plan_key) VALUES (?,?)`).run(me.id, "plus_monthly");
      raw.prepare(`INSERT INTO screening_notice_acks (user_id, version, text_sha256, acked_at) VALUES (?,?,?,?)`).run(me.id, "v1", "abc", now);
      raw.prepare(`INSERT INTO unmatched_pairs (a_id, b_id, created_at) VALUES (?,?,?)`).run(Math.min(me.id, third.id), Math.max(me.id, third.id), now);
      raw.prepare(`INSERT INTO trade_offers (id, code, host_id, guest_id) VALUES (?,?,?,?)`).run("lo-offer", "LO1234", me.id, third.id);
      raw.prepare(`INSERT INTO referrals (inviter_id, invitee_id, code, status, created_at, signup_ip, device_id) VALUES (?,?,?,?,?,?,?)`).run(me.id, third.id, "c1", "pending", now, "1.2.3.4", "dev1");
      raw.prepare(`INSERT INTO referrals (inviter_id, invitee_id, code, status, created_at, signup_ip, device_id) VALUES (?,?,?,?,?,?,?)`).run(other.id, me.id, "c2", "pending", now, "5.6.7.8", "dev2");
    });
    assert.equal((await del(me)).status, 200);
    rawDb(srv, (raw) => {
      const count = (sql, ...a) => raw.prepare(sql).get(...a).c;
      assert.equal(count(`SELECT COUNT(*) c FROM subscription_notices WHERE user_id=?`, me.id), 0);
      assert.equal(count(`SELECT COUNT(*) c FROM screening_notice_acks WHERE user_id=?`, me.id), 0);
      assert.equal(count(`SELECT COUNT(*) c FROM unmatched_pairs WHERE a_id=? OR b_id=?`, me.id, me.id), 0);
      assert.equal(count(`SELECT COUNT(*) c FROM trade_offers WHERE host_id=? OR guest_id=?`, me.id, me.id), 0);
      assert.equal(count(`SELECT COUNT(*) c FROM referrals WHERE inviter_id=? OR invitee_id=?`, me.id, me.id), 0);
      assert.equal(count(`SELECT COUNT(*) c FROM chat_files WHERE id IN ('lo-file-other','lo-file-me')`), 0);
      assert.equal(count(`SELECT COUNT(*) c FROM chat_files WHERE id='lo-file-held'`), 1, "held evidence stays");
      assert.equal(count(`SELECT COUNT(*) c FROM subscription_consents WHERE user_id=?`, me.id), 1, "consents kept");
    });
  });
});

describe("unban removes the member from the ban blocklist (Boston, Dec 9 2026)", () => {
  let srv, admin;
  const env = { BAN_BLOCKLIST_SECRET: SECRET };
  before(async () => {
    srv = startServer({ extraEnv: env });
    await srv.ready;
    admin = await signup(srv.base, "ub_admin");
    rawDb(srv, (raw) => raw.prepare(`UPDATE users SET is_admin=1 WHERE id=?`).run(admin.id));
  });
  after(() => srv && srv.stop());

  const listed = (u) => rawDb(srv, (raw) => {
    const e = raw.prepare(`SELECT 1 x FROM ban_blocklist WHERE kind='email' AND hash=?`).get(banBlocklist.hashOf("email", u.username + "@example.com", env));
    const n = raw.prepare(`SELECT 1 x FROM ban_blocklist WHERE kind='username' AND hash=?`).get(banBlocklist.hashOf("username", u.username, env));
    return Boolean(e) && Boolean(n);
  });
  const signupBody = (username, email) => ({ username, email, password: "test-pass-123", name: "Un " + username, age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", meetIntent: "both" });

  test("removeBan (unit): drops both hashes, leaves others, safe twice and without a secret", async () => {
    banBlocklist.resetForTests();
    const raw = new DatabaseSync(":memory:");
    const db = sqliteAdapter(raw);
    await banBlocklist.recordBan(db, { email: "a@example.com", username: "aaa" }, env);
    await banBlocklist.recordBan(db, { email: "b@example.com", username: "bbb" }, env);
    await banBlocklist.removeBan(db, { email: "A@example.com ", username: "AAA" }, env);
    await banBlocklist.removeBan(db, { email: "a@example.com", username: "aaa" }, env);
    assert.equal((await banBlocklist.isBlocked(db, { email: "a@example.com" }, env)).blocked, false);
    assert.equal((await banBlocklist.isBlocked(db, { username: "aaa" }, env)).blocked, false);
    assert.equal((await banBlocklist.isBlocked(db, { email: "b@example.com" }, env)).blocked, true);
    assert.equal((await banBlocklist.removeBan(db, { email: "b@example.com" }, {})).disabled, true);
    assert.equal((await banBlocklist.isBlocked(db, { email: "b@example.com" }, env)).blocked, true);
  });

  test("admin unban after a report-queue ban clears the blocklist, and the details can sign up again", async () => {
    const t = await signup(srv.base, "ub_target");
    const reporter = await signup(srv.base, "ub_reporter");
    const rep = await reporter.c("POST", "/api/report/misconduct", { username: t.username, reason: "Harassment or threats", details: "test report details" });
    assert.equal(rep.status, 200, JSON.stringify(rep.data));
    const reportId = rep.data.reportId;
    const ban = await admin.c("POST", "/api/admin/reports/" + reportId, { action: "ban", fraudRisk: false, note: "test ban" });
    assert.equal(ban.status, 200, JSON.stringify(ban.data));
    assert.equal(listed(t), true, "ban wrote the blocklist");

    const un = await admin.c("POST", "/api/admin/users/" + t.id + "/unban", { note: "mistake" });
    assert.equal(un.status, 200, JSON.stringify(un.data));
    assert.equal(listed(t), false, "unban removed the blocklist entries");

    // the unbanned member deletes their own account; that is not a ban, so nothing is re-blocklisted
    const login = await t.c("POST", "/api/login", { username: t.username, password: "test-pass-123" });
    assert.equal(login.status, 200, JSON.stringify(login.data));
    const del = await t.c("DELETE", "/api/account", { username: t.username, confirm: "DELETE" });
    assert.equal(del.status, 200, JSON.stringify(del.data));
    assert.equal(listed(t), false);
    const again = await client(srv.base)("POST", "/api/signup", signupBody("ub_target", "ub_target@example.com"));
    assert.equal(again.status, 200, JSON.stringify(again.data));
  });

  test("every path that clears banned_at also removes the blocklist entry (admin unban and takedown suspension lift)", () => {
    const mod = fs.readFileSync(path.join(root, "src/moderation.js"), "utf8");
    const td = fs.readFileSync(path.join(root, "src/takedown.js"), "utf8");
    const unban = mod.slice(mod.indexOf('app.post("/api/admin/users/:id/unban"'), mod.indexOf('// Lift a sticky under-18 block'));
    assert.match(unban, /banned_at=NULL/);
    assert.match(unban, /banBlocklist\.removeBan\(/);
    const lift = td.slice(td.indexOf("async function liftSuspension("), td.indexOf("// ---- intake ----"));
    assert.match(lift, /banned_at=NULL/);
    assert.match(lift, /banBlocklist\.removeBan\(/);
  });

  test("admin unban of a fraud ban (with note) also clears the blocklist", async () => {
    const t = await signup(srv.base, "ub_fraud");
    const reporter = await signup(srv.base, "ub_freporter");
    const rep = await reporter.c("POST", "/api/report/misconduct", { username: t.username, reason: "Scam or asking for money", details: "test report details" });
    const reportId = rep.data.reportId;
    const ban = await admin.c("POST", "/api/admin/reports/" + reportId, { action: "ban", fraudRisk: true, note: "fraud ban test" });
    assert.equal(ban.status, 200, JSON.stringify(ban.data));
    assert.equal(listed(t), true);
    assert.equal((await admin.c("POST", "/api/admin/users/" + t.id + "/unban", {})).status, 400, "fraud unban needs a note");
    assert.equal(listed(t), true, "a refused unban leaves the blocklist alone");
    const un = await admin.c("POST", "/api/admin/users/" + t.id + "/unban", { note: "cleared after review" });
    assert.equal(un.status, 200, JSON.stringify(un.data));
    assert.equal(listed(t), false);
  });
});

describe("held-exemption helper (one place for per-row held checks)", () => {
  const { notHeldSql } = require("../src/deletion-holds");
  test("covers report holds (held=1) and the CSAM evidence hold (evidence_case_id)", () => {
    assert.equal(notHeldSql(), "(COALESCE(held,0)=0 AND evidence_case_id IS NULL)");
    assert.equal(notHeldSql("f"), "(COALESCE(f.held,0)=0 AND f.evidence_case_id IS NULL)");
  });
  test("account-deletion held checks go through the helper, not inline SQL", () => {
    for (const f of ["src/server.js", "src/photo.js"]) {
      const src = fs.readFileSync(path.join(root, f), "utf8");
      assert.ok(!src.includes("COALESCE(held,0)=0"), f + " still has an inline held check");
      assert.match(src, /notHeldSql\(\)/, f);
    }
  });
});
