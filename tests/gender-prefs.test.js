"use strict";

// "I am" / "Show me": signup storage, no defaults, blank-value matching, and the client helpers.
const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("path");
const { visibleInMode, genderPrefsOk } = require("../src/meet-intent");

const APP = fs.readFileSync(path.join(__dirname, "..", "public", "app.js"), "utf8");

function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-gp-"));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), SEED_ON_BOOT: "1", EMAIL_VERIFICATION: "off", EMAIL_PROVIDER: "none", NODE_ENV: "production" };
  delete env.DATABASE_URL;
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src/server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
  return { base: "http://127.0.0.1:" + port, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

function client(base) {
  let cookie = "";
  return async function call(method, url, body) {
    const res = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const jar = new Map(cookie ? cookie.split("; ").map((c) => c.split(/=(.*)/s).slice(0, 2)) : []);
    for (const sc of res.headers.getSetCookie()) {
      const [k, v] = sc.split(";")[0].split(/=(.*)/s);
      if (v) jar.set(k, v); else jar.delete(k);
    }
    cookie = [...jar].map(([k, v]) => k + "=" + v).join("; ");
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
}

const base = (n) => ({ username: n, password: "test-pass-123", name: n, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: n + "@example.com", meetIntent: "both" });

describe("signup stores I am / Show me in the existing formats", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());

  test("Man + Men -> gender male, interested_in [\"men\"]", async () => {
    const call = client(srv.base);
    const r = await call("POST", "/api/signup", { ...base("gp_man"), gender: "male", interestedIn: ["men"] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.user.gender, "male");
    assert.deepEqual(r.data.user.interestedIn, ["men"]);
    const me = await call("GET", "/api/me");
    assert.deepEqual(me.data.user.interestedIn, ["men"]);
  });

  test("Woman + Women, Non-binary + Everyone, and the extra gender values still save", async () => {
    let call = client(srv.base);
    let r = await call("POST", "/api/signup", { ...base("gp_woman"), gender: "female", interestedIn: ["women"] });
    assert.equal(r.data.user.gender, "female");
    assert.deepEqual(r.data.user.interestedIn, ["women"]);
    call = client(srv.base);
    r = await call("POST", "/api/signup", { ...base("gp_nb"), gender: "nonbinary", interestedIn: ["everyone"] });
    assert.equal(r.data.user.gender, "nonbinary");
    assert.deepEqual(r.data.user.interestedIn, ["everyone"]);
    call = client(srv.base);
    r = await call("POST", "/api/signup", { ...base("gp_trans"), gender: "trans", interestedIn: ["women"] });
    assert.equal(r.data.user.gender, "trans");
  });

  test("a plain string and junk values are cleaned; nothing defaults when omitted", async () => {
    let call = client(srv.base);
    let r = await call("POST", "/api/signup", { ...base("gp_str"), gender: "woman", interestedIn: "men" });
    assert.equal(r.data.user.gender, "female");
    assert.deepEqual(r.data.user.interestedIn, ["men"]);
    call = client(srv.base);
    r = await call("POST", "/api/signup", { ...base("gp_junk"), gender: "male", interestedIn: ["bogus", "women", "women"] });
    assert.deepEqual(r.data.user.interestedIn, ["women"]);
    call = client(srv.base);
    r = await call("POST", "/api/signup", base("gp_none"));
    assert.equal(r.status, 200);
    assert.equal(r.data.user.gender, "", "signup must not default gender");
    assert.deepEqual(r.data.user.interestedIn, [], "signup must not default interested_in");
  });

  test("saving one member's picks never touches anyone else", async () => {
    const call = client(srv.base);
    await call("POST", "/api/signup", base("gp_solo"));
    const other = client(srv.base);
    const o = await other("POST", "/api/signup", { ...base("gp_other"), gender: "female", interestedIn: ["men"] });
    const put = await call("PUT", "/api/me", { gender: "male", interestedIn: ["women"] });
    assert.equal(put.status, 200);
    assert.equal(put.data.user.gender, "male");
    assert.deepEqual(put.data.user.interestedIn, ["women"]);
    const again = await other("GET", "/api/me");
    assert.equal(again.data.user.gender, "female");
    assert.deepEqual(again.data.user.interestedIn, ["men"]);
    assert.equal(o.status, 200);
  });
});

describe("how Discover treats blank values (documents current behavior)", () => {
  const julia = { meet_intent: "both", gender: "female", interested_in: '["men"]' };
  test("blank interested_in means everyone, not hidden", () => {
    const viewer = { meet_intent: "both", gender: "male", interested_in: "[]" };
    assert.equal(genderPrefsOk(viewer, { gender: "female", interested_in: '["men"]' }), true);
    assert.equal(visibleInMode(viewer, julia, "dating"), true);
  });
  test("a wrong gender hides a person from people who want the other one", () => {
    const andrewSaysFemale = { meet_intent: "both", gender: "female", interested_in: "[]" };
    assert.equal(visibleInMode(julia, andrewSaysFemale, "dating"), false);
    assert.equal(visibleInMode({ ...andrewSaysFemale, gender: "male" }, julia, "dating"), true);
  });
  test("a blank gender is not filtered out by other people's Show me", () => {
    const blank = { meet_intent: "both", gender: "", interested_in: "[]" };
    assert.equal(visibleInMode(julia, blank, "dating"), true);
  });
});


describe("every option round-trips through the real API (signup and profile edit)", () => {
  let srv;
  before(async () => { srv = startServer(); await srv.ready; });
  after(() => srv && srv.stop());
  const GENDERS = ["male", "female", "nonbinary", "trans", "agender", "intersex", "other"];
  const SHOW = [["men"], ["women"], ["everyone"], ["women", "nonbinary"]];

  for (const g of GENDERS) {
    test("signup gender " + g + " is saved and read back unchanged", async () => {
      const call = client(srv.base);
      const r = await call("POST", "/api/signup", { ...base("rt_s_" + g), gender: g, interestedIn: ["men"] });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.equal(r.data.user.gender, g);
      const me = await call("GET", "/api/me");
      assert.equal(me.data.user.gender, g);
      assert.equal(me.data.user.sex, "", "sex stays separate from gender");
    });
    test("profile edit gender " + g + " is saved and read back unchanged", async () => {
      const call = client(srv.base);
      await call("POST", "/api/signup", base("rt_e_" + g));
      const put = await call("PUT", "/api/me", { gender: g });
      assert.equal(put.status, 200);
      assert.equal(put.data.user.gender, g);
      const me = await call("GET", "/api/me");
      assert.equal(me.data.user.gender, g);
    });
  }
  SHOW.forEach((list, i) => {
    test("profile edit Show me " + JSON.stringify(list) + " is saved exactly", async () => {
      const call = client(srv.base);
      await call("POST", "/api/signup", base("rt_i_" + i));
      const put = await call("PUT", "/api/me", { interestedIn: list });
      assert.deepEqual(put.data.user.interestedIn, list);
      const me = await call("GET", "/api/me");
      assert.deepEqual(me.data.user.interestedIn, list);
    });
  });
  test("man/woman aliases normalize to male/female; saving one field never flips the other", async () => {
    const call = client(srv.base);
    await call("POST", "/api/signup", { ...base("rt_alias"), gender: "man", interestedIn: ["women"] });
    let me = await call("GET", "/api/me");
    assert.equal(me.data.user.gender, "male");
    await call("PUT", "/api/me", { interestedIn: ["men"] });
    me = await call("GET", "/api/me");
    assert.equal(me.data.user.gender, "male");
    await call("PUT", "/api/me", { gender: "woman" });
    me = await call("GET", "/api/me");
    assert.equal(me.data.user.gender, "female");
    assert.deepEqual(me.data.user.interestedIn, ["men"]);
  });
  test("logout, session expiry and account delete clear the signup picks so they cannot leak to the next person", () => {
    const n = (APP.match(/resetPickDrafts\(\);/g) || []).length;
    assert.ok(n >= 5, "resetPickDrafts should run on logout, expiry, delete, signup and login; found " + n);
  });
});

function grab(name) {
  const m = new RegExp("  function " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n  \\}\\n").exec(APP);
  assert.ok(m, "missing " + name);
  return m[0];
}
function helpers() {
  const src = [
    "const INTERESTED_LABEL = { women: 'Women', men: 'Men', nonbinary: 'Nonbinary people', everyone: 'Everyone' };",
    grab("normGenderId"), grab("showMeOf"), grab("showMeLabel"), grab("needsPrefs"),
    "return { normGenderId, showMeOf, showMeLabel, needsPrefs };",
  ].join("\n");
  return new Function(src)();
}

describe("client helpers and wiring", () => {
  const h = helpers();
  test("the Discover line reads from the saved setting", () => {
    assert.equal(h.showMeLabel(["women"]), "Women");
    assert.equal(h.showMeLabel(["men"]), "Men");
    assert.equal(h.showMeLabel(["everyone"]), "Everyone");
    assert.equal(h.showMeLabel([]), "Everyone");
    assert.equal(h.showMeLabel(["women", "nonbinary"]), "Women, Nonbinary people");
  });
  test("the one-time card shows only for real members with a blank gender or Show me", () => {
    assert.equal(h.needsPrefs({ gender: "", interestedIn: [] }), true);
    assert.equal(h.needsPrefs({ gender: "female", interestedIn: [] }), true);
    assert.equal(h.needsPrefs({ gender: "", interestedIn: ["men"] }), true);
    assert.equal(h.needsPrefs({ gender: "male", interestedIn: ["men"] }), false);
    assert.equal(h.needsPrefs({ gender: "trans", interestedIn: ["everyone"] }), false);
    assert.equal(h.needsPrefs({ gender: "", interestedIn: [], isDemo: true }), false);
    assert.equal(h.needsPrefs(null), false);
  });
  test("showMeOf maps only the three simple choices", () => {
    assert.equal(h.showMeOf(["men"]), "men");
    assert.equal(h.showMeOf(["women"]), "women");
    assert.equal(h.showMeOf(["everyone"]), "everyone");
    assert.equal(h.showMeOf(["women", "nonbinary"]), "");
    assert.equal(h.showMeOf([]), "");
  });
  test("buttons map to the stored ids and nothing is preselected", () => {
    assert.match(APP, /GENDER_MAIN = \[\s*\{ id: "male", label: "Man" \},\s*\{ id: "female", label: "Woman" \},\s*\{ id: "nonbinary", label: "Non-binary" \},\s*\]/);
    assert.match(APP, /SHOW_ME = \[\s*\{ id: "men", label: "Men" \},\s*\{ id: "women", label: "Women" \},\s*\{ id: "everyone", label: "Everyone" \},\s*\]/);
    assert.match(APP, /GENDER_MORE = GENDERS\.filter/);
    assert.match(APP, /email: "", gender: "", showMe: "", genderMore: false/);
    assert.match(APP, /data-act="signup" style="margin-top:16px" \$\{state\.drafts\.gender && state\.drafts\.showMe \? "" : "disabled"\}/);
    assert.match(APP, /interestedIn: \[state\.drafts\.showMe\]/);
  });
  test("Continue in profile setup waits for both picks", () => {
    assert.match(APP, /\(s === 2 && me\.looking\.length && \(me\.meetIntent \|\| state\.drafts\.meetIntent\) && normGenderId\(me\.gender\) && \(me\.interestedIn \|\| \[\]\)\.length\)/);
  });
  test("the card and the Change picker are wired up", () => {
    assert.match(APP, /o\.type === "prefsCard"\) return viewPrefsCard\(\)/);
    assert.match(APP, /act === "open-showme"/);
    assert.match(APP, /\$\{discoverModeBar\(\)\}\$\{showingLineHtml\(\)\}/);
  });
});
