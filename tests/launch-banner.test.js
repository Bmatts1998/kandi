"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const banner = require("../public/launch-banner.js");

const TEXT = "New in Raveheart: live shows now glow on the map, and the PLUR Trade tab is here. Founding members: first 3,000 get 3 months of Plus free.";

describe("launch banner constants and visibility", () => {
  test("text is a single constant and mentions only live features", () => {
    assert.equal(banner.TEXT, TEXT);
    assert.equal(banner.VERSION, "1");
    assert.equal(banner.publicState({}).text, TEXT);
    assert.doesNotMatch(banner.TEXT, /invite a friend|invite-a-friend/i);
  });

  test("flag off means hidden; LAUNCH_BANNER=1 enables it", () => {
    assert.equal(banner.isEnabled({}), false);
    assert.equal(banner.isEnabled({ LAUNCH_BANNER: "" }), false);
    assert.equal(banner.isEnabled({ LAUNCH_BANNER: "0" }), false);
    assert.equal(banner.isEnabled({ LAUNCH_BANNER: "1" }), true);
    assert.equal(banner.publicState({}).enabled, false);
    assert.equal(banner.publicState({ LAUNCH_BANNER: "1" }).enabled, true);
  });

  test("preview shows it even when the flag is off", () => {
    const store = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = String(v); } };
    assert.equal(banner.visible({ enabled: false, store }), false);
    assert.equal(banner.visible({ enabled: false, store, search: "?banner_preview=1" }), true);
    assert.equal(banner.previewOn("?banner_preview=1"), true);
    assert.equal(banner.previewOn("foo=1"), false);
  });

  test("dismiss persists in localStorage keyed by banner version", () => {
    const store = { data: {}, getItem(k) { return this.data[k] || null; }, setItem(k, v) { this.data[k] = String(v); } };
    assert.equal(banner.visible({ enabled: true, store }), true);
    banner.dismiss(store, "1");
    assert.equal(store.data[banner.storageKey("1")], "1");
    assert.equal(banner.dismissed(store, "1"), true);
    assert.equal(banner.visible({ enabled: true, store }), false);
    // Preview still shows a dismissed banner so screenshots and review keep working.
    assert.equal(banner.visible({ enabled: true, store, search: "banner_preview=1" }), true);
    // A new version is not dismissed.
    assert.equal(banner.visible({ enabled: true, store, version: "2" }), true);
  });

  test("html is a tappable banner that routes via launch-banner-open and has a dismiss control", () => {
    const html = banner.html({ esc: (s) => s });
    assert.match(html, /class="launch-banner"/);
    assert.match(html, /data-act="launch-banner-open"/);
    assert.match(html, /data-act="dismiss-launch-banner"/);
    assert.match(html, /aria-label="Dismiss"/);
    assert.match(html, /New in Raveheart: live shows now glow on the map/);
  });
});

function startServer(extraEnv) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-launch-banner-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"),
    SEED_ON_BOOT: "1",
    EMAIL_VERIFICATION: "off",
    FIND_MY_CREW_V2: "1",
    ...extraEnv,
  };
  delete env.DATABASE_URL;
  delete env.LAUNCH_BANNER;
  if (extraEnv && Object.prototype.hasOwnProperty.call(extraEnv, "LAUNCH_BANNER")) {
    if (extraEnv.LAUNCH_BANNER == null) delete env.LAUNCH_BANNER;
    else env.LAUNCH_BANNER = extraEnv.LAUNCH_BANNER;
  }
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const base = "http://127.0.0.1:" + port;
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 50);
    child.once("exit", (code) => { clearInterval(iv); clearTimeout(t); reject(new Error("server exited " + code + ":\n" + out)); });
  });
  return { child, base, ready, log: () => out, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

async function login(base, username = "vesper", password = "plur-demo") {
  const res = await fetch(base + "/api/login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  const cookie = String(res.headers.get("set-cookie") || "").split(";")[0];
  return { data, cookie };
}

describe("launch banner server flag", () => {
  let off;
  let on;
  before(async () => {
    off = startServer({});
    on = startServer({ LAUNCH_BANNER: "1" });
    await off.ready;
    await on.ready;
  });
  after(() => {
    if (off) off.stop();
    if (on) on.stop();
  });

  test("flag off: /api/auth/config reports enabled false and still includes the text for preview", async () => {
    const res = await fetch(off.base + "/api/auth/config");
    const data = await res.json();
    assert.equal(res.status, 200);
    assert.equal(data.launchBanner.enabled, false);
    assert.equal(data.launchBanner.version, "1");
    assert.equal(data.launchBanner.text, TEXT);
  });

  test("flag on: /api/auth/config and /api/me report enabled true", async () => {
    const cfg = await (await fetch(on.base + "/api/auth/config")).json();
    assert.equal(cfg.launchBanner.enabled, true);
    assert.equal(cfg.launchBanner.text, TEXT);
    const { cookie } = await login(on.base);
    const meRes = await fetch(on.base + "/api/me", { headers: { cookie } });
    const me = await meRes.json();
    assert.equal(meRes.status, 200);
    assert.equal(me.launchBanner.enabled, true);
    assert.equal(me.launchBanner.text, TEXT);
  });

  test("the app wires dismiss, tap-to-map, preview, and the next service worker cache", () => {
    const app = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");
    const sw = fs.readFileSync(path.join(__dirname, "..", "public", "sw.js"), "utf8");
    const index = fs.readFileSync(path.join(__dirname, "..", "public", "index.html"), "utf8");
    assert.match(index, /src="\/launch-banner\.js"/);
    assert.match(sw, /const CACHE = "kandi-v\d+"/);
    assert.match(app, /function launchBannerHtml\(/);
    assert.match(app, /act === "dismiss-launch-banner"/);
    assert.match(app, /act === "launch-banner-open"/);
    assert.match(app, /openPendingMap\(/);
    assert.match(app, /launch-banner-open/);
    assert.match(app, /openMapTab\(/);
    assert.doesNotMatch(banner.TEXT, /invite/i);
    assert.doesNotMatch(banner.html(), /invite/i);
  });
});
