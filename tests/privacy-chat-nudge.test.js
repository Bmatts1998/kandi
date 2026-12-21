"use strict";

// Chat safety nudge Privacy Policy addition (Boston approved, Dec 20 2026).
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const root = path.join(__dirname, "..");
const ADDED = 'We also check chat text for words about sending money or moving the conversation to another app or phone number. If a message matches, the people who receive it see a safety tip with a Report button. We save only a short label ("money" or "off-app") on that message. The sender isn\'t told, and nothing is blocked. This check also runs on our own servers, and no outside service sees your text.';
const PREV_END = "Slurs aren't allowed in usernames, display names or bios.";

function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-privacy-nudge-"));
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
    const tm = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(tm); resolve(); } }, 100);
  });
  return { child, base, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

describe("privacy policy chat safety nudge wording", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => { if (srv) srv.stop(); });

  test("/privacy has the approved chat safety nudge text appended to Messages and comments", async () => {
    const res = await fetch(srv.base + "/privacy");
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.ok(body.includes(PREV_END + " " + ADDED + "</li>"), "exact appended text at end of Messages and comments paragraph");
    const li = body.slice(body.indexOf("<strong>Messages and comments.</strong>"), body.indexOf("<strong>No face or age scanning.</strong>"));
    assert.ok(li.includes(ADDED));
    assert.ok(body.indexOf('id="automated-safety-checks"') < body.indexOf(ADDED));
  });

  test("/privacy shows Last updated December 20, 2026", async () => {
    const body = await (await fetch(srv.base + "/privacy")).text();
    assert.ok(body.includes("Last updated December 20, 2026."));
    assert.ok(!body.includes("Last updated December 14, 2026."));
  });

  test("TERMS_VERSION unchanged and SW cache kandi-v134", () => {
    assert.ok(fs.readFileSync(path.join(root, "src", "terms.js"), "utf8").includes('const TERMS_VERSION = "2026-12-10"'));
    assert.ok(fs.readFileSync(path.join(root, "public", "sw.js"), "utf8").includes('const CACHE = "kandi-v134"'));
  });
});
