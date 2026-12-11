"use strict";
// Utah-only rule (Boston, Dec 7 2026): Raveheart is open in Utah only until he says otherwise.
// New sign-ups and home-location changes must be in Utah. Same check runs in the app (public/city-picker.js)
// and here on the server. No GPS and no IP lookup is used for this rule.
const path = require("node:path");
const core = require(path.join(__dirname, "..", "public", "city-picker.js"));
const homeCity = require("./home-city");

const UTAH_ONLY_MESSAGE = core.UTAH_ONLY_MESSAGE;
const UTAH_ONLY_CODE = "utah_only";
const PICK_MESSAGE = core.PICK_MESSAGE;
const UTAH_ZIP_MESSAGE = core.UTAH_ZIP_MESSAGE;
const ZIP_FORMAT_MESSAGE = core.ZIP_FORMAT_MESSAGE;

// Signup zip (Dec 10 2026): { status: "utah" | "not_utah" | "invalid", value: "84601" }.
function checkZip(input) {
  return core.utahZipCheck(input);
}

function checkLocation(input) {
  return core.utahCheck(homeCity.getIndex(), input);
}

// True when a typed value is the same place already saved on the profile (so existing members outside Utah
// can still save the rest of their profile without touching their location).
function sameAsSaved(input, saved) {
  const a = core.fold(homeCity.cleanHomeLocation(input, 80));
  const b = core.fold(String(saved || "").replace(/\s+/g, " ").trim());
  return a === b;
}

// Decide what a profile/claim location change may do.
//   { ok: true, value }   save this value (unchanged, cleared, or a Utah city)
//   { ok: false, status, body }   refuse with this HTTP status + JSON body
function checkChange(input, saved) {
  const raw = String(input == null ? "" : input).replace(/\s+/g, " ").trim();
  if (!raw) return { ok: true, value: "" };
  if (sameAsSaved(raw, saved)) return { ok: true, value: null }; // null = keep what is saved
  const r = checkLocation(raw);
  if (r.status === "utah") return { ok: true, value: r.value };
  if (r.status === "not_utah") return { ok: false, status: 403, body: { error: UTAH_ONLY_MESSAGE, code: UTAH_ONLY_CODE, field: "homeLocation" } };
  return { ok: false, status: 400, body: { error: PICK_MESSAGE, field: "homeLocation" } };
}

module.exports = { UTAH_ONLY_MESSAGE, UTAH_ONLY_CODE, PICK_MESSAGE, UTAH_ZIP_MESSAGE, ZIP_FORMAT_MESSAGE, checkLocation, checkChange, sameAsSaved, checkZip };
