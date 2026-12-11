"use strict";

// Stripe-review wording (Boston approved Dec 10, 2026): "hookup", "hook up" and "hookups" must not
// appear in any user-visible text in public/. Stored ids and code identifiers (for example the
// retired "Open to" id "hookup", which is kept so existing selections still save) don't count.

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");

const PUBLIC = path.join(__dirname, "..", "public");
const BAD = /\bhook\s*-?\s*ups?\b/i;
const ID_ONLY = /^hookups?$/i;

function walk(dir, out) {
  for (const name of fs.readdirSync(dir)) {
    if (name === "vendor" || name === "fonts" || name === "splashes" || name === "icons") continue;
    const p = path.join(dir, name);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p, out);
    else if (/\.(js|html|webmanifest|css)$/.test(name)) out.push(p);
  }
  return out;
}

function prevSignificant(src, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(src[j])) j--;
  return j >= 0 ? src[j] : "";
}
function prevWord(src, i) {
  let j = i - 1;
  while (j >= 0 && /\s/.test(src[j])) j--;
  let k = j;
  while (k >= 0 && /[A-Za-z]/.test(src[k])) k--;
  return src.slice(k + 1, j + 1);
}

// Minimal JS lexer: returns string / template-literal contents and skips comments and regexes.
function jsStrings(src) {
  const out = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === "/" && src[i + 1] === "/") { while (i < n && src[i] !== "\n") i++; continue; }
    if (c === "/" && src[i + 1] === "*") { const e = src.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, buf = "";
      while (j < n && src[j] !== c) { if (src[j] === "\\") { buf += src[j + 1]; j += 2; continue; } buf += src[j]; j++; }
      const after = src[j + 1] || "";
      const before = prevSignificant(src, i);
      const kind = after === ":" || before === "." ? "id" : "string";
      out.push({ text: buf, kind });
      i = j + 1; continue;
    }
    if (c === "`") {
      let j = i + 1, buf = "", depth = 0;
      const exprs = [];
      while (j < n) {
        if (src[j] === "\\") { buf += src[j + 1]; j += 2; continue; }
        if (depth === 0 && src[j] === "`") break;
        if (depth === 0 && src[j] === "$" && src[j + 1] === "{") { depth = 1; exprs.push(j + 2); j += 2; continue; }
        if (depth > 0) {
          if (src[j] === "{") depth++;
          else if (src[j] === "}") { depth--; if (depth === 0) { out.push(...jsStrings(src.slice(exprs.pop(), j))); buf += " "; } }
          j++; continue;
        }
        buf += src[j]; j++;
      }
      out.push({ text: buf, kind: "string" });
      i = j + 1; continue;
    }
    if (c === "/") {
      const before = prevSignificant(src, i);
      const word = prevWord(src, i);
      const regexOk = before === "" || "(,=:[!&|?{};+-*%<>~^".includes(before) || ["return", "typeof", "case", "do", "else", "in", "of", "void", "delete", "throw", "yield", "await"].includes(word);
      if (regexOk) {
        let j = i + 1, cls = false;
        while (j < n) {
          if (src[j] === "\\") { j += 2; continue; }
          if (src[j] === "[") cls = true;
          else if (src[j] === "]") cls = false;
          else if (src[j] === "/" && !cls) break;
          else if (src[j] === "\n") break;
          j++;
        }
        i = j + 1; continue;
      }
    }
    i++;
  }
  return out;
}

function decodeEntities(s) {
  return s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"');
}

const VISIBLE_ATTRS = /\s(alt|title|placeholder|aria-label|aria-description|aria-placeholder|value|label|content)\s*=\s*("([^"]*)"|'([^']*)')/gi;

function htmlStrings(src) {
  const out = [];
  let body = src.replace(/<!--[\s\S]*?-->/g, " ");
  body = body.replace(/<script\b[^>]*>([\s\S]*?)<\/script>/gi, (m, js) => { out.push(...jsStrings(js)); return " "; });
  body = body.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, " ");
  body = body.replace(/<[^>]+>/g, (tag) => {
    let m;
    VISIBLE_ATTRS.lastIndex = 0;
    while ((m = VISIBLE_ATTRS.exec(tag))) out.push({ text: decodeEntities(m[3] != null ? m[3] : m[4]), kind: "string" });
    return "\n";
  });
  out.push({ text: decodeEntities(body), kind: "text" });
  return out;
}

function visibleHits(file) {
  const src = fs.readFileSync(file, "utf8");
  let parts;
  if (file.endsWith(".js")) parts = jsStrings(src);
  else if (file.endsWith(".html")) parts = htmlStrings(src);
  else if (file.endsWith(".css")) parts = [{ text: src.replace(/\/\*[\s\S]*?\*\//g, " "), kind: "string" }];
  else parts = [{ text: src, kind: "string" }];
  const hits = [];
  for (const p of parts) {
    if (p.kind === "id") continue; // object keys / property names are code identifiers
    if (!BAD.test(p.text)) continue;
    // HTML generated inside JS template strings: drop tags (and id attributes) but keep their text.
    const text = p.text.replace(/<[^>]*>/g, " ");
    if (!BAD.test(text)) continue;
    if (ID_ONLY.test(text.trim())) continue; // stored id such as "hookup"
    hits.push(text.replace(/\s+/g, " ").trim().slice(0, 160));
  }
  return hits;
}

describe("Stripe-review copy: no hookup wording in user-visible public/ text", () => {
  test("scanner tells visible copy apart from stored ids and comments", () => {
    const js = [
      'const LOOKING = [{ id: "hookup", label: "Casual" }]; // hookups in a comment',
      'if (id === "hookup" || obj.hookup) return "";',
      '/* hook up block */ const re = /hookup/i; const x = a / b;',
    ].join("\n");
    const tmp = path.join(require("node:os").tmpdir(), "copy-scan-" + process.pid + ".js");
    fs.writeFileSync(tmp, js);
    assert.deepStrictEqual(visibleHits(tmp), []);
    fs.writeFileSync(tmp, 'const s = `Dates and hookups are fine`; const t = "<b>hook up</b>";');
    assert.strictEqual(visibleHits(tmp).length, 2);
    fs.writeFileSync(tmp, '<p>Fine <!-- hookup --></p><div data-id="hookup">ok</div>');
    const html = tmp.replace(/\.js$/, ".html");
    fs.renameSync(tmp, html);
    assert.deepStrictEqual(visibleHits(html), []);
    fs.writeFileSync(html, '<p title="Hook up">Hello</p><p>a hookup</p>');
    assert.strictEqual(visibleHits(html).length, 2);
    fs.rmSync(html, { force: true });
  });

  test("no user-visible 'hookup' / 'hook up' / 'hookups' in public/", () => {
    const bad = [];
    for (const f of walk(PUBLIC, [])) {
      for (const h of visibleHits(f)) bad.push(path.relative(PUBLIC, f) + ": " + h);
    }
    assert.deepStrictEqual(bad, [], "hookup wording found:\n" + bad.join("\n"));
  });

  test("new wording is in place and the Casual option is gone from both Open to pickers", () => {
    const app = fs.readFileSync(path.join(PUBLIC, "app.js"), "utf8");
    const terms = fs.readFileSync(path.join(PUBLIC, "terms.html"), "utf8");
    assert.ok(app.includes("Dates are fine — pressure is not."));
    assert.ok(app.includes("You never owe anyone a dance or a meetup."));
    assert.ok(terms.includes("You never owe anyone a dance or a meetup."));
    assert.ok(app.includes("don't pressure anyone to meet.</div>"));
    const looking = /const LOOKING = \[([\s\S]*?)\];/.exec(app)[1];
    assert.doesNotMatch(looking, /hookup|Casual/);
    assert.ok(app.includes('data-id="${v.id}">${esc(v.label)}</button>`\n      ).join("")}</div><p class="sub">Be honest'));
    assert.ok(app.includes('editChipRow("Open to", LOOKING, d.looking, "edit-toggle-look", false)'));
  });

  test("report-image link text is 'Report an image shared without consent'; the /report-image page is unchanged", () => {
    let footers = 0;
    for (const f of walk(PUBLIC, [])) {
      if (!f.endsWith(".html")) continue;
      const s = fs.readFileSync(f, "utf8");
      assert.ok(!s.includes('href="/report-image">Report an intimate image</a>'), f);
      footers += (s.match(/href="\/report-image">Report an image shared without consent<\/a>/g) || []).length;
    }
    assert.strictEqual(footers, 14); // 11 + the /consumer-health-data, /security and /accessibility footers (Dec 10 2026)
    const app = fs.readFileSync(path.join(PUBLIC, "app.js"), "utf8");
    assert.ok(app.includes('<div class="grow"><div>Report an image shared without consent</div>'));
    assert.ok(app.includes('">Report an image shared without consent <span aria-hidden="true">›</span></a>`'));
    const page = fs.readFileSync(path.join(PUBLIC, "report-image.html"), "utf8");
    assert.ok(page.includes("<h1 id=\"report-image\">Report an intimate image shared without consent</h1>"));
  });
});

describe("profile save keeps a stored 'hookup' Open to value", () => {
  let srv;
  before(async () => {
    const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "kandi-copy-"));
    const port = 20000 + Math.floor(Math.random() * 20000);
    const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "0" };
    env.INVITE_ONLY = "0";
    env.EMAIL_VERIFICATION = "off";
    for (const k of ["DATABASE_URL", "RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "EMAIL_PROVIDER"]) delete env[k];
    const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; });
    child.stderr.on("data", (d) => { out += d; });
    srv = { child, dir, base: "http://127.0.0.1:" + port, log: () => out };
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
      const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    });
  });
  after(() => { if (srv) { srv.child.kill(); fs.rmSync(srv.dir, { recursive: true, force: true }); } });

  test("PUT /api/me with looking including 'hookup' succeeds and keeps it", async () => {
    const jar = new Map();
    async function call(method, url, body) {
      const headers = { "Content-Type": "application/json" };
      if (jar.size) headers.Cookie = Array.from(jar.entries()).map(([k, v]) => k + "=" + v).join("; ");
      const res = await fetch(srv.base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
      const raw = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [res.headers.get("set-cookie")].filter(Boolean);
      for (const line of raw) { const pair = String(line || "").split(";")[0]; const i = pair.indexOf("="); if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim()); }
      return { status: res.status, data: await res.json().catch(() => ({})) };
    }
    const u = "copyw" + Math.floor(Math.random() * 1e6);
    const s = await call("POST", "/api/signup", { username: u, password: "test-pass-123", name: "Tester", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: u + "@example.com", meetIntent: "both" });
    assert.ok(s.status < 300, JSON.stringify(s.data));
    const r = await call("PUT", "/api/me", { name: "Tester Two", looking: ["friends", "hookup"] });
    assert.strictEqual(r.status, 200, JSON.stringify(r.data));
    const me = await call("GET", "/api/me");
    const looking = (me.data.user && me.data.user.looking) || me.data.looking;
    assert.deepStrictEqual(looking, ["friends", "hookup"]);
  });
});
