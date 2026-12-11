/* Raveheart home-city picker core: searching the bundled US city list (public/us-cities.json,
   built from US Census 2023 Gazetteer + population estimates by scripts/build-us-cities.py),
   normalizing "City, ST", and finding the nearest listed city to GPS coords. No network APIs.
   Works in the browser (window.RaveCities) and in Node (require) so the server and tests share it. */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.RaveCities = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const STATES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
    DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
    IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
    MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
    NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
    NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
    RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
    VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
  };
  const STATE_BY_NAME = {};
  Object.keys(STATES).forEach((k) => { STATE_BY_NAME[STATES[k].toLowerCase()] = k; });
  // Shown before the user types, and boosted in search: Wasatch Front / Utah County first.
  const POPULAR = [
    "Salt Lake City, UT", "Provo, UT", "Orem, UT", "Sandy, UT", "Springville, UT", "Lehi, UT", "West Jordan, UT",
    "West Valley City, UT", "South Jordan, UT", "Ogden, UT", "Layton, UT", "Draper, UT", "Spanish Fork, UT",
    "American Fork, UT", "Murray, UT", "Herriman, UT", "Millcreek, UT", "St. George, UT",
  ];
  const UTAH_BOOST = 25;
  const MAX_LEN = 80;

  function fold(s) {
    return String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/\bsaint\b/g, "st").replace(/\bst\.\s*/g, "st ").replace(/\bft\.?\s/g, "fort ").replace(/\bmt\.?\s/g, "mount ")
      .replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function stateCode(s) {
    const t = String(s || "").trim().replace(/\.$/, "");
    if (!t) return "";
    const up = t.toUpperCase();
    if (STATES[up]) return up;
    return STATE_BY_NAME[t.toLowerCase()] || "";
  }
  function label(c) { return c.name + ", " + c.st; }

  // rows: [name, st, lat, lng, population]
  function makeIndex(rows) {
    const list = (rows || []).map((r) => ({ name: r[0], st: r[1], lat: r[2], lng: r[3], pop: r[4] || 0, key: fold(r[0]) }));
    const byLabel = new Map();
    list.forEach((c) => { const k = c.key + "|" + c.st; if (!byLabel.has(k)) byLabel.set(k, c); });
    return { list, byLabel };
  }
  function lookup(index, name, st) {
    if (!index) return null;
    return index.byLabel.get(fold(name) + "|" + st) || null;
  }
  // Split "Sandy, UT" / "Sandy UT" / "Sandy, Utah" into parts.
  function splitQuery(q) {
    const raw = String(q || "").trim();
    let m = raw.match(/^(.*?),\s*([A-Za-z .]*)$/);
    if (m) return { city: m[1].trim(), st: m[2].trim(), hadComma: true };
    m = raw.match(/^(.*\S)\s+([A-Za-z]{2})$/);
    if (m && STATES[m[2].toUpperCase()]) return { city: m[1].trim(), st: m[2], hadComma: false };
    // "Sandy Utah", "Portland New York"
    const words = raw.split(/\s+/);
    for (let n = 3; n >= 1; n--) {
      if (words.length <= n) continue;
      const tail = words.slice(-n).join(" ");
      if (STATE_BY_NAME[tail.toLowerCase()]) return { city: words.slice(0, -n).join(" "), st: tail, hadComma: false };
    }
    return { city: raw, st: "", hadComma: false };
  }
  function score(c) { return c.pop * (c.st === "UT" ? UTAH_BOOST : 1); }

  function search(index, q, limit) {
    const max = limit || 8;
    if (!index) return [];
    const parts = splitQuery(q);
    const cq = fold(parts.city);
    if (!cq) {
      return POPULAR.map((l) => { const s = splitQuery(l); return lookup(index, s.city, s.st); }).filter(Boolean).slice(0, max);
    }
    const stq = parts.st ? parts.st.toLowerCase() : "";
    const stFull = stateCode(parts.st);
    const hits = [];
    for (const c of index.list) {
      if (stq) {
        const ok = stFull ? c.st === stFull : (c.st.toLowerCase().startsWith(stq) || STATES[c.st].toLowerCase().startsWith(stq));
        if (!ok) continue;
      }
      let tier = -1;
      if (c.key === cq) tier = 0;
      else if (c.key.startsWith(cq)) tier = 1;
      else if (c.key.indexOf(" " + cq) > 0) tier = 2;
      if (tier < 0) continue;
      hits.push({ c, tier });
    }
    hits.sort((a, b) => (a.tier - b.tier) || (score(b.c) - score(a.c)));
    return hits.slice(0, max).map((h) => h.c);
  }

  // Validate/normalize a home city. Known cities come back in canonical "City, ST" form.
  // Unlisted towns are fine as long as they look like "Town, ST" with a real US state.
  function normalize(index, input) {
    const raw = String(input == null ? "" : input).replace(/\s+/g, " ").trim();
    if (!raw) return { error: "Pick the city you live in.", code: "empty" };
    if (raw.length > MAX_LEN) return { error: "That city name is too long.", code: "long" };
    const parts = splitQuery(raw);
    const st = stateCode(parts.st);
    if (!st) return { error: "Pick a city from the list, like Provo, UT.", code: "state" };
    const city = parts.city.replace(/[,]+$/, "").trim();
    if (city.length < 2 || !/^[\p{L}0-9 .'’()\-\/]+$/u.test(city) || !/\p{L}/u.test(city)) {
      return { error: "Pick a city from the list, like Provo, UT.", code: "city" };
    }
    const hit = lookup(index, city, st);
    if (hit) return { value: label(hit), known: true, city: hit };
    const titled = city.split(" ").map((w) => (w === w.toLowerCase() || w === w.toUpperCase()) ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w).join(" ");
    return { value: titled + ", " + st, known: false };
  }

  // ---- Utah-only rule (Boston, Dec 7 2026) ----
  const UTAH_ONLY_MESSAGE = "Raveheart is only open in Utah right now. We'll let you know when we expand.";
  const PICK_MESSAGE = "Pick your city from the list, like Provo, UT.";
  const STATE_ALIASES = { calif: "CA", cali: "CA" };
  const byNameCache = new WeakMap();
  function statesByName(index) {
    let m = byNameCache.get(index);
    if (!m) {
      m = new Map();
      index.list.forEach((c) => { if (!m.has(c.key)) m.set(c.key, new Map()); m.get(c.key).set(c.st, c); });
      byNameCache.set(index, m);
    }
    return m;
  }
  // Classify a typed or picked home location.
  //   { status: "utah", value }   a Utah city, canonical "City, UT"
  //   { status: "not_utah" }      clearly somewhere else (a non-Utah state, or a city only found outside Utah)
  //   { status: "unclear" }       can't tell (no state, state missing, ambiguous bare name like "Sandy", typo, empty)
  // Only "not_utah" is blocked with the Utah message; "unclear" asks the member to pick from the list.
  function utahCheck(index, input) {
    let raw = String(input == null ? "" : input).replace(/\s+/g, " ").trim();
    raw = raw.replace(/[, ]+(usa|u\.s\.a\.?|us|u\.s\.|united states( of america)?)$/i, "").replace(/[.,\s]+$/, "").trim();
    raw = raw.replace(/[, ]+\d{5}(-\d{4})?$/, "").trim();
    if (!raw) return { status: "unclear", reason: "empty" };
    // A bare state: "California", "CA", "Utah", "UT".
    const bare = stateCode(raw) || STATE_ALIASES[raw.toLowerCase().replace(/\./g, "")] || "";
    if (bare) {
      if (bare === "UT") return { status: "unclear", reason: "state_only" };
      // "Washington" is also a Utah city: a bare name that is both a state and a Utah city is ambiguous.
      const asCity = index && statesByName(index).get(fold(raw));
      return asCity && asCity.has("UT") ? { status: "unclear", reason: "ambiguous" } : { status: "not_utah" };
    }
    const parts = splitQuery(raw);
    if (parts.st) {
      const st = stateCode(parts.st) || STATE_ALIASES[parts.st.toLowerCase().replace(/\./g, "")] || "";
      if (!st) return { status: "unclear", reason: "state" };
      if (st !== "UT") return { status: "not_utah" };
      const n = normalize(index, raw);
      return n.value ? { status: "utah", value: n.value, known: n.known } : { status: "unclear", reason: "city" };
    }
    // No state given: decide from the bundled city list when every listed match agrees.
    if (!index) return { status: "unclear", reason: "state" };
    const hit = statesByName(index).get(fold(parts.city));
    if (!hit || !hit.size) return { status: "unclear", reason: "state" };
    if (hit.size === 1) {
      const c = hit.values().next().value;
      return c.st === "UT" ? { status: "utah", value: label(c), known: true } : { status: "not_utah" };
    }
    return hit.has("UT") ? { status: "unclear", reason: "ambiguous" } : { status: "not_utah" };
  }

  function distanceMiles(lat1, lng1, lat2, lng2) {
    const R = 3958.8, toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(a));
  }
  // Nearest listed city to a GPS fix, preferring bigger places when they're about as close.
  function nearest(index, lat, lng, maxMiles) {
    if (!index || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    let best = null, bestD = Infinity;
    for (const c of index.list) {
      const d = distanceMiles(lat, lng, c.lat, c.lng);
      if (d < bestD) { bestD = d; best = c; }
    }
    if (!best || bestD > (maxMiles || 40)) return null;
    // A tiny township next door shouldn't beat the city everyone knows: among places
    // nearly as close, take the biggest.
    const slack = Math.max(bestD * 1.5, bestD + 1.5);
    let pick = best, pickD = bestD;
    for (const c of index.list) {
      if (c.pop <= pick.pop) continue;
      const d = distanceMiles(lat, lng, c.lat, c.lng);
      if (d <= slack) { pick = c; pickD = d; }
    }
    return { city: pick, miles: pickD, label: label(pick) };
  }

  // ---- Utah-only zip gate (Boston, Dec 10 2026, legal re-check #16) ----
  // Texas, Illinois, New York and Utah define their member by the zip given at registration, so signup
  // requires a 5-digit zip (ZIP+4 accepted) and only Utah zips (USPS 840xx to 847xx) can finish.
  const UTAH_ZIP_MESSAGE = "Raveheart is Utah-only for now. Enter a Utah zip code to sign up.";
  const ZIP_FORMAT_MESSAGE = "Enter your 5-digit zip code.";
  function utahZipCheck(input) {
    const raw = String(input == null ? "" : input).trim();
    const m = /^(\d{5})(?:-?\d{4})?$/.exec(raw);
    if (!m) return { status: "invalid", value: "" };
    const zip = m[1];
    const p3 = Number(zip.slice(0, 3));
    return { status: p3 >= 840 && p3 <= 847 ? "utah" : "not_utah", value: zip };
  }

  return { STATES, POPULAR, fold, stateCode, splitQuery, makeIndex, lookup, search, normalize, nearest, distanceMiles, label, MAX_LEN, utahCheck, UTAH_ONLY_MESSAGE, PICK_MESSAGE, utahZipCheck, UTAH_ZIP_MESSAGE, ZIP_FORMAT_MESSAGE };
});
