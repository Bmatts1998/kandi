"use strict";

const { test, describe, before, after } = require("node:test");
const assert = require("node:assert");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const T = require("../src/ticket-links");
const R = require("../src/ticket-refresh");

describe("ticket link allowlist", () => {
  test("official sellers pass, with a clean https URL and a proper seller name", () => {
    const cases = [
      ["https://www.axs.com/events/1622826/night-lovell-tickets", "AXS", "primary"],
      ["https://www.ticketmaster.com/la-roux-the-old-flames-tour-salt-lake-city-utah-02-13-2027/event/1E00652F93B84953", "Ticketmaster", "primary"],
      ["https://www.tixr.com/groups/preamp/events/capochino-216836", "Tixr", "primary"],
      ["https://www.tickettailor.com/events/blaqvoid/2564163", "Ticket Tailor", "primary"],
      ["https://intricacynights.ticketsauce.com/e/genixslc2", "Ticketsauce", "primary"],
      ["https://posh.vip/e/alex-stein", "Posh", "primary"],
      ["https://www.24tix.com/event/jz4wu6rxjzdrlme4eqjifnad64", "24tix", "primary"],
      ["https://skyslc.com/event/krewella-2/", "Sky SLC", "venue"],
      ["https://www.deltacenter.com/events/calvin-harris/", "Delta Center", "venue"],
      ["https://www.thecomplexslc.com/events/detail/?event_id=1700866", "The Complex", "venue"],
      ["https://seatgeek.com/calvin-harris-tickets/salt-lake-city-utah-delta-center-2027-05-05/concert/17000000", "SeatGeek", "resale"],
      ["https://www.stubhub.com/calvin-harris-salt-lake-city-tickets-5-5-2027/event/150000000/", "StubHub", "resale"],
    ];
    for (const [url, seller, kind] of cases) {
      const c = T.checkTicketUrl(url);
      assert.ok(c, "should allow " + url);
      assert.equal(c.seller, seller, url);
      assert.equal(c.kind, kind, url);
      assert.ok(c.url.startsWith("https://"));
    }
  });

  test("http is upgraded to https and tracking or affiliate parameters are stripped", () => {
    const c = T.checkTicketUrl("http://www.axs.com/events/1/x-tickets?utm_source=ig&fbclid=abc&irclickid=zz&aff=me#frag");
    assert.equal(c.url, "https://www.axs.com/events/1/x-tickets");
    const keep = T.checkTicketUrl("https://www.thecomplexslc.com/events/detail/?event_id=1700866&utm_medium=x");
    assert.equal(keep.url, "https://www.thecomplexslc.com/events/detail/?event_id=1700866");
  });

  test("social posts, link-in-bio pages, shorteners, unknown shops and look-alikes are rejected", () => {
    for (const bad of [
      "https://www.instagram.com/bardoof/p/DgYkJ9ZSuY9/",
      "https://www.facebook.com/events/123",
      "https://linktr.ee/somepromoter",
      "https://bit.ly/3abcdef",
      "https://cheap-tix-now.com/event/1",
      "https://axs.com.evil.example/events/1/x",
      "https://evil.example/?u=https://www.axs.com/events/1/x",
      "https://www.ticketmaster.com.tickets-fast.shop/event/1",
      "https://xn--axs-9ja.com/events/1",
      "https://user:pw@www.axs.com/events/1/x",
      "https://www.axs.com:8443/events/1/x",
      "https://127.0.0.1/events/1",
      "javascript:alert(1)",
      "ftp://www.axs.com/events/1",
      "not a url",
      "",
      null,
    ]) {
      assert.equal(T.checkTicketUrl(bad), null, String(bad));
    }
  });

  test("search pages and bare 'all events' pages are not an event's ticket page", () => {
    for (const bad of [
      "https://seatgeek.com/search?search=calvin+harris",
      "https://www.stubhub.com/secure/search?q=calvin%20harris",
      "https://www.ticketmaster.com/search?q=krewella",
      "https://www.axs.com/",
      "https://www.redfoot.productions/events",
      "https://www.eventbrite.com/d/ut--salt-lake-city/rave/?q=rave",
      "https://v2presents.com/events/",
    ]) {
      assert.equal(T.checkTicketUrl(bad), null, bad);
    }
  });
});

describe("choosing the cheapest legit link", () => {
  test("primary seller beats resale when no real prices are known", () => {
    const best = T.chooseTicketLink([
      "https://seatgeek.com/e/concert/1",
      "https://www.instagram.com/p/xyz/",
      "https://www.axs.com/events/1/x-tickets",
    ]);
    assert.equal(best.seller, "AXS");
    assert.equal(best.kind, "primary");
  });

  test("resale is used only when it is all there is", () => {
    const best = T.chooseTicketLink(["https://www.instagram.com/p/xyz/", "https://seatgeek.com/e/concert/1"]);
    assert.equal(best.seller, "SeatGeek");
    assert.equal(best.kind, "resale");
  });

  test("with two real fresh prices the lower one wins, even resale", () => {
    const a = "https://www.axs.com/events/1/x-tickets";
    const b = "https://seatgeek.com/e/concert/1";
    const prices = new Map([[a, 6500], [b, 4900]]);
    assert.equal(T.chooseTicketLink([a, b], { prices }).seller, "SeatGeek");
    prices.set(b, 8800);
    assert.equal(T.chooseTicketLink([a, b], { prices }).seller, "AXS");
    // a single known price is not a comparison: stay with the primary seller
    assert.equal(T.chooseTicketLink([a, b], { prices: new Map([[b, 100]]) }).seller, "AXS");
  });

  test("dead links are skipped; nothing legit means no link", () => {
    const a = "https://www.axs.com/events/1/x-tickets";
    const b = "https://www.tixr.com/groups/g/events/e-1";
    assert.equal(T.chooseTicketLink([a, b], { dead: new Set([a]) }).seller, "Tixr");
    assert.equal(T.chooseTicketLink(["https://www.instagram.com/p/x/"]), null);
    assert.equal(T.chooseTicketLink([]), null);
  });

  test("publicTicket sanitizes what is stored and only shows a real, fresh, matching price", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    const url = "https://www.tickettailor.com/events/blaqvoid/2564163";
    const fresh = JSON.stringify({ url, dead: false, cents: 1500, currency: "USD", checkedAt: "2026-12-04T06:00:00Z" });
    let t = T.publicTicket({ ticket_url: url + "?utm_source=x", ticket_info: fresh }, now);
    assert.equal(t.ticketUrl, url);
    assert.equal(t.ticketSeller, "Ticket Tailor");
    assert.deepEqual(t.ticketPrice, { from: 15, currency: "USD", checkedAt: "2026-12-04T06:00:00Z" });
    // stale (older than 48h) -> no price
    const stale = JSON.stringify({ url, cents: 1500, checkedAt: "2026-12-01T06:00:00Z" });
    assert.equal(T.publicTicket({ ticket_url: url, ticket_info: stale }, now).ticketPrice, null);
    // about a different URL -> no price
    assert.equal(T.publicTicket({ ticket_url: "https://www.tickettailor.com/events/other/1", ticket_info: fresh }, now).ticketPrice, null);
    // sold out or zero -> no price, never invented
    assert.equal(T.publicTicket({ ticket_url: url, ticket_info: JSON.stringify({ url, cents: 1500, soldOut: true, checkedAt: "2026-12-04T06:00:00Z" }) }, now).ticketPrice, null);
    assert.equal(T.publicTicket({ ticket_url: url, ticket_info: JSON.stringify({ url, cents: 0, checkedAt: "2026-12-04T06:00:00Z" }) }, now).ticketPrice, null);
    assert.equal(T.publicTicket({ ticket_url: url }, now).ticketPrice, null);
    // bad stored link -> blank
    t = T.publicTicket({ ticket_url: "https://www.instagram.com/bardoof/p/x/" }, now);
    assert.deepEqual(t, { ticketUrl: "", ticketSeller: "", ticketKind: "", ticketPrice: null });
    // dead -> hidden
    const dead = JSON.stringify({ url, dead: true, status: 404, checkedAt: "2026-12-04T06:00:00Z" });
    assert.equal(T.publicTicket({ ticket_url: url, ticket_info: dead }, now).ticketUrl, "");
  });
});

describe("price extraction", () => {
  const page = (offers) => `<html><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@type": "Event", name: "x", offers })}</script></html>`;
  test("lowest in-stock USD price, ignoring $0 tiers", () => {
    const html = page([
      { "@type": "Offer", price: "0", priceCurrency: "USD", availability: "https://schema.org/InStock" },
      { "@type": "Offer", price: "25.00", priceCurrency: "USD", availability: "https://schema.org/InStock" },
      { "@type": "Offer", price: "15", priceCurrency: "USD", availability: "https://schema.org/SoldOut" },
      { "@type": "AggregateOffer", lowPrice: "60", highPrice: "70", priceCurrency: "USD", availability: "https://schema.org/InStock" },
    ]);
    assert.deepEqual(T.extractPrice(html), { cents: 2500, soldOut: false });
  });
  test("sold out, foreign currency, missing or empty prices never produce a price", () => {
    assert.deepEqual(T.extractPrice(page([{ "@type": "Offer", price: "20", priceCurrency: "USD", availability: "https://schema.org/SoldOut" }])), { cents: 0, soldOut: true });
    assert.equal(T.extractPrice(page([{ "@type": "Offer", price: "20", priceCurrency: "EUR", availability: "https://schema.org/InStock" }])).cents, 0);
    assert.equal(T.extractPrice(page([{ "@type": "Offer", price: "", priceCurrency: "$", availability: "https://schema.org/InStock" }])).cents, 0);
    assert.equal(T.extractPrice("<html>$15 at the door</html>").cents, 0);
    assert.equal(T.extractPrice("").cents, 0);
  });
});

async function freshDb() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-tix-"));
  const file = path.join(dir, "k.sqlite");
  const child = require("node:child_process").spawnSync(process.execPath, ["-e", `
    process.env.KANDI_SQLITE_PATH=${JSON.stringify(file)};
    require("./src/db").open().then(()=>process.exit(0)).catch((e)=>{console.error(e);process.exit(1)});
  `], { cwd: path.join(__dirname, ".."), env: { ...process.env, DATABASE_URL: "" } });
  assert.equal(child.status, 0, String(child.stderr));
  return { file, dir };
}

function addEvent(file, id, ticketUrl, sourceUrl, extra = {}) {
  const raw = new DatabaseSync(file);
  const future = new Date(Date.now() + 9 * 86400000).toISOString();
  raw.prepare(`INSERT INTO events (id, event_key, name, city, date_label, venue, genres, artists, emoji, color, is_example, category, starts_at, status, time_tba, ticket_url, source_url, ticket_seller)
    VALUES (?,?,?,?,?,?,?,?,?,?,0,'rave',?,'active',0,?,?,?)`)
    .run(id, id, "Show " + id, "Salt Lake City", "Soon", "Sky SLC", "[]", "[]", "x", "", extra.startsAt || future, ticketUrl, sourceUrl || "", "");
  raw.close();
}

describe("automatic refresh", () => {
  let db; let file; let dir;
  before(async () => {
    ({ file, dir } = await freshDb());
    addEvent(file, "ig", "https://www.instagram.com/bardoof/p/abc/", "https://electronicslc.com/events/ig/");
    addEvent(file, "ok", "http://www.axs.com/events/1/x-tickets?utm_source=ig", "https://www.axs.com/events/1/x-tickets");
    addEvent(file, "fallback", "https://www.instagram.com/p/zzz/", "https://www.tixr.com/groups/g/events/e-9");
    addEvent(file, "tt", "https://www.tickettailor.com/events/blaqvoid/2564163", "");
    addEvent(file, "gone", "https://www.tickettailor.com/events/blaqvoid/404", "");
    addEvent(file, "past", "https://www.instagram.com/p/old/", "", { startsAt: new Date(Date.now() - 40 * 86400000).toISOString() });
    process.env.KANDI_SQLITE_PATH = file;
    delete require.cache[require.resolve("../src/db")];
    db = await require("../src/db").open();
  });
  after(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {} });

  const get = async (id) => db.prepare(`SELECT ticket_url, ticket_seller, ticket_info FROM events WHERE id=?`).get(id);

  test("clean pass fixes or clears every upcoming show without touching the network", async () => {
    const out = await R.cleanPass(db);
    assert.equal(out.checked, 5);
    assert.equal((await get("ig")).ticket_url, "");
    assert.equal((await get("ok")).ticket_url, "https://www.axs.com/events/1/x-tickets");
    assert.equal((await get("ok")).ticket_seller, "AXS");
    assert.equal((await get("fallback")).ticket_url, "https://www.tixr.com/groups/g/events/e-9");
    assert.equal((await get("past")).ticket_url, "https://www.instagram.com/p/old/", "past shows are left alone");
  });

  test("check pass records a real price, hides a 404, and never treats a block as dead", async () => {
    const calls = [];
    const ld = (offers) => `<script type="application/ld+json">${JSON.stringify({ "@type": "Event", offers })}</script>`;
    const fetchImpl = async (url) => {
      calls.push(url);
      if (url.endsWith("/404")) return { status: 404, url, text: async () => "" };
      if (url.includes("blaqvoid")) return { status: 200, url, text: async () => ld({ "@type": "Offer", price: 15, priceCurrency: "USD", availability: "https://schema.org/InStock" }) };
      return { status: 403, url, text: async () => "" };
    };
    const out = await R.runOnce(db, { fetchImpl, log() {} });
    assert.ok(calls.every((u) => /tickettailor/.test(u)), "bot-blocking sellers (AXS, Tixr) are never fetched: " + calls.join(","));
    assert.equal(out.check.priced, 1);
    assert.equal(out.check.dead, 1);
    assert.equal((await get("gone")).ticket_url, "", "dead link replaced by nothing");
    const tt = (await get("tt"));
    assert.equal(tt.ticket_url, "https://www.tickettailor.com/events/blaqvoid/2564163");
    assert.equal(T.publicTicket(tt).ticketPrice.from, 15);
    assert.equal((await get("ok")).ticket_url, "https://www.axs.com/events/1/x-tickets");
  });

  test("a network error leaves the link alone", async () => {
    const before = (await get("tt")).ticket_info;
    await R.checkPass(db, { fetchImpl: async () => { throw new Error("boom"); }, log() {} });
    assert.equal((await get("tt")).ticket_info, before);
    assert.equal((await get("tt")).ticket_url, "https://www.tickettailor.com/events/blaqvoid/2564163");
  });
});

// ---- API: bad stored links never reach a client ----
function startServer() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-tixapi-"));
  const dbPath = path.join(dir, "k.sqlite");
  const port = 20000 + Math.floor(Math.random() * 20000);
  const env = { ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: dbPath, SEED_ON_BOOT: "0", NODE_ENV: "production", KANDI_TICKET_REFRESH: "0" };
  delete env.DATABASE_URL;
  for (const k of ["RENDER", "RENDER_SERVICE_ID", "RENDER_GIT_COMMIT", "RESEND_API_KEY", "POSTMARK_SERVER_TOKEN", "GMAIL_REFRESH_TOKEN", "EMAIL_PROVIDER", "EMAIL_VERIFICATION", "KANDI_PUBLIC_URL"]) delete env[k];
  const child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  child.stdout.on("data", (d) => { out += d; });
  child.stderr.on("data", (d) => { out += d; });
  const ready = new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("server did not start:\n" + out)), 60000);
    const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
  });
  return { base: "http://127.0.0.1:" + port, dbPath, ready, stop: () => { child.kill(); fs.rmSync(dir, { recursive: true, force: true }); } };
}

describe("events API ticket links", () => {
  let srv; let jar = "";
  before(async () => {
    srv = startServer();
    await srv.ready;
    addEvent(srv.dbPath, "api-ig", "https://www.instagram.com/bardoof/p/abc/", "https://electronicslc.com/events/x/");
    addEvent(srv.dbPath, "api-axs", "http://www.axs.com/events/1/x-tickets?utm_source=ig&fbclid=1", "");
    addEvent(srv.dbPath, "api-evil", "https://axs.com.evil.example/events/1", "");
    const res = await fetch(srv.base + "/api/signup", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "tixer", password: "test-pass-123", name: "tixer", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "tixer@example.com", meetIntent: "both" }),
    });
    assert.equal(res.status, 200);
    jar = (res.headers.getSetCookie() || []).map((l) => l.split(";")[0]).join("; ");
  });
  after(() => srv && srv.stop());

  test("the list and the single-show endpoint only return clean allowlisted links", async () => {
    const list = await (await fetch(srv.base + "/api/events", { headers: { Cookie: jar } })).json();
    const by = Object.fromEntries((list.events || []).map((e) => [e.id, e]));
    assert.equal(by["api-ig"].ticketUrl, "");
    assert.equal(by["api-evil"].ticketUrl, "");
    assert.equal(by["api-axs"].ticketUrl, "https://www.axs.com/events/1/x-tickets");
    assert.equal(by["api-axs"].ticketSeller, "AXS");
    assert.equal(by["api-axs"].ticketKind, "primary");
    assert.equal(by["api-axs"].ticketPrice, null);
    const one = await (await fetch(srv.base + "/api/events/api-axs", { headers: { Cookie: jar } })).json();
    assert.equal(one.event.ticketUrl, "https://www.axs.com/events/1/x-tickets");
    const ics = await (await fetch(srv.base + "/api/events/api-axs.ics", { headers: { Cookie: jar } })).text();
    assert.ok(!/utm_source|fbclid/.test(ics));
    const icsBad = await (await fetch(srv.base + "/api/events/api-ig.ics", { headers: { Cookie: jar } })).text();
    assert.ok(!/instagram\.com/.test(icsBad));
  });
});
