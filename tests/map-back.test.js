"use strict";

// Exit from the venue/complex floor plan back to the city map.
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const JS = fs.readFileSync(path.join(root, "public", "crew-map.js"), "utf8");
const CSS = fs.readFileSync(path.join(root, "public", "crew-map.css"), "utf8");
const APP = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
const SW = fs.readFileSync(path.join(root, "public", "sw.js"), "utf8");

describe("back to the city map from the venue floor plan", () => {
  test("the venue view has a clear ← Back to map button at the top", () => {
    const vz = JS.slice(JS.indexOf("function zonesHtml()"));
    const html = vz.slice(0, vz.indexOf("function setZone"));
    assert.match(html, /class="cm-back"[^>]*data-cm="vz-close"[^>]*>← Back to map</);
    assert.match(html, /aria-label="Back to map"/);
    // At the top of the panel, above the venue title row — not a tiny ‹ Map chip in the header.
    assert.match(html, /role="dialog"[^>]*>\s*<button type="button" class="cm-back"/);
    assert.doesNotMatch(html, />‹ Map</);
  });

  test("the button is black with neon-orange border and type", () => {
    assert.match(CSS, /\.cm-back \{[^}]*background: #07050a/);
    assert.match(CSS, /\.cm-back \{[^}]*color: #ff8a3d/);
    assert.match(CSS, /\.cm-back \{[^}]*border: 1\.5px solid #ff6a1a/);
  });

  test("showCityMap closes the floor plan and fits the city view, without stopping sharing", () => {
    assert.match(JS, /function showCityMap\(\) \{\s*m\.zones = null;\s*m\.card = null;\s*if \(m\.map && m\.data\) m\.map\.fitBounds\(homeFrame\(m\.data\)\.bounds, \{ padding: 24 \}\);\s*drawOverlay\(\);\s*\}/);
    assert.match(JS, /else if \(k === "vz-close"\) showCityMap\(\);/);
    assert.match(JS, /showCityMap, onWs, enabled/);
    const fn = JS.slice(JS.indexOf("function showCityMap()"), JS.indexOf("async function open()"));
    assert.doesNotMatch(fn, /clearSpot|stopShare|stopLive|\/going/);
  });

  test("tapping the Map tab always returns to the city map", () => {
    const tab = APP.slice(APP.indexOf('if (act === "tab")'), APP.indexOf('if (act === "close")'));
    assert.match(tab, /if \(id === "map" && CM && CM\.showCityMap\) CM\.showCityMap\(\);/);
    // Call it before switching the tab and rendering, so the floor plan does not flash back on.
    const before = tab.indexOf("CM.showCityMap()");
    const after = tab.indexOf("state.tab = id");
    assert.ok(before > 0 && after > before, "showCityMap runs before the tab switch and render");
  });

  test("service worker cache is a kandi-vN", () => {
    assert.match(SW, /const CACHE = "kandi-v\d+";/);
  });
});
