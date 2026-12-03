// PROTOTYPE (not shipping): simple zone maps for "inside the venue" on the Map tab.
// Only on when localStorage "cm-zones" is "1" (and FIND_MY_CREW_V2 is on). See docs/FIND_MY_CREW.md.
//
// Units are meters from the venue center, turned so the long side of the hall points up
// (rotate = degrees clockwise from north). The building outline is from OpenStreetMap
// (way 33411930, © OpenStreetMap contributors, ODbL). We drew the zones ourselves and they
// are approximate. They are not copied from a venue map and would need checking with the venue.
"use strict";
(function () {
  const Z = {
    saltair: {
      name: "The Great Saltair",
      center: [40.74702, -112.18801],
      rotate: 34.2,
      outline: [[4.6, -28.7],[-34.4, -28.9],[-34.4, 36.4],[6.2, 36.6],[6.2, 11.7],[14.2, 11.8],[14.2, 4.4],[14.2, -7.3],[4.6, -7.4]],
      outside: { id: "outside", label: "Outside patio", rect: [-34, -40, 6, -31] },
      zones: [
        { id: "main-stage", label: "Main stage", kind: "stage", rect: [-33, 24, 5, 35.4] },
        { id: "floor", label: "Dance floor", kind: "floor", rect: [-24, 2, 5, 22.5] },
        { id: "bar", label: "Bar", kind: "bar", rect: [-33.4, 2, -25.5, 22.5] },
        { id: "side-stage", label: "Side stage", kind: "stage2", rect: [-33.4, -27.8, -12, 0.5] },
        { id: "merch", label: "Merch", kind: "merch", rect: [-10.5, -6.5, 3.6, 0.5] },
        { id: "restrooms", label: "Restrooms", kind: "wc", rect: [-10.5, -27.8, 3.6, -8] },
        { id: "entrance", label: "Entry", kind: "door", rect: [6.8, -6.3, 13.4, 10.8] },
      ],
    },
  };
  // lat/lng -> plan meters (same turn as the outline)
  function toPlan(v, lat, lng) {
    const y = (lat - v.center[0]) * 110540, x = (lng - v.center[1]) * 111320 * Math.cos(v.center[0] * Math.PI / 180);
    const a = v.rotate * Math.PI / 180;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  }
  function zoneAt(v, lat, lng) {
    const [x, y] = toPlan(v, lat, lng);
    for (const z of v.zones.concat([v.outside])) { const r = z.rect; if (x >= r[0] && x <= r[2] && y >= r[1] && y <= r[3]) return z; }
    return null;
  }
  // "📍 Main stage" in a crew note means the person tapped that zone.
  function zoneFromNote(v, note) {
    const m = String(note || "").match(/^\u{1F4CD}\s*(.+)$/u);
    if (!m) return null;
    const t = m[1].trim().toLowerCase();
    return v.zones.concat([v.outside]).find((z) => z.label.toLowerCase() === t) || null;
  }
  window.KandiVenueZones = { get: (id) => Z[id] || null, toPlan, zoneAt, zoneFromNote, noteFor: (z) => "\u{1F4CD} " + z.label };
})();
