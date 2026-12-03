"use strict";

// Songs and artists for profiles. Search: Spotify (src/spotify.js, when configured) with the
// Apple iTunes Search API (free, no key) behind a cached, rate-limited proxy as the fallback.
// Also strict validation of everything that gets stored, for both catalogs.

const SEARCH_URL = "https://itunes.apple.com/search";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_MAX = 600;
// Apple allows roughly 20 calls/minute per IP; stay under it across all users.
const UPSTREAM_PER_MIN = 18;
const USER_PER_MIN = 20;

const cache = new Map(); // key -> { at, results }
const userHits = new Map();
let upstreamHits = [];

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

const ART_HOST = /^is\d*-ssl\.mzstatic\.com$/i;
const PREVIEW_HOST = /^(audio-ssl\.itunes\.apple\.com|[a-z0-9-]+\.itunes\.apple\.com|[a-z0-9.-]+\.mzstatic\.com)$/i;
const STORE_HOST = /^(music\.apple\.com|itunes\.apple\.com|geo\.music\.apple\.com)$/i;

function bigArtwork(url, size) {
  const px = size || 600;
  return String(url || "").replace(/\/\d+x\d+(bb|cc)?(-\d+)?\.(jpg|png|webp)$/i, `/${px}x${px}bb.jpg`);
}

const spotify = require("./spotify");

// Spotify songs are stored as { trackId: "<22-char Spotify id>", source: "spotify", ... }.
// iTunes songs (everything saved before Spotify search) keep their numeric trackId and have no
// `source` field, so existing profiles round-trip byte-for-byte.
function normalizeSpotifySong(raw) {
  const id = String(raw.trackId || "");
  if (!spotify.SPOTIFY_ID.test(id)) return null;
  const title = clip(raw.title != null ? raw.title : raw.trackName, 160);
  const artist = clip(raw.artist != null ? raw.artist : raw.artistName, 160);
  if (!title || !artist) return null;
  return {
    trackId: id, source: "spotify", title, artist,
    album: clip(raw.album, 160),
    artworkUrl: spotify.httpsUrl(raw.artworkUrl, spotify.IMG_HOST),
    previewUrl: "",
    trackViewUrl: "https://open.spotify.com/track/" + id,
  };
}

// Accepts an iTunes result or our stored shape. Returns a clean object or null.
function normalizeSong(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.source === "spotify") return normalizeSpotifySong(raw);
  const trackId = Number(raw.trackId);
  if (!Number.isSafeInteger(trackId) || trackId <= 0) return null;
  const title = clip(raw.title != null ? raw.title : raw.trackName, 160);
  const artist = clip(raw.artist != null ? raw.artist : raw.artistName, 160);
  if (!title || !artist) return null;
  const artRaw = raw.artworkUrl || raw.artworkUrl100 || raw.artworkUrl60 || "";
  const artworkUrl = httpsUrl(bigArtwork(artRaw, 600), ART_HOST);
  const previewUrl = httpsUrl(raw.previewUrl, PREVIEW_HOST);
  const trackViewUrl = httpsUrl(raw.trackViewUrl, STORE_HOST);
  const album = clip(raw.album != null ? raw.album : raw.collectionName, 160);
  return { trackId, title, artist, album, artworkUrl, previewUrl, trackViewUrl };
}

function parseStoredSong(val) {
  if (!val) return null;
  try {
    return normalizeSong(typeof val === "string" ? JSON.parse(val) : val);
  } catch (_) {
    return null;
  }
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

async function searchSongs(term, { userId, fetchImpl } = {}) {
  const q = clip(term, 80).toLowerCase();
  if (q.length < 2) return { results: [] };
  const hit = cache.get(q);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    cache.delete(q); cache.set(q, hit); // LRU touch
    return { results: hit.results, cached: true };
  }
  if (!allow(userHits, String(userId || "anon"), USER_PER_MIN)) {
    const err = new Error("Slow down a sec — too many searches. Try again in a minute.");
    err.status = 429;
    throw err;
  }
  const now = Date.now();
  upstreamHits = upstreamHits.filter((t) => now - t < 60000);
  if (upstreamHits.length >= UPSTREAM_PER_MIN) {
    const err = new Error("Song search is busy right now. Try again in a few seconds.");
    err.status = 429;
    throw err;
  }
  upstreamHits.push(now);
  const params = new URLSearchParams({ term: q, media: "music", entity: "song", limit: "15", country: "US" });
  const f = fetchImpl || fetch;
  let data;
  try {
    const res = await f(SEARCH_URL + "?" + params.toString(), {
      headers: { Accept: "application/json", "User-Agent": "Raveheart/1.0 (+https://raveheart.app)" },
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    if (res.status === 403 || res.status === 429) {
      const err = new Error("Song search is busy right now. Try again in a few seconds.");
      err.status = 429;
      throw err;
    }
    if (!res.ok) throw new Error("iTunes search failed: " + res.status);
    data = await res.json();
  } catch (err) {
    if (err.status) throw err;
    const e = new Error("Couldn't reach song search. Try again.");
    e.status = 502;
    throw e;
  }
  const seen = new Set();
  const results = [];
  for (const r of (data && data.results) || []) {
    if (r.kind && r.kind !== "song") continue;
    const s = normalizeSong(r);
    if (!s || seen.has(s.trackId)) continue;
    seen.add(s.trackId);
    results.push(s);
  }
  cache.set(q, { at: Date.now(), results });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return { results };
}

const MAX_SONGS = 5;

// Identity used to dedupe a list: "spotify:<id>" or the numeric iTunes id.
function songKey(song) {
  if (!song) return "";
  return song.source === "spotify" ? "spotify:" + song.trackId : "apple:" + song.trackId;
}
function artistKey(a) {
  if (!a) return "";
  return a.source === "spotify" ? "spotify:" + a.artistId : "apple:" + a.artistId;
}

// A clean list of up to 5 songs (no duplicates). Invalid entries are dropped.
function normalizeSongList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const song = normalizeSong(raw);
    if (!song || seen.has(songKey(song))) continue;
    seen.add(songKey(song));
    out.push(song);
    if (out.length >= MAX_SONGS) break;
  }
  return out;
}

// "My songs": the songs column (JSON array), falling back to the older single favorite_song.
function parseStoredSongs(listVal, singleVal) {
  if (listVal) {
    try {
      const arr = typeof listVal === "string" ? JSON.parse(listVal) : listVal;
      if (Array.isArray(arr)) return normalizeSongList(arr);
    } catch (_) { /* fall through */ }
  }
  const one = parseStoredSong(singleVal);
  return one ? [one] : [];
}

async function searchArtists(term, { userId, fetchImpl } = {}) {
  const q = clip(term, 80).toLowerCase();
  if (q.length < 2) return { results: [] };
  const key = "artist:" + q;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL_MS) {
    cache.delete(key); cache.set(key, hit);
    return { results: hit.results, cached: true };
  }
  if (!allow(userHits, String(userId || "anon"), USER_PER_MIN)) {
    const err = new Error("Slow down a sec — too many searches. Try again in a minute.");
    err.status = 429;
    throw err;
  }
  const now = Date.now();
  upstreamHits = upstreamHits.filter((t) => now - t < 60000);
  if (upstreamHits.length >= UPSTREAM_PER_MIN) {
    const err = new Error("Artist search is busy right now. Try again in a few seconds.");
    err.status = 429;
    throw err;
  }
  upstreamHits.push(now);
  const params = new URLSearchParams({ term: q, media: "music", entity: "musicArtist", limit: "12", country: "US" });
  const f = fetchImpl || fetch;
  let data;
  try {
    const res = await f(SEARCH_URL + "?" + params.toString(), {
      headers: { Accept: "application/json", "User-Agent": "Raveheart/1.0 (+https://raveheart.app)" },
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    if (res.status === 403 || res.status === 429) {
      const err = new Error("Artist search is busy right now. Try again in a few seconds.");
      err.status = 429;
      throw err;
    }
    if (!res.ok) throw new Error("iTunes search failed: " + res.status);
    data = await res.json();
  } catch (err) {
    if (err.status) throw err;
    const e = new Error("Couldn't reach artist search. Try again.");
    e.status = 502;
    throw e;
  }
  const seen = new Set();
  const results = [];
  for (const r of (data && data.results) || []) {
    const a = normalizeArtist(r);
    if (!a || seen.has(a.artistId)) continue;
    seen.add(a.artistId);
    results.push(a);
  }
  cache.set(key, { at: Date.now(), results });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return { results };
}

const MAX_ARTISTS = 5;

function normalizeSpotifyArtist(raw) {
  const id = String(raw.artistId || "");
  if (!spotify.SPOTIFY_ID.test(id)) return null;
  const name = clip(raw.name != null ? raw.name : raw.artistName, 160);
  if (!name) return null;
  return { artistId: id, source: "spotify", name, artworkUrl: spotify.httpsUrl(raw.artworkUrl, spotify.IMG_HOST), artistUrl: "https://open.spotify.com/artist/" + id };
}

function normalizeArtist(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (raw.source === "spotify") return normalizeSpotifyArtist(raw);
  const artistId = Number(raw.artistId);
  if (!Number.isSafeInteger(artistId) || artistId <= 0) return null;
  const name = clip(raw.name != null ? raw.name : raw.artistName, 160);
  if (!name) return null;
  const artRaw = raw.artworkUrl || raw.artworkUrl100 || raw.artworkUrl60 || "";
  const artworkUrl = artRaw ? httpsUrl(bigArtwork(artRaw, 300), ART_HOST) : "";
  const artistUrl = httpsUrl(raw.artistUrl != null ? raw.artistUrl : raw.artistLinkUrl, STORE_HOST);
  return { artistId, name, artworkUrl, artistUrl };
}

function normalizeArtistList(list) {
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const raw of list) {
    const a = normalizeArtist(raw);
    if (!a || seen.has(artistKey(a))) continue;
    seen.add(artistKey(a));
    out.push(a);
    if (out.length >= MAX_ARTISTS) break;
  }
  return out;
}

function parseStoredArtists(val) {
  if (!val) return [];
  try {
    const arr = typeof val === "string" ? JSON.parse(val) : val;
    return Array.isArray(arr) ? normalizeArtistList(arr) : [];
  } catch (_) {
    return [];
  }
}

module.exports = { songKey, artistKey, normalizeSong, parseStoredSong, normalizeSongList, parseStoredSongs, searchSongs, searchArtists, normalizeArtist, normalizeArtistList, parseStoredArtists, bigArtwork, MAX_SONGS, MAX_ARTISTS };

