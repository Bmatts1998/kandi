"use strict";

// Spotify catalog search (client credentials, no member login) for the My songs and
// Top artists pickers. Credentials come only from env SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET.
// Everything here is best effort: any problem (no creds, bad creds, 429, 5xx, timeout, quota)
// throws a SpotifyUnavailable error so the caller can fall back to the iTunes search.
//
// Development Mode facts this is built around (Feb 2026 changes): search `limit` max is 10,
// no preview_url, no popularity. Playback is the official Spotify embed, not a raw MP3.

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;      // results are cached hard
const CACHE_MAX = 2000;
const PAGE_SIZE = 10;                           // Development Mode cap per request
const MAX_OFFSET = 30;                          // up to 4 pages (40 results) per search
const UPSTREAM_PER_MIN = 40;                    // our own ceiling across all members
const USER_PER_MIN = 20;
const TIMEOUT_MS = 6000;
const TOKEN_SKEW_MS = 60 * 1000;

const SPOTIFY_ID = /^[A-Za-z0-9]{22}$/;
const IMG_HOST = /^([a-z0-9-]+\.)*(scdn\.co|spotifycdn\.com)$/i;
const OPEN_HOST = /^open\.spotify\.com$/i;

class SpotifyUnavailable extends Error {
  constructor(message, reason) { super(message); this.name = "SpotifyUnavailable"; this.reason = reason || "unavailable"; }
}

const state = {
  token: null, tokenExp: 0, tokenPromise: null,
  blockedUntil: 0, blockReason: "", failures: 0,
  upstream: [], userHits: new Map(),
  cache: new Map(), inflight: new Map(),
};

function baseUrl(envName, dflt) {
  const v = String(process.env[envName] || "").trim();
  if (v && /^https?:\/\//i.test(v)) return v.replace(/\/+$/, "");
  return dflt;
}
const accountsBase = () => baseUrl("SPOTIFY_ACCOUNTS_BASE", "https://accounts.spotify.com"); // test-only override
const apiBase = () => baseUrl("SPOTIFY_API_BASE", "https://api.spotify.com/v1");               // test-only override

function configured() {
  return Boolean(String(process.env.SPOTIFY_CLIENT_ID || "").trim() && String(process.env.SPOTIFY_CLIENT_SECRET || "").trim());
}

function clip(s, n) {
  return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
}

function httpsUrl(raw, hostRe) {
  const s = String(raw || "").trim();
  if (!s || s.length > 600) return "";
  let u;
  try { u = new URL(s); } catch (_) { return ""; }
  if (u.protocol === "http:") u.protocol = "https:";
  if (u.protocol !== "https:" || !hostRe.test(u.hostname)) return "";
  return u.toString();
}

function block(ms, reason) {
  state.blockedUntil = Math.max(state.blockedUntil, Date.now() + ms);
  state.blockReason = reason;
}

function note(ok) {
  if (ok) { state.failures = 0; return; }
  state.failures += 1;
  if (state.failures >= 3) { block(60 * 1000, "errors"); state.failures = 0; }
}

function allow(map, key, max) {
  const now = Date.now();
  const list = (map.get(key) || []).filter((t) => now - t < 60000);
  if (list.length >= max) { map.set(key, list); return false; }
  list.push(now);
  map.set(key, list);
  if (map.size > 5000) for (const [k, v] of map) if (!v.some((t) => now - t < 60000)) map.delete(k);
  return true;
}

function retryAfterMs(res) {
  const raw = res && res.headers && typeof res.headers.get === "function" ? res.headers.get("retry-after") : null;
  const n = Number(raw);
  const secs = Number.isFinite(n) && n > 0 ? n : 30;
  return Math.min(Math.max(secs, 5), 3600) * 1000;
}

async function getToken(fetchImpl) {
  const now = Date.now();
  if (state.token && now < state.tokenExp - TOKEN_SKEW_MS) return state.token;
  if (state.tokenPromise) return state.tokenPromise;
  const id = String(process.env.SPOTIFY_CLIENT_ID || "").trim();
  const secret = String(process.env.SPOTIFY_CLIENT_SECRET || "").trim();
  const f = fetchImpl || fetch;
  state.tokenPromise = (async () => {
    let res;
    try {
      res = await f(accountsBase() + "/api/token", {
        method: "POST",
        headers: {
          Authorization: "Basic " + Buffer.from(id + ":" + secret).toString("base64"),
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: "grant_type=client_credentials",
        signal: AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
      });
    } catch (_) {
      note(false);
      throw new SpotifyUnavailable("Spotify token request failed.", "network");
    }
    if (res.status === 400 || res.status === 401) {
      block(10 * 60 * 1000, "bad-credentials"); // don't hammer Spotify with keys it rejected
      throw new SpotifyUnavailable("Spotify rejected the credentials.", "bad-credentials");
    }
    if (res.status === 429) {
      block(retryAfterMs(res), "rate-limited");
      throw new SpotifyUnavailable("Spotify is rate limiting us.", "rate-limited");
    }
    if (!res.ok) { note(false); throw new SpotifyUnavailable("Spotify token error " + res.status, "http"); }
    let data;
    try { data = await res.json(); } catch (_) { note(false); throw new SpotifyUnavailable("Spotify token response was not JSON.", "http"); }
    if (!data || typeof data.access_token !== "string" || !data.access_token) { note(false); throw new SpotifyUnavailable("Spotify token missing.", "http"); }
    state.token = data.access_token;
    state.tokenExp = Date.now() + Math.max(120, Number(data.expires_in) || 3600) * 1000;
    return state.token;
  })();
  try { return await state.tokenPromise; } finally { state.tokenPromise = null; }
}

// --- normalizers (shape stored on profiles and shown in the picker) ---

function pickImage(images, want) {
  const list = Array.isArray(images) ? images.filter((i) => i && typeof i.url === "string") : [];
  if (!list.length) return "";
  // Smallest image that is still at least `want` px wide; otherwise the largest we have.
  const sized = list.map((i) => ({ url: i.url, w: Number(i.width) || 0 })).sort((a, b) => a.w - b.w);
  const hit = sized.find((i) => i.w >= want) || sized[sized.length - 1];
  return httpsUrl(hit.url, IMG_HOST);
}

function normalizeTrack(t) {
  if (!t || typeof t !== "object" || t.type && t.type !== "track") return null;
  const id = String(t.id || "");
  if (!SPOTIFY_ID.test(id)) return null;
  if (t.is_local) return null;
  if (t.is_playable === false) return null;
  const title = clip(t.name, 160);
  const artist = clip((Array.isArray(t.artists) ? t.artists : []).map((a) => a && a.name).filter(Boolean).join(", "), 160);
  if (!title || !artist) return null;
  const album = t.album && typeof t.album === "object" ? clip(t.album.name, 160) : "";
  const artworkUrl = pickImage(t.album && t.album.images, 300);
  return { trackId: id, source: "spotify", title, artist, album, artworkUrl, previewUrl: "", trackViewUrl: "https://open.spotify.com/track/" + id };
}

function normalizeArtistItem(a) {
  if (!a || typeof a !== "object" || a.type && a.type !== "artist") return null;
  const id = String(a.id || "");
  if (!SPOTIFY_ID.test(id)) return null;
  const name = clip(a.name, 160);
  if (!name) return null;
  return { artistId: id, source: "spotify", name, artworkUrl: pickImage(a.images, 160), artistUrl: "https://open.spotify.com/artist/" + id };
}

async function search(term, { type, offset, userId, fetchImpl } = {}) {
  if (!configured()) throw new SpotifyUnavailable("Spotify is not configured.", "no-credentials");
  const kind = type === "artist" ? "artist" : "track";
  const q = clip(term, 80).toLowerCase();
  if (q.length < 2) return { results: [], hasMore: false, nextOffset: 0 };
  const off = Math.max(0, Math.min(MAX_OFFSET, Math.floor(Number(offset) / PAGE_SIZE) * PAGE_SIZE || 0));
  const key = kind + ":" + off + ":" + q;
  const hit = state.cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    state.cache.delete(key); state.cache.set(key, hit); // LRU touch
    return { ...hit.value, cached: true };
  }
  if (state.inflight.has(key)) return state.inflight.get(key);
  if (Date.now() < state.blockedUntil) throw new SpotifyUnavailable("Spotify is paused (" + state.blockReason + ").", state.blockReason);
  if (!allow(state.userHits, String(userId || "anon"), USER_PER_MIN)) {
    const err = new Error("Slow down a sec — too many searches. Try again in a minute.");
    err.status = 429;
    throw err;
  }
  const now = Date.now();
  state.upstream = state.upstream.filter((t) => now - t < 60000);
  if (state.upstream.length >= UPSTREAM_PER_MIN) throw new SpotifyUnavailable("Spotify budget used up for this minute.", "budget");
  state.upstream.push(now);

  const p = (async () => {
    const token = await getToken(fetchImpl);
    const params = new URLSearchParams({ q, type: kind, limit: String(PAGE_SIZE), offset: String(off), market: "US" });
    const f = fetchImpl || fetch;
    let res;
    try {
      res = await f(apiBase() + "/search?" + params.toString(), {
        headers: { Authorization: "Bearer " + token, Accept: "application/json" },
        signal: AbortSignal.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined,
      });
    } catch (_) {
      note(false);
      throw new SpotifyUnavailable("Couldn't reach Spotify.", "network");
    }
    if (res.status === 401) { state.token = null; state.tokenExp = 0; note(false); throw new SpotifyUnavailable("Spotify token expired.", "auth"); }
    if (res.status === 403) { block(10 * 60 * 1000, "forbidden"); throw new SpotifyUnavailable("Spotify refused the request (app limits or owner Premium).", "forbidden"); }
    if (res.status === 429) { block(retryAfterMs(res), "rate-limited"); throw new SpotifyUnavailable("Spotify is rate limiting us.", "rate-limited"); }
    if (!res.ok) { note(false); throw new SpotifyUnavailable("Spotify search error " + res.status, "http"); }
    let data;
    try { data = await res.json(); } catch (_) { note(false); throw new SpotifyUnavailable("Spotify search response was not JSON.", "http"); }
    note(true);
    const bucket = (kind === "artist" ? data && data.artists : data && data.tracks) || {};
    const items = Array.isArray(bucket.items) ? bucket.items : [];
    const seen = new Set();
    const results = [];
    for (const it of items) {
      const n = kind === "artist" ? normalizeArtistItem(it) : normalizeTrack(it);
      const id = n && (n.trackId || n.artistId);
      if (!n || seen.has(id)) continue;
      seen.add(id);
      results.push(n);
    }
    const total = Number(bucket.total) || 0;
    const nextOffset = off + PAGE_SIZE;
    const hasMore = Boolean(bucket.next) && items.length >= PAGE_SIZE && nextOffset <= MAX_OFFSET && nextOffset < total;
    const value = { results, hasMore, nextOffset: hasMore ? nextOffset : 0 };
    state.cache.set(key, { at: Date.now(), value });
    while (state.cache.size > CACHE_MAX) state.cache.delete(state.cache.keys().next().value);
    return value;
  })();
  state.inflight.set(key, p);
  try { return await p; } finally { state.inflight.delete(key); }
}

const searchTracks = (term, opts) => search(term, { ...opts, type: "track" });
const searchArtists = (term, opts) => search(term, { ...opts, type: "artist" });

// Test hook: clear all module state.
function _reset() {
  state.token = null; state.tokenExp = 0; state.tokenPromise = null;
  state.blockedUntil = 0; state.blockReason = ""; state.failures = 0;
  state.upstream = []; state.userHits = new Map(); state.cache = new Map(); state.inflight = new Map();
}
function _status() {
  return { configured: configured(), hasToken: Boolean(state.token), blockedMs: Math.max(0, state.blockedUntil - Date.now()), blockReason: state.blockReason, cached: state.cache.size };
}

module.exports = {
  SpotifyUnavailable, PAGE_SIZE, MAX_OFFSET, SPOTIFY_ID, IMG_HOST, OPEN_HOST,
  configured, search, searchTracks, searchArtists, normalizeTrack, normalizeArtistItem, httpsUrl, _reset, _status,
};
