"use strict";
// Spotify catalog search: all upstream traffic is mocked. No real credentials are used or needed.
const { test, describe, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert");
const http = require("node:http");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const spotify = require("../src/spotify");
const songs = require("../src/song");
const music = require("../src/music");

const ID = (n) => String(n).padStart(22, "a"); // valid 22-char base62 id
const IMGS = [{ url: "https://i.scdn.co/image/ab67616d0000b273aaaa", width: 640 }, { url: "https://i.scdn.co/image/ab67616d00001e02bbbb", width: 300 }, { url: "https://i.scdn.co/image/ab67616d00004851cccc", width: 64 }];
const track = (n, over) => ({ type: "track", id: ID(n), name: "Sample Track " + n, artists: [{ name: "Sample Artist" }, { name: "Guest " + n }], album: { name: "Sample Album", images: IMGS }, ...over });
const artist = (n, over) => ({ type: "artist", id: ID(n), name: "Sample DJ " + n, images: IMGS, ...over });
const page = (kind, items, total, next) => ({ [kind === "artist" ? "artists" : "tracks"]: { items, total, next: next === undefined ? (items.length >= 10 ? "https://api.spotify.com/v1/search?next" : null) : next } });
const res = (status, body, headers) => ({ ok: status >= 200 && status < 300, status, headers: { get: (k) => (headers || {})[String(k).toLowerCase()] || null }, json: async () => body });

// A mock fetch that answers the token endpoint and delegates searches.
function mockSpotify(onSearch, opts) {
  const calls = { token: 0, search: 0, urls: [], auth: [] };
  const fetchImpl = async (url, init) => {
    if (String(url).endsWith("/api/token")) {
      calls.token++;
      calls.auth.push(init && init.headers && init.headers.Authorization);
      calls.tokenBody = init && init.body;
      return opts && opts.token ? opts.token(calls.token) : res(200, { access_token: "tok-" + calls.token, token_type: "Bearer", expires_in: 3600 });
    }
    calls.search++; calls.urls.push(String(url)); calls.bearer = init && init.headers && init.headers.Authorization;
    return onSearch(String(url), calls.search);
  };
  return { fetchImpl, calls };
}

let saved;
beforeEach(() => {
  saved = { id: process.env.SPOTIFY_CLIENT_ID, secret: process.env.SPOTIFY_CLIENT_SECRET };
  process.env.SPOTIFY_CLIENT_ID = "unit-test-id";
  process.env.SPOTIFY_CLIENT_SECRET = "unit-test-secret";
  spotify._reset();
});
afterEach(() => {
  for (const [k, v] of [["SPOTIFY_CLIENT_ID", saved.id], ["SPOTIFY_CLIENT_SECRET", saved.secret]]) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  spotify._reset();
});

describe("spotify search backend", () => {
  test("not configured without both env vars", async () => {
    delete process.env.SPOTIFY_CLIENT_SECRET;
    assert.equal(spotify.configured(), false);
    await assert.rejects(() => spotify.searchTracks("virtual riot", { userId: 1 }), (e) => e instanceof spotify.SpotifyUnavailable && e.reason === "no-credentials");
  });

  test("gets a client-credentials token once and reuses it", async () => {
    const m = mockSpotify(async () => res(200, page("track", [track(1)], 1)));
    await spotify.searchTracks("one", { userId: 1, fetchImpl: m.fetchImpl });
    await spotify.searchTracks("two", { userId: 1, fetchImpl: m.fetchImpl });
    assert.equal(m.calls.token, 1, "token cached");
    assert.equal(m.calls.tokenBody, "grant_type=client_credentials");
    assert.equal(m.calls.auth[0], "Basic " + Buffer.from("unit-test-id:unit-test-secret").toString("base64"));
    assert.equal(m.calls.bearer, "Bearer tok-1");
  });

  test("refreshes the token shortly before it expires", async () => {
    const realNow = Date.now;
    try {
      const m = mockSpotify(async () => res(200, page("track", [track(1)], 1, null)), { token: (n) => res(200, { access_token: "tok-" + n, expires_in: 3600 }) });
      await spotify.searchTracks("expire a", { userId: 1, fetchImpl: m.fetchImpl });
      Date.now = () => realNow() + 3600 * 1000 - 30 * 1000; // 30s left: inside the 60s safety margin
      await spotify.searchTracks("expire b", { userId: 1, fetchImpl: m.fetchImpl });
      assert.equal(m.calls.token, 2);
      assert.equal(m.calls.bearer, "Bearer tok-2");
    } finally { Date.now = realNow; }
  });

  test("normalizes tracks and artists, drops junk, keeps Spotify image hosts only", async () => {
    const items = [
      track(1), track(1), // duplicate id
      track(2, { id: "short" }), track(3, { is_local: true }), track(4, { is_playable: false }), track(5, { artists: [] }), track(6, { name: "" }),
      track(7, { album: { name: "Evil", images: [{ url: "https://evil.example/a.jpg", width: 300 }] } }),
    ];
    const m = mockSpotify(async () => res(200, page("track", items, 8, null)));
    const out = await spotify.searchTracks("sample", { userId: 1, fetchImpl: m.fetchImpl });
    assert.deepEqual(out.results.map((r) => r.trackId), [ID(1), ID(7)]);
    const t = out.results[0];
    assert.equal(t.source, "spotify"); assert.equal(t.title, "Sample Track 1"); assert.equal(t.artist, "Sample Artist, Guest 1");
    assert.equal(t.album, "Sample Album"); assert.equal(t.previewUrl, "");
    assert.equal(t.artworkUrl, "https://i.scdn.co/image/ab67616d00001e02bbbb", "smallest image >= 300px");
    assert.equal(t.trackViewUrl, "https://open.spotify.com/track/" + ID(1));
    assert.equal(out.results[1].artworkUrl, "", "foreign image host dropped");

    const am = mockSpotify(async () => res(200, page("artist", [artist(1), artist(2, { images: [] }), artist(3, { id: "bad" })], 3, null)));
    spotify._reset();
    const ar = await spotify.searchArtists("sample dj", { userId: 1, fetchImpl: am.fetchImpl });
    assert.deepEqual(ar.results.map((r) => r.artistId), [ID(1), ID(2)]);
    assert.equal(ar.results[0].artistUrl, "https://open.spotify.com/artist/" + ID(1));
    assert.equal(ar.results[1].artworkUrl, "");
  });

  test("asks for 10 per page in the US market and pages with offset", async () => {
    const ten = Array.from({ length: 10 }, (_, i) => track(i + 1));
    const m = mockSpotify(async (url) => {
      const off = Number(new URL(url).searchParams.get("offset"));
      return res(200, page("track", ten.map((x, i) => ({ ...x, id: ID(off + i + 1) })), 35));
    });
    const a = await spotify.searchTracks("page me", { userId: 1, fetchImpl: m.fetchImpl });
    const u = new URL(m.calls.urls[0]);
    assert.equal(u.searchParams.get("limit"), "10"); assert.equal(u.searchParams.get("market"), "US"); assert.equal(u.searchParams.get("type"), "track");
    assert.equal(u.searchParams.get("q"), "page me"); assert.equal(u.searchParams.get("offset"), "0");
    assert.equal(a.hasMore, true); assert.equal(a.nextOffset, 10);
    const b = await spotify.searchTracks("page me", { userId: 1, offset: 10, fetchImpl: m.fetchImpl });
    assert.equal(b.results[0].trackId, ID(11));
    const last = await spotify.searchTracks("page me", { userId: 1, offset: 30, fetchImpl: m.fetchImpl });
    assert.equal(last.hasMore, false, "stops at the 4-page cap");
    await spotify.searchTracks("page me", { userId: 1, offset: 9999, fetchImpl: m.fetchImpl });
    assert.equal(new URL(m.calls.urls.at(-1)).searchParams.get("offset"), "30", "offset is clamped");
  });

  test("caches hard (case-insensitive, per page) and dedupes in-flight requests", async () => {
    const m = mockSpotify(async () => { await new Promise((r) => setTimeout(r, 20)); return res(200, page("track", [track(1)], 1, null)); });
    const [a, b] = await Promise.all([
      spotify.searchTracks("Same Query", { userId: 1, fetchImpl: m.fetchImpl }),
      spotify.searchTracks("same query", { userId: 2, fetchImpl: m.fetchImpl }),
    ]);
    assert.equal(m.calls.search, 1, "in-flight shared");
    assert.equal(a.results.length, 1); assert.equal(b.results.length, 1);
    const c = await spotify.searchTracks("SAME QUERY", { userId: 3, fetchImpl: m.fetchImpl });
    assert.equal(c.cached, true); assert.equal(m.calls.search, 1);
    await spotify.searchArtists("same query", { userId: 3, fetchImpl: mockSpotify(async () => res(200, page("artist", [artist(1)], 1, null))).fetchImpl });
    assert.equal(m.calls.search, 1, "artist search is a separate cache key");
  });

  test("429 pauses Spotify for Retry-After and later calls do not hit it", async () => {
    const m = mockSpotify(async () => res(429, {}, { "retry-after": "120" }));
    await assert.rejects(() => spotify.searchTracks("busy", { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "rate-limited");
    const st = spotify._status();
    assert.ok(st.blockedMs > 100000 && st.blockedMs <= 120000, "blocked ~120s, got " + st.blockedMs);
    await assert.rejects(() => spotify.searchTracks("other", { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "rate-limited");
    assert.equal(m.calls.search, 1, "no second upstream call while paused");
  });

  test("bad credentials, 403, and repeated 5xx all pause Spotify", async () => {
    let m = mockSpotify(async () => res(200, page("track", [track(1)], 1)), { token: () => res(401, { error: "invalid_client" }) });
    await assert.rejects(() => spotify.searchTracks("x1", { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "bad-credentials");
    await assert.rejects(() => spotify.searchTracks("x2", { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "bad-credentials");
    assert.equal(m.calls.token, 1, "does not retry rejected keys");

    spotify._reset();
    m = mockSpotify(async () => res(403, {}));
    await assert.rejects(() => spotify.searchTracks("x3", { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "forbidden");
    assert.ok(spotify._status().blockedMs > 0);

    spotify._reset();
    m = mockSpotify(async () => res(500, {}));
    for (let i = 0; i < 3; i++) await assert.rejects(() => spotify.searchTracks("err" + i, { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "http");
    assert.ok(spotify._status().blockedMs > 0, "3 errors in a row opens the breaker");
    await assert.rejects(() => spotify.searchTracks("err9", { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "errors");
    assert.equal(m.calls.search, 3);
  });

  test("an expired token (401 on search) is dropped so the next search re-authenticates", async () => {
    let n = 0;
    const m = mockSpotify(async () => (++n === 1 ? res(401, {}) : res(200, page("track", [track(1)], 1, null))));
    await assert.rejects(() => spotify.searchTracks("tok", { userId: 1, fetchImpl: m.fetchImpl }), (e) => e.reason === "auth");
    const out = await spotify.searchTracks("tok2", { userId: 1, fetchImpl: m.fetchImpl });
    assert.equal(out.results.length, 1);
    assert.equal(m.calls.token, 2);
  });

  test("network failures and timeouts become SpotifyUnavailable", async () => {
    const fetchImpl = async () => { throw new Error("socket hang up"); };
    await assert.rejects(() => spotify.searchTracks("down", { userId: 1, fetchImpl }), (e) => e instanceof spotify.SpotifyUnavailable && e.reason === "network");
  });

  test("per-member limit is a 429 for the member, not a silent fallback", async () => {
    const m = mockSpotify(async (url) => res(200, page("track", [track(1)], 1, null)));
    for (let i = 0; i < 20; i++) await spotify.searchTracks("q" + i + "x", { userId: 7, fetchImpl: m.fetchImpl });
    await assert.rejects(() => spotify.searchTracks("one more", { userId: 7, fetchImpl: m.fetchImpl }), (e) => e.status === 429 && !(e instanceof spotify.SpotifyUnavailable));
    const ok = await spotify.searchTracks("other member", { userId: 8, fetchImpl: m.fetchImpl });
    assert.equal(ok.results.length, 1);
  });

  test("short queries return nothing without calling Spotify", async () => {
    const m = mockSpotify(async () => res(200, page("track", [track(1)], 1)));
    assert.deepEqual((await spotify.searchTracks("a", { userId: 1, fetchImpl: m.fetchImpl })).results, []);
    assert.equal(m.calls.search, 0);
  });
});

describe("music search orchestration and fallback", () => {
  const ITUNES = { trackId: 897564278, trackName: "Say My Name (feat. Zyra)", artistName: "ODESZA", collectionName: "In Return", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg", previewUrl: "https://audio-ssl.itunes.apple.com/a.m4a", trackViewUrl: "https://music.apple.com/us/album/x/1?i=897564278" };
  const itunesFetch = (tag) => async () => ({ ok: true, status: 200, json: async () => ({ results: [{ ...ITUNES, trackName: ITUNES.trackName + " " + tag }] }) });

  test("uses Spotify when configured", async () => {
    const m = mockSpotify(async () => res(200, page("track", [track(1)], 25)));
    const out = await music.searchMusic("song", "orch spotify", { userId: 1, spotifyFetch: m.fetchImpl, itunesFetch: itunesFetch("A") });
    assert.equal(out.source, "spotify"); assert.equal(out.results[0].source, "spotify");
  });

  test("falls back to iTunes with no credentials", async () => {
    delete process.env.SPOTIFY_CLIENT_ID;
    const out = await music.searchMusic("song", "orch nocreds", { userId: 2, itunesFetch: itunesFetch("B") });
    assert.equal(out.source, "apple"); assert.equal(out.hasMore, false);
    assert.equal(out.results[0].trackId, 897564278);
    assert.match(out.results[0].title, / B$/);
  });

  test("falls back to iTunes when Spotify errors or is paused, and for artists too", async () => {
    const m = mockSpotify(async () => res(429, {}, { "retry-after": "60" }));
    const a = await music.searchMusic("song", "orch err", { userId: 3, spotifyFetch: m.fetchImpl, itunesFetch: itunesFetch("C") });
    assert.equal(a.source, "apple"); assert.match(a.results[0].title, / C$/);
    const calls = m.calls.search;
    const b = await music.searchMusic("song", "orch err two", { userId: 3, spotifyFetch: m.fetchImpl, itunesFetch: itunesFetch("D") });
    assert.equal(b.source, "apple");
    assert.equal(m.calls.search, calls, "paused: Spotify not called again");
    const artistFetch = async () => ({ ok: true, status: 200, json: async () => ({ results: [{ artistId: 5, artistName: "ODESZA", artistLinkUrl: "https://music.apple.com/us/artist/odesza/5" }] }) });
    const c = await music.searchMusic("artist", "orch artist", { userId: 3, spotifyFetch: m.fetchImpl, itunesFetch: artistFetch });
    assert.equal(c.source, "apple"); assert.equal(c.results[0].artistId, 5);
  });

  test("Show more after a fallback just ends the list instead of mixing catalogs", async () => {
    delete process.env.SPOTIFY_CLIENT_SECRET;
    const out = await music.searchMusic("song", "orch more", { userId: 4, offset: 10, itunesFetch: itunesFetch("E") });
    assert.deepEqual(out, { results: [], source: "apple", hasMore: false, nextOffset: 0 });
  });
});

describe("stored songs and artists keep working", () => {
  const apple = songs.normalizeSong({ trackId: 897564278, trackName: "Say My Name", artistName: "ODESZA", collectionName: "In Return", artworkUrl100: "https://is1-ssl.mzstatic.com/image/thumb/a/100x100bb.jpg", previewUrl: "https://audio-ssl.itunes.apple.com/a.m4a", trackViewUrl: "https://music.apple.com/us/album/x/1?i=897564278" });
  const sp = songs.normalizeSong({ trackId: ID(1), source: "spotify", title: "Sample Track 1", artist: "Sample Artist", album: "Sample Album", artworkUrl: "https://i.scdn.co/image/ab67616d00001e02bbbb" });

  test("iTunes songs are unchanged: numeric id, no new fields", () => {
    assert.equal(typeof apple.trackId, "number");
    assert.equal("source" in apple, false);
    assert.deepEqual(songs.normalizeSong(apple), apple);
    assert.equal(songs.songKey(apple), "apple:897564278");
  });

  test("Spotify songs round-trip and are sanitized", () => {
    assert.deepEqual(songs.normalizeSong(sp), sp);
    assert.equal(sp.trackViewUrl, "https://open.spotify.com/track/" + ID(1));
    const evil = songs.normalizeSong({ ...sp, previewUrl: "https://evil.example/a.mp3", trackViewUrl: "https://evil.example/", artworkUrl: "https://evil.example/a.jpg" });
    assert.equal(evil.previewUrl, ""); assert.equal(evil.artworkUrl, ""); assert.equal(evil.trackViewUrl, "https://open.spotify.com/track/" + ID(1));
    assert.equal(songs.normalizeSong({ ...sp, trackId: "not-a-22-char-id" }), null);
    assert.equal(songs.normalizeSong({ ...sp, trackId: 12345 }), null);
    assert.equal(songs.normalizeSong({ ...sp, title: "" }), null);
  });

  test("mixed lists dedupe by source+id and cap at 5", () => {
    const list = songs.normalizeSongList([apple, sp, sp, apple, ...[2, 3, 4, 5].map((n) => ({ ...sp, trackId: ID(n) })), { ...sp, trackId: ID(9) }]);
    assert.equal(list.length, 5);
    assert.deepEqual(list.slice(0, 2).map(songs.songKey), ["apple:897564278", "spotify:" + ID(1)]);
    assert.deepEqual(songs.parseStoredSongs(JSON.stringify([apple, sp]), "").map(songs.songKey), ["apple:897564278", "spotify:" + ID(1)]);
  });

  test("artists: iTunes and Spotify shapes both validate", () => {
    const a = songs.normalizeArtist({ artistId: 5, artistName: "ODESZA", artworkUrl: "", artistLinkUrl: "https://music.apple.com/us/artist/odesza/5" });
    const s = songs.normalizeArtist({ artistId: ID(1), source: "spotify", name: "Sample DJ 1", artworkUrl: "https://i.scdn.co/image/x", artistUrl: "https://evil.example/" });
    assert.equal(typeof a.artistId, "number"); assert.equal("source" in a, false);
    assert.equal(s.artistUrl, "https://open.spotify.com/artist/" + ID(1));
    assert.equal(songs.normalizeArtist({ artistId: "bad", source: "spotify", name: "x" }), null);
    assert.deepEqual(songs.normalizeArtistList([a, s, s, a]).map(songs.artistKey), ["apple:5", "spotify:" + ID(1)]);
  });
});

describe("server: /api/music/search and saving Spotify picks", () => {
  let child, base, dir, mock, mockPort, searchHits = 0;
  before(async () => {
    mock = http.createServer((req, rsp) => {
      const u = new URL(req.url, "http://x");
      const send = (code, obj) => { rsp.writeHead(code, { "Content-Type": "application/json" }); rsp.end(JSON.stringify(obj)); };
      if (u.pathname === "/api/token") return send(200, { access_token: "mock-token", token_type: "Bearer", expires_in: 3600 });
      if (u.pathname === "/v1/search") {
        searchHits++;
        if (req.headers.authorization !== "Bearer mock-token") return send(401, {});
        const off = Number(u.searchParams.get("offset") || 0);
        const kind = u.searchParams.get("type");
        const items = Array.from({ length: 10 }, (_, i) => (kind === "artist" ? artist(off + i + 1) : track(off + i + 1)));
        return send(200, page(kind, items, 40));
      }
      send(404, {});
    });
    await new Promise((r) => mock.listen(0, "127.0.0.1", r));
    mockPort = mock.address().port;
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "kandi-spotify-"));
    const port = 20000 + Math.floor(Math.random() * 20000);
    base = "http://127.0.0.1:" + port;
    const env = {
      ...process.env, PORT: String(port), HOST: "127.0.0.1", KANDI_SQLITE_PATH: path.join(dir, "k.sqlite"), NODE_ENV: "production",
      SPOTIFY_CLIENT_ID: "server-test-id", SPOTIFY_CLIENT_SECRET: "server-test-secret",
      SPOTIFY_ACCOUNTS_BASE: "http://127.0.0.1:" + mockPort, SPOTIFY_API_BASE: "http://127.0.0.1:" + mockPort + "/v1",
    };
    delete env.DATABASE_URL;
    child = spawn(process.execPath, [path.join(__dirname, "..", "src", "server.js")], { env, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.on("data", (d) => { out += d; }); child.stderr.on("data", (d) => { out += d; });
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(out)), 60000);
      const iv = setInterval(() => { if (/listening on/.test(out)) { clearInterval(iv); clearTimeout(t); resolve(); } }, 100);
    });
  });
  after(() => { child && child.kill(); mock && mock.close(); fs.rmSync(dir, { recursive: true, force: true }); });

  test("search, Show more paging, save a mixed list, and artists", async () => {
    const jar = new Map(); // the server sets more than one cookie (session + device id)
    const call = async (method, url, body) => {
      const cookie = [...jar].map(([k, v]) => k + "=" + v).join("; ");
      const r = await fetch(base + url, { method, headers: { "Content-Type": "application/json", ...(cookie ? { Cookie: cookie } : {}) }, body: body ? JSON.stringify(body) : undefined });
      for (const c of r.headers.getSetCookie()) { const [kv] = c.split(";"); const i = kv.indexOf("="); jar.set(kv.slice(0, i), kv.slice(i + 1)); }
      return { status: r.status, data: await r.json().catch(() => ({})) };
    };
    assert.equal((await call("GET", "/api/music/search?q=sample")).status, 401, "must be signed in");
    let r = await call("POST", "/api/signup", { username: "spotify_tester", password: "pass-12345", name: "Spot", age: 25, dateOfBirth: "2001-01-15", zip: "84601", acceptedTerms: true, homeLocation: "Provo, UT", email: "spot@example.com" });
    assert.equal(r.status, 200);

    r = await call("GET", "/api/music/search?q=sample%20dj");
    assert.equal(r.status, 200); assert.equal(r.data.source, "spotify"); assert.equal(r.data.hasMore, true); assert.equal(r.data.nextOffset, 10);
    assert.equal(r.data.results.length, 10); assert.equal(r.data.results[0].source, "spotify");
    const first = r.data.results[0];
    r = await call("GET", "/api/music/search?q=sample%20dj&offset=10");
    assert.equal(r.data.results[0].trackId, ID(11)); assert.equal(r.data.nextOffset, 20);
    const before = searchHits;
    await call("GET", "/api/music/search?q=SAMPLE%20DJ&offset=10");
    assert.equal(searchHits, before, "server caches the page");

    const iTunesSong = { trackId: 897564278, title: "Say My Name", artist: "ODESZA", album: "In Return", artworkUrl: "https://is1-ssl.mzstatic.com/image/thumb/a/600x600bb.jpg", previewUrl: "https://audio-ssl.itunes.apple.com/a.m4a", trackViewUrl: "https://music.apple.com/us/album/x/1" };
    r = await call("PUT", "/api/me", { songs: [iTunesSong, first] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.user.songs.map((x) => x.source || "apple"), ["apple", "spotify"]);
    assert.equal(r.data.user.songs[1].trackViewUrl, "https://open.spotify.com/track/" + first.trackId);
    r = await call("PUT", "/api/me", { bio: "keep" });
    assert.equal(r.data.user.songs.length, 2, "omitted = unchanged");
    r = await call("PUT", "/api/me", { songs: [first, { ...first, trackId: "nope" }] });
    assert.equal(r.status, 400, "junk Spotify id rejected");

    r = await call("GET", "/api/music/search?type=artist&q=sample%20dj");
    assert.equal(r.data.source, "spotify"); assert.equal(r.data.results[0].artistUrl, "https://open.spotify.com/artist/" + ID(1));
    const arts = r.data.results.slice(0, 2);
    r = await call("PUT", "/api/me", { topArtists: [{ artistId: 5, artistName: "ODESZA", artistLinkUrl: "https://music.apple.com/us/artist/odesza/5" }, ...arts] });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.deepEqual(r.data.user.topArtists.map((x) => x.source || "apple"), ["apple", "spotify", "spotify"]);
    r = await call("PUT", "/api/me", { topArtists: [{ artistId: "bad", source: "spotify", name: "x" }] });
    assert.equal(r.status, 400);
  });
});
