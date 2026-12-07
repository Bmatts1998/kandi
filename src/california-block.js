"use strict";
// California signup block (Boston, Dec 7 2026): refuse NEW sign-ups when either the home location
// they enter or their internet (IP) location is California. Existing members and login are untouched.
// IP -> region uses an offline list of California ranges derived from the free DB-IP Lite City
// database (https://db-ip.com, CC BY 4.0; see data/DB-IP-LICENSE.txt). No IP is sent anywhere or stored.
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const CALIFORNIA_BLOCK_MESSAGE = "Raveheart isn't available in California yet.";
const CALIFORNIA_BLOCK_CODE = "california_unavailable";
const DEFAULT_RANGES_PATH = path.join(__dirname, "..", "data", "ca-ip-ranges.bin");

// ---- entered location ----
let cityStates = null;
function getCityStates() {
  if (cityStates) return cityStates;
  const core = require(path.join(__dirname, "..", "public", "city-picker.js"));
  const rows = require(path.join(__dirname, "..", "public", "us-cities.json")).cities;
  const map = new Map();
  for (const r of rows) {
    const k = core.fold(r[0]);
    if (!map.has(k)) map.set(k, new Set());
    map.get(k).add(r[1]);
  }
  cityStates = { core, map };
  return cityStates;
}

const STATE_WORDS = /^(california|calif|cali|ca)$/;

// True when the entered home location is in California: "California", "CA", "Los Angeles, CA",
// "Los Angeles, California", "Los Angeles CA", "Los Angeles, CA, USA", or a bare city name that is
// only found in California in the bundled US city list (e.g. "Los Angeles"). Ambiguous bare names
// (e.g. "Glendale", which is also in Arizona) are not treated as California.
function isCaliforniaLocation(input) {
  let raw = String(input == null ? "" : input).replace(/\s+/g, " ").trim().toLowerCase();
  if (!raw) return false;
  raw = raw.replace(/[, ]+(usa|u\.s\.a\.|us|u\.s\.|united states)$/i, "").replace(/[.\s]+$/, "").trim();
  if (!raw) return false;
  if (STATE_WORDS.test(raw.replace(/\./g, ""))) return true;
  const { core, map } = getCityStates();
  const parts = core.splitQuery(raw);
  if (parts.st) return core.stateCode(parts.st) === "CA";
  const states = map.get(core.fold(parts.city));
  return Boolean(states && states.size === 1 && states.has("CA"));
}

// ---- IP location ----
let ranges = null; // { v4Starts, v4Ends, v6Starts, v6Ends } or false if unavailable
let rangesPathLoaded = null;

function rangesPath() {
  return process.env.CA_IP_RANGES_PATH || DEFAULT_RANGES_PATH;
}

function loadRanges() {
  const p = rangesPath();
  if (ranges !== null && rangesPathLoaded === p) return ranges;
  rangesPathLoaded = p;
  try {
    const buf = fs.readFileSync(p);
    if (buf.length < 13 || buf.subarray(0, 5).toString("latin1") !== "RHCA1") throw new Error("bad header");
    const n4 = buf.readUInt32BE(5);
    const n6 = buf.readUInt32BE(9);
    if (buf.length !== 13 + n4 * 8 + n6 * 32) throw new Error("bad length");
    const v4Starts = new Float64Array(n4);
    const v4Ends = new Float64Array(n4);
    let off = 13;
    for (let i = 0; i < n4; i++, off += 8) {
      v4Starts[i] = buf.readUInt32BE(off);
      v4Ends[i] = buf.readUInt32BE(off + 4);
    }
    const v6Starts = new Array(n6);
    const v6Ends = new Array(n6);
    for (let i = 0; i < n6; i++, off += 32) {
      v6Starts[i] = BigInt("0x" + buf.subarray(off, off + 16).toString("hex"));
      v6Ends[i] = BigInt("0x" + buf.subarray(off + 16, off + 32).toString("hex"));
    }
    ranges = n4 + n6 > 0 ? { v4Starts, v4Ends, v6Starts, v6Ends } : false;
  } catch (err) {
    console.error("California IP ranges unavailable (IP check skipped):", err && err.message);
    ranges = false;
  }
  return ranges;
}

function ipToBigInt(ip) {
  if (net.isIP(ip) === 4) {
    return { v: 4, n: ip.split(".").reduce((acc, o) => acc * 256 + Number(o), 0) };
  }
  // Expand IPv6 (handles "::" and trailing IPv4 form).
  let s = ip.toLowerCase();
  const zone = s.indexOf("%");
  if (zone >= 0) s = s.slice(0, zone);
  let tail = [];
  const v4tail = s.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (v4tail) {
    const o = v4tail[1].split(".").map(Number);
    tail = [((o[0] << 8) | o[1]).toString(16), ((o[2] << 8) | o[3]).toString(16)];
    s = s.slice(0, -v4tail[1].length) + tail.join(":");
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const left = halves[0] ? halves[0].split(":") : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - left.length - right.length;
  if (missing < 0 || (halves.length === 1 && missing !== 0)) return null;
  const groups = [...left, ...new Array(halves.length === 2 ? missing : 0).fill("0"), ...right];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  let n = 0n;
  for (const g of groups) n = (n << 16n) | BigInt(parseInt(g, 16));
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) is an IPv4 client.
  if (n >> 32n === 0xffffn) return { v: 4, n: Number(n & 0xffffffffn) };
  return { v: 6, n };
}

function upperBound(arr, x) {
  // first index with arr[i] > x
  let lo = 0, hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] <= x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

// true = California, false = looked up and not California, null = unknown / lookup failed.
function ipRegionIsCalifornia(ip) {
  try {
    const clean = String(ip || "").trim().replace(/^\[|\]$/g, "");
    if (!clean || !net.isIP(clean.replace(/%.*$/, ""))) return null;
    const parsed = ipToBigInt(clean);
    if (!parsed) return null;
    if (parsed.v === 4) {
      const a = parsed.n;
      // Private / loopback / link-local / CGNAT aren't geolocatable.
      const inRange = (lo, hi) => a >= lo && a <= hi;
      if (inRange(0, 0x00ffffff) || inRange(0x0a000000, 0x0affffff) || inRange(0x7f000000, 0x7fffffff) ||
          inRange(0xa9fe0000, 0xa9feffff) || inRange(0xac100000, 0xac1fffff) || inRange(0xc0a80000, 0xc0a8ffff) ||
          inRange(0x64400000, 0x647fffff)) return null;
    }
    const r = loadRanges();
    if (!r) return null;
    const starts = parsed.v === 4 ? r.v4Starts : r.v6Starts;
    const ends = parsed.v === 4 ? r.v4Ends : r.v6Ends;
    const i = upperBound(starts, parsed.n) - 1;
    return i >= 0 && parsed.n <= ends[i];
  } catch (_) {
    return null;
  }
}

// Client IP as seen through Cloudflare + Render. Cloudflare sets CF-Connecting-IP to the real
// visitor and overwrites any client-supplied value; fall back to Express req.ip (trust proxy 1).
function clientIp(req) {
  const h = (req && req.headers) || {};
  const cf = String(h["cf-connecting-ip"] || "").trim();
  if (cf && net.isIP(cf)) return cf;
  return String((req && req.ip) || (req && req.socket && req.socket.remoteAddress) || "").replace(/^::ffff:/, "");
}

// Decide for a sign-up request. reason: "entered_location" | "ip" | null.
function checkSignup(req, enteredLocation) {
  if (isCaliforniaLocation(enteredLocation)) return { blocked: true, reason: "entered_location" };
  if (ipRegionIsCalifornia(clientIp(req)) === true) return { blocked: true, reason: "ip" };
  return { blocked: false, reason: null };
}

module.exports = {
  CALIFORNIA_BLOCK_MESSAGE,
  CALIFORNIA_BLOCK_CODE,
  isCaliforniaLocation,
  ipRegionIsCalifornia,
  clientIp,
  checkSignup,
};
