"use strict";

// iOS age signals (combined checklist #4, Boston approved Dec 10 2026).
// Pure file / logic checks that run on Linux CI: no device, no entitlement needed.
//  - Privacy "Age data" says only what is true (no claim that Apple shares a range with us, no re-ask promise
//    the code can't keep).
//  - The plugin, podspec, Podfile entry and the CI steps exist; the CI entitlement check only warns.
//  - App.entitlements does NOT carry the Declared Age Range key yet (Boston turns it on after the account move).
//  - Range bounds and declaration text are not kept; the one-time clean-up nulls old values and nothing else.
//  - Sign-up is refused when the stored launch signal says under 18; the re-ask limits hold.
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const vm = require("node:vm");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
const APP_JS = read("public", "app.js");

describe("Privacy 'Age data' (Option A)", () => {
  const html = read("public", "privacy.html");
  const section = html.slice(html.indexOf('<h2 id="age-data">'), html.indexOf("</ul>", html.indexOf('<h2 id="age-data">')));

  test("the live paragraph is exactly Option A", () => {
    assert.ok(section.includes("<p>“Age data” means the age and date of birth you give us. We follow these rules for age data:</p>"));
    assert.ok(section.includes("<li><strong>As little as possible.</strong> We keep only what we need to enforce our 18+ rule. We don’t ask you to change your age information.</li>"));
    assert.ok(section.includes("<strong>Limited purposes.</strong>"));
    assert.ok(section.includes("<strong>No sharing.</strong>"));
    assert.ok(section.includes("<strong>Deletion.</strong>"));
  });

  test("it makes no claim that Apple shares an age range with us and no re-ask promise", () => {
    assert.doesNotMatch(section, /Declared Age Range/);
    assert.doesNotMatch(section, /age range Apple shares/);
    assert.doesNotMatch(section, /From Apple we keep/);
    assert.ok(!html.includes("We don’t ask Apple again more than the law allows"));
    assert.ok(!html.includes("We don't ask Apple again more than the law allows"));
  });

  test("the Age data section no longer mentions \"Apple’s result\" (Privacy P1, Dec 14 2026)", () => {
    assert.ok(!html.includes("Apple’s result"));
    assert.ok(!html.includes("Apple's result"));
    assert.ok(section.includes("Other members see the age you show on your profile, never your date of birth.</li>"));
  });

  test("Privacy 'Last updated' is December 20, 2026; the Terms version is 2026-12-10 (legal re-check bump)", () => {
    assert.match(html, /<p>Last updated December 20, 2026\. Raveheart is an 18\+ app/);
    assert.equal(require("../src/terms").TERMS_VERSION, "2026-12-10");
  });
});

describe("iOS build wiring", () => {
  test("plugin, podspec and Podfile entry exist; the web app asks with ageGate 18", () => {
    assert.ok(fs.existsSync(path.join(ROOT, "mobile/plugins/declared-age-range/KandiDeclaredAgeRange.podspec")));
    assert.ok(fs.existsSync(path.join(ROOT, "mobile/plugins/declared-age-range/ios/Sources/DeclaredAgeRangePlugin/DeclaredAgeRangePlugin.swift")));
    assert.match(read("mobile/ios/App/Podfile"), /pod 'KandiDeclaredAgeRange', :path => '\.\.\/\.\.\/plugins\/declared-age-range'/);
    assert.match(APP_JS, /requestAgeRange\(\{ ageGate: 18 \}\)/);
  });

  test("the plugin returns eligible and maps the extra error cases without crashing on an unknown one", () => {
    const swift = read("mobile/plugins/declared-age-range/ios/Sources/DeclaredAgeRangePlugin/DeclaredAgeRangePlugin.swift");
    assert.match(swift, /CAPPluginMethod\(name: "isEligible"/);
    assert.match(swift, /isEligibleForAgeFeatures/);
    assert.match(swift, /payload\["eligible"\]/);
    assert.match(swift, /case \.declinedOnboarding:\s*\n\s*return \["status": "unavailable", "reason": "declined_onboarding"\]/);
    assert.match(swift, /case \.invalidAccount:\s*\n\s*return \["status": "unavailable", "reason": "invalid_account"\]/);
    assert.match(swift, /case \.network:\s*\n\s*return \["status": "unavailable", "reason": "network"\]/);
    assert.match(swift, /@unknown default/);
    // Only the four declaration words leave the plugin, and no birth date or parental-controls data is added.
    for (const w of ["selfDeclared", "guardianDeclared", "confirmed", "other"]) assert.ok(swift.includes('"' + w + '"'), w);
    assert.doesNotMatch(swift, /activeParentalControls/);
    assert.match(read("mobile/plugins/declared-age-range/src/index.js"), /isEligible/);
  });

  test("the workflow keeps the conditional entitlement step and adds a warn-only verification step", () => {
    const wf = read(".github/workflows/ios-build.yml");
    assert.match(wf, /Add Declared Age Range entitlement when the profile allows it/);
    assert.match(wf, /com\.apple\.developer\.declared-age-range/);
    const i = wf.indexOf("- name: Check Declared Age Range entitlement in the built app (warn only)");
    assert.ok(i > wf.indexOf("- name: Archive"), "runs after the archive");
    assert.ok(i < wf.indexOf("- name: Export IPA and upload"), "runs before the export");
    const step = wf.slice(i, wf.indexOf("- name: Export IPA and upload"));
    assert.match(step, /continue-on-error: true/);
    assert.match(step, /verify-age-range-entitlement\.sh/);
    assert.match(step, /exit 0/);
    assert.match(step, /xcodebuild -version/);
  });

  test("the Declared Age Range key is NOT in App.entitlements yet", () => {
    assert.doesNotMatch(read("mobile/ios/App/App/App.entitlements"), /declared-age-range/);
  });

  test("the verification script only warns: exit 0 with the key missing, present, or the bundle missing", () => {
    const script = path.join(ROOT, "mobile/scripts/verify-age-range-entitlement.sh");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-ent-"));
    try {
      const app = path.join(dir, "App.app");
      fs.mkdirSync(app);
      const fake = (name, body) => { const f = path.join(dir, name); fs.writeFileSync(f, "#!/usr/bin/env bash\n" + body + "\n"); fs.chmodSync(f, 0o755); return f; };
      const without = fake("cs-without", 'echo "<plist><dict><key>aps-environment</key><string>production</string></dict></plist>"');
      const withKey = fake("cs-with", 'echo "<plist><dict><key>com.apple.developer.declared-age-range</key><true/></dict></plist>"');
      const broken = fake("cs-broken", "exit 1");
      const run = (bin, target) => spawnSync("bash", [script, target], { env: { ...process.env, CODESIGN: bin }, encoding: "utf8" });

      let r = run(without, app);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /^::warning title=Declared Age Range::This build does NOT include the com\.apple\.developer\.declared-age-range entitlement\./m);
      assert.match(r.stdout, /Warn only: this build was not failed\./);

      r = run(withKey, app);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /entitlement \(com\.apple\.developer\.declared-age-range\) is present/);
      assert.doesNotMatch(r.stdout, /::warning/);

      r = run(broken, app);
      assert.equal(r.status, 0);
      assert.match(r.stdout, /::warning/);

      r = run(without, path.join(dir, "missing.app"));
      assert.equal(r.status, 0);
      assert.match(r.stdout, /::warning title=Declared Age Range::Could not check/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

describe("stored age details", () => {
  async function openDb(file) {
    process.env.KANDI_SQLITE_PATH = file;
    delete process.env.DATABASE_URL;
    delete require.cache[require.resolve("../src/db")];
    return require("../src/db").open();
  }

  test("the clean-up nulls only bounds and declaration, deletes no rows, and is safe to run again", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-age-clean-"));
    try {
      const db = await openDb(path.join(dir, "k.sqlite"));
      const ageCheck = require("../src/age-check");
      const ins = db.prepare(`INSERT INTO users (username, password_hash, name, age, age_check_status, age_check_at, age_check_lower, age_check_upper, age_check_declaration, age_check_reason, age_check_provider, age_check_minor_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
      await ins.run("clean_a", "x", "A", 25, "over18", "2026-12-01T00:00:00.000Z", 18, null, "selfDeclared", "", "apple", null);
      await ins.run("clean_b", "x", "B", 25, "under18", "2026-12-02T00:00:00.000Z", 13, 17, "guardianDeclared", "", "apple", "2026-12-02T00:00:00.000Z");
      await ins.run("clean_c", "x", "C", 25, "declined", "2026-12-03T00:00:00.000Z", null, null, null, "", "apple", null);
      await ins.run("clean_d", "x", "D", 25, "unavailable", "2026-12-04T00:00:00.000Z", null, null, "", "ios_version", "apple", null);
      const snap = async () => db.prepare(`SELECT id, username, age, age_check_status, age_check_at, age_check_reason, age_check_provider, age_check_minor_at FROM users ORDER BY id`).all();
      const before = await snap();
      const countBefore = (await db.prepare(`SELECT COUNT(*) AS n FROM users`).get()).n;

      await ageCheck.migrateAgeCheck(db);
      const left = await db.prepare(`SELECT COUNT(*) AS n FROM users WHERE age_check_lower IS NOT NULL OR age_check_upper IS NOT NULL OR (age_check_declaration IS NOT NULL AND age_check_declaration<>'')`).get();
      assert.equal(left.n, 0);
      assert.deepEqual(await snap(), before, "status, time, reason, provider and the under-18 lock are untouched");
      assert.equal((await db.prepare(`SELECT COUNT(*) AS n FROM users`).get()).n, countBefore, "no rows deleted");

      // Running it again changes nothing.
      assert.equal(await ageCheck.clearStoredAgeDetails(db), 0);
      await ageCheck.migrateAgeCheck(db);
      assert.deepEqual(await snap(), before);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  test("old notes holding range bounds are scrubbed to the note without them; a second run changes 0 rows; nothing else changes", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-age-note-"));
    try {
      const db = await openDb(path.join(dir, "k.sqlite"));
      const ageCheck = require("../src/age-check");
      const ins = db.prepare("INSERT INTO users (username, password_hash, name, age, age_check_status, age_check_at, age_check_reason, age_check_provider, age_check_minor_at) VALUES (?,?,?,?,?,?,?,?,?)");
      await ins.run("note_a", "x", "A", 25, "under18", "2026-12-01T00:00:00.000Z", "ignored over18 lower=18 at 2026-12-01T00:00:00.000Z", "apple", "2026-11-30T00:00:00.000Z");
      await ins.run("note_b", "x", "B", 25, "under18", "2026-12-02T00:00:00.000Z", "x upper=17", "google_play", "2026-12-02T00:00:00.000Z");
      await ins.run("note_c", "x", "C", 25, "unavailable", "2026-12-03T00:00:00.000Z", "ios_version", "apple", null);
      const snap = async () => db.prepare("SELECT id, username, age, age_check_status, age_check_at, age_check_provider, age_check_minor_at, age_check_lower, age_check_upper, age_check_declaration FROM users ORDER BY id").all();
      const before = await snap();
      assert.equal(await ageCheck.clearStoredAgeDetails(db), 2);
      const reasons = (await db.prepare("SELECT username, age_check_reason FROM users ORDER BY id").all()).map((r) => r.age_check_reason);
      assert.deepEqual(reasons, ["ignored over18 at 2026-12-01T00:00:00.000Z", "x", "ios_version"]);
      assert.deepEqual(await snap(), before, "no other column changes");
      assert.equal(await ageCheck.clearStoredAgeDetails(db), 0, "a second run changes 0 rows");
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});

// Load public/app.js in a stub browser and expose the age helpers.
function loadClient({ stored = {}, native = "ios", fetchImpl = null, plugins = {} } = {}) {
  const noop = () => {};
  const el = () => ({ style: { setProperty: noop }, classList: { add: noop, remove: noop, toggle: noop, contains: () => false }, dataset: {}, children: [], childNodes: [], setAttribute: noop, getAttribute: () => null, removeAttribute: noop, appendChild: noop, addEventListener: noop, removeEventListener: noop, querySelector: () => null, querySelectorAll: () => [], contains: () => false, insertAdjacentHTML: noop, remove: noop, focus: noop, innerHTML: "" });
  const document = { getElementById: () => el(), querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, removeEventListener: noop, createElement: () => el(), body: el(), documentElement: el(), head: el(), hidden: false, cookie: "" };
  const data = { ...stored };
  const storage = { getItem: (k) => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = String(v); }, removeItem: (k) => { delete data[k]; } };
  const nav = { userAgent: native === "ios" ? "Mozilla/5.0 (iPhone) KandiApp" : "node", serviceWorker: { register: () => Promise.resolve({}), addEventListener: noop, getRegistrations: () => Promise.resolve([]) }, language: "en-US" };
  const sandbox = { document, navigator: nav, location: { href: "http://localhost/", search: "", pathname: "/", hash: "", origin: "http://localhost" }, localStorage: storage, sessionStorage: storage, history: { pushState: noop, replaceState: noop, state: null }, fetch: fetchImpl || (() => new Promise(noop)), setTimeout, clearTimeout, setInterval: () => 0, clearInterval: noop, console, URL, URLSearchParams, Intl, matchMedia: () => ({ matches: false, addEventListener: noop }), requestAnimationFrame: noop, IntersectionObserver: function () { return { observe: noop, disconnect: noop }; }, MutationObserver: function () { return { observe: noop, disconnect: noop }; }, CustomEvent: function () {}, Event: function () {}, Image: function () {}, performance: { now: () => Date.now() } };
  sandbox.window = Object.assign({}, sandbox, { addEventListener: noop, removeEventListener: noop, innerWidth: 390, innerHeight: 844, scrollTo: noop, Capacitor: { getPlatform: () => native, isNativePlatform: () => true, Plugins: plugins } });
  sandbox.self = sandbox.window;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const injected = APP_JS.replace(/\n\}\)\(\);\s*$/, "\n  globalThis.__client = { state, deriveAgeStatus, syncAppleAgeCheck, launchSignalUnder18, ageAskLimited, ageAskedThisVersion, rememberAgeAsked, shouldRequestAppleAge, storedLaunchAge, AGE_VERSION_REASONS, isNativeAgeApp: () => true };\n})();\n");
  vm.runInContext(injected, sandbox, { timeout: 10000 });
  assert.ok(sandbox.__client, "could not expose the age helpers");
  return { c: sandbox.__client, data };
}

describe("client: sign-up pre-check and re-ask limits", () => {
  test("a stored launch signal that says under 18 is read as under 18 (Apple and Google Play)", () => {
    const { c } = loadClient();
    assert.equal(c.launchSignalUnder18({ status: "under18" }), true);
    assert.equal(c.launchSignalUnder18({ status: "sharing", lowerBound: 13, upperBound: 17 }), true);
    assert.equal(c.launchSignalUnder18({ status: "sharing", upperBound: 17 }), true);
    assert.equal(c.launchSignalUnder18({ status: "sharing" }), true, "a shared range that doesn't reach 18");
    assert.equal(c.launchSignalUnder18({ status: "sharing", lowerBound: 18 }), false);
    assert.equal(c.launchSignalUnder18({ status: "over18", lowerBound: 18 }), false);
    assert.equal(c.launchSignalUnder18({ status: "declined" }), false);
    assert.equal(c.launchSignalUnder18({ status: "unavailable", reason: "ios_version" }), false);
    assert.equal(c.launchSignalUnder18(null), false);
    // Google Play: only a closed range under 18 is a clear minor.
    assert.equal(c.launchSignalUnder18({ status: "sharing", provider: "google_play", lowerBound: 13, upperBound: 17 }), true);
    assert.equal(c.launchSignalUnder18({ status: "sharing", provider: "google_play" }), false);
    assert.equal(c.launchSignalUnder18({ status: "review", provider: "google_play" }), false);
  });

  test("the sign-up handler refuses to create the account when the stored launch signal says under 18", () => {
    const i = APP_JS.indexOf('if (act === "signup") {');
    const handler = APP_JS.slice(i, APP_JS.indexOf('if (act === "login")', i));
    const guard = handler.indexOf("launchSignalUnder18(launchAge)");
    assert.ok(guard > 0, "pre-check exists");
    assert.ok(guard < handler.indexOf('api("/api/signup"'), "pre-check runs before the sign-up request");
    assert.match(handler.slice(guard, guard + 400), /Raveheart is 18\+/);
    assert.match(handler.slice(guard, guard + 400), /return;/);
  });

  test("a launch signal is only kept (and read) when it is fresh; an under-18 one stays for 30 days", () => {
    const fresh = { status: "sharing", lowerBound: 13, upperBound: 17, at: Date.now() - 86400000 };
    const old = { status: "sharing", lowerBound: 13, upperBound: 17, at: Date.now() - 40 * 86400000 };
    assert.equal(loadClient({ stored: { rh_age_launch: JSON.stringify(fresh) } }).c.storedLaunchAge().status, "under18");
    assert.equal(loadClient({ stored: { rh_age_launch: JSON.stringify(old) } }).c.storedLaunchAge(), null);
  });

  test("device/build reasons are asked once per app version; the client and server lists match", () => {
    const { c } = loadClient();
    assert.deepEqual([...c.AGE_VERSION_REASONS].sort(), [...require("../src/age-check").VERSION_REASONS].sort());
    assert.equal(c.ageAskedThisVersion(), false);
    c.rememberAgeAsked({ status: "unavailable", reason: "ios_version" });
    assert.equal(c.ageAskedThisVersion(), true);
    c.state.me = { ageCheck: { status: "unavailable", needsCheck: true } };
    assert.equal(c.shouldRequestAppleAge(c.state.me), false, "same app version: not asked again");
    // A new app version asks again.
    c.state.appInfo = { version: "1.4", build: "20" };
    assert.equal(c.ageAskedThisVersion(), false);
    assert.equal(c.shouldRequestAppleAge(c.state.me), true);
    // A passing reason is not a version reason.
    c.rememberAgeAsked({ status: "unavailable", reason: "plugin_timeout" });
    assert.equal(c.ageAskedThisVersion(), false);
  });

  test("signed-out launches follow the same limits: declined 12 months, passing reasons 30 days", () => {
    const day = 86400000;
    const lim = (rec) => loadClient({ stored: { rh_age_asked: JSON.stringify(rec) } }).c.ageAskLimited();
    assert.equal(loadClient().c.ageAskLimited(), false);
    assert.equal(lim({ status: "declined", at: Date.now() - 100 * day }), true);
    assert.equal(lim({ status: "declined", at: Date.now() - 400 * day }), false);
    assert.equal(lim({ status: "unavailable", reason: "plugin_timeout", version: "unknown", at: Date.now() - 5 * day }), true);
    assert.equal(lim({ status: "unavailable", reason: "plugin_timeout", version: "unknown", at: Date.now() - 31 * day }), false);
    assert.equal(lim({ status: "unavailable", reason: "ios_version", version: "unknown", at: Date.now() - 200 * day }), true);
    assert.equal(lim({ status: "unavailable", reason: "ios_version", version: "0.9+1", at: Date.now() - 1 * day }), false);
  });

  test("deriveAgeStatus mirrors the server rules", () => {
    const { c } = loadClient();
    assert.equal(c.deriveAgeStatus({ status: "sharing", lowerBound: 18, provider: "apple" }), "over18");
    assert.equal(c.deriveAgeStatus({ status: "sharing", lowerBound: 13, upperBound: 17, provider: "apple" }), "under18");
    assert.equal(c.deriveAgeStatus({ status: "sharing", provider: "apple" }), "under18");
    assert.equal(c.deriveAgeStatus({ status: "sharing", lowerBound: 13, upperBound: 17, provider: "google_play" }), "under18");
    assert.equal(c.deriveAgeStatus({ status: "sharing", provider: "google_play" }), "review");
    assert.equal(c.deriveAgeStatus({ status: "declined" }), "declined");
    assert.equal(c.deriveAgeStatus({ status: "declined_sharing" }), "declined");
    assert.equal(c.deriveAgeStatus({ status: "unavailable", reason: "ios_version" }), "unavailable");
    assert.equal(c.deriveAgeStatus({ status: "review", provider: "google_play" }), "review");
    assert.equal(c.deriveAgeStatus({ status: "over18" }), "under18", "an over18 with no bounds is read as under18 on the phone");
    assert.equal(c.deriveAgeStatus({ status: "over18", lowerBound: 21 }), "over18");
    assert.equal(c.deriveAgeStatus({ status: "nope" }), "unavailable");
  });

  test("an old-shape launch entry is converted to the derived status and saved back without bounds or declaration", () => {
    const old = { status: "sharing", lowerBound: 13, upperBound: 17, declaration: "x", provider: "apple", at: Date.now() - 86400000, source: "launch" };
    const { c, data } = loadClient({ stored: { rh_age_launch: JSON.stringify(old) } });
    const v = c.storedLaunchAge();
    assert.equal(v.status, "under18");
    for (const k of ["lowerBound", "upperBound", "declaration"]) assert.ok(!(k in v), k);
    const saved = JSON.parse(data.rh_age_launch);
    assert.equal(saved.status, "under18");
    for (const k of ["lowerBound", "upperBound", "declaration"]) assert.ok(!(k in saved), k + " in storage");
    assert.equal(saved.at, old.at, "keeps its time, so it still expires after 30 days");
    assert.equal(c.launchSignalUnder18(v), true);
  });

  test("the launch request saves only the derived status on the device", async () => {
    const plugin = { requestAgeRange: () => Promise.resolve({ status: "sharing", lowerBound: 18, upperBound: null, declaration: "selfDeclared" }) };
    const { data } = loadClient({ plugins: { DeclaredAgeRange: plugin } });
    // requestLaunchAgeSignal runs on boot with nobody signed in; wait for it.
    for (let i = 0; i < 50 && !data.rh_age_launch; i++) await new Promise((r) => setTimeout(r, 10));
    if (data.rh_age_launch) {
      const saved = JSON.parse(data.rh_age_launch);
      assert.equal(saved.status, "over18");
      for (const k of ["lowerBound", "upperBound", "declaration"]) assert.ok(!(k in saved), k);
    }
    assert.match(APP_JS, /const keep = \{ status: deriveAgeStatus\(/);
    assert.doesNotMatch(APP_JS, /lowerBound: r\.lowerBound/);
  });

  test("the body posted by syncAppleAgeCheck never has lowerBound, upperBound or declaration", async () => {
    const bodies = [];
    const fetchImpl = (url, opts) => {
      if (String(url).includes("/api/age-check")) bodies.push(JSON.parse(opts.body));
      return Promise.resolve({ ok: true, status: 200, headers: { get: () => "application/json" }, json: () => Promise.resolve({ ageCheck: { status: "over18" } }), text: () => Promise.resolve("{}") });
    };
    // Fresh native result.
    const plugin = { requestAgeRange: () => Promise.resolve({ status: "sharing", lowerBound: 18, upperBound: null, declaration: "selfDeclared", provider: "apple" }) };
    let { c } = loadClient({ fetchImpl, plugins: { DeclaredAgeRange: plugin } });
    c.state.me = { id: 1, ageCheck: { status: null, needsCheck: true } };
    await c.syncAppleAgeCheck({ force: true });
    // Stored launch result (old shape and new shape).
    const oldShape = { status: "sharing", lowerBound: 13, upperBound: 17, declaration: "x", provider: "apple", at: Date.now(), source: "launch" };
    ({ c } = loadClient({ fetchImpl, stored: { rh_age_launch: JSON.stringify(oldShape) } }));
    c.state.me = { id: 2, ageCheck: { status: null, needsCheck: true } };
    await c.syncAppleAgeCheck();
    const newShape = { status: "over18", provider: "apple", at: Date.now(), source: "launch" };
    ({ c } = loadClient({ fetchImpl, stored: { rh_age_launch: JSON.stringify(newShape) } }));
    c.state.me = { id: 3, ageCheck: { status: null, needsCheck: true } };
    await c.syncAppleAgeCheck();
    const mine = bodies.filter((b) => b.status !== undefined);
    assert.ok(mine.length >= 3, "captured " + mine.length + " bodies");
    for (const b of mine) for (const k of ["lowerBound", "upperBound", "declaration"]) assert.ok(!(k in b), k + " in " + JSON.stringify(b));
    assert.ok(mine.some((b) => b.status === "over18" && b.provider === "apple"), "fresh 18+ result sent as over18");
    assert.ok(mine.some((b) => b.status === "under18"), "old-shape launch entry sent as under18");
    assert.equal(mine.filter((b) => b.status === "over18").length >= 2, true, "a stored derived over18 is sent as over18, not re-derived");
    // The late native answer (after the 6s timeout) goes through the same body builder.
    assert.match(APP_JS, /body: ageCheckBody\(late\)/);
  });

  test("an 18+ or sharing answer clears the local note", () => {
    const { c, data } = loadClient();
    c.rememberAgeAsked({ status: "declined" });
    assert.ok(data.rh_age_asked);
    c.rememberAgeAsked({ status: "sharing", lowerBound: 18 });
    assert.ok(!data.rh_age_asked);
  });
});
