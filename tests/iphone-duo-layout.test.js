const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const stylesCss = fs.readFileSync(path.join(root, "public/styles.css"), "utf8");
const designCss = fs.readFileSync(path.join(root, "public/design.css"), "utf8");
const appJs = fs.readFileSync(path.join(root, "public/app.js"), "utf8");
const crewMapJs = fs.readFileSync(path.join(root, "public/crew-map.js"), "utf8");
const showCrewJs = fs.readFileSync(path.join(root, "public/show-crew.js"), "utf8");
const swJs = fs.readFileSync(path.join(root, "public/sw.js"), "utf8");
const serverJs = fs.readFileSync(path.join(root, "src/server.js"), "utf8");
const termsJs = fs.readFileSync(path.join(root, "src/terms.js"), "utf8");

test("iPhone Duo CSS includes Safari 27.1 foldable media queries and hinge custom properties", () => {
  assert.match(stylesCss, /@media\s*\(horizontal-viewport-segments:\s*2\)/);
  assert.match(stylesCss, /env\(viewport-segment-width\s+0\s+0\)/);
  assert.match(stylesCss, /env\(viewport-segment-width\s+1\s+0\)/);
  assert.match(stylesCss, /env\(viewport-segment-left\s+1\s+0\)/);
  assert.match(stylesCss, /env\(viewport-segment-right\s+0\s+0\)/);
  assert.match(stylesCss, /@media\s*\(device-posture:\s*folded\)/);
  for (const prop of ["--duo-left", "--duo-right", "--duo-gutter", "--duo-fold-left", "--duo-fold-width"]) {
    assert.ok(stylesCss.includes(prop), `Expected ${prop} in public/styles.css`);
  }
  assert.ok(designCss.includes("(max-width: 659px)"), "design.css should scope 620px cap below 660px");
});

test("iPhone Duo CSS defines dual-pane rules for Discover, Messages, Shows, and Find My Crew", () => {
  for (const sel of [
    ".duo-split",
    ".duo-discover",
    ".duo-photo-stage",
    ".duo-messages",
    ".duo-chat-inline",
    ".duo-shows",
    ".duo-crew",
    ".duo-crew-panel",
    ".sc-duo-split",
  ]) {
    assert.ok(stylesCss.includes(sel), `Expected ${sel} in public/styles.css`);
  }
});

test("iPhone Duo CSS uses strictly black and neon orange palette (no pastels)", () => {
  const start = stylesCss.indexOf("iPhone Duo unfolded dual-pane");
  assert.ok(start > 0, "Expected iPhone Duo section in public/styles.css");
  const duoBlock = stylesCss.slice(start);
  const hexes = (duoBlock.match(/#[0-9a-fA-F]{3,8}\b/g) || []).map((h) => h.toLowerCase());
  const allowed = new Set(["#000", "#000000", "#0a0a0a", "#0f0f10", "#141414", "#1c1c1c", "#fff", "#ffffff", "#ff5c00", "#ff8a1a"]);
  for (const h of hexes) {
    assert.ok(allowed.has(h), `Unexpected non-black/neon-orange color ${h} in iPhone Duo CSS`);
  }
});

test("Client JS wires dual-pane layouts for Discover, Messages, Shows, and Find My Crew", () => {
  assert.ok(appJs.includes("function isDuoLayout()"));
  assert.ok(appJs.includes("duo-split duo-discover"));
  assert.ok(appJs.includes("duo-photo-prev") && appJs.includes("duo-photo-next"));
  assert.ok(appJs.includes("duo-split duo-messages"));
  assert.ok(appJs.includes("duo-chat-inline"));
  assert.ok(appJs.includes("duo-split duo-shows"));
  assert.ok(crewMapJs.includes("duo-split duo-crew"));
  assert.ok(crewMapJs.includes("duo-crew-panel"));
  assert.ok(showCrewJs.includes("sc-duo-split"));
});

test("Standing flags and SW cache version are intact", () => {
  assert.ok(serverJs.includes('navV2: process.env.NAV_V2 === "1"'), "NAV_V2 must remain off by default");
  assert.ok(termsJs.includes('const TERMS_VERSION = "2026-12-10"'), "TERMS_VERSION must remain 2026-12-10");
  assert.ok(swJs.includes('const CACHE = "kandi-v133"'), "SW cache must be bumped to kandi-v133");
  assert.ok(!swJs.includes("kandi-v89"), "SW cache must never be v89");
});
