"use strict";
// Server side of the home-city picker: canonicalize "City, ST" against the same bundled list the app uses.
const path = require("node:path");
const core = require(path.join(__dirname, "..", "public", "city-picker.js"));

let index = null;
function getIndex() {
  if (!index) index = core.makeIndex(require(path.join(__dirname, "..", "public", "us-cities.json")).cities);
  return index;
}

// Strict check used when a client asks for it (sign-up onboarding): must be a real "City, ST".
function validateHomeCity(input) {
  return core.normalize(getIndex(), input);
}

// Lenient save path for profile edits: known/well-formed cities are canonicalized,
// older free-text values (e.g. "Sandy") are kept as typed so existing profiles keep saving.
function cleanHomeLocation(input, maxLen) {
  const raw = String(input == null ? "" : input).replace(/\s+/g, " ").trim().slice(0, maxLen || core.MAX_LEN);
  if (!raw) return "";
  const n = core.normalize(getIndex(), raw);
  return n.value || raw;
}

module.exports = { validateHomeCity, cleanHomeLocation, getIndex };
