/* Raveheart — Find My Crew map tab (behind FIND_MY_CREW_V2, shown only when the server says v2).
   Loaded before app.js; app.js calls KandiCrewMap.init(ctx). Server API: GET /api/show-crew/map.
   Base map: MapLibre GL JS (BSD-3, /vendor/maplibre-gl) with OpenFreeMap vector tiles (free, no key;
   data © OpenStreetMap contributors). Markers, clustering, cards and styling are Raveheart's own.
   Privacy: the server already places "venue area only" friends on the venue (or a ~110 m rounded
   point), so this file never has a more exact spot than the friend allows. */
(function () {
  "use strict";
  let ctx = null;
  const S = () => ctx.state;
  const esc = (s) => ctx.esc(s);
  const enc = encodeURIComponent;

  const STYLE_URL = "https://tiles.openfreemap.org/styles/dark";
  const VENUE_ZOOM = 12;      // at or above: venue pins, people grouped at their venue
  const PERSON_ZOOM = 15.5;   // at or above: friends who allow an exact spot get their own marker
  const CLUSTER_PX = 54;      // markers closer than this on screen merge into one group
  const REFRESH_MS = 60 * 1000;
  const WS_REFRESH_MIN_MS = 10 * 1000;
  // Bounding boxes [name, west, south, east, north] from OpenStreetMap Nominatim (Dec 2026, ODbL).
  const STATES = {"AK":["Alaska",-179.15,51.21,-129.98,71.39],"AL":["Alabama",-88.473,30.143,-84.888,35.008],"AR":["Arkansas",-94.618,33.004,-89.643,36.5],"AZ":["Arizona",-114.818,31.332,-109.045,37.004],"CA":["California",-124.482,32.53,-114.131,42.009],"CO":["Colorado",-109.06,36.993,-102.042,41.003],"CT":["Connecticut",-73.728,40.951,-71.787,42.051],"DC":["District of Columbia",-77.12,38.792,-76.909,38.996],"DE":["Delaware",-75.789,38.451,-74.985,39.84],"FL":["Florida",-87.635,24.396,-79.974,31.001],"GA":["Georgia",-85.605,30.356,-80.751,35.001],"HI":["Hawaii",-160.3,18.9,-154.7,22.3],"IA":["Iowa",-96.64,40.376,-90.14,43.501],"ID":["Idaho",-117.243,41.989,-111.044,49.001],"IL":["Illinois",-91.513,36.97,-87.02,42.508],"IN":["Indiana",-88.097,37.772,-84.785,41.761],"KS":["Kansas",-102.052,36.993,-94.588,40.003],"KY":["Kentucky",-89.572,36.497,-81.965,39.148],"LA":["Louisiana",-94.043,28.854,-88.758,33.02],"MA":["Massachusetts",-73.508,41.189,-69.86,42.887],"MD":["Maryland",-79.487,37.887,-74.985,39.723],"ME":["Maine",-71.084,42.922,-66.885,47.46],"MI":["Michigan",-90.419,41.696,-82.128,48.306],"MN":["Minnesota",-97.239,43.499,-89.483,49.384],"MO":["Missouri",-95.774,35.996,-89.099,40.614],"MS":["Mississippi",-91.655,30.144,-88.098,34.996],"MT":["Montana",-116.049,44.358,-104.04,49.001],"NC":["North Carolina",-84.322,33.753,-75.4,36.588],"ND":["North Dakota",-104.049,45.935,-96.554,49.001],"NE":["Nebraska",-104.053,40.0,-95.308,43.001],"NH":["New Hampshire",-72.557,42.697,-70.561,45.306],"NJ":["New Jersey",-75.563,38.791,-73.894,41.357],"NM":["New Mexico",-109.05,31.332,-103.002,37.0],"NV":["Nevada",-120.007,35.002,-114.04,42.0],"NY":["New York",-79.762,40.477,-71.791,45.016],"OH":["Ohio",-84.82,38.403,-80.519,42.325],"OK":["Oklahoma",-103.002,33.619,-94.431,37.002],"OR":["Oregon",-124.704,41.993,-116.463,46.292],"PA":["Pennsylvania",-80.521,39.72,-74.69,42.516],"RI":["Rhode Island",-71.907,41.096,-71.089,42.019],"SC":["South Carolina",-83.354,32.033,-78.541,35.215],"SD":["South Dakota",-104.058,42.48,-96.436,45.945],"TN":["Tennessee",-90.31,34.983,-81.647,36.678],"TX":["Texas",-106.646,25.837,-93.508,36.5],"UT":["Utah",-114.053,36.998,-109.042,42.002],"VA":["Virginia",-83.675,36.541,-75.166,39.466],"VT":["Vermont",-73.438,42.727,-71.465,45.017],"WA":["Washington",-124.836,45.544,-116.916,49.002],"WI":["Wisconsin",-92.889,42.492,-86.25,47.31],"WV":["West Virginia",-82.645,37.201,-77.719,40.639],"WY":["Wyoming",-111.055,40.995,-104.052,45.006]};

  const m = {
    host: null, mapEl: null, map: null, lib: null, loading: null, data: null, loadedAt: 0, fitted: false,
    markers: [], card: null, timer: null, lastWs: 0, err: "",
  };

  // ---------- helpers ----------
  function firstName(u) { return String((u && u.name) || "Someone").split(/[\s(]/)[0] || "Someone"; }
  function agoText(iso) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return "";
    const min = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (min < 1) return "just now";
    if (min < 60) return min + " min ago";
    const h = Math.floor(min / 60);
    return h + (h === 1 ? " hr ago" : " hrs ago");
  }
  function stale(p) { const t = Date.parse(p.at || ""); return !Number.isFinite(t) || Date.now() - t > 30 * 60 * 1000; }
  function relLabel(r) { return r === "both" ? "Match · Friend" : r === "match" ? "Match" : r === "friend" ? "Friend" : ""; }
  function stateFor(lat, lng) {
    let best = null;
    for (const code of Object.keys(STATES)) {
      const [, w, s, e, n] = STATES[code];
      if (lng >= w && lng <= e && lat >= s && lat <= n) {
        const area = (e - w) * (n - s);
        if (!best || area < best.area) best = { code, area };
      }
    }
    return best && best.code;
  }
  function homeFrame(d) {
    // The viewer's own shared spot, then a show venue today, then their home state, then Utah.
    let code = "";
    if (d && d.me) code = stateFor(d.me.lat, d.me.lng);
    if (!code && d) for (const s of d.shows || []) { if (s.venue) { code = stateFor(s.venue.lat, s.venue.lng); if (code) break; } }
    if (!code && d && d.homeState && STATES[d.homeState]) code = d.homeState;
    if (!code) code = "UT";
    const b = STATES[code];
    return { code, name: b[0], bounds: [[b[1], b[2]], [b[3], b[4]]] };
  }
  function avatar(u, cls) { return ctx.personAvatar ? ctx.personAvatar(u || {}, cls) : `<span class="${cls}">${esc(firstName(u)[0])}</span>`; }

  // ---------- library ----------
  function loadLib() {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (m.loading) return m.loading;
    m.loading = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-cm="css"]')) {
        const l = document.createElement("link");
        l.rel = "stylesheet"; l.href = "/vendor/maplibre-gl/maplibre-gl.css"; l.setAttribute("data-cm", "css");
        document.head.appendChild(l);
      }
      if (!window.KandiVenueZones && !document.querySelector('script[data-cm-lib="zones"]')) {
        const zs = document.createElement("script");
        zs.src = "/venue-zones.js"; zs.async = true; zs.setAttribute("data-cm-lib", "zones");
        zs.onload = () => drawOverlay();
        document.head.appendChild(zs);
      }
      const s = document.createElement("script");
      s.src = "/vendor/maplibre-gl/maplibre-gl.js"; s.async = true;
      s.onload = () => (window.maplibregl ? resolve(window.maplibregl) : reject(new Error("Map didn't load.")));
      s.onerror = () => { m.loading = null; reject(new Error("Map didn't load. Check your connection.")); };
      document.head.appendChild(s);
    });
    return m.loading;
  }
  // Retint the open dark style toward Raveheart's black and orange.
  function tint(map) {
    const layers = (map.getStyle() && map.getStyle().layers) || [];
    const set = (id, k, v) => { try { map.setPaintProperty(id, k, v); } catch (_) {} };
    for (const l of layers) {
      const id = l.id || "";
      if (l.type === "background") set(id, "background-color", "#07050a");
      else if (l.type === "fill" && /water/.test(id)) set(id, "fill-color", "#170d1d");
      else if (l.type === "fill" && /(park|wood|landcover|grass)/.test(id)) set(id, "fill-opacity", 0.25);
      else if (l.type === "line" && /boundary|admin/.test(id)) { set(id, "line-color", "#ff6a1a"); set(id, "line-opacity", 0.45); }
      else if (l.type === "line" && /(road|highway|transportation|bridge|tunnel)/.test(id)) set(id, "line-color", "#2c1c16");
      else if (l.type === "symbol" && /place|label/.test(id)) { set(id, "text-color", "#c9b3a4"); set(id, "text-halo-color", "#07050a"); }
    }
  }

  // ---------- data ----------
  async function load(quiet) {
    try {
      m.data = await ctx.api("/api/show-crew/map");
      m.loadedAt = Date.now(); m.err = "";
    } catch (err) {
      if (!quiet) m.err = err.message || "Couldn't load the map.";
    }
    drawOverlay(); drawMarkers();
  }
  function people() { return (m.data && m.data.people) || []; }
  function places() { return (m.data && m.data.places) || []; }
  // Shows live right now on a known venue (server: /api/show-crew/map `live`). One entry per venue.
  function liveVenues() {
    const now = Date.now(), out = new Map();
    for (const l of (m.data && m.data.live) || []) {
      const from = Date.parse(l.liveFrom || ""), until = Date.parse(l.liveUntil || "");
      if (!l.venue || !l.event || (Number.isFinite(from) && now < from) || (Number.isFinite(until) && now >= until)) continue;
      const key = l.venue.id || l.venue.name;
      if (!out.has(key)) out.set(key, { ...l.venue, shows: [] });
      out.get(key).shows.push({ ...l.event, liveUntil: l.liveUntil });
    }
    return [...out.values()];
  }
  function untilText(iso) {
    const t = Date.parse(iso || "");
    return Number.isFinite(t) ? new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
  }
  function venues() {
    const out = new Map();
    for (const s of (m.data && m.data.shows) || []) if (s.venue && !out.has(s.venue.id || s.venue.name)) out.set(s.venue.id || s.venue.name, { ...s.venue, eventId: s.event.id, eventName: s.event.name });
    return [...out.values()];
  }

  // ---------- markers (own clustering: greedy merge by screen distance) ----------
  function clear() { for (const k of m.markers) k.remove(); m.markers = []; }
  function addMarker(lngLat, html, cls, onTap) {
    const el = document.createElement("button");
    el.type = "button"; el.className = "cm-mk " + cls; el.innerHTML = html;
    el.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); onTap(); });
    const mk = new m.lib.Marker({ element: el, anchor: "center" }).setLngLat(lngLat).addTo(m.map);
    m.markers.push(mk);
    return mk;
  }
  function group(items, px) {
    const pts = items.map((it) => ({ it, p: m.map.project([it.lng, it.lat]) }));
    const groups = [];
    for (const a of pts) {
      let g = groups.find((x) => Math.hypot(x.p.x - a.p.x, x.p.y - a.p.y) < px);
      if (!g) { g = { p: { x: a.p.x, y: a.p.y }, items: [] }; groups.push(g); }
      g.items.push(a.it);
      g.p = { x: (g.p.x * (g.items.length - 1) + a.p.x) / g.items.length, y: (g.p.y * (g.items.length - 1) + a.p.y) / g.items.length };
    }
    return groups.map((g) => ({ items: g.items, lngLat: m.map.unproject([g.p.x, g.p.y]) }));
  }
  function personHtml(p) {
    return `<span class="cm-ring${stale(p) ? " old" : ""}">${avatar(p.user, "av cm-av")}</span><span class="cm-name">${esc(firstName(p.user))}</span>`;
  }
  function stackHtml(list, label) {
    const faces = list.slice(0, 3).map((p, i) => `<span class="cm-face f${i}">${avatar(p.user, "av cm-av")}</span>`).join("");
    return `<span class="cm-stack n${Math.min(list.length, 3)}">${faces}<span class="cm-count">${list.length}</span></span>${label ? `<span class="cm-name">${esc(label)}</span>` : ""}`;
  }
  function drawPlaces(z) {
    // Known venues as small dots (names from z 9); today's show venues get the big pin at venue zoom instead.
    const today = new Set(venues().map((v) => v.id));
    const liveIds = new Set(liveVenues().map((v) => v.id));
    const boxes = []; // drawn label boxes in screen px; skip a name that would overlap one
    const roomFor = (v) => {
      const pt = m.map.project([v.lng, v.lat]), w = v.name.length * 6 + 14;
      const r = { x0: pt.x - w / 2, x1: pt.x + w / 2, y0: pt.y + 8, y1: pt.y + 26 };
      if (boxes.some((o) => r.x0 < o.x1 && r.x1 > o.x0 && r.y0 < o.y1 && r.y1 > o.y0)) return false;
      boxes.push(r); return true;
    };
    for (const v of places()) {
      if (liveIds.has(v.id)) continue; // a live show lights this venue up instead (drawLive)
      if (z >= VENUE_ZOOM && today.has(v.id)) continue;
      const label = z >= 9 && roomFor(v) ? `<span class="cm-place-name">${esc(v.name)}</span>` : "";
      const mk = addMarker([v.lng, v.lat], `<span class="cm-place-dot${today.has(v.id) ? " today" : ""}" aria-hidden="true"></span>${label}`, "cm-place", () => openPlace(v));
      mk.getElement().setAttribute("aria-label", v.name);
    }
  }
  function liveBadge() { return `<span class="cm-live-badge">LIVE</span>`; }
  // Live venues that already have today's crew pin (venue zoom) get the glow on that pin instead.
  function drawLive(z) {
    const mine = new Set(venues().map((v) => v.id));
    for (const v of liveVenues()) {
      if (z >= VENUE_ZOOM && mine.has(v.id)) continue;
      const label = z >= 9 ? `<span class="cm-venue">${esc(v.name)}</span>` : "";
      const mk = addMarker([v.lng, v.lat], `<span class="cm-live-pin" aria-hidden="true"><span class="cm-live-ring"></span><span class="cm-live-ring r2"></span><span class="cm-live-dot"></span></span>${liveBadge()}${label}`, "cm-live-mk", () => openLive(v));
      mk.getElement().setAttribute("aria-label", "Live now: " + v.shows.map((x) => x.name).join(", ") + " at " + v.name);
    }
  }
  function drawMarkers() {
    if (!m.map || !m.lib) return;
    clear();
    const z = m.map.getZoom();
    drawPlaces(z);
    drawLive(z);
    const list = people();
    if (z < VENUE_ZOOM) {
      for (const g of group(list, CLUSTER_PX)) {
        if (g.items.length === 1) addMarker([g.items[0].lng, g.items[0].lat], personHtml(g.items[0]), "cm-person", () => openCard(g.items[0]));
        else addMarker(g.lngLat, stackHtml(g.items, ""), "cm-cluster", () => zoomTo(g.items));
      }
    } else {
      const vs = venues();
      const liveIds = new Set(liveVenues().map((x) => x.id));
      const atVenue = new Map(vs.map((v) => [v.eventId, []]));
      const loose = [];
      for (const p of list) {
        const v = vs.find((x) => x.eventId === p.eventId);
        if (v && (p.area || z < PERSON_ZOOM)) atVenue.get(v.eventId).push(p); else loose.push(p);
      }
      for (const v of vs) {
        const here = atVenue.get(v.eventId) || [];
        const liveHere = liveIds.has(v.id);
        addMarker([v.lng, v.lat], `<span class="cm-pin" aria-hidden="true"></span>${liveHere ? liveBadge() : ""}<span class="cm-venue">${esc(v.name)}</span>`, "cm-venue-mk" + (liveHere ? " cm-is-live" : ""), () => openVenue(v, here));
        if (here.length) {
          const mk = addMarker([v.lng, v.lat], here.length === 1 ? personHtml(here[0]) : stackHtml(here, here.length + " here"), here.length === 1 ? "cm-person cm-at" : "cm-cluster cm-at", () => (here.length === 1 ? openCard(here[0]) : openVenue(v, here)));
          mk.setOffset([0, 74]);
        }
      }
      for (const g of group(loose, 44)) {
        if (g.items.length === 1) addMarker([g.items[0].lng, g.items[0].lat], personHtml(g.items[0]), "cm-person", () => openCard(g.items[0]));
        else addMarker(g.lngLat, stackHtml(g.items, ""), "cm-cluster", () => zoomTo(g.items));
      }
    }
    if (m.data && m.data.me) {
      const el = addMarker([m.data.me.lng, m.data.me.lat], `<span class="cm-me-dot"></span><span class="cm-name">You</span>`, "cm-me", () => {});
      el.getElement().setAttribute("tabindex", "-1");
    }
  }
  function zoomTo(items) {
    closeCard();
    const lats = items.map((p) => p.lat), lngs = items.map((p) => p.lng);
    const w = Math.min(...lngs), e = Math.max(...lngs), s = Math.min(...lats), n = Math.max(...lats);
    if (e - w < 0.002 && n - s < 0.002) m.map.flyTo({ center: [(w + e) / 2, (s + n) / 2], zoom: Math.max(VENUE_ZOOM + 2, m.map.getZoom() + 3) });
    else m.map.fitBounds([[w, s], [e, n]], { padding: 90, maxZoom: VENUE_ZOOM + 3 });
  }

  // ---------- cards ----------
  function openCard(p) { m.card = { type: "person", p }; drawOverlay(); }

  // ---------- inside the venue: tap-your-zone maps (public/venue-zones.js) ----------
  // A friend shows on a zone when they tapped it ("📍 Bar" crew note) or, if they share an
  // exact spot, when their GPS point is in it. Venue-area-only friends who didn't tap a zone
  // stay in "Somewhere inside". Venues without a drawn map use the generic stage layout, so a
  // "📍 Rail" / "📍 Bar" pick still lands on that spot instead of "Somewhere inside".
  function zoneMap(id) {
    const Z = window.KandiVenueZones;
    if (!Z) return null;
    return (id && Z.get(id)) || Z.generic();
  }
  function openZones(v) { m.zones = { v }; m.card = null; drawOverlay(); }
  const SC = () => window.KandiShowCrew || null;
  // Everyone to draw on this venue's map: people sharing a point, plus anyone whose spot I may see (a tapped zone, no GPS needed).
  // Spots the server sends already follow each person's audience, "anyone at this show" included.
  function hereList(v) {
    const list = people().filter((p) => p.eventId === v.eventId);
    const seen = new Set(list.map((p) => Number(p.user && p.user.id)));
    const show = ((m.data && m.data.shows) || []).find((s) => s.event.id === v.eventId) || {};
    for (const sp of show.spots || []) {
      const uid = Number(sp.user && sp.user.id);
      if (seen.has(uid)) { const p = list.find((x) => Number(x.user.id) === uid); if (p && !p.note) p.note = sp.note; continue; }
      seen.add(uid);
      list.push({ user: sp.user, relation: sp.relation || "", eventId: v.eventId, eventName: v.eventName, venueName: v.name, lat: null, lng: null, at: sp.at, fresh: true, area: true, note: sp.note, spot: true, everyone: Boolean(sp.everyone) });
    }
    return list;
  }
  function whoText(show) {
    const a = show.myAudience || "all";
    const until = show.myUntil ? " until " + timeText(show.myUntil) : "";
    if (a === "show") return "Everyone going to this show can see this (zone only)" + until;
    if (a === "picked") return "Only the people you picked can see this" + until;
    return (a === "matches" ? "Your matches here" : a === "friends" ? "Your friends here" : "Your friends and matches here") + " can see this" + until;
  }
  function timeText(iso) {
    try { return new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " MT"; } catch (_) { return ""; }
  }
  function zoneGroups(v, plan, here) {
    const Z = window.KandiVenueZones, by = new Map(), inside = [], near = [];
    for (const p of here) {
      let z = Z.zoneFromNote(plan, p.note), how = "tapped";
      if (!z && !p.area) { z = Z.zoneAt(plan, p.lat, p.lng); how = "gps"; }
      if (z) { if (!by.has(z.id)) by.set(z.id, []); by.get(z.id).push({ p, how }); }
      else if (p.area) inside.push(p); else near.push(p);
    }
    return { by, inside, near };
  }
  function zonesHtml() {
    const v = m.zones.v, plan = zoneMap(v.id);
    if (!plan) return "";
    const here = hereList(v);
    const g = zoneGroups(v, plan, here);
    const all = window.KandiVenueZones.all(plan);
    const outs = all.filter((z) => z.kind === "out");
    const xs = plan.outline.map((q) => q[0]).concat(...outs.map((z) => [z.rect[0], z.rect[2]]));
    const ys = plan.outline.map((q) => q[1]).concat(...outs.map((z) => [z.rect[1], z.rect[3]]));
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const pad = span * 0.03, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    const W = x1 - x0, H = y1 - y0;
    // the plan is drawn in meters; work out meters per screen px so text and avatars keep their size
    const boxW = Math.max(200, ((m.host && m.host.clientWidth) || 360) - 28), boxH = Math.max(240, window.innerHeight * 0.54);
    const ppm = Math.min(boxW / W, boxH / H), px = (n) => n / ppm;
    const room = window.KandiVenueZones.roomFor(plan, (m.data.shows.find((s) => s.event.id === v.eventId) || { event: {} }).event.venue);
    const sx = (x) => (x - x0).toFixed(1), sy = (y) => (y1 - y).toFixed(1); // plan y is up; SVG y is down
    const outline = plan.outline.map((q, i) => (i ? "L" : "M") + sx(q[0]) + " " + sy(q[1])).join(" ") + " Z";
    const show = m.data.shows.find((s) => s.event.id === v.eventId) || {};
    const mine = window.KandiVenueZones.zoneFromNote(plan, show.myNote);
    const sideLabel = new Map(); // zone id -> width taken by a vertical label
    const rects = all.map((z) => {
      const r = z.rect, n = (g.by.get(z.id) || []).length;
      const label = z.label, w = r[2] - r[0], h = r[3] - r[1];
      const across = Math.min(px(13), (w * 0.92) / (label.length * 0.58));
      // tall thin zones: run the name up the left edge when that reads bigger
      const up = Math.min(px(13), (h * 0.8) / (label.length * 0.58), w * 0.3);
      const vertical = up > across * 1.25;
      const fs = vertical ? up : across;
      if (vertical) sideLabel.set(z.id, fs * 2);
      const text = vertical
        ? `<text x="${(r[0] - x0 + fs * 1.1).toFixed(2)}" y="${sy((r[1] + r[3]) / 2)}" font-size="${fs.toFixed(2)}" transform="rotate(-90 ${(r[0] - x0 + fs * 1.1).toFixed(2)} ${sy((r[1] + r[3]) / 2)})">${esc(label)}</text>`
        : `<text x="${sx((r[0] + r[2]) / 2)}" y="${(Number(sy(r[3])) + fs * 1.3).toFixed(2)}" font-size="${fs.toFixed(2)}">${esc(label)}</text>`;
      return `<g class="vz-z vz-${esc(z.kind || "out")}${mine && mine.id === z.id ? " mine" : ""}${n ? " busy" : ""}${room && room.id === z.id ? " here" : ""}${z.low ? " low" : ""}" data-cm="vz-set" data-z="${esc(z.id)}" role="button" tabindex="0" aria-label="${esc(z.label)}${mine && mine.id === z.id ? ", your spot" : ""}">
        <rect x="${sx(r[0])}" y="${sy(r[3])}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${px(7).toFixed(2)}"${z.kind === "out" ? ` stroke-dasharray="${px(5).toFixed(2)} ${px(4).toFixed(2)}"` : ""}></rect>
        ${text}</g>`;
    }).join("");
    const pins = [];
    for (const z of all) {
      const list = g.by.get(z.id) || [];
      if (!list.length) continue;
      const r = z.rect, cx = (r[0] + (sideLabel.get(z.id) || 0) + r[2]) / 2, hgt = r[3] - r[1];
      const cy = Math.min(r[1] + hgt * 0.45, r[3] - px(19) - px(18)); // below the label
      const fit = Math.max(1, Math.floor((r[2] - r[0] - (sideLabel.get(z.id) || 0)) / px(36)));
      const shown = list.slice(0, Math.min(3, fit)), extra = list.length - shown.length, step = px(36);
      shown.forEach((it, i) => {
        const x = cx + (i - (shown.length - 1) / 2) * step;
        const idx = here.indexOf(it.p);
        pins.push(`<button type="button" class="vz-av${it.how === "gps" ? " gps" : ""}" data-cm="vz-pick" data-i="${idx}" style="left:${((x - x0) / W * 100).toFixed(2)}%;top:${((y1 - cy) / H * 100).toFixed(2)}%" aria-label="${esc(firstName(it.p.user))} at ${esc(z.label)}">${avatar(it.p.user, "av xs")}<span class="vz-nm">${esc(firstName(it.p.user))}</span></button>`);
      });
      if (extra > 0) pins.push(`<span class="vz-more" style="left:${((cx + 2 * step - x0) / W * 100).toFixed(2)}%;top:${((y1 - cy) / H * 100).toFixed(2)}%">+${extra}</span>`);
    }
    if (mine) {
      const r = mine.rect, busy = (g.by.get(mine.id) || []).length;
      pins.push(`<span class="vz-you" style="left:${(((r[0] + (sideLabel.get(mine.id) || 0) + r[2]) / 2 - x0) / W * 100).toFixed(2)}%;top:${((y1 - (r[1] + (r[3] - r[1]) * (busy ? 0.12 : 0.45))) / H * 100).toFixed(2)}%">You</span>`);
    }
    const tray = (title, list, hint) => list.length ? `<div class="vz-tray"><div class="tiny"><strong>${esc(title)}</strong> · ${esc(hint)}</div><div class="vz-row">${list.map((p) => `<button type="button" class="vz-chip-p" data-cm="vz-pick" data-i="${here.indexOf(p)}">${avatar(p.user, "av xs")}${esc(firstName(p.user))}</button>`).join("")}</div></div>` : "";
    const chips = all.map((z) => `<button type="button" class="vz-chip${mine && mine.id === z.id ? " on" : ""}" data-cm="vz-set" data-z="${esc(z.id)}">${esc(z.label)}</button>`).join("");
    return `<div class="cm-vz" role="dialog" aria-label="Inside ${esc(v.name)}">
      <button type="button" class="cm-back" data-cm="vz-close" aria-label="Back to map">← Back to map</button>
      <div class="vz-head">
        <div class="grow"><div class="cm-card-name">${esc(v.name)}</div><div class="tiny">${esc(v.eventName || "")}${room ? ` · in ${esc(room.label)}` : ""} · ${here.filter((p) => !p.everyone).length} in your crew here${here.some((p) => p.everyone) ? ` · ${here.filter((p) => p.everyone).length} sharing with everyone` : ""}</div></div>
        <span class="vz-proto">${plan.generic ? "Generic layout" : "Rough zones"}</span></div>
      <div class="vz-plan" style="aspect-ratio:${W.toFixed(1)} / ${H.toFixed(1)};width:min(100%, calc(54vh * ${(W / H).toFixed(3)}))">
        <svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" role="group" aria-label="Venue map. Tap your spot.">
          <path class="vz-bldg" d="${outline}" stroke-dasharray="${px(6).toFixed(2)} ${px(4).toFixed(2)}"></path>${rects}
        </svg>${pins.join("")}
      </div>
      ${tray("Somewhere inside", g.inside, "sharing venue area only")}
      ${tray("Near the venue", g.near, "phone GPS, not on a zone")}
      <div class="vz-me">${mine
        ? `<div class="vz-status"><div class="grow"><div>📍 You're at <strong>${esc(mine.label)}</strong></div><div class="tiny">${esc(whoText(show))}. Tap another zone to move.</div></div>
            <button type="button" class="vz-chip" data-cm="vz-who">Change who</button><button type="button" class="vz-chip stop" data-cm="vz-stop">Stop</button></div>`
        : `<div class="tiny"><strong>Where are you?</strong> Tap a zone on the map. Next you pick who can see it: friends and matches, people you choose, or anyone at this show.</div>`}
        <div class="vz-row">${chips}</div></div>
      <div class="vz-foot tiny">${plan.generic
        ? "Generic layout. We don't have this venue's map yet."
        : `Rough zones we drew, not the venue's official map. Building outline © <a href="https://www.openstreetmap.org/${esc(plan.osm)}" target="_blank" rel="noopener">OpenStreetMap</a> contributors${plan.trimmed ? ", trimmed by us to the part the venue uses" : ""}.`}${all.some((z) => z.low) ? " Rail is approximate — we're not sure exactly where the stage barrier sits." : ""}</div>
    </div>`;
  }
  async function setZone(zid) {
    const v = m.zones && m.zones.v, plan = v && zoneMap(v.id);
    if (!plan || m.zoneSaving) return;
    const z = window.KandiVenueZones.all(plan).find((x) => x.id === zid);
    const sc = SC();
    m.zoneSaving = true;
    const g = m.host.querySelector(`[data-cm="vz-set"][data-z="${zid}"]`);
    if (g) g.classList.add("saving");
    try {
      // The "who can see it" step lives in the Find My Crew module so every screen shares it.
      if (z && sc && sc.chooseSpot) await sc.chooseSpot(v.eventId, z.label);
      else if (!z && sc && sc.clearSpot) await sc.clearSpot(v.eventId);
      else { await ctx.api("/api/show-crew/" + enc(v.eventId) + "/note", { method: "POST", body: JSON.stringify({ note: z ? window.KandiVenueZones.noteFor(z) : "" }) }); await load(true); }
    } catch (err) { m.err = err.message || "Couldn't save"; drawOverlay(); }
    m.zoneSaving = false;
    if (g) g.classList.remove("saving");
  }
  window.addEventListener("kandi-spot-changed", () => { if (m.data) load(true); });

  function openPlace(v) {
    const show = venues().find((x) => x.id === v.id);
    if (show) return openVenue(show, people().filter((p) => p.eventId === show.eventId));
    m.card = { type: "place", v }; drawOverlay();
  }
  function openLive(v) { m.card = { type: "live", v }; drawOverlay(); if (m.map.getZoom() < VENUE_ZOOM) m.map.flyTo({ center: [v.lng, v.lat], zoom: VENUE_ZOOM + 1 }); }
  function openVenue(v, here) { m.card = { type: "venue", v, here }; drawOverlay(); if (m.map.getZoom() < VENUE_ZOOM + 2) m.map.flyTo({ center: [v.lng, v.lat], zoom: VENUE_ZOOM + 2.5 }); }
  function closeCard() { m.card = null; drawOverlay(); }
  function mapsHref(lat, lng, label) { return "https://maps.apple.com/?ll=" + lat + "," + lng + "&q=" + enc(label || "Crew"); }
  function cardHtml() {
    const c = m.card;
    if (!c) return "";
    if (c.type === "person") {
      const p = c.p;
      const rel = relLabel(p.relation);
      const where = p.venueName ? esc(p.venueName) : esc(p.eventName || "");
      return `<div class="cm-card" role="dialog" aria-label="${esc(firstName(p.user))}">
        <button type="button" class="cm-x" data-cm="close" aria-label="Close">✕</button>
        <div class="cm-card-top">${avatar(p.user, "av md")}<div class="grow"><div class="cm-card-name">${esc(p.user.name || "")}${rel ? ` <span class="sc-rel">${esc(rel)}</span>` : ""}</div>
          <div class="tiny">${where}${p.spot ? "" : p.area ? " · venue area" : ""}</div>
          <div class="tiny${stale(p) ? " cm-old" : ""}">${p.spot ? (p.everyone ? "Shared with everyone at this show" : "Shared their spot") + " · " : ""}Last updated ${esc(agoText(p.at))}${p.note ? " · “" + esc(p.note) + "”" : ""}</div></div></div>
        <div class="cm-actions">
          <button type="button" class="btn sm primary" data-act="screw-open" data-id="${esc(p.eventId)}">Open crew</button>
          ${p.lat != null && !p.area ? `<a class="btn sm ghost" href="${esc(mapsHref(p.lat, p.lng, p.venueName || firstName(p.user)))}" target="_blank" rel="noopener">Directions</a>` : ""}
          <button type="button" class="btn sm ghost" data-act="open-profile" data-id="${esc(p.user.id)}">Profile</button>
        </div></div>`;
    }
    if (c.type === "live") {
      const v = c.v;
      const rows = v.shows.map((x) => `<div class="cm-live-row"><span class="grow"><strong>${esc(x.name)}</strong><span class="tiny">${liveBadge()} Live now${untilText(x.liveUntil) ? " · until about " + esc(untilText(x.liveUntil)) : ""}</span></span><button type="button" class="btn sm primary" data-act="event" data-id="${esc(x.id)}">Open show</button></div>`).join("");
      return `<div class="cm-card" role="dialog" aria-label="${esc(v.name)}">
        <button type="button" class="cm-x" data-cm="close" aria-label="Close">✕</button>
        <div class="cm-card-name">${esc(v.name)}</div><div class="tiny">${esc(v.address || "")}</div>
        <div class="cm-rows">${rows}</div>
        <div class="cm-actions"><a class="btn sm ghost" href="${esc(mapsHref(v.lat, v.lng, v.name))}" target="_blank" rel="noopener">Directions</a></div></div>`;
    }
    if (c.type === "place") {
      const v = c.v;
      return `<div class="cm-card" role="dialog" aria-label="${esc(v.name)}">
        <button type="button" class="cm-x" data-cm="close" aria-label="Close">✕</button>
        <div class="cm-card-name">${esc(v.name)}</div><div class="tiny">${esc(v.address || "")}</div>
        <div class="tiny">No show today with your crew here.</div>
        <div class="cm-actions"><a class="btn sm ghost" href="${esc(mapsHref(v.lat, v.lng, v.name))}" target="_blank" rel="noopener">Directions</a></div></div>`;
    }
    const v = c.v;
    const rows = c.here.map((p, i) => `<button type="button" class="cm-row" data-cm="pick" data-i="${i}">${avatar(p.user, "av sm")}<span class="grow"><strong>${esc(p.user.name || "")}</strong><span class="tiny">${esc(relLabel(p.relation))}${p.area ? " · venue area" : ""} · ${esc(agoText(p.at))}</span></span></button>`).join("");
    return `<div class="cm-card" role="dialog" aria-label="${esc(v.name)}">
      <button type="button" class="cm-x" data-cm="close" aria-label="Close">✕</button>
      <div class="cm-card-name">${esc(v.name)}</div><div class="tiny">${esc(v.eventName || "")}${c.here.length ? " · " + c.here.length + (c.here.length === 1 ? " friend here" : " friends here") : " · nobody sharing here yet"}</div>
      ${rows ? `<div class="cm-rows">${rows}</div>` : ""}
      <div class="cm-actions">${zoneMap(v.id) ? `<button type="button" class="btn sm primary" data-cm="zones">Inside the venue</button>` : ""}<button type="button" class="btn sm ${zoneMap(v.id) ? "ghost" : "primary"}" data-act="screw-open" data-id="${esc(v.eventId)}">Open crew</button>
        <a class="btn sm ghost" href="${esc(mapsHref(v.lat, v.lng, v.name))}" target="_blank" rel="noopener">Directions</a></div></div>`;
  }
  function drawOverlay() {
    if (!m.host) return;
    const box = m.host.querySelector(".cm-ui");
    if (!box) return;
    const n = people().length;
    const frame = homeFrame(m.data);
    const status = m.err ? `<div class="cm-chip err">${esc(m.err)}</div>`
      : !m.data ? `<div class="cm-chip">Loading your crew…</div>`
      : `<div class="cm-chip">${n ? `${n} ${n === 1 ? "friend" : "friends"} sharing` : "No one sharing yet"}</div>`;
    box.innerHTML = `<div class="cm-top">${status}<button type="button" class="cm-chip cm-btn" data-cm="state">${esc(frame.name)}</button></div>${m.zones && m.data ? zonesHtml() : ""}${cardHtml()}`;
    const panel = document.getElementById("cm-duo-panel");
    if (panel) panel.innerHTML = crewPanelHtml();
  }
  function crewPanelHtml() {
    const shows = (m.data && m.data.shows) || [];
    const list = people();
    const showsHtml = shows.length
      ? shows.map((s) => {
          const ev = s.event || {};
          const spot = s.myNote ? "Spot: " + esc(s.myNote) : (s.sharing ? "Sharing location" : "Location sharing off");
          return `<div class="duo-crew-row">
            <div class="grow">
              <div style="font-weight:600">${esc(ev.name || "Show")}</div>
              <div class="tiny">${esc(ev.venue || "")}${ev.venue ? " · " : ""}${spot}</div>
            </div>
            <button type="button" class="btn sm primary" data-act="screw-open" data-id="${esc(ev.id)}">Open crew</button>
          </div>`;
        }).join("")
      : `<p class="tiny">Mark yourself going to a show tonight to share your spot and see your crew on the map.</p>`;
    const crewHtml = list.length
      ? list.map((p) => {
          const rel = relLabel(p.relation);
          const where = p.venueName ? esc(p.venueName) : esc(p.eventName || "");
          return `<div class="duo-crew-row">
            ${avatar(p.user, "av sm")}
            <div class="grow">
              <div style="font-weight:600">${esc(p.user && p.user.name || "")}${rel ? ` <span class="sc-rel">${esc(rel)}</span>` : ""}</div>
              <div class="tiny">${where}${p.note ? " · “" + esc(p.note) + "”" : ""} · ${esc(agoText(p.at))}</div>
            </div>
            <button type="button" class="btn sm ghost" data-act="screw-open" data-id="${esc(p.eventId)}">Crew</button>
          </div>`;
        }).join("")
      : `<p class="tiny">No friends or matches are sharing their spot right now. When someone checks in at a show, they'll appear here and on the map.</p>`;
    const safety = ctx && ctx.safetyCard ? ctx.safetyCard() : "";
    return `<div class="duo-crew-section">
        <div class="duo-crew-section-title">Location Sharing &amp; Shows</div>
        ${showsHtml}
      </div>
      <div class="duo-crew-section">
        <div class="duo-crew-section-title">Find My Crew (${list.length})</div>
        ${crewHtml}
      </div>
      ${safety}`;
  }
  function onUi(e) {
    const t = e.target.closest && e.target.closest("[data-cm]");
    if (!t) { if (e.target === m.mapEl || (e.target.closest && e.target.closest(".maplibregl-canvas-container"))) closeCard(); return; }
    e.preventDefault(); e.stopPropagation();
    const k = t.getAttribute("data-cm");
    if (k === "close") closeCard();
    else if (k === "state") { closeCard(); m.map.fitBounds(homeFrame(m.data).bounds, { padding: 24 }); }
    else if (k === "pick" && m.card && m.card.here) openCard(m.card.here[Number(t.getAttribute("data-i"))]);
    else if (k === "zones" && m.card && m.card.v) openZones(m.card.v);
    else if (k === "vz-close") showCityMap();
    else if (k === "vz-pick" && m.zones) { const p = hereList(m.zones.v)[Number(t.getAttribute("data-i"))]; if (p) openCard(p); }
    else if (k === "vz-set") setZone(t.getAttribute("data-z"));
    else if (k === "vz-stop" && m.zones && SC()) SC().clearSpot(m.zones.v.eventId).catch((err) => { m.err = err.message || "Couldn't stop"; drawOverlay(); });
    else if (k === "vz-who" && m.zones && SC()) {
      const plan = zoneMap(m.zones.v.id), show = ((m.data && m.data.shows) || []).find((s) => s.event.id === m.zones.v.eventId) || {};
      const z = plan && window.KandiVenueZones.zoneFromNote(plan, show.myNote);
      if (z) SC().chooseSpot(m.zones.v.eventId, z.label, { ask: true });
    }
  }

  // ---------- mount ----------
  function ensureHost() {
    if (m.host) return m.host;
    const h = document.createElement("div");
    h.className = "cm-host";
    h.innerHTML = `<div class="cm-map" aria-label="Map of your crew"></div><div class="cm-ui"></div>`;
    h.addEventListener("click", onUi);
    h.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.closest && e.target.closest("g.vz-z")) onUi(e); });
    m.host = h; m.mapEl = h.querySelector(".cm-map");
    return h;
  }
  async function mountMap() {
    try { m.lib = await loadLib(); } catch (err) { m.err = err.message; drawOverlay(); return; }
    if (m.map) { m.map.resize(); return; }
    const frame = homeFrame(m.data);
    m.map = new m.lib.Map({
      container: m.mapEl, style: STYLE_URL, bounds: frame.bounds, fitBoundsOptions: { padding: 24 },
      attributionControl: false, dragRotate: false, pitchWithRotate: false, maxPitch: 0, minZoom: 3, maxZoom: 18,
    });
    m.fitted = Boolean(m.data);
    m.map.touchZoomRotate.disableRotation();
    m.map.addControl(new m.lib.AttributionControl({ compact: true }), "bottom-left");
    m.map.on("styleimagemissing", (e) => { try { m.map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); } catch (_) {} });
    m.map.on("style.load", () => tint(m.map));
    m.map.on("load", () => {
      m.map.resize();
      if (m.data) { m.map.fitBounds(homeFrame(m.data).bounds, { padding: 24, duration: 0 }); m.fitted = true; }
      drawMarkers(); m.host.setAttribute("data-ready", "1");
    });
    m.map.on("zoomend", drawMarkers);
    m.map.on("moveend", drawMarkers);
  }
  function viewHtml() {
    return ctx.header("Map") + `<div class="duo-split duo-crew"><div class="duo-pane duo-pane-left duo-crew-map-pane"><div class="cm-slot" id="cm-slot"></div></div><div class="duo-pane duo-pane-right duo-crew-panel"><div class="duo-pane-scroll" id="cm-duo-panel">${crewPanelHtml()}</div></div></div>`;
  }
  function afterRender() {
    if (S().view !== "app" || S().tab !== "map") { stopTimer(); return; }
    const slot = document.getElementById("cm-slot");
    if (!slot) return;
    const h = ensureHost();
    if (h.parentNode !== slot) slot.appendChild(h);
    drawOverlay();
    mountMap();
    if (m.map) setTimeout(() => { try { m.map.resize(); } catch (_) {} }, 60);
    if (!m.timer) m.timer = setInterval(() => { if (!document.hidden && S().tab === "map") load(true); }, REFRESH_MS);
  }
  function stopTimer() { if (m.timer) clearInterval(m.timer); m.timer = null; }
  // Close the venue floor plan and zoom the street map back out to the city/state view.
  // Does not stop spot sharing or change Going. Used by "← Back to map" and the Map tab.
  function showCityMap() {
    m.zones = null;
    m.card = null;
    if (m.map && m.data) m.map.fitBounds(homeFrame(m.data).bounds, { padding: 24 });
    drawOverlay();
  }
  async function open() {
    await load();
    if (m.map && !m.fitted) { m.map.fitBounds(homeFrame(m.data).bounds, { padding: 24, duration: 0 }); m.fitted = true; }
  }
  function onWs(msg) {
    if (!msg || msg.type !== "show-crew" || S().tab !== "map") return;
    if (msg.kind !== "location" && msg.kind !== "leave" && msg.kind !== "join") return;
    const now = Date.now();
    if (now - m.lastWs < WS_REFRESH_MIN_MS) return;
    m.lastWs = now; load(true);
  }
  function enabled() { return Boolean(S().showCrewV2); }

  window.KandiCrewMap = {
    init(c) { ctx = c; }, viewHtml, afterRender, open, showCityMap, onWs, enabled,
    _debug: () => ({ zoom: m.map && m.map.getZoom(), people: people().length, places: places().length, markers: m.markers.length, zones: Boolean(m.zones) }),
    _jump(lng, lat, zoom) { if (m.map) m.map.jumpTo({ center: [lng, lat], zoom }); },
    _openZones(eventId) { const v = venues().find((x) => x.eventId === eventId); if (v) openZones(v); },
    _zoomToVenue(eventId) { const v = venues().find((x) => x.eventId === eventId); if (v && m.map) m.map.jumpTo({ center: [v.lng, v.lat], zoom: VENUE_ZOOM + 3 }); },
  };
})();
