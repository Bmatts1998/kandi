// Find My Crew: "inside the venue" zone maps (behind FIND_MY_CREW_V2; zones are a tap-your-zone feature).
//
// Building outlines are from OpenStreetMap (© OpenStreetMap contributors, ODbL), one way per venue
// (see `osm`). We drew the zones ourselves as rough boxes over each outline. They are NOT copied
// from any venue map, and every map in the app says "Rough zones we drew".
//
// How a plan is built:
//   1. The outline (lat/lng) is turned into meters around its center.
//   2. It is turned so `up` (compass degrees) is the top of the plan; stages are drawn at the top.
//      Without `up`: longest side up (smallest bounding box), then `turn` degrees (0/90/180/270).
//   3. Zones are boxes in fractions of that bounding box: [left, bottom, right, top], each 0..1.
//      They come from the venue's `type` template unless the venue lists its own `zones`.
//   4. `outside` is a band under the building (out front); `back` adds one above it (patio / lot).
//      `trimmed` means we cut the OSM outline down to the part the venue uses (The Depot).
// Every plan has a Rail: a thin strip carved from the front of the dance floor at the
// stage barrier. `low: true` marks it approximate where the stage end is uncertain
// (Saltair, Soundwell, Metro Music Hall, Fairpark).
// tests/find-my-crew-v2.test.js checks that every zone sits inside its outline.
"use strict";
(function (root) {
  const TEMPLATES = {
    club: [
      { id: "stage", label: "Stage", kind: "stage", box: [0.1, 0.8, 0.9, 0.96] },
      { id: "rail", label: "Rail", kind: "rail", box: [0.1, 0.7, 0.66, 0.77] },
      { id: "floor", label: "Dance floor", kind: "floor", box: [0.1, 0.4, 0.66, 0.7] },
      { id: "bar", label: "Bar", kind: "bar", box: [0.69, 0.4, 0.9, 0.77] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.1, 0.06, 0.4, 0.36] },
      { id: "entry", label: "Entry", kind: "door", box: [0.6, 0.04, 0.9, 0.36] },
    ],
    // narrow rooms (about 15 m wide or less): everything stacked
    narrow: [
      { id: "stage", label: "Stage", kind: "stage", box: [0.1, 0.82, 0.9, 0.95] },
      { id: "rail", label: "Rail", kind: "rail", box: [0.1, 0.72, 0.9, 0.79] },
      { id: "floor", label: "Dance floor", kind: "floor", box: [0.1, 0.55, 0.9, 0.72] },
      { id: "bar", label: "Bar", kind: "bar", box: [0.1, 0.37, 0.9, 0.52] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.1, 0.05, 0.47, 0.33] },
      { id: "entry", label: "Entry", kind: "door", box: [0.53, 0.05, 0.9, 0.33] },
    ],
    hall: [
      { id: "main-stage", label: "Main stage", kind: "stage", box: [0.08, 0.84, 0.92, 0.97] },
      { id: "rail", label: "Rail", kind: "rail", box: [0.3, 0.74, 0.92, 0.81] },
      { id: "floor", label: "Dance floor", kind: "floor", box: [0.3, 0.45, 0.92, 0.74] },
      { id: "bar", label: "Bar", kind: "bar", box: [0.08, 0.45, 0.27, 0.81] },
      { id: "side-stage", label: "Side stage", kind: "stage2", box: [0.08, 0.06, 0.45, 0.41] },
      { id: "merch", label: "Merch", kind: "merch", box: [0.5, 0.29, 0.92, 0.41] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.5, 0.06, 0.92, 0.25] },
    ],
    arena: [
      { id: "stage", label: "Stage", kind: "stage", box: [0.3, 0.8, 0.7, 0.9] },
      { id: "rail", label: "Rail", kind: "rail", box: [0.3, 0.7, 0.7, 0.77] },
      { id: "floor", label: "Floor (GA)", kind: "floor", box: [0.3, 0.42, 0.7, 0.7] },
      { id: "seats-left", label: "Seats left", kind: "seats", box: [0.1, 0.3, 0.27, 0.8] },
      { id: "seats-right", label: "Seats right", kind: "seats", box: [0.73, 0.3, 0.9, 0.8] },
      { id: "seats-back", label: "Seats back", kind: "seats", box: [0.3, 0.2, 0.7, 0.39] },
      { id: "concourse", label: "Concourse / bars", kind: "bar", box: [0.16, 0.06, 0.84, 0.17] },
    ],
    grounds: [
      { id: "main-stage", label: "Main stage", kind: "stage", box: [0.12, 0.72, 0.6, 0.9] },
      { id: "rail", label: "Rail", kind: "rail", box: [0.12, 0.62, 0.6, 0.69] },
      { id: "second-stage", label: "Second stage", kind: "stage2", box: [0.62, 0.62, 0.88, 0.85] },
      { id: "floor", label: "Main stage crowd", kind: "floor", box: [0.12, 0.45, 0.6, 0.62] },
      { id: "food", label: "Food & bars", kind: "bar", box: [0.62, 0.36, 0.88, 0.58] },
      { id: "chill", label: "Chill / water", kind: "merch", box: [0.12, 0.2, 0.45, 0.42] },
      { id: "entry", label: "Entry", kind: "door", box: [0.5, 0.06, 0.88, 0.3] },
    ],
    complex: [
      { id: "rail-rockwell", label: "Rail (Rockwell)", kind: "rail", box: [0.08, 0.86, 0.48, 0.95] },
      { id: "rockwell", label: "Rockwell", kind: "stage", box: [0.08, 0.55, 0.48, 0.86], room: /rockwell/i },
      { id: "rail-grand", label: "Rail (The Grand)", kind: "rail", box: [0.52, 0.86, 0.92, 0.95] },
      { id: "the-grand", label: "The Grand", kind: "stage2", box: [0.52, 0.55, 0.92, 0.86], room: /\bgrand\b/i },
      { id: "bar", label: "Bar / lobby", kind: "bar", box: [0.08, 0.3, 0.92, 0.51] },
      { id: "restrooms", label: "Restrooms", kind: "wc", box: [0.08, 0.06, 0.45, 0.26] },
      { id: "entry", label: "Entry", kind: "door", box: [0.55, 0.06, 0.92, 0.26] },
    ],
  };
  const OUTSIDE = { club: "Out front", narrow: "Out front", hall: "Outside patio", arena: "Plaza / outside", grounds: "Parking / outside", complex: "Out front" };
  const VENUES = {
    "saltair": { name: "The Great Saltair", osm: "way/33411930", type: "hall", up: 214,
      outline: [[40.746784, -112.188152], [40.74698, -112.188536], [40.747469, -112.188101], [40.747264, -112.187701], [40.747078, -112.187867], [40.747038, -112.187788], [40.746895, -112.187915], [40.746944, -112.18801]] },
    "the-complex": { name: "The Complex", osm: "way/33148718", type: "complex", up: 0,
      outline: [[40.768138, -111.906811], [40.768139, -111.906608], [40.767995, -111.906435], [40.767883, -111.906342], [40.767371, -111.90634], [40.767368, -111.906806]] },
    "soundwell": { name: "Soundwell", osm: "way/958230353", type: "narrow", up: 0,
      outline: [[40.764823, -111.895782], [40.764824, -111.895605], [40.764396, -111.895597], [40.764394, -111.895797], [40.764659, -111.895802], [40.764659, -111.895779]] },
    "delta-center": { name: "Delta Center", osm: "way/23335190", type: "arena", up: 225,
      outline: [[40.768973, -111.901061], [40.76885, -111.900901], [40.769069, -111.900611], [40.768639, -111.900045], [40.768482, -111.900252], [40.768495, -111.900269], [40.768439, -111.900342], [40.768297, -111.900155], [40.768162, -111.900339], [40.768103, -111.900263], [40.767933, -111.900488], [40.767859, -111.900391], [40.76771, -111.900588], [40.767785, -111.900687], [40.767615, -111.900912], [40.76768, -111.900994], [40.767547, -111.901174], [40.767674, -111.901342], [40.767553, -111.901494], [40.767972, -111.902045], [40.768087, -111.901893], [40.768216, -111.902062], [40.768358, -111.901875], [40.768419, -111.901955], [40.768581, -111.90174], [40.768658, -111.901841], [40.768809, -111.901641], [40.768733, -111.901542], [40.768899, -111.901322], [40.768837, -111.901241]] },
    "eve-slc": { name: "EVE SLC", osm: "way/593161258", type: "club", up: 90,
      outline: [[40.755969, -111.887675], [40.755971, -111.887635], [40.755804, -111.887634], [40.7558, -111.887998], [40.755967, -111.887999]] },
    "the-depot": { name: "The Depot", osm: "way/33148078", type: "hall", up: 0, trimmed: true,
      outline: [[40.769537, -111.903212], [40.769537, -111.902896], [40.76988, -111.902896], [40.769881, -111.90309], [40.769964, -111.903091], [40.769964, -111.903215], [40.769794, -111.903212]] },
    "urban-lounge": { name: "Urban Lounge", osm: "way/595951484", type: "narrow", up: 90,
      outline: [[40.763784, -111.876186], [40.763772, -111.876186], [40.763772, -111.87617], [40.763727, -111.87617], [40.763727, -111.876188], [40.763697, -111.876188], [40.763695, -111.876556], [40.763783, -111.876556]] },
    "the-marquis": { name: "The Marquis", osm: "way/227961378", type: "club", up: 247,
      outline: [[40.643566, -111.495951], [40.643846, -111.496109], [40.643717, -111.496503], [40.643437, -111.496346]] },
    "metro-music-hall": { name: "Metro Music Hall", osm: "way/479901225", type: "narrow", up: 180,
      outline: [[40.766984, -111.909086], [40.766632, -111.909088], [40.766632, -111.908975], [40.766721, -111.908974], [40.766721, -111.90892], [40.766984, -111.908918]] },
    "fairpark": { name: "Utah State Fairpark", osm: "way/38957121", type: "grounds", up: 270,
      outline: [[40.77569, -111.926065], [40.774977, -111.926436], [40.77431, -111.927352], [40.773975, -111.927253], [40.773724, -111.926956], [40.773723, -111.92666], [40.77309, -111.925669], [40.772826, -111.925672], [40.772645, -111.925955], [40.772144, -111.925966], [40.771813, -111.925868], [40.771697, -111.925693], [40.77171, -111.92021], [40.771903, -111.919945], [40.77513, -111.91994], [40.775139, -111.921043], [40.775684, -111.921052]] },
    "sky-slc": { name: "Sky SLC", osm: "way/227710676", type: "club", up: 180,
      outline: [[40.76349, -111.89564], [40.763826, -111.895642], [40.763826, -111.895837], [40.763491, -111.895836]] },
    "downstairs-park-city": { name: "Downstairs Park City", osm: "way/227957991", type: "club", up: 233,
      outline: [[40.646042, -111.497288], [40.646157, -111.497354], [40.646191, -111.497467], [40.64615, -111.497603], [40.646129, -111.497615], [40.645966, -111.497523], [40.645971, -111.497506]] },
  };

  // Per-venue zones. Each is our own rough drawing from public descriptions, photos and aerials
  // (sources and confidence: docs/FIND_MY_CREW.md). `up` is the compass direction of the top of the plan.
  const z = (id, label, kind, box, extra) => Object.assign({ id, label, kind, box }, extra || {});
  const room = (zone, re) => Object.assign(zone, { room: re });
  const TWEAKS = {
    // one big hall; stage at the SW end, 21+ mezzanine with the Saltair Sky bar at the back (upstairs),
    // entry wing on the SE (parking lot) side, lake terrace and amphitheater outside
    saltair: { outsideLabel: "Outside / lake terrace", zones: [
      z("main-stage", "Main stage", "stage", [0.24, 0.86, 0.96, 0.97]),
      z("rail", "Rail", "rail", [0.42, 0.76, 0.96, 0.83], { low: true }),
      z("floor", "Dance floor", "floor", [0.42, 0.45, 0.96, 0.76]),
      z("bar", "Bar", "bar", [0.24, 0.45, 0.39, 0.83]),
      z("merch", "Merch", "merch", [0.2, 0.3, 0.56, 0.41]),
      z("restrooms", "Restrooms", "wc", [0.6, 0.3, 0.96, 0.41]),
      z("mezzanine", "Mezzanine (21+, upstairs)", "seats", [0.2, 0.04, 0.96, 0.26]),
      z("entry", "Entry", "door", [0.03, 0.41, 0.15, 0.64]),
    ] },
    // lobby and main entry on 100 S, Rockwell (the big room) behind it, The Grand off the lobby,
    // The Lot outside at the north end
    "the-complex": { outsideLabel: "Out front (100 S)", back: "The Lot (outside)", zones: [
      z("rail-rockwell", "Rail (Rockwell)", "rail", [0.05, 0.85, 0.55, 0.93]),
      room(z("rockwell", "Rockwell", "stage", [0.05, 0.4, 0.55, 0.85]), /rockwell/i),
      z("rail-grand", "Rail (The Grand)", "rail", [0.6, 0.53, 0.95, 0.6]),
      room(z("the-grand", "The Grand", "stage2", [0.6, 0.3, 0.95, 0.53]), /\bgrand\b/i),
      z("bar", "Lobby / bar", "bar", [0.05, 0.2, 0.55, 0.36]),
      z("restrooms", "Restrooms", "wc", [0.05, 0.04, 0.55, 0.16]),
      z("entry", "Entry", "door", [0.6, 0.04, 0.95, 0.26]),
    ] },
    // long room; entry on 200 S, bar near the door, stage at the north end
    soundwell: { outsideLabel: "Out front (200 S)", zones: [
      z("stage", "Stage", "stage", [0.16, 0.82, 0.9, 0.95]),
      z("rail", "Rail", "rail", [0.16, 0.72, 0.9, 0.79], { low: true }),
      z("floor", "Dance floor", "floor", [0.16, 0.5, 0.9, 0.72]),
      z("bar", "Bar", "bar", [0.1, 0.36, 0.9, 0.47]),
      z("restrooms", "Restrooms", "wc", [0.1, 0.05, 0.47, 0.32]),
      z("entry", "Entry", "door", [0.53, 0.05, 0.9, 0.32]),
    ] },
    // the arena sits diagonally on its block; its "south end" (end-stage concerts) faces SW.
    // Stage there, GA floor in front, seats on three sides
    "delta-center": { zones: [
      z("stage", "Stage", "stage", [0.33, 0.78, 0.67, 0.87]),
      z("rail", "Rail", "rail", [0.36, 0.68, 0.64, 0.75]),
      z("floor", "Floor (GA)", "floor", [0.36, 0.47, 0.64, 0.68]),
      z("seats-left", "Seats left", "seats", [0.1, 0.34, 0.31, 0.75]),
      z("seats-right", "Seats right", "seats", [0.69, 0.34, 0.9, 0.75]),
      z("seats-back", "Seats back", "seats", [0.34, 0.23, 0.66, 0.44]),
      z("concourse", "Concourse / bars", "bar", [0.3, 0.03, 0.7, 0.2]),
    ] },
    // one room: entry from State St, long bar along one wall, DJ booth mid-floor, VIP along the side,
    // stage tables at the back and stairs up to the rooftop
    "eve-slc": { outsideLabel: "Out front (State St)", zones: [
      z("rooftop", "Rooftop (upstairs)", "merch", [0.08, 0.84, 0.92, 0.96]),
      z("stage", "Stage tables", "stage", [0.08, 0.66, 0.62, 0.81]),
      z("rail", "Rail", "rail", [0.08, 0.57, 0.62, 0.63]),
      z("floor", "Dance floor / DJ", "floor", [0.08, 0.36, 0.62, 0.57]),
      z("vip", "VIP tables", "seats", [0.66, 0.36, 0.92, 0.81]),
      z("bar", "Bar", "bar", [0.08, 0.2, 0.92, 0.33]),
      z("restrooms", "Restrooms", "wc", [0.08, 0.04, 0.46, 0.17]),
      z("entry", "Entry", "door", [0.54, 0.04, 0.92, 0.17]),
    ] },
    // only the north wing of the old Union Pacific Depot (outline trimmed by us): stage at the north end,
    // center bar, back bar and lobby at the south end by the Grand Hall, balcony upstairs on the sides
    "the-depot": { outsideLabel: "Out front (400 W)", zones: [
      z("main-stage", "Main stage", "stage", [0.06, 0.62, 0.94, 0.78]),
      z("rail", "Rail", "rail", [0.28, 0.52, 0.72, 0.59]),
      z("floor", "Dance floor", "floor", [0.28, 0.3, 0.72, 0.52]),
      z("bar", "Center bar", "bar", [0.06, 0.3, 0.24, 0.59]),
      z("balcony", "Balcony (upstairs)", "seats", [0.76, 0.3, 0.94, 0.59]),
      z("back-bar", "Back bar", "bar", [0.06, 0.04, 0.6, 0.26]),
      z("entry", "Entry / lobby", "door", [0.64, 0.04, 0.94, 0.26]),
    ] },
    // front door on 500 E, stage at the back (east), patio behind
    "urban-lounge": { back: "Back patio", zones: TEMPLATES.narrow.map((x) => (x.id === "stage" ? Object.assign({}, x, { box: [0.1, 0.8, 0.9, 0.93] }) : x)) },
    // above ChefDance: GA floor at the stage, VIP Sky Deck upstairs, box office at the door on Main St
    "the-marquis": { outsideLabel: "Out front (Main St)", zones: [
      z("stage", "Stage", "stage", [0.1, 0.8, 0.68, 0.95]),
      z("rail", "Rail", "rail", [0.1, 0.7, 0.68, 0.77]),
      z("floor", "GA floor", "floor", [0.1, 0.4, 0.68, 0.7]),
      z("sky-deck", "Sky Deck (VIP)", "seats", [0.72, 0.4, 0.92, 0.95]),
      z("bar", "Bar", "bar", [0.1, 0.24, 0.92, 0.36]),
      z("restrooms", "Restrooms", "wc", [0.1, 0.05, 0.4, 0.2]),
      z("entry", "Entry / box office", "door", [0.6, 0.05, 0.92, 0.2]),
    ] },
    // front door on 100 S, stage at the back (south), patio behind; the cut corner is the patio side
    "metro-music-hall": { back: "Back patio", zones: TEMPLATES.narrow.map((x) => (x.id === "stage" ? Object.assign({}, x, { box: [0.4, 0.79, 0.92, 0.96] }) : x.id === "floor" ? Object.assign({}, x, { box: [0.08, 0.55, 0.92, 0.67] }) : x.id === "rail" ? Object.assign({}, x, { box: [0.08, 0.67, 0.92, 0.73], low: true }) : x)) },
    // festival layouts change every event; loosely after Get Freaky 2025 (several stages incl. a
    // silent disco), main gate on 1000 W (bottom)
    fairpark: { outsideLabel: "Parking / 1000 W", zones: [
      z("main-stage", "Main stage", "stage", [0.1, 0.55, 0.48, 0.72]),
      z("rail", "Rail", "rail", [0.1, 0.47, 0.48, 0.52], { low: true }),
      z("floor", "Main stage crowd", "floor", [0.1, 0.3, 0.48, 0.47]),
      z("second-stage", "Second stage", "stage2", [0.55, 0.6, 0.92, 0.8]),
      z("silent-disco", "Silent disco", "merch", [0.29, 0.05, 0.47, 0.25]),
      z("food", "Food & bars", "bar", [0.55, 0.32, 0.92, 0.55]),
      z("chill", "Chill / water", "merch", [0.1, 0.05, 0.27, 0.25]),
      z("entry", "Entry", "door", [0.5, 0.05, 0.82, 0.25]),
    ] },
    // open-air club, door on Pierpont Ave, rooftop on the 3rd floor
    "sky-slc": { outsideLabel: "Out front (Pierpont)", zones: [
      z("rooftop", "Rooftop (3rd floor)", "merch", [0.08, 0.84, 0.92, 0.96]),
      z("stage", "DJ / stage", "stage", [0.08, 0.7, 0.92, 0.81]),
      z("rail", "Rail", "rail", [0.08, 0.61, 0.62, 0.67]),
      z("floor", "Dance floor", "floor", [0.08, 0.42, 0.62, 0.61]),
      z("vip", "VIP suites", "seats", [0.66, 0.42, 0.92, 0.67]),
      z("bar", "Bar", "bar", [0.08, 0.26, 0.92, 0.39]),
      z("restrooms", "Restrooms", "wc", [0.08, 0.05, 0.46, 0.22]),
      z("entry", "Entry", "door", [0.54, 0.05, 0.92, 0.22]),
    ] },
    // basement under the Main & Heber corner, stairs down from Main St
    "downstairs-park-city": { outsideLabel: "Out front (Main St)", zones: [
      z("stage", "Stage / DJ", "stage", [0.2, 0.72, 0.78, 0.84]),
      z("rail", "Rail", "rail", [0.18, 0.63, 0.66, 0.69]),
      z("floor", "Dance floor", "floor", [0.18, 0.45, 0.66, 0.63]),
      z("vip", "VIP tables", "seats", [0.69, 0.45, 0.92, 0.69]),
      z("bar", "Bar / lounge", "bar", [0.12, 0.3, 0.86, 0.42]),
      z("entry", "Stairs from Main", "door", [0.2, 0.12, 0.66, 0.27]),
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
    // `up` (compass degrees) fixes which way the top of the plan faces; else longest side up, then `turn`
    const ang = t.up != null ? (t.up * Math.PI) / 180 : best.ang + ((t.turn || 0) * Math.PI) / 180;
    const outline = m.map((p) => rot(p, ang));
    const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
    const bx = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    const W = bx[2] - bx[0], H = bx[3] - bx[1];
    const toRect = (b) => [bx[0] + b[0] * W, bx[1] + b[1] * H, bx[0] + b[2] * W, bx[1] + b[3] * H].map((n) => Math.round(n * 10) / 10);
    const zones = (t.zones || TEMPLATES[t.type]).map((z) => Object.assign({}, z, { rect: toRect(z.box) }));
    const gap = Math.max(2, H * 0.03), band = Math.max(7, Math.min(40, H * 0.14));
    const outside = { id: "outside", label: t.outsideLabel || OUTSIDE[t.type], kind: "out", rect: [bx[0], bx[1] - gap - band, bx[2], bx[1] - gap] };
    // optional second band above the building (a back patio, The Lot)
    const outsides = [outside].concat(t.back ? [{ id: "outside-back", label: t.back, kind: "out", rect: [bx[0], bx[3] + gap, bx[2], bx[3] + gap + band] }] : []);
    return { id, name: t.name, osm: t.osm, type: t.type, trimmed: !!t.trimmed, center: [lat0, lng0], k: [kx, ky], rotate: ang, outline, zones, outside, outsides, size: [Math.round(W), Math.round(H)] };
  }
  function get(id) { if (!cache.has(id)) cache.set(id, build(id)); return cache.get(id); }
  function toPlan(v, lat, lng) { return rot([(lng - v.center[1]) * v.k[0], (lat - v.center[0]) * v.k[1]], v.rotate); }
  function all(v) { return v.zones.concat(v.outsides || []); }
  function zoneAt(v, lat, lng) {
    if (!v || v.generic || v.center == null) return null;
    const [x, y] = toPlan(v, lat, lng);
    return all(v).find((z) => x >= z.rect[0] && x <= z.rect[2] && y >= z.rect[1] && y <= z.rect[3]) || null;
  }
  // Generic labels used by the fallback stage layout, mapped to a zone kind (and name tokens).
  const ALIASES = {
    rail: { kinds: ["rail"] },
    stage: { kinds: ["stage"], tokens: ["stage", "dj"] },
    "dance floor": { kinds: ["floor"], tokens: ["floor", "crowd"] },
    bar: { kinds: ["bar"] },
    restrooms: { kinds: ["wc"] },
    exit: { kinds: ["door"] },
    outside: { kinds: ["out"] },
  };
  // "📍 Bar" as a crew note means the person tapped that zone. Also accepts generic-layout
  // labels ("📍 Dance floor", "📍 Rail") so they land on the matching zone of a real plan
  // (or the generic plan) instead of "Somewhere inside".
  function zoneFromNote(v, note) {
    if (!v) return null;
    const m = String(note || "").match(/^\u{1F4CD}\s*(.+)$/u);
    if (!m) return null;
    const t = m[1].trim().toLowerCase();
    const zones = all(v);
    const exact = zones.find((z) => z.label.toLowerCase() === t);
    if (exact) return exact;
    // "📍 Rail" matches "Rail (Rockwell)" when a venue has more than one rail.
    const prefixed = zones.filter((z) => z.label.toLowerCase().startsWith(t + " (") || z.label.toLowerCase().startsWith(t + " /"));
    if (prefixed.length) return prefixed[0];
    const alias = ALIASES[t];
    if (!alias) return null;
    const byKind = zones.filter((z) => alias.kinds.indexOf(z.kind) !== -1);
    if (byKind.length === 1) return byKind[0];
    if (byKind.length > 1) return byKind.find((z) => z.id === t || z.id === "outside") || byKind[0];
    if (alias.tokens) {
      const tok = zones.filter((z) => alias.tokens.some((k) => z.label.toLowerCase().indexOf(k) !== -1));
      if (tok.length === 1) return tok[0];
      if (tok.length > 1) return tok.find((z) => z.kind === "stage") || tok[0];
    }
    return null;
  }
  // Which room the show is in (The Complex has several), from the show's venue name.
  function roomFor(v, venueName) { return v.zones.find((z) => z.room && z.room.test(String(venueName || ""))) || null; }
  // Fallback plan for venues we have not drawn yet. Same labels as the crew-screen picker.
  const GENERIC = {
    id: "generic", generic: true, name: "This venue",
    outline: [[0, 0], [100, 0], [100, 130], [0, 130]],
    zones: [
      { id: "stage", label: "Stage", kind: "stage", rect: [8, 112, 92, 126] },
      { id: "rail", label: "Rail", kind: "rail", rect: [8, 98, 92, 110] },
      { id: "bar", label: "Bar", kind: "bar", rect: [8, 52, 23, 95] },
      { id: "floor", label: "Dance floor", kind: "floor", rect: [26, 52, 92, 95] },
      { id: "restrooms", label: "Restrooms", kind: "wc", rect: [8, 16, 46, 46] },
      { id: "exit", label: "Exit", kind: "door", rect: [54, 16, 92, 46] },
    ],
    outsides: [{ id: "outside", label: "Outside", kind: "out", rect: [0, -20, 100, -4] }],
  };
  function generic() { return GENERIC; }
  const api = { get, ids: () => Object.keys(VENUES), toPlan, zoneAt, zoneFromNote, roomFor, all, noteFor: (z) => "\u{1F4CD} " + z.label, generic, TEMPLATES };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.KandiVenueZones = api;
})(typeof window !== "undefined" ? window : globalThis);
