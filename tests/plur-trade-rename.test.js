"use strict";

const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const test = require("node:test");

const root = path.join(__dirname, "..");

function read(rel) {
  return fs.readFileSync(path.join(root, rel), "utf8");
}

test("tab bar and page header say PLUR Trade, not Kandi", () => {
  const app = read("public/app.js");
  const start = app.indexOf("function tabbar()");
  const end = app.indexOf("\n  function ", start + 1);
  assert.ok(start >= 0 && end > start, "tabbar() not found");
  const tabbar = app.slice(start, end);
  const labels = [...tabbar.matchAll(/kIcon\("bead"\),\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.equal(labels.length, 2, "expected classic and navV2 kandi tab labels");
  for (const label of labels) {
    assert.equal(label, "PLUR Trade");
    assert.doesNotMatch(label, /Kandi/i);
  }
  assert.match(app, /header\("PLUR Trade"\)/);
  assert.doesNotMatch(app, /header\("Kandi"\)/);
  assert.doesNotMatch(app, /Kandi designs and trades will show up here/);
  assert.equal((tabbar.match(/"Kandi"/g) || []).length, 0);
});
