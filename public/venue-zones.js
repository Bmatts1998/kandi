// Find My Crew: "inside the venue" zone maps (behind FIND_MY_CREW_V2; zones are a tap-your-zone feature).
//
// Building outlines are from OpenStreetMap (© OpenStreetMap contributors, ODbL), one way per venue
// (see `osm`). We drew the zones ourselves as rough boxes over each outline. They are NOT copied
// from any venue map, and every map in the app says "Rough zones we drew".
//
// How a plan is built:
//   1. The outline (lat/lng) is turned into meters around its center.
//   2. It is turned so its longest side points up (smallest bounding box), then by `turn` degrees
//      (0/90/180/270) to choose which end is "up" (stages are drawn at the top).
//   3. Zones are boxes in fractions of that bounding box: [left, bottom, right, top], each 0..1.
//      They come from the venue's `type` template unless the venue lists its own `zones`.
//   4. `outside` is a band under the building (out front / patio / lot).
// tests/find-my-crew-v2.test.js checks that every zone sits inside its outline.
"use strict";
(function (root) {
  const TEMPLATES = {
    club: [
      { id: "stage", label: "Stage", kind: "stage", box: [0.1, 0.8, 0.9, 0.96] },
      { id: "floor", label: "Dance floor", kind: "floor", box: [0.1, 0.4, 0.66, 0.77] },
      { id: "bar", label: "Bar", kind: "bar", box: [0.69, 0.4, 0.9, 0.77] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.1, 0.06, 0.4, 0.36] },
      { id: "entry", label: "Entry", kind: "door", box: [0.6, 0.04, 0.9, 0.36] },
    ],
    // narrow rooms (about 15 m wide or less): everything stacked
    narrow: [
      { id: "stage", label: "Stage", kind: "stage", box: [0.1, 0.82, 0.9, 0.95] },
      { id: "floor", label: "Dance floor", kind: "floor", box: [0.1, 0.55, 0.9, 0.79] },
      { id: "bar", label: "Bar", kind: "bar", box: [0.1, 0.37, 0.9, 0.52] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.1, 0.05, 0.47, 0.33] },
      { id: "entry", label: "Entry", kind: "door", box: [0.53, 0.05, 0.9, 0.33] },
    ],
    hall: [
      { id: "main-stage", label: "Main stage", kind: "stage", box: [0.08, 0.84, 0.92, 0.97] },
      { id: "floor", label: "Dance floor", kind: "floor", box: [0.3, 0.45, 0.92, 0.81] },
      { id: "bar", label: "Bar", kind: "bar", box: [0.08, 0.45, 0.27, 0.81] },
      { id: "side-stage", label: "Side stage", kind: "stage2", box: [0.08, 0.06, 0.45, 0.41] },
      { id: "merch", label: "Merch", kind: "merch", box: [0.5, 0.29, 0.92, 0.41] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.5, 0.06, 0.92, 0.25] },
    ],
    arena: [
      { id: "stage", label: "Stage", kind: "stage", box: [0.3, 0.8, 0.7, 0.9] },
      { id: "floor", label: "Floor (GA)", kind: "floor", box: [0.3, 0.42, 0.7, 0.77] },
      { id: "seats-left", label: "Seats left", kind: "seats", box: [0.1, 0.3, 0.27, 0.8] },
      { id: "seats-right", label: "Seats right", kind: "seats", box: [0.73, 0.3, 0.9, 0.8] },
      { id: "seats-back", label: "Seats back", kind: "seats", box: [0.3, 0.2, 0.7, 0.39] },
      { id: "concourse", label: "Concourse / bars", kind: "bar", box: [0.16, 0.06, 0.84, 0.17] },
    ],
    grounds: [
      { id: "main-stage", label: "Main stage", kind: "stage", box: [0.12, 0.72, 0.6, 0.9] },
      { id: "second-stage", label: "Second stage", kind: "stage2", box: [0.62, 0.62, 0.88, 0.85] },
      { id: "floor", label: "Main stage crowd", kind: "floor", box: [0.12, 0.45, 0.6, 0.69] },
      { id: "food", label: "Food & bars", kind: "bar", box: [0.62, 0.36, 0.88, 0.58] },
      { id: "chill", label: "Chill / water", kind: "merch", box: [0.12, 0.2, 0.45, 0.42] },
      { id: "entry", label: "Entry", kind: "door", box: [0.5, 0.06, 0.88, 0.3] },
    ],
    complex: [
      { id: "rockwell", label: "Rockwell", kind: "stage", box: [0.08, 0.55, 0.48, 0.95], room: /rockwell/i },
      { id: "the-grand", label: "The Grand", kind: "stage2", box: [0.52, 0.55, 0.92, 0.95], room: /\bgrand\b/i },
      { id: "bar", label: "Bar / lobby", kind: "bar", box: [0.08, 0.3, 0.92, 0.51] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.08, 0.06, 0.45, 0.26] },
      { id: "entry", label: "Entry", kind: "door", box: [0.55, 0.06, 0.92, 0.26] },
    ],
  };
  const OUTSIDE = { club: "Out front", narrow: "Out front", hall: "Outside patio", arena: "Plaza / outside", grounds: "Parking / outside", complex: "The Lot (outside)" };
  const VENUES = {
    "saltair": { name: "The Great Saltair", osm: "way/33411930", type: "hall", turn: 0,
      outline: [[40.746784, -112.188152], [40.74698, -112.188536], [40.747469, -112.188101], [40.747264, -112.187701], [40.747078, -112.187867], [40.747038, -112.187788], [40.746895, -112.187915], [40.746944, -112.18801]] },
    "the-complex": { name: "The Complex", osm: "way/33148718", type: "complex", turn: 0,
      outline: [[40.768138, -111.906811], [40.768139, -111.906608], [40.767995, -111.906435], [40.767883, -111.906342], [40.767371, -111.90634], [40.767368, -111.906806]] },
    "soundwell": { name: "Soundwell", osm: "way/958230353", type: "narrow", turn: 0,
      outline: [[40.764823, -111.895782], [40.764824, -111.895605], [40.764396, -111.895597], [40.764394, -111.895797], [40.764659, -111.895802], [40.764659, -111.895779]] },
    "delta-center": { name: "Delta Center", osm: "way/23335190", type: "arena", turn: 0,
      outline: [[40.768973, -111.901061], [40.76885, -111.900901], [40.769069, -111.900611], [40.768639, -111.900045], [40.768482, -111.900252], [40.768495, -111.900269], [40.768439, -111.900342], [40.768297, -111.900155], [40.768162, -111.900339], [40.768103, -111.900263], [40.767933, -111.900488], [40.767859, -111.900391], [40.76771, -111.900588], [40.767785, -111.900687], [40.767615, -111.900912], [40.76768, -111.900994], [40.767547, -111.901174], [40.767674, -111.901342], [40.767553, -111.901494], [40.767972, -111.902045], [40.768087, -111.901893], [40.768216, -111.902062], [40.768358, -111.901875], [40.768419, -111.901955], [40.768581, -111.90174], [40.768658, -111.901841], [40.768809, -111.901641], [40.768733, -111.901542], [40.768899, -111.901322], [40.768837, -111.901241]] },
    "eve-slc": { name: "EVE SLC", osm: "way/593161258", type: "club", turn: 0,
      outline: [[40.755969, -111.887675], [40.755971, -111.887635], [40.755804, -111.887634], [40.7558, -111.887998], [40.755967, -111.887999]] },
    "the-depot": { name: "The Depot", osm: "way/33148078", type: "hall", turn: 0,
      outline: [[40.769386, -111.903527], [40.769496, -111.903497], [40.7695, -111.903507], [40.769574, -111.903474], [40.769606, -111.903444], [40.769611, -111.903452], [40.76964, -111.903421], [40.769645, -111.903429], [40.769771, -111.903299], [40.769793, -111.90325], [40.769794, -111.903212], [40.769964, -111.903215], [40.769964, -111.903091], [40.769881, -111.90309], [40.76988, -111.902896], [40.769537, -111.902896], [40.769536, -111.902791], [40.769447, -111.902792], [40.769447, -111.902774], [40.769241, -111.902773], [40.769241, -111.902789], [40.769151, -111.902789], [40.769151, -111.902895], [40.768808, -111.902893], [40.768808, -111.903159], [40.768885, -111.903161], [40.768918, -111.903212], [40.768898, -111.903211], [40.768894, -111.903255], [40.768949, -111.903327], [40.769043, -111.90342], [40.769151, -111.903486], [40.76927, -111.903514], [40.769267, -111.903538], [40.769386, -111.903515]] },
    "urban-lounge": { name: "Urban Lounge", osm: "way/595951484", type: "narrow", turn: 0,
      outline: [[40.763784, -111.876186], [40.763772, -111.876186], [40.763772, -111.87617], [40.763727, -111.87617], [40.763727, -111.876188], [40.763697, -111.876188], [40.763695, -111.876556], [40.763783, -111.876556]] },
    "the-marquis": { name: "The Marquis", osm: "way/227961378", type: "club", turn: 0,
      outline: [[40.643566, -111.495951], [40.643846, -111.496109], [40.643717, -111.496503], [40.643437, -111.496346]] },
    "metro-music-hall": { name: "Metro Music Hall", osm: "way/479901225", type: "narrow", turn: 0,
      outline: [[40.766984, -111.909086], [40.766632, -111.909088], [40.766632, -111.908975], [40.766721, -111.908974], [40.766721, -111.90892], [40.766984, -111.908918]] },
    "fairpark": { name: "Utah State Fairpark", osm: "way/38957121", type: "grounds", turn: 0,
      outline: [[40.77569, -111.926065], [40.774977, -111.926436], [40.77431, -111.927352], [40.773975, -111.927253], [40.773724, -111.926956], [40.773723, -111.92666], [40.77309, -111.925669], [40.772826, -111.925672], [40.772645, -111.925955], [40.772144, -111.925966], [40.771813, -111.925868], [40.771697, -111.925693], [40.77171, -111.92021], [40.771903, -111.919945], [40.77513, -111.91994], [40.775139, -111.921043], [40.775684, -111.921052]] },
  };

  // Per-venue changes to the template (rough, see the sanity-check list in docs/FIND_MY_CREW.md).
  const z = (id, label, kind, box) => ({ id, label, kind, box });
  const TWEAKS = {
    // hall plus a small wing on the left, drawn as the entry
    saltair: { zones: [
      z("main-stage", "Main stage", "stage", [0.24, 0.86, 0.96, 0.97]),
      z("floor", "Dance floor", "floor", [0.42, 0.45, 0.96, 0.83]),
      z("bar", "Bar", "bar", [0.24, 0.45, 0.39, 0.83]),
      z("side-stage", "Side stage", "stage2", [0.2, 0.04, 0.56, 0.41]),
      z("merch", "Merch", "merch", [0.6, 0.3, 0.96, 0.41]),
      z("restrooms", "Restrooms", "wc", [0.6, 0.04, 0.96, 0.26]),
      z("entry", "Entry", "door", [0.03, 0.41, 0.15, 0.64]),
    ] },
    // two rooms; the corner is cut on the right
    "the-complex": { zones: [
      Object.assign(z("rockwell", "Rockwell", "stage", [0.05, 0.52, 0.42, 0.96]), { room: /rockwell/i }),
      Object.assign(z("the-grand", "The Grand", "stage2", [0.46, 0.3, 0.95, 0.64]), { room: /\bgrand\b/i }),
      z("bar", "Bar / lobby", "bar", [0.05, 0.3, 0.42, 0.48]),
      z("restrooms", "Restrooms", "wc", [0.05, 0.05, 0.42, 0.26]),
      z("entry", "Entry", "door", [0.46, 0.05, 0.95, 0.26]),
    ] },
    // notch at the bottom right
    soundwell: { zones: TEMPLATES.narrow.map((x) => (x.id === "entry" ? Object.assign({}, x, { box: [0.53, 0.05, 0.85, 0.33] }) : x.id === "bar" ? Object.assign({}, x, { box: [0.1, 0.4, 0.9, 0.52] }) : x)) },
    "delta-center": { zones: [
      z("stage", "Stage", "stage", [0.3, 0.78, 0.7, 0.87]),
      z("floor", "Floor (GA)", "floor", [0.3, 0.42, 0.7, 0.75]),
      z("seats-left", "Seats left", "seats", [0.1, 0.34, 0.27, 0.75]),
      z("seats-right", "Seats right", "seats", [0.73, 0.34, 0.9, 0.75]),
      z("seats-back", "Seats back", "seats", [0.3, 0.23, 0.7, 0.39]),
      z("concourse", "Concourse / bars", "bar", [0.3, 0.03, 0.7, 0.2]),
    ] },
    // the whole old Union Pacific Depot building; curved west side
    "the-depot": { zones: [
      z("main-stage", "Main stage", "stage", [0.45, 0.75, 0.82, 0.91]),
      z("floor", "Dance floor", "floor", [0.3, 0.4, 0.82, 0.72]),
      z("bar", "Bar", "bar", [0.1, 0.4, 0.27, 0.65]),
      z("restrooms", "Restrooms", "wc", [0.3, 0.14, 0.55, 0.36]),
      z("merch", "Merch", "merch", [0.58, 0.14, 0.82, 0.36]),
      z("entry", "Entry", "door", [0.86, 0.39, 0.97, 0.6]),
    ] },
    "urban-lounge": { zones: TEMPLATES.narrow.map((x) => (x.id === "stage" ? Object.assign({}, x, { box: [0.1, 0.8, 0.9, 0.93] }) : x)) },
    // top-left corner is cut
    "metro-music-hall": { zones: TEMPLATES.narrow.map((x) => (x.id === "stage" ? Object.assign({}, x, { box: [0.4, 0.79, 0.92, 0.96] }) : x.id === "floor" ? Object.assign({}, x, { box: [0.08, 0.55, 0.92, 0.73] }) : x)) },
    // festival layouts change per event; these are generic
    fairpark: { zones: [
      z("main-stage", "Main stage", "stage", [0.1, 0.55, 0.48, 0.72]),
      z("floor", "Main stage crowd", "floor", [0.1, 0.3, 0.48, 0.52]),
      z("second-stage", "Second stage", "stage2", [0.55, 0.6, 0.92, 0.8]),
      z("food", "Food & bars", "bar", [0.55, 0.32, 0.92, 0.55]),
      z("chill", "Chill / water", "merch", [0.1, 0.05, 0.45, 0.25]),
      z("entry", "Entry", "door", [0.5, 0.05, 0.82, 0.25]),
    ] },
  };

  const cache = new Map();
  function rot(p, a) { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; }
  function build(id) {
    const v = VENUES[id];
    if (!v) return null;
    const t = Object.assign({}, v, TWEAKS[id] || {});
    const lat0 = t.outline.reduce((a, p) => a + p[0], 0) / t.outline.length;
    const lng0 = t.outline.reduce((a, p) => a + p[1], 0) / t.outline.length;
    const kx = 111320 * Math.cos(lat0 * Math.PI / 180), ky = 110540;
    const m = t.outline.map((p) => [(p[1] - lng0) * kx, (p[0] - lat0) * ky]);
    // smallest-area bounding box over the outline's edge directions
    let best = null;
    for (let i = 0; i < m.length; i++) {
      const a0 = m[i], a1 = m[(i + 1) % m.length];
      const ang = -Math.atan2(a1[1] - a0[1], a1[0] - a0[0]);
      const r = m.map((p) => rot(p, ang));
      const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      if (!best || w * h < best.area - 1e-6) best = { area: w * h, ang: w > h ? ang + Math.PI / 2 : ang };
    }
    const ang = best.ang + ((t.turn || 0) * Math.PI) / 180;
    const outline = m.map((p) => rot(p, ang));
    const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
    const bx = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const W = bx[2] - bx[0], H = bx[3] - bx[1];
    const toRect = (b) => [bx[0] + b[0] * W, bx[1] + b[1] * H, bx[0] + b[2] * W, bx[1] + b[3] * H].map((n) => Math.round(n * 10) / 10);
    const zones = (t.zones || TEMPLATES[t.type]).map((z) => Object.assign({}, z, { rect: toRect(z.box) }));
    const gap = Math.max(2, H * 0.03), band = Math.max(7, Math.min(40, H * 0.14));
    const outside = { id: "outside", label: t.outsideLabel || OUTSIDE[t.type], kind: "out", rect: [bx[0], bx[1] - gap - band, bx[2], bx[1] - gap] };
    return { id, name: t.name, osm: t.osm, type: t.type, center: [lat0, lng0], k: [kx, ky], rotate: ang, outline, zones, outside, size: [Math.round(W), Math.round(H)] };
  }
  function get(id) { if (!cache.has(id)) cache.set(id, build(id)); return cache.get(id); }
  function toPlan(v, lat, lng) { return rot([(lng - v.center[1]) * v.k[0], (lat - v.center[0]) * v.k[1]], v.rotate); }
  function all(v) { return v.zones.concat([v.outside]); }
  function zoneAt(v, lat, lng) {
    const [x, y] = toPlan(v, lat, lng);
    return all(v).find((z) => x >= z.rect[0] && x <= z.rect[2] && y >= z.rect[1] && y <= z.rect[3]) || null;
  }
  // "📍 Bar" as a crew note means the person tapped that zone.
  function zoneFromNote(v, note) {
    const m = String(note || "").match(/^\u{1F4CD}\s*(.+)$/u);
    if (!m) return null;
    const t = m[1].trim().toLowerCase();
    return all(v).find((z) => z.label.toLowerCase() === t) || null;
  }
  // Which room the show is in (The Complex has several), from the show's venue name.
  function roomFor(v, venueName) { return v.zones.find((z) => z.room && z.room.test(String(venueName || ""))) || null; }
  const api = { get, ids: () => Object.keys(VENUES), toPlan, zoneAt, zoneFromNote, roomFor, all, noteFor: (z) => "\u{1F4CD} " + z.label, TEMPLATES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KandiVenueZones = api;
})(typeof window !== "undefined" ? window : globalThis);
