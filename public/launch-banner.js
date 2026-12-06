"use strict";

// Single source of truth for the dismissible launch banner (text, version, flag, visibility).
// Loaded in the browser and required by the server. Keep the marketing sentence in LAUNCH_BANNER_TEXT only.
const LAUNCH_BANNER_VERSION = "1";
const LAUNCH_BANNER_TEXT = "New in Raveheart: live shows now glow on the map, and the PLUR Trade tab is here. Founding members: first 3,000 get 3 months of Plus free.";

function isEnabled(env) {
  const src = env || (typeof process !== "undefined" ? process.env : {});
  return String((src && src.LAUNCH_BANNER) || "") === "1";
}

function publicState(env) {
  return {
    enabled: isEnabled(env),
    version: LAUNCH_BANNER_VERSION,
    text: LAUNCH_BANNER_TEXT,
  };
}

function storageKey(version) {
  return "rh-launch-banner-v" + String(version || LAUNCH_BANNER_VERSION);
}

function previewOn(search) {
  try {
    const raw = search != null
      ? String(search)
      : (typeof location !== "undefined" ? String(location.search || "") : "");
    const q = raw.charAt(0) === "?" ? raw.slice(1) : raw;
    return new URLSearchParams(q).get("banner_preview") === "1";
  } catch (_) {
    return false;
  }
}

function dismissed(store, version) {
  try {
    const s = store || (typeof localStorage !== "undefined" ? localStorage : null);
    return Boolean(s && s.getItem(storageKey(version)) === "1");
  } catch (_) {
    return false;
  }
}

function dismiss(store, version) {
  try {
    const s = store || (typeof localStorage !== "undefined" ? localStorage : null);
    if (s) s.setItem(storageKey(version), "1");
  } catch (_) {}
}

function visible(opts) {
  const o = opts || {};
  const search = o.search;
  const version = o.version || LAUNCH_BANNER_VERSION;
  if (o.hidden) return false;
  if (previewOn(search)) return true;
  if (!o.enabled) return false;
  return !dismissed(o.store, version);
}

function html(opts) {
  const o = opts || {};
  const raw = o.text || LAUNCH_BANNER_TEXT;
  const text = typeof o.esc === "function" ? o.esc(raw) : raw;
  const site = o.site ? " launch-banner-site" : "";
  return `<div class="launch-banner${site}" role="region" aria-label="What's new in Raveheart">`
    + `<button type="button" class="launch-banner-hit" data-act="launch-banner-open">${text}</button>`
    + `<button type="button" class="launch-banner-x" data-act="dismiss-launch-banner" aria-label="Dismiss">✕</button>`
    + `</div>`;
}

const api = {
  VERSION: LAUNCH_BANNER_VERSION,
  TEXT: LAUNCH_BANNER_TEXT,
  isEnabled,
  publicState,
  storageKey,
  previewOn,
  dismissed,
  dismiss,
  visible,
  html,
};

if (typeof module !== "undefined" && module.exports) module.exports = api;
if (typeof window !== "undefined") window.KandiLaunchBanner = api;
