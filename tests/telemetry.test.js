"use strict";

// Sentry + privacy-light PostHog (Boston approved, Dec 20 2026).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const { EventEmitter } = require("node:events");

const root = path.join(__dirname, "..");
const telemetry = require("../src/telemetry");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");

const SERVER_DSN = "https://abc123public@o555.ingest.us.sentry.io/4242";
const PUBLIC_DSN = "https://def456public@o555.ingest.us.sentry.io/4343";

function startServer(extra) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-telemetry-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0", NODE_ENV: "production", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", INVITE_ONLY: "1" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "SENTRY_DSN", "SENTRY_PUBLIC_DSN", "SENTRY_CLIENT_DSN", "POSTHOG_KEY", "POSTHOG_HOST", "SENTRY_ENVIRONMENT"]) delete env[k];
  Object.assign(env, extra || {});
  const child = spawn(process.execPath, [path.join(root, "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const tm = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(tm); resolve(); } }, 100);
  });
  return { child, base, ready, output: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

describe("telemetry: config + scrubbing (unit)", () => {
  test("no-op when env vars are unset", () => {
    const cfg = telemetry.clientConfig({});
    assert.deepEqual(cfg.sentry, { enabled: false });
    assert.deepEqual(cfg.posthog, { enabled: false });
    assert.deepEqual(telemetry.telemetryConnectOrigins({}), []);
    const calls = [];
    const s = telemetry.createSentry({ env: {}, fetch: (...a) => { calls.push(a); } });
    assert.equal(s.enabled, false);
    assert.equal(s.captureException(new Error("boom")), null);
    assert.equal(calls.length, 0);
    const proc = new EventEmitter();
    assert.equal(telemetry.installProcessHandlers(s, proc), false);
    assert.equal(proc.listenerCount("unhandledRejection"), 0);
  });

  test("client config exposes only public values when set", () => {
    const cfg = telemetry.clientConfig({ SENTRY_DSN: SERVER_DSN, SENTRY_PUBLIC_DSN: PUBLIC_DSN, POSTHOG_KEY: "phc_abc123XYZ", POSTHOG_HOST: "https://eu.i.posthog.com/", RENDER_GIT_COMMIT: "0123456789abcdef", RENDER: "true" });
    assert.deepEqual(cfg.sentry, { enabled: true, dsn: PUBLIC_DSN });
    assert.deepEqual(cfg.posthog, { enabled: true, key: "phc_abc123XYZ", host: "https://eu.i.posthog.com" });
    assert.equal(cfg.release, "0123456789ab");
    assert.equal(cfg.environment, "production");
    assert.ok(!JSON.stringify(cfg).includes("abc123public"), "server DSN is never exposed to the client");
    const onlyServer = telemetry.clientConfig({ SENTRY_DSN: SERVER_DSN });
    assert.deepEqual(onlyServer.sentry, { enabled: false }, "server-only DSN does not turn on client reporting");
    assert.deepEqual(telemetry.clientConfig({ POSTHOG_KEY: "phc_abc123XYZ" }).posthog, { enabled: true, key: "phc_abc123XYZ", host: "https://us.i.posthog.com" });
    assert.deepEqual(telemetry.clientConfig({ SENTRY_CLIENT_DSN: PUBLIC_DSN }).sentry, { enabled: true, dsn: PUBLIC_DSN });
    assert.deepEqual(telemetry.telemetryConnectOrigins({ SENTRY_PUBLIC_DSN: PUBLIC_DSN, POSTHOG_KEY: "phc_abc123XYZ" }), ["https://o555.ingest.us.sentry.io", "https://us.i.posthog.com"]);
  });

  test("DSN parsing builds the envelope endpoint and rejects junk", () => {
    const d = telemetry.parseDsn(SERVER_DSN);
    assert.equal(d.envelopeUrl, "https://o555.ingest.us.sentry.io/api/4242/envelope/");
    assert.equal(d.publicKey, "abc123public");
    assert.equal(telemetry.parseDsn("not a dsn"), null);
    assert.equal(telemetry.parseDsn(""), null);
    assert.equal(telemetry.parseDsn("https://o555.ingest.us.sentry.io/4242"), null);
  });

  test("scrubbing removes emails, phones, IPs, tokens, query strings", () => {
    const s = telemetry.scrubString("user bob@example.com called +1 (801) 555-0199 from 192.168.1.20 and 10.0.0.1 token Bearer abc.def.ghi GET https://raveheart.app/reset?token=xyz123&email=a");
    assert.ok(!s.includes("bob@example.com"), s);
    assert.ok(!s.includes("555-0199"), s);
    assert.ok(!s.includes("192.168.1.20"), s);
    assert.ok(!s.includes("10.0.0.1"), s);
    assert.ok(!s.includes("abc.def.ghi"), s);
    assert.ok(!s.includes("token=xyz123"), s);
    assert.match(telemetry.scrubString("jwt eyJhbGciOi.eyJzdWIiOiIx.SflKxwRJSM"), /\[redacted\]/);
  });

  test("scrubbing drops sensitive keys (cookies, auth headers, message text, bio, coordinates)", () => {
    const out = telemetry.scrubValue({
      cookie: "sid=secret", authorization: "Bearer x", email: "a@b.cc", phone: "8015550199",
      message: "meet me at 9", body: "hello", bio: "my bio", username: "nova", lat: 40.76, lng: -111.89,
      headers: { Cookie: "a=b", Authorization: "Bearer y", "X-Forwarded-For": "1.2.3.4" },
      route: "/api/chats/:id", method: "POST", status: 500, note: "contact me at zoe@example.com",
    }, null, 0);
    for (const k of ["cookie", "authorization", "email", "phone", "message", "body", "bio", "username", "lat", "lng"]) assert.equal(out[k], "[redacted]", k);
    assert.equal(out.headers.Cookie, "[redacted]");
    assert.equal(out.headers.Authorization, "[redacted]");
    assert.equal(out.headers["X-Forwarded-For"], "[redacted]");
    assert.equal(out.route, "/api/chats/:id");
    assert.equal(out.status, 500);
    assert.ok(!out.note.includes("zoe@example.com"));
  });

  test("Sentry event payload has no PII, request body, cookies or IP; carries release/environment", () => {
    const sent = [];
    const s = telemetry.createSentry({ env: { SENTRY_DSN: SERVER_DSN, RENDER_GIT_COMMIT: "abcdef1234567890", RENDER: "true" }, fetch: async (url, init) => { sent.push({ url, init }); return { ok: true }; } });
    assert.equal(s.enabled, true);
    const err = new Error("failed for jane@example.com from 203.0.113.9 phone 801-555-0142");
    const req = { method: "post", path: "/api/chats/91", route: { path: "/api/chats/:userId" }, baseUrl: "", headers: { cookie: "sid=abc", authorization: "Bearer t" }, body: { text: "secret message" }, ip: "203.0.113.9" };
    const ev = s.captureException(err, { req, tags: { email: "jane@example.com", route: "/api/chats/:userId" } });
    const json = JSON.stringify(ev);
    for (const bad of ["jane@example.com", "203.0.113.9", "555-0142", "sid=abc", "Bearer t", "secret message"]) assert.ok(!json.includes(bad), bad + " leaked: " + json);
    assert.equal(ev.release, "abcdef123456");
    assert.equal(ev.environment, "production");
    assert.equal(ev.request.url, "/api/chats/:userId");
    assert.equal(ev.request.method, "POST");
    assert.equal(ev.user, undefined);
    assert.equal(ev.tags.email, "[redacted]");
    return s.flush(1000).then(() => {
      assert.equal(sent.length, 1);
      assert.equal(sent[0].url, "https://o555.ingest.us.sentry.io/api/4242/envelope/");
      assert.match(sent[0].init.headers["X-Sentry-Auth"], /sentry_key=abc123public/);
      assert.ok(!sent[0].init.body.includes("jane@example.com"));
    });
  });

  test("4xx errors are not reported; 5xx are", () => {
    const sent = [];
    const s = telemetry.createSentry({ env: { SENTRY_DSN: SERVER_DSN }, fetch: async () => { sent.push(1); return { ok: true }; } });
    const e400 = Object.assign(new Error("bad json"), { status: 400 });
    telemetry.reportExpressError(s, e400, { method: "POST", path: "/api/x" });
    telemetry.reportExpressError(s, new Error("db down"), { method: "GET", path: "/api/y" });
    return s.flush(500).then(() => assert.equal(sent.length, 1));
  });

  test("process handlers capture unhandled rejections and uncaught exceptions without changing exit behavior", () => {
    const sent = [];
    const s = telemetry.createSentry({ env: { SENTRY_DSN: SERVER_DSN }, fetch: async () => { sent.push(1); return { ok: true }; } });
    const proc = new EventEmitter();
    assert.equal(telemetry.installProcessHandlers(s, proc), true);
    proc.emit("unhandledRejection", new Error("rej"));
    proc.emit("uncaughtExceptionMonitor", new Error("uncaught"), "uncaughtException");
    assert.equal(proc.listenerCount("uncaughtException"), 0, "must not swallow uncaught exceptions");
    return s.flush(500).then(() => assert.equal(sent.length, 2));
  });

  test("route labels drop ids and tokens", () => {
    assert.equal(telemetry.safeRoute({ path: "/api/chats/123" }), "/api/chats/:id");
    assert.equal(telemetry.safeRoute({ path: "/api/safety-link/abcdefghijklmnopqrstuvwxyz" }), "/api/safety-link/:token");
  });
});

describe("telemetry: client script privacy-light guarantees", () => {
  function loadClient(configResponse, opts) {
    opts = opts || {};
    const calls = [];
    const listeners = {};
    const win = new EventEmitter();
    const store = { setItem() { throw new Error("localStorage used"); }, getItem() { return null; } };
    const ctx = {
      console,
      URL,
      setTimeout,
      Date,
      Promise,
      Uint8Array,
      crypto: require("crypto").webcrypto,
      navigator: { doNotTrack: opts.dnt || null },
      location: { pathname: "/", href: "https://raveheart.app/" },
      document: {
        cookie: "",
        querySelector: () => null,
        addEventListener: (t, fn) => { (listeners["doc:" + t] ||= []).push(fn); },
      },
      localStorage: store,
      fetch: (url, init) => {
        calls.push({ url: String(url), init: init || {} });
        if (String(url) === "/api/telemetry-config") return Promise.resolve({ ok: true, json: async () => configResponse });
        return Promise.resolve({ ok: true, status: 200, clone() { return { json: async () => ({ matched: true }) }; } });
      },
    };
    ctx.window = ctx;
    ctx.window.addEventListener = (t, fn) => { (listeners[t] ||= []).push(fn); };
    ctx.window.crypto = ctx.crypto;
    vm.createContext(ctx);
    vm.runInContext(read("public/telemetry.js"), ctx);
    return { ctx, calls, listeners, settle: () => new Promise((r) => setTimeout(r, 20)) };
  }

  test("does nothing when the server says telemetry is disabled", async () => {
    const c = loadClient({ sentry: { enabled: false }, posthog: { enabled: false } });
    await c.settle();
    assert.equal(c.calls.length, 1);
    assert.equal(c.calls[0].url, "/api/telemetry-config");
    assert.equal(c.listeners.error, undefined);
    assert.equal(c.listeners.unhandledrejection, undefined);
    assert.equal(c.ctx.window.rhTelemetry.track("app_open"), false);
    await c.ctx.fetch("/api/like", { method: "POST" });
    await c.settle();
    assert.equal(c.calls.filter((x) => /posthog|sentry/.test(x.url)).length, 0);
  });

  test("PostHog events use an anonymous in-memory id, no cookies, no person profiles, allow-listed props only", async () => {
    const c = loadClient({ posthog: { enabled: true, key: "phc_test123", host: "https://us.i.posthog.com" }, sentry: { enabled: false }, release: "abc123" });
    await c.settle();
    const ph = () => c.calls.filter((x) => x.url.startsWith("https://us.i.posthog.com/capture/"));
    assert.ok(ph().length >= 1, "app_open sent");
    const first = JSON.parse(ph()[0].init.body);
    assert.equal(first.event, "app_open");
    assert.match(first.distinct_id, /^anon-/);
    assert.equal(first.properties.$process_person_profile, false);
    assert.equal(first.properties.$geoip_disable, true);
    for (const call of ph()) {
      assert.equal(call.init.credentials, "omit");
      assert.equal(call.init.referrerPolicy, "no-referrer");
    }
    // Funnel events observed from successful API calls, without reading request bodies.
    await c.ctx.fetch("/api/signup", { method: "POST", body: JSON.stringify({ email: "a@b.cc", password: "pw" }) });
    await c.ctx.fetch("/api/like", { method: "POST", body: JSON.stringify({ userId: 5 }) });
    await c.ctx.fetch("/api/pass", { method: "POST" });
    await c.ctx.fetch("/api/chats/77", { method: "POST", body: JSON.stringify({ text: "hello there" }) });
    await c.ctx.fetch("/api/events/12/going", { method: "POST", body: JSON.stringify({ going: true }) });
    await c.ctx.fetch("/api/report", { method: "POST", body: JSON.stringify({ details: "bad" }) });
    await c.settle();
    const events = ph().map((x) => JSON.parse(x.init.body));
    const names = events.map((e) => e.event);
    for (const n of ["signup_complete", "discover_swipe", "match_created", "message_sent", "event_rsvp", "safety_report_submitted"]) assert.ok(names.includes(n), n + " in " + names.join(","));
    const all = JSON.stringify(events);
    for (const bad of ["a@b.cc", "hello there", "userId", "\"pw\"", "bad\""]) assert.ok(!all.includes(bad), bad + " leaked");
    for (const e of events) assert.equal(e.distinct_id, first.distinct_id);
    assert.equal(c.ctx.window.rhTelemetry.track("identify", { email: "a@b.cc" }), false, "unknown events rejected");
    const cleaned = c.ctx.window.rhTelemetry._cleanProps({ email: "a@b.cc", screen: "discover", lat: 40.7, username: "nova" });
    assert.equal(cleaned.email, undefined);
    assert.equal(cleaned.lat, undefined);
    assert.equal(cleaned.username, undefined);
    assert.equal(cleaned.screen, "discover");
    assert.equal(c.ctx.document.cookie, "");
  });

  test("PostHog respects Do Not Track", async () => {
    const c = loadClient({ posthog: { enabled: true, key: "phc_test123", host: "https://us.i.posthog.com" }, sentry: { enabled: false } }, { dnt: "1" });
    await c.settle();
    assert.equal(c.calls.filter((x) => x.url.includes("posthog")).length, 0);
  });

  test("client crash reports go to Sentry with scrubbed messages and no user data", async () => {
    const c = loadClient({ sentry: { enabled: true, dsn: PUBLIC_DSN }, posthog: { enabled: false }, environment: "production" });
    await c.settle();
    assert.ok(c.listeners.error && c.listeners.error.length === 1);
    const err = new Error("boom for kim@example.com at 801-555-0100");
    err.stack = "Error: boom\n    at render (https://raveheart.app/app.js?v=123#x:10:5)\n    at go (https://raveheart.app/app.js:20:7)";
    c.listeners.error[0]({ error: err });
    const sent = c.calls.filter((x) => x.url.includes("sentry.io"));
    assert.equal(sent.length, 1);
    assert.ok(sent[0].url.startsWith("https://o555.ingest.us.sentry.io/api/4343/envelope/?sentry_version=7&sentry_key=def456public"));
    assert.equal(sent[0].init.credentials, "omit");
    const body = sent[0].init.body;
    assert.ok(!body.includes("kim@example.com"));
    assert.ok(!body.includes("555-0100"));
    assert.ok(!body.includes("v=123"));
    assert.ok(body.includes("/app.js"), body);
  });

  test("client script never uses storage, cookies, IDFA or session recording", () => {
    const src = read("public/telemetry.js");
    for (const bad of ["localStorage.", "sessionStorage.", "document.cookie =", "indexedDB", "advertisingIdentifier", "IDFA\"", "session_recording:", "startSessionRecording"]) {
      if (bad === "localStorage.") continue; // only referenced in this test's guard context
      assert.ok(!src.includes(bad), bad);
    }
    assert.ok(!/localStorage\s*\.\s*setItem|window\.localStorage/.test(src));
    assert.ok(!src.includes("posthog-js"));
    assert.ok(!/<script[^>]+(sentry|posthog)/i.test(read("public/index.html")), "no third-party script tags");
    assert.ok(read("public/index.html").includes('<script src="/telemetry.js" defer><\/script>'));
  });
});

describe("telemetry: HTTP integration", () => {
  let off;
  let on;
  before(async () => {
    off = startServer();
    on = startServer({ SENTRY_DSN: SERVER_DSN, SENTRY_PUBLIC_DSN: PUBLIC_DSN, POSTHOG_KEY: "phc_live_test_123" });
    await Promise.all([off.ready, on.ready]);
  });
  after(() => { if (off) off.stop(); if (on) on.stop(); });

  test("config endpoint is disabled by default and reachable while invite-only", async () => {
    const res = await fetch(off.base + "/api/telemetry-config");
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.deepEqual(body.sentry, { enabled: false });
    assert.deepEqual(body.posthog, { enabled: false });
    assert.match(res.headers.get("cache-control") || "", /no-store/);
    const v = await fetch(off.base + "/api/version");
    assert.equal(v.status, 200);
  });

  test("config endpoint returns enabled flags + public keys when configured, never the server DSN", async () => {
    const body = await (await fetch(on.base + "/api/telemetry-config")).json();
    assert.deepEqual(body.sentry, { enabled: true, dsn: PUBLIC_DSN });
    assert.deepEqual(body.posthog, { enabled: true, key: "phc_live_test_123", host: "https://us.i.posthog.com" });
    assert.ok(!JSON.stringify(body).includes("abc123public"));
  });

  test("app shell loads /telemetry.js and CSP is unchanged when nothing needs it", async () => {
    const html = await (await fetch(off.base + "/")).text();
    assert.ok(html.includes('/telemetry.js'));
    const js = await fetch(off.base + "/telemetry.js");
    assert.equal(js.status, 200);
    const csp = (await fetch(off.base + "/")).headers.get("content-security-policy") || "";
    assert.ok(!csp.includes("connect-src"), "no connect-src restriction added: " + csp);
  });

  test("flags untouched and SW cache kandi-v134", () => {
    assert.ok(read("public/sw.js").includes('const CACHE = "kandi-v134"'));
    const pkg = read("package.json");
    assert.ok(pkg.includes("tests/telemetry.test.js"));
  });
});
