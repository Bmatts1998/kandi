/* Raveheart — Find My Crew (show-day crews). Loaded before app.js; app.js calls KandiShowCrew.init(ctx).
   Server API: src/show-crew.js.
   Phase 1 (server flag FIND_MY_CREW_V2, signalled by `v2` in API responses): pre-permission explainer,
   audience picker, time limit, Sharing pill with one-tap Stop, venue map, and live updates while the app
   is open (browser geolocation) or, in a native build that has
   @capacitor-community/background-geolocation, while it is closed. With the flag off, the old screens run. */
(function () {
  "use strict";
  let ctx = null;
  let gpsTimer = null;
  let gpsEvent = null;
  const GPS_EVERY_MS = 3 * 60 * 1000;
  const S = () => ctx.state;
  const esc = (s) => ctx.esc(s);
  const shareKey = (id) => "kandiCrewShare:" + id;
  const wantsShare = (id) => { try { return localStorage.getItem(shareKey(id)) === "1"; } catch (_) { return false; } };
  const setWantsShare = (id, on) => { try { on ? localStorage.setItem(shareKey(id), "1") : localStorage.removeItem(shareKey(id)); } catch (_) {} };
  const crew = () => S().showCrew || null;
  const enc = encodeURIComponent;

  function ago(iso) {
    if (!iso) return "";
    const ms = Date.now() - Date.parse(iso);
    if (!Number.isFinite(ms) || ms < 60000) return "just now";
    const m = Math.round(ms / 60000);
    if (m < 60) return m + " min ago";
    const h = Math.round(m / 60);
    return h + " hr ago";
  }
  function endsLabel(iso) {
    if (!iso) return "";
    try {
      return new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " MT";
    } catch (_) { return ""; }
  }
  function meters(a, b) {
    const R = 6371000, rad = Math.PI / 180;
    const dLat = (b.lat - a.lat) * rad, dLng = (b.lng - a.lng) * rad;
    const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(x));
  }
  function bearing(a, b) {
    const rad = Math.PI / 180;
    const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
    const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
    return (Math.atan2(y, x) / rad + 360) % 360;
  }
  function compass(deg) { return ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][Math.round(deg / 45) % 8]; }
  function distLabel(m) { return m < 1000 ? Math.max(5, Math.round(m / 5) * 5) + " m" : (m / 1609.34).toFixed(1) + " mi"; }
  function away(meLoc, loc) {
    if (!meLoc || !loc) return "";
    const d = meters(meLoc, loc);
    return d < 15 ? "right by you" : distLabel(d) + " " + compass(bearing(meLoc, loc));
  }
  function mapsUrl(loc, label) {
    return "https://maps.apple.com/?ll=" + loc.lat + "," + loc.lng + "&q=" + enc(label || "Crew");
  }
  function avatar(u, cls) { return ctx.personAvatar(u || {}, cls || "av sm"); }
  function timeLabel(iso) {
    if (!iso) return "";
    try {
      return new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) + " MT";
    } catch (_) { return ""; }
  }
  function firstName(u) { return String((u && (u.name || u.username)) || "Someone").split(/\s+/)[0]; }

  // ---------- data ----------
  async function load(eventId) {
    const c = crew();
    const data = await ctx.api("/api/show-crew/" + enc(eventId));
    if (crew() !== c) return data;
    S().showCrew = Object.assign({}, c || {}, { eventId: String(eventId), data, loading: false });
    return data;
  }
  async function loadToday() {
    try {
      const data = await ctx.api("/api/show-crew/today");
      S().showCrewToday = data.crews || [];
      S().showCrewV2 = Boolean(data.v2);
    } catch (_) { S().showCrewToday = S().showCrewToday || []; }
    return S().showCrewToday;
  }

  // ---------- GPS (opt-in, only while the crew screen is open) ----------
  function stopGps() { if (gpsTimer) clearInterval(gpsTimer); gpsTimer = null; gpsEvent = null; }
  function sendPosition(eventId, quietFail) {
    return new Promise((resolve) => {
      if (!navigator.geolocation) { if (!quietFail) ctx.toast("Location isn't available on this device. Use a location note instead.", "err"); return resolve(false); }
      navigator.geolocation.getCurrentPosition(async (pos) => {
        try {
          const data = await ctx.api("/api/show-crew/" + enc(eventId) + "/location", { method: "POST", body: { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy } });
          const c = crew();
          if (c && c.eventId === String(eventId)) {
            // v2 answers with a small ack ({ ok, location, sentTo, shareUntil }), not a full snapshot.
            if (data && Array.isArray(data.members)) c.data = data;
            else if (data && c.data && c.data.me) { if (data.location !== undefined) c.data.me.location = data.location; if (data.shareUntil !== undefined) c.data.me.shareUntil = data.shareUntil; }
            ctx.render();
          }
          resolve(true);
        } catch (err) { if (!quietFail) ctx.toast(err.message, "err"); resolve(false); }
      }, (err) => {
        if (!quietFail) {
          ctx.toast(err && err.code === 1 ? "Location is off for Raveheart. You can still share a location note." : "Couldn't get your location. Try again in a spot with better signal.", "err");
        }
        if (err && err.code === 1) { setWantsShare(eventId, false); stopGps(); }
        resolve(false);
      }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 });
    });
  }
  function ensureGps() {
    const c = crew();
    const o = S().overlay;
    const open = o && o.type === "showCrew" && c && c.data && c.data.status === "active" && c.data.me && !c.data.me.left;
    if (!open || !wantsShare(c.eventId)) { stopGps(); return; }
    if (gpsTimer && gpsEvent === c.eventId) return;
    stopGps();
    gpsEvent = c.eventId;
    gpsTimer = setInterval(() => {
      const cur = crew();
      const ov = S().overlay;
      if (!cur || !ov || ov.type !== "showCrew" || cur.eventId !== gpsEvent || document.hidden) { if (!ov || ov.type !== "showCrew") stopGps(); return; }
      sendPosition(gpsEvent, true);
    }, GPS_EVERY_MS);
  }
  document.addEventListener("visibilitychange", () => {
    const c = crew();
    if (!document.hidden && gpsTimer && c && c.eventId === gpsEvent) sendPosition(gpsEvent, true);
  });

  // ---------- Phase 1 (FIND_MY_CREW_V2) ----------
  const EXPLAINED_KEY = "kandiCrewExplained";
  const SEND_MIN_MS = 30 * 1000;          // matches the server rate limit
  const SEND_MOVE_M = 20;                 // only send when you moved this far...
  const SEND_HEARTBEAT_MS = 3 * 60 * 1000; // ...or this long passed, so a still phone stays "fresh"
  const live = { eventId: null, kind: null, watchId: null, last: null, token: null, background: false, sending: false, tick: null };
  const isV2 = () => Boolean((crew() && crew().data && crew().data.v2) || S().showCrewV2);
  function nativeCap() {
    try { const c = window.Capacitor; return c && typeof c.isNativePlatform === "function" && c.isNativePlatform() ? c : null; } catch (_) { return null; }
  }
  // Present only in a native build that includes @capacitor-community/background-geolocation.
  function bgPlugin() {
    const c = nativeCap();
    if (!c) return null;
    try { if (typeof c.isPluginAvailable === "function" && !c.isPluginAvailable("BackgroundGeolocation")) return null; } catch (_) {}
    const p = c.Plugins && c.Plugins.BackgroundGeolocation;
    return p && typeof p.addWatcher === "function" ? p : null;
  }
  const tokenKey = (id) => "kandiCrewBg:" + id;
  function saveToken(id, t) { try { t ? sessionStorage.setItem(tokenKey(id), t) : sessionStorage.removeItem(tokenKey(id)); } catch (_) {} }
  function loadToken(id) { try { return sessionStorage.getItem(tokenKey(id)) || null; } catch (_) { return null; } }
  function explained() { try { return localStorage.getItem(EXPLAINED_KEY) === "1"; } catch (_) { return false; } }
  const AUD_LABEL = { all: "Friends & matches", matches: "Matches only", friends: "Friends only", picked: "People you picked", show: "Anyone at this show" };
  function audienceLine(me) {
    const a = (me && me.audience) || "all";
    const n = (me && me.visibleTo) || 0;
    if (a === "show") return AUD_LABEL.show;
    return (a === "picked" ? n + (n === 1 ? " person you picked" : " people you picked") : AUD_LABEL[a] || AUD_LABEL.all) + (a === "picked" ? "" : " · " + n + " here");
  }
  const spotNote = (n) => /^\u{1F4CD}/u.test(String(n || ""));
  const spotName = (n) => String(n || "").replace(/^\u{1F4CD}\s*/u, "").trim();
  function relChip(rel) {
    if (rel === "both") return `<span class="sc-rel">Match · Friend</span>`;
    if (rel === "match") return `<span class="sc-rel">Match</span>`;
    if (rel === "friend") return `<span class="sc-rel">Friend</span>`;
    return "";
  }
  function activeShare() {
    const c = crew();
    const d = c && c.data;
    if (d && d.v2 && d.status === "active" && d.me && d.me.sharing && !d.me.left && wantsShare(d.event.id)) {
      return { eventId: String(d.event.id), until: d.me.shareUntil || d.expiresAt, background: Boolean(d.me.background) };
    }
    const t = (S().showCrewToday || []).find((x) => x.sharing && !x.left && wantsShare(x.event.id));
    return t ? { eventId: String(t.event.id), until: t.shareUntil || t.expiresAt, background: false } : null;
  }

  async function tokenPost(eventId, token, body) {
    const url = "/api/show-crew/" + enc(eventId) + "/location";
    const c = nativeCap();
    const http = c && c.Plugins && c.Plugins.CapacitorHttp;
    // Android throttles WebView requests after ~5 min in the background; native HTTP is not.
    if (http && typeof http.post === "function" && c.getPlatform && c.getPlatform() === "android") {
      const r = await http.post({ url: location.origin + url, headers: { "Content-Type": "application/json", "X-Crew-Token": token, "X-Kandi-Client": "android" }, data: body });
      if (r.status === 401 || r.status === 409) { const e = new Error("share ended"); e.data = { code: "share_ended" }; throw e; }
      return r.data;
    }
    const res = await fetch(url, { method: "POST", credentials: "omit", cache: "no-store", headers: { "Content-Type": "application/json", "X-Crew-Token": token }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 409) { const e = new Error("share ended"); e.data = { code: "share_ended" }; throw e; }
    return data;
  }

  function applyMyLocation(eventId, loc) {
    const c = crew();
    if (!c || !c.data || String(c.eventId) !== String(eventId) || !c.data.me) return;
    c.data.me.location = loc;
    c.data.me.sharing = true;
    const o = S().overlay;
    const a = document.activeElement;
    const typing = a && a.getAttribute && /^crew(Note|Pin)$/.test(a.getAttribute("data-field") || "");
    if (o && o.type === "showCrew" && !S().crewSheet && !typing) ctx.render();
  }

  async function sendPoint(eventId, lat, lng, accuracy, force) {
    const now = Date.now();
    const last = live.last;
    if (!force && last && last.eventId === eventId) {
      if (now - last.t < SEND_MIN_MS) return;
      if (meters(last, { lat, lng }) < SEND_MOVE_M && now - last.t < SEND_HEARTBEAT_MS) return;
    }
    if (live.sending) return;
    live.sending = true;
    live.last = { eventId, t: now, lat, lng };
    try {
      const token = live.token || loadToken(eventId);
      const body = { lat, lng, accuracy };
      const data = document.hidden && token
        ? await tokenPost(eventId, token, body)
        : await ctx.api("/api/show-crew/" + enc(eventId) + "/location", { method: "POST", body });
      if (data && data.location) applyMyLocation(eventId, data.location);
    } catch (err) {
      const code = err && err.data && err.data.code;
      if (code === "share_ended" || code === "crew_ended" || code === "crew_left") endedByServer(eventId, err.message);
    } finally { live.sending = false; }
  }

  function stopLive() {
    const p = bgPlugin();
    if (live.kind === "native" && p && live.watchId != null) { try { p.removeWatcher({ id: live.watchId }); } catch (_) {} }
    if (live.kind === "web" && live.watchId != null && navigator.geolocation) { try { navigator.geolocation.clearWatch(live.watchId); } catch (_) {} }
    if (live.tick) clearInterval(live.tick);
    Object.assign(live, { eventId: null, kind: null, watchId: null, last: null, token: null, background: false, tick: null });
  }

  function startLive(eventId, background) {
    stopLive();
    live.eventId = String(eventId);
    live.background = Boolean(background);
    live.token = loadToken(eventId);
    const p = bgPlugin();
    if (p) {
      live.kind = "native";
      const options = { backgroundTitle: "Find My Crew is on", requestPermissions: true, stale: false, distanceFilter: SEND_MOVE_M };
      // Only with backgroundMessage does the plugin keep updating when Raveheart is closed.
      if (background) options.backgroundMessage = "Sharing your spot with your crew. Open Raveheart and tap Stop to end.";
      p.addWatcher(options, (loc, err) => {
        if (err) {
          if (err.code === "NOT_AUTHORIZED") { ctx.toast("Location is off for Raveheart. Turn it on in Settings to share.", "err"); stopShare(eventId, true); }
          return;
        }
        if (loc) sendPoint(String(eventId), loc.latitude, loc.longitude, loc.accuracy);
      }).then((id) => { if (live.eventId === String(eventId)) live.watchId = id; else { try { p.removeWatcher({ id }); } catch (_) {} } }).catch(() => {});
    } else if (navigator.geolocation) {
      live.kind = "web";
      live.watchId = navigator.geolocation.watchPosition(
        (pos) => sendPoint(String(eventId), pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
        (err) => {
          if (err && err.code === 1) { ctx.toast("Location is off for Raveheart. You can still share a location note.", "err"); stopShare(eventId, true); }
        },
        { enableHighAccuracy: true, maximumAge: 30000, timeout: 30000 });
    }
    // Local backstop for the time limit (the server also refuses and hides).
    live.tick = setInterval(() => {
      const a = activeShare();
      if (!a || a.eventId !== live.eventId) return ensureLive();
      if (a.until && Date.parse(a.until) <= Date.now()) endedByServer(a.eventId, "Your sharing time ended.");
    }, 30 * 1000);
  }

  function ensureLive() {
    if (!isV2()) return;
    const a = activeShare();
    if (!a) { if (live.eventId) stopLive(); return; }
    if (a.until && Date.parse(a.until) <= Date.now()) return;
    if (live.eventId === a.eventId) return;
    startLive(a.eventId, a.background);
  }

  function markTodayStopped(eventId) {
    const t = (S().showCrewToday || []).find((x) => String(x.event.id) === String(eventId));
    if (t) { t.sharing = false; t.shareUntil = null; }
  }

  async function stopShare(eventId, quiet) {
    setWantsShare(eventId, false);
    saveToken(eventId, null);
    if (live.eventId === String(eventId)) stopLive();
    markTodayStopped(eventId);
    try {
      const data = await ctx.api("/api/show-crew/" + enc(eventId) + "/location/stop", { method: "POST", body: {} });
      const c = crew();
      if (c && String(c.eventId) === String(eventId)) c.data = data;
    } catch (_) {}
    if (!quiet) ctx.toast("Stopped. Your spot was deleted and nobody can see it.");
    quietToday();
    ctx.render();
  }

  function endedByServer(eventId, msg) {
    setWantsShare(eventId, false);
    saveToken(eventId, null);
    if (live.eventId === String(eventId)) stopLive();
    markTodayStopped(eventId);
    ctx.toast((msg || "Sharing ended.") + " Your spot was deleted.");
    const c = crew();
    if (c && String(c.eventId) === String(eventId)) load(eventId).then(() => ctx.render()).catch(() => {});
    quietToday();
    ctx.render();
  }

  function openSheet(eventId) {
    const d = crew() && crew().data;
    const me = (d && d.me) || {};
    S().crewSheet = {
      eventId: String(eventId),
      stage: explained() ? "setup" : "explain",
      audience: me.audience || "all",
      picked: (me.picked || []).slice(),
      minutes: me.audience === "show" ? 120 : null,
      precision: me.precision || "venue",
      background: Boolean(me.background),
      d,
    };
    ctx.render();
  }

  function sheetHtml(d0) {
    const sh = S().crewSheet;
    const d = sh && sh.mode === "spot" ? sh.d : d0;
    if (!sh || !d || String(sh.eventId) !== String(d.event && d.event.id)) return "";
    const ev = d.event || {};
    const isSpot = sh.mode === "spot";
    const wrap = (inner, label) => `<div class="sheet-bg sc-sheet-bg" data-act="screw-sheet-close"><div class="sheet sc-sheet" data-stop="1" role="dialog" aria-modal="true" aria-label="${esc(label)}"><div class="grab"></div>${inner}</div></div>`;
    if (sh.stage === "explain" && !isSpot) {
      return wrap(`<div class="sc-kicker">Find My Crew</div>
        <h2 class="sc-sheet-title">Share your spot at ${esc(ev.name || "this show")}?</h2>
        <ul class="sc-explain">
          <li><span>👥</span><div><strong>Only your friends and matches here.</strong> People going to this show who you matched with or follow each other. You can narrow it next.</div></li>
          <li><span>⏱</span><div><strong>It turns itself off.</strong> At 6 AM after the show, or sooner if you set a timer.</div></li>
          <li><span>✋</span><div><strong>Stop anytime with one tap.</strong> Your spot is deleted right away.</div></li>
          <li><span>🔒</span><div><strong>No history, no ads.</strong> We keep only your latest spot, never sell it, and blocked people never see you.</div></li>
        </ul>
        <p class="tiny sc-explain-foot">Next, your phone asks to allow location. Choose <strong>Allow While Using App</strong>. If you want sharing to keep going when Raveheart is closed, you can allow <strong>Always</strong> later. That part is optional.</p>
        <button type="button" class="btn primary sc-wide" data-act="screw-explain-ok" data-id="${esc(ev.id)}">Continue</button>
        <button type="button" class="btn ghost sc-wide" data-act="screw-sheet-close">Not now</button>`, "About sharing your location");
    }
    const opt = (act, val, cur, label) => `<button type="button" class="chip${String(cur) === String(val) ? " on" : ""}" data-act="${act}" data-t="${esc(String(val))}" aria-pressed="${String(cur) === String(val)}">${esc(label)}</button>`;
    const people = d.members || [];
    const pickList = sh.audience === "picked"
      ? `<div class="sc-picklist">${people.length ? people.map((m) => {
          const on = sh.picked.includes(Number(m.user.id));
          return `<button type="button" class="sc-pick${on ? " on" : ""}" data-act="screw-pick" data-id="${esc(m.user.id)}" aria-pressed="${on}">${avatar(m.user, "av sm")}<span class="grow"><span class="sc-name">${esc(m.user.name)}</span> ${relChip(m.relation)}</span><span class="sc-check" aria-hidden="true">${on ? "✓" : ""}</span></button>`;
        }).join("") : `<p class="tiny">None of your friends or matches are in this crew yet.</p>`}</div>
        <button type="button" class="btn sm ghost sc-invite-more" data-act="screw-invite">Invite friends to add them</button>`
      : "";
    const counts = { all: people.length, matches: people.filter((m) => m.relation === "match" || m.relation === "both").length, friends: people.filter((m) => m.relation === "friend" || m.relation === "both").length };
    if (isSpot) {
      const showOpt = sh.audience === "show";
      const note = showOpt
        ? `<div class="sc-card sc-public" role="note"><strong>Everyone going to this show</strong> can see your first name and that you're at <strong>${esc(sh.label)}</strong>. Never your exact location. It turns off by itself when the timer ends, and you can stop it with one tap.${d.me && d.me.sharing ? " Your live location stays with your friends and matches." : ""}</div>`
        : `<div class="tiny sc-spot-note">${sh.audience === "picked" ? "Only the people you pick." : sh.audience === "matches" ? "Only your matches going to this show." : sh.audience === "friends" ? "Only your friends going to this show." : "Your friends and matches going to this show."} Nobody else sees it.${d.me && d.me.sharing ? " This also sets who sees your live location." : ""}</div>`;
      return wrap(`<div class="sc-kicker">Find My Crew</div>
        <h2 class="sc-sheet-title">Who can see where you are?</h2>
        <div class="sc-spot-at"><span aria-hidden="true">📍</span><div><strong>${esc(sh.label)}</strong><div class="tiny">${esc(ev.name || "this show")}</div></div></div>
        <div class="chips sc-wrap-chips">
          ${opt("screw-aud", "show", sh.audience, "Anyone at this show")}
          ${opt("screw-aud", "all", sh.audience, "Friends & matches (" + counts.all + ")")}
          ${opt("screw-aud", "matches", sh.audience, "Matches (" + counts.matches + ")")}
          ${opt("screw-aud", "friends", sh.audience, "Friends (" + counts.friends + ")")}
          ${opt("screw-aud", "picked", sh.audience, "Only people I pick")}
        </div>
        ${note}
        ${pickList}
        <div class="label sc-sheet-label">For how long</div>
        <div class="chips sc-wrap-chips">
          ${showOpt ? "" : opt("screw-dur", "", sh.minutes == null ? "" : sh.minutes, "Until the show ends")}
          ${opt("screw-dur", 60, sh.minutes, "1 hour")}
          ${opt("screw-dur", 120, sh.minutes, "2 hours")}
          ${opt("screw-dur", 240, sh.minutes, "4 hours")}
        </div>
        <div class="tiny">Ends by ${esc(endsLabel(d.expiresAt))} no matter what.</div>
        <button type="button" class="btn primary sc-wide" data-act="screw-spot-go" data-id="${esc(ev.id)}"${sh.audience === "picked" && !sh.picked.length ? " disabled" : ""}>Share my spot</button>
        <button type="button" class="btn ghost sc-wide" data-act="screw-sheet-close">Cancel</button>`, "Who can see where you are");
    }
    const canBg = Boolean(bgPlugin());
    const bgRow = canBg
      ? `<div class="sc-card row sc-share"><div class="grow"><div class="sc-name">Keep sharing when Raveheart is closed</div><div class="tiny">Uses more battery. Your phone will ask to allow location Always. Still stops at your time limit.</div></div>
          <button class="toggle${sh.background ? " on" : ""}" data-act="screw-bg" aria-label="Keep sharing when Raveheart is closed" aria-pressed="${sh.background}"><i></i></button></div>`
      : (nativeCap() ? "" : `<div class="sc-card sc-muted"><div class="sc-name">Keep sharing when Raveheart is closed</div><div class="tiny">Coming in the next Raveheart app update. For now, sharing works while Raveheart is open.</div></div>`);
    // (Inside an installed app build without the background plugin the row is left out: no "coming soon" placeholders in the store apps.)
    return wrap(`<div class="sc-kicker">Find My Crew</div>
      <h2 class="sc-sheet-title">Who can see your spot?</h2>
      <div class="chips sc-wrap-chips">
        ${sh.audience === "show" ? opt("screw-aud", "show", sh.audience, "Anyone at this show") : ""}
        ${opt("screw-aud", "all", sh.audience, "Friends & matches (" + counts.all + ")")}
        ${opt("screw-aud", "matches", sh.audience, "Matches (" + counts.matches + ")")}
        ${opt("screw-aud", "friends", sh.audience, "Friends (" + counts.friends + ")")}
        ${opt("screw-aud", "picked", sh.audience, "Pick people")}
      </div>
      ${sh.audience === "show" ? `<div class="tiny sc-spot-note">Everyone at the show sees only your zone. Your friends and matches also get your location.</div>` : ""}
      ${pickList}
      <div class="label sc-sheet-label">For how long</div>
      <div class="chips sc-wrap-chips">
        ${opt("screw-dur", "", sh.minutes == null ? "" : sh.minutes, "Until the show ends")}
        ${opt("screw-dur", 60, sh.minutes, "1 hour")}
        ${opt("screw-dur", 120, sh.minutes, "2 hours")}
        ${opt("screw-dur", 240, sh.minutes, "4 hours")}
      </div>
      <div class="tiny">Ends by ${esc(endsLabel(d.expiresAt))} no matter what.</div>
      <div class="label sc-sheet-label">How exact</div>
      <div class="chips sc-wrap-chips">
        ${opt("screw-prec", "venue", sh.precision, "Venue area only")}
        ${opt("screw-prec", "precise", sh.precision, "Exact spot")}
      </div>
      <div class="tiny">${sh.precision === "venue" ? "Your crew sees roughly where you are on the grounds (about a block)." : "Close enough to find you in the crowd (about 10 m)."}</div>
      ${bgRow}
      <button type="button" class="btn primary sc-wide" data-act="screw-share-go" data-id="${esc(ev.id)}"${sh.audience === "picked" && !sh.picked.length ? " disabled" : ""}>Start sharing</button>
      <button type="button" class="btn ghost sc-wide" data-act="screw-sheet-close">Cancel</button>`, "Who can see your location");
  }

  function shareCardV2(d, ev) {
    const me = d.me || {};
    const sharing = Boolean(me.sharing) && wantsShare(ev.id);
    if (!sharing) {
      return `<div class="sc-card sc-start"><div class="sc-name">Share my location</div>
        <div class="tiny">Off. Your friends and matches here see your spot only after you turn it on. You choose who, and it turns off by itself.</div>
        <button type="button" class="btn primary sc-wide" style="margin-top:10px" data-act="screw-share-start" data-id="${esc(ev.id)}">Share my location</button></div>`;
    }
    const loc = me.location;
    return `<div class="sc-card sc-on" role="status">
      <div class="row" style="gap:10px;align-items:center"><span class="sc-pill-dot" aria-hidden="true"></span><div class="grow"><div class="sc-name">Sharing your location</div>
        <div class="tiny">${esc(audienceLine(me))} · until ${esc(timeLabel(me.shareUntil || d.expiresAt))}${me.precision === "venue" ? " · venue area" : ""}${me.background ? " · even when closed" : ""}</div>
        <div class="tiny">${loc ? "Last sent " + esc(ago(loc.at)) : "Getting your spot…"}</div></div></div>
      <div class="row" style="gap:8px;margin-top:10px">
        <button type="button" class="btn sm ghost" data-act="screw-share-change" data-id="${esc(ev.id)}">Change who or how long</button>
        <button type="button" class="btn sm sc-stop" data-act="screw-stop" data-id="${esc(ev.id)}">Stop sharing</button>
      </div></div>`;
  }

  // Zero-tile map: venue preset as the frame, people and pins projected from GPS. No map provider bill.
  function venueMap(d) {
    const v = d.venue;
    const meLoc = d.me && d.me.location;
    const pts = [];
    d.members.forEach((m) => { if (m.location && !m.location.area) pts.push({ kind: "m", loc: m.location, label: firstName(m.user), fresh: m.location.fresh }); });
    d.pins.forEach((p) => { if (p.lat != null && p.lng != null && !p.area) pts.push({ kind: "p", loc: { lat: p.lat, lng: p.lng }, label: p.label }); });
    if (!v && !meLoc && !pts.length) return "";
    const center = v ? { lat: v.lat, lng: v.lng } : (meLoc || pts[0].loc);
    const all = pts.map((p) => p.loc).concat(meLoc ? [meLoc] : []);
    const far = Math.max(v ? v.radiusM * 1.35 : 120, ...all.map((l) => meters(center, l) * 1.15));
    const scaleM = Math.min(far, 5000);
    const W = 320, H = 300, cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - 18;
    const k = R / scaleM;
    const cos = Math.cos(center.lat * Math.PI / 180);
    const proj = (l) => {
      const x = cx + (l.lng - center.lng) * 111320 * cos * k;
      const y = cy - (l.lat - center.lat) * 110540 * k;
      return { x: Math.max(14, Math.min(W - 14, x)), y: Math.max(14, Math.min(H - 22, y)) };
    };
    const grid = [];
    for (let gx = 20; gx < W; gx += 40) grid.push(`<line x1="${gx}" y1="0" x2="${gx}" y2="${H}"></line>`);
    for (let gy = 20; gy < H; gy += 40) grid.push(`<line x1="0" y1="${gy}" x2="${W}" y2="${gy}"></line>`);
    const nice = [25, 50, 100, 200, 250, 500, 1000, 2000];
    const barM = nice.reduce((best, n) => (Math.abs(n * k - 70) < Math.abs(best * k - 70) ? n : best), nice[0]);
    const barPx = barM * k;
    const venue = v ? `<circle class="venue" cx="${cx}" cy="${cy}" r="${(v.radiusM * k).toFixed(1)}"></circle><text class="vlabel" x="${cx}" y="${(cy - v.radiusM * k - 6).toFixed(1)}">${esc(v.name)}</text>` : "";
    const marks = pts.map((p) => {
      const { x, y } = proj(p.loc);
      if (p.kind === "p") return `<g class="sc-mpin"><rect x="${(x - 6).toFixed(1)}" y="${(y - 6).toFixed(1)}" width="12" height="12" rx="2" transform="rotate(45 ${x.toFixed(1)} ${y.toFixed(1)})"></rect><text x="${x.toFixed(1)}" y="${(y + 20).toFixed(1)}">${esc(p.label.length > 16 ? p.label.slice(0, 15) + "…" : p.label)}</text></g>`;
      return `<g class="sc-mdot${p.fresh ? "" : " stale"}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="12"></circle><text class="ini" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${esc(p.label.charAt(0).toUpperCase())}</text><text x="${x.toFixed(1)}" y="${(y + 25).toFixed(1)}">${esc(p.label.slice(0, 12))}</text></g>`;
    }).join("");
    const me = meLoc ? (() => { const { x, y } = proj(meLoc); return `<g class="sc-mme"><circle class="halo" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="14"></circle><circle class="me" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7"></circle><text x="${x.toFixed(1)}" y="${(y + 24).toFixed(1)}">You</text></g>`; })() : "";
    const mapsHref = v ? "https://maps.apple.com/?ll=" + v.lat + "," + v.lng + "&q=" + enc(v.name) : (meLoc ? mapsUrl(meLoc, "Crew") : "");
    return `<div class="sc-map" aria-label="Map of your crew${v ? " at " + esc(v.name) : ""}">
      <svg viewBox="0 0 ${W} ${H}" role="img"><rect class="bg" x="0" y="0" width="${W}" height="${H}" rx="14"></rect><g class="grid">${grid.join("")}</g>${venue}${marks}${me}
        <text class="north" x="${W - 18}" y="22">N</text><path class="north-arrow" d="M ${W - 18} 26 l -4 10 l 4 -3 l 4 3 z"></path>
        <line class="bar" x1="14" y1="${H - 12}" x2="${(14 + barPx).toFixed(1)}" y2="${H - 12}"></line><text class="bar-t" x="${(14 + barPx + 6).toFixed(1)}" y="${H - 9}">${barM >= 1000 ? barM / 1000 + " km" : barM + " m"}</text></svg>
      <div class="sc-map-legend tiny"><span><i class="lg-me"></i>You</span><span><i class="lg-dot"></i>Crew</span><span><i class="lg-pin"></i>Meet-up pin</span><span><i class="lg-stale"></i>Older than 30 min</span></div>
      ${v ? `<div class="row sc-map-foot"><div class="grow tiny">${esc(v.name)} · ${esc(v.address)}</div><a class="btn sm ghost" href="${esc(mapsHref)}" target="_blank" rel="noopener">Directions</a></div>` : ""}
      ${!meLoc && !pts.length ? `<p class="tiny sc-center">Nobody is sharing yet. When you or your crew share, you'll show up here.</p>` : ""}
    </div>`;
  }

  const PROMPT_KEY = "kandiSpotPromptHide";
  function promptHidden(c) {
    try { return Boolean(JSON.parse(localStorage.getItem(PROMPT_KEY) || "{}")[c.event.id + "|" + c.expiresAt]); } catch (_) { return false; }
  }
  const spotLive = (c) => c.spot && (!c.spotUntil || Date.parse(c.spotUntil) > Date.now());
  const SPOT_WHO = { show: "Anyone at this show", all: "Friends & matches", matches: "Matches", friends: "Friends", picked: "People you picked" };
  function pillHtml() {
    if (!S().showCrewV2) return "";
    const o = S().overlay;
    if (o && o.type === "showCrew") return "";
    const sheet = S().crewSheet && S().crewSheet.mode === "spot" ? sheetHtml(null) : "";
    const today = (S().showCrewToday || []).filter((x) => !x.left);
    const gps = today.find((x) => x.sharing && wantsShare(x.event.id));
    const spot = today.find((x) => spotLive(x));
    if (gps) {
      const who = gps.visibleTo ? "Visible to " + gps.visibleTo : "Nobody from your crew here yet";
      const here = spotLive(gps) ? " · 📍 " + gps.spot : "";
      return sheet + `<div class="sc-pill" role="status" aria-live="polite">
        <button type="button" class="sc-pill-main" data-act="screw-open" data-id="${esc(gps.event.id)}"><span class="sc-pill-dot" aria-hidden="true"></span>
          <span class="grow"><span class="sc-pill-t">Sharing location${esc(here)}</span><span class="tiny">Until ${esc(timeLabel(gps.shareUntil || gps.expiresAt))} · ${esc(who)} · ${esc(gps.event.name)}</span></span></button>
        <button type="button" class="btn sm sc-stop" data-act="screw-stop" data-id="${esc(gps.event.id)}">Stop</button></div>`;
    }
    if (spot) {
      return sheet + `<div class="sc-pill sc-pill-spot" role="status" aria-live="polite">
        <button type="button" class="sc-pill-main" data-act="screw-open" data-id="${esc(spot.event.id)}"><span class="sc-pill-dot" aria-hidden="true"></span>
          <span class="grow"><span class="sc-pill-t">📍 You're at ${esc(spot.spot)}</span><span class="tiny">${esc(SPOT_WHO[spot.audience] || SPOT_WHO.all)}${spot.spotUntil ? " · until " + esc(timeLabel(spot.spotUntil)) : ""} · ${esc(spot.event.name)}</span></span></button>
        <button type="button" class="btn sm sc-stop" data-act="screw-spot" data-id="${esc(spot.event.id)}" data-z="" aria-label="Stop sharing my spot">Stop</button></div>`;
    }
    const ask = today.find((x) => !promptHidden(x));
    if (ask) {
      return sheet + `<div class="sc-pill sc-pill-ask" role="status">
        <button type="button" class="sc-pill-main" data-act="screw-open" data-id="${esc(ask.event.id)}"><span aria-hidden="true">📍</span>
          <span class="grow"><span class="sc-pill-t">Where are you?</span><span class="tiny">Tap your spot at ${esc(ask.event.name)}</span></span></button>
        <button type="button" class="icon-btn sc-pill-x" data-act="screw-spot-hide" data-id="${esc(ask.event.id + "|" + ask.expiresAt)}" aria-label="Hide for today">✕</button></div>`;
    }
    return sheet;
  }

  // ---------- "Where are you?": tap your spot on the venue map ----------
  // Real venues use the rough zone plans in /venue-zones.js (loaded on demand). Everything else gets a
  // generic stage layout. A tap saves "📍 <spot>" as the crew note, so the note rules, audience and
  // clearing at show end are unchanged. Older free-text notes still show, read-only, until replaced.
  const GENERIC_PLAN = (() => {
    const z = (id, label, kind, rect) => ({ id, label, kind, rect });
    return {
      id: "generic", generic: true, outline: [[0, 0], [100, 0], [100, 130], [0, 130]],
      zones: [
        z("stage", "Stage", "stage", [8, 112, 92, 126]),
        z("rail", "Rail", "rail", [8, 98, 92, 110]),
        z("bar", "Bar", "bar", [8, 52, 23, 95]),
        z("floor", "Dance floor", "floor", [26, 52, 92, 95]),
        z("restrooms", "Restrooms", "wc", [8, 16, 46, 46]),
        z("exit", "Exit", "door", [54, 16, 92, 46]),
      ],
      outsides: [{ id: "outside", label: "Outside", kind: "out", rect: [0, -20, 100, -4] }],
    };
  })();
  const zones = { state: "idle" };
  function zonesLib() { return window.KandiVenueZones || null; }
  function ensureZones() {
    if (zonesLib() || zones.state === "loading" || zones.state === "failed") return;
    zones.state = "loading";
    const sc = document.querySelector('script[src*="show-crew.js"]');
    const v = ((sc && sc.getAttribute("src")) || "").match(/[?&]v=([\w.-]+)/);
    const el = document.createElement("script");
    el.src = "/venue-zones.js" + (v ? "?v=" + v[1] : ""); el.async = true;
    el.onload = () => { zones.state = "ready"; const o = S().overlay; if (o && (o.type === "showCrew" || o.type === "venueMap")) ctx.render(); };
    el.onerror = () => { zones.state = "failed"; const o = S().overlay; if (o && (o.type === "showCrew" || o.type === "venueMap")) ctx.render(); };
    document.head.appendChild(el);
  }
  const planZones = (plan) => plan.zones.concat(plan.outsides || []);
  function zoneFromNote(plan, note) {
    const Z = zonesLib();
    if (Z && typeof Z.zoneFromNote === "function") return Z.zoneFromNote(plan, note);
    const m = String(note || "").match(/^\u{1F4CD}\s*(.+)$/u);
    if (!m) return null;
    const t = m[1].trim().toLowerCase();
    return planZones(plan).find((z) => z.label.toLowerCase() === t) || null;
  }
  function eventFromState(eventId) {
    return ((S().events || []).find((e) => String(e.id) === String(eventId))) || null;
  }
  // Resolve the zone plan for a show even when Find My Crew data is not loaded yet
  // (the Events-tab "View venue map" button). Prefer a loaded crew snapshot's venue.
  function planForEvent(eventId, d) {
    if (d && d.venue && d.venue.id) return spotPlan(d);
    const ev = eventFromState(eventId);
    return spotPlan({ venue: ev && ev.venueId ? { id: ev.venueId, name: ev.venue || "" } : null });
  }
  // -> { plan, real, loading }. A venue with a drawn map uses it; any other show gets the generic layout.
  function spotPlan(d) {
    const vid = d && d.venue && d.venue.id;
    if (!vid) return { plan: (zonesLib() && zonesLib().generic && zonesLib().generic()) || GENERIC_PLAN, real: false };
    const Z = zonesLib();
    if (!Z) { ensureZones(); return zones.state === "failed" ? { plan: GENERIC_PLAN, real: false } : { plan: null, loading: true }; }
    const plan = Z.get(vid);
    return plan ? { plan, real: true } : { plan: Z.generic ? Z.generic() : GENERIC_PLAN, real: false };
  }
  // Invite a friend from the "Where are you?" panel. The share text names the venue
  // only — never a zone, address, or coordinates.
  function inviteVenueName(d, ev) {
    return String((d && d.venue && d.venue.name) || (ev && ev.venue) || "").trim();
  }
  function inviteShareText(venue) {
    const name = String(venue || "").trim();
    return name ? ("I'm at " + name + " — join me on Raveheart") : "Join me on Raveheart";
  }
  function inviteShareUrl(referral, origin) {
    const r = referral || {};
    const path = r.path || (r.code ? "/join/" + r.code : "");
    if (!path) return "";
    return String(origin || "") + path;
  }
  async function shareInvite(venue) {
    if (!(S().referral && (S().referral.path || S().referral.code))) {
      try {
        if (ctx.loadReferral) await ctx.loadReferral();
        else if (ctx.api) S().referral = await ctx.api("/api/referral");
      } catch (_) {}
    }
    const origin = (typeof location !== "undefined" && location.origin) || "";
    const url = inviteShareUrl(S().referral, origin);
    if (!url) { if (ctx.toast) ctx.toast("Couldn't load your invite link.", "err"); return "missing"; }
    const text = inviteShareText(venue);
    const title = "Join me on Raveheart";
    const Share = (typeof window !== "undefined" && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Share) || null;
    if (Share && typeof Share.share === "function") {
      try {
        await Share.share({ title, text, url, dialogTitle: title });
        return "capacitor";
      } catch (e) {
        const msg = String((e && (e.message || e.code)) || "");
        if (/cancel|abort|dismiss/i.test(msg)) return "abort";
      }
    }
    const nav = (typeof navigator !== "undefined") ? navigator : null;
    if (nav && typeof nav.share === "function") {
      try {
        await nav.share({ title, text, url });
        return "web";
      } catch (e) {
        if (e && e.name === "AbortError") return "abort";
      }
    }
    try {
      if (nav && nav.clipboard && nav.clipboard.writeText) {
        await nav.clipboard.writeText(url);
        if (ctx.toast) ctx.toast("Invite link copied");
        return "copy";
      }
    } catch (_) {}
    if (ctx.toast) ctx.toast(url);
    return "shown";
  }
  function drawInviteQr() {
    const canvas = (typeof document !== "undefined") && document.getElementById("crew-invite-qr");
    const inv = S().crewInvite;
    if (!canvas || !inv || typeof qrcode !== "function") return;
    const origin = (typeof location !== "undefined" && location.origin) || "";
    const url = inviteShareUrl(S().referral, origin);
    if (!url) return;
    try {
      const qr = qrcode(0, "M");
      qr.addData(url);
      qr.make();
      const cells = qr.getModuleCount();
      const size = 240;
      const scale = Math.max(2, Math.floor(size / (cells + 2)));
      const dim = scale * (cells + 2);
      canvas.width = dim;
      canvas.height = dim;
      const g = canvas.getContext("2d");
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, dim, dim);
      g.fillStyle = "#111111";
      for (let r = 0; r < cells; r++) {
        for (let c = 0; c < cells; c++) {
          if (qr.isDark(r, c)) g.fillRect((c + 1) * scale, (r + 1) * scale, scale, scale);
        }
      }
    } catch (err) {
      try { console.error("invite-qr", err); } catch (_) {}
    }
  }
  function inviteSheetHtml() {
    const inv = S().crewInvite;
    if (!inv) return "";
    const origin = (typeof location !== "undefined" && location.origin) || "";
    const url = inviteShareUrl(S().referral, origin);
    const venue = inv.venue || "";
    const loading = !(S().referral && (S().referral.path || S().referral.code)) && !S().referralError;
    return `<div class="sheet-bg sc-sheet-bg sc-invite-bg" data-act="screw-invite-close"><div class="sheet sc-sheet sc-invite-sheet" data-stop="1" role="dialog" aria-modal="true" aria-label="Invite a friend"><div class="grab"></div>
      <div class="sc-kicker">Find My Crew</div>
      <h2 class="sc-sheet-title">Invite a friend</h2>
      <p class="tiny">${venue ? esc("I'm at " + venue + " — join me on Raveheart.") : "Send your invite link, or let a friend scan the code."} This doesn't share your exact location.</p>
      <button type="button" class="btn primary sc-wide" data-act="screw-invite-share"${url ? "" : " disabled"}>Send a link</button>
      <div class="sc-invite-qr-wrap">${url ? `<canvas id="crew-invite-qr" width="240" height="240" aria-label="Invite QR code"></canvas><p class="tiny sc-center">Have them scan this to join you on Raveheart</p>` : `<p class="tiny sc-center">${loading ? "Loading your invite link…" : "Couldn't load your invite link."}</p>`}</div>
      <button type="button" class="btn ghost sc-wide" data-act="screw-invite-close">Close</button>
    </div></div>`;
  }

  function spotPicker(d, ev, me) {
    const sp = spotPlan(d);
    const head = `<div class="label" style="margin:0 0 8px">Where are you?</div>`;
    if (sp.loading) return `<div class="sc-card sp-card">${head}<p class="tiny"><span class="spin"></span> Loading the venue map…</p></div>`;
    const plan = sp.plan, all = planZones(plan);
    const mine = zoneFromNote(plan, me.note);
    const room = sp.real && zonesLib() ? zonesLib().roomFor(plan, ev.venue) : null;
    const outs = all.filter((z) => z.kind === "out");
    const xs = plan.outline.map((q) => q[0]).concat(...outs.map((z) => [z.rect[0], z.rect[2]]));
    const ys = plan.outline.map((q) => q[1]).concat(...outs.map((z) => [z.rect[1], z.rect[3]]));
    const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const pad = span * 0.03, x0 = Math.min(...xs) - pad, x1 = Math.max(...xs) + pad, y0 = Math.min(...ys) - pad, y1 = Math.max(...ys) + pad;
    const W = x1 - x0, H = y1 - y0;
    const boxW = Math.max(200, Math.min(420, (window.innerWidth || 390) - 60)), boxH = Math.max(240, Math.min(460, (window.innerHeight || 800) * 0.5));
    const ppm = Math.min(boxW / W, boxH / H), px = (n) => n / ppm;
    const sx = (x) => (x - x0).toFixed(1), sy = (y) => (y1 - y).toFixed(1); // plan y is up; SVG y is down
    const outline = plan.outline.map((q, i) => (i ? "L" : "M") + sx(q[0]) + " " + sy(q[1])).join(" ") + " Z";
    const rects = all.map((z) => {
      const r = z.rect, w = r[2] - r[0], h = r[3] - r[1], label = z.label;
      const across = Math.min(px(14), (w * 0.92) / (label.length * 0.58));
      const up = Math.min(px(14), (h * 0.8) / (label.length * 0.58), w * 0.3);
      const vertical = up > across * 1.25, fs = vertical ? up : across;
      const tx = vertical ? (r[0] - x0 + fs * 1.1).toFixed(2) : sx((r[0] + r[2]) / 2);
      const ty = vertical ? sy((r[1] + r[3]) / 2) : sy((r[1] + r[3]) / 2);
      const text = `<text x="${tx}" y="${ty}" font-size="${fs.toFixed(2)}" dominant-baseline="middle"${vertical ? ` transform="rotate(-90 ${tx} ${ty})"` : ""}>${esc(label)}</text>`;
      const on = mine && mine.id === z.id;
      return `<g class="sp-z sp-${esc(z.kind || "out")}${on ? " mine" : ""}${room && room.id === z.id ? " here" : ""}${z.low ? " low" : ""}" data-act="screw-spot" data-id="${esc(ev.id)}" data-z="${esc(z.id)}" aria-label="${esc(label)}">
        <rect x="${sx(r[0])}" y="${sy(r[3])}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" rx="${px(7).toFixed(2)}"${z.kind === "out" ? ` stroke-dasharray="${px(5).toFixed(2)} ${px(4).toFixed(2)}"` : ""}></rect>${text}${on ? `<circle cx="${sx(r[2])}" cy="${sy(r[3])}" r="${px(9).toFixed(2)}"></circle>` : ""}</g>`;
    }).join("");
    const chips = all.map((z) => `<button type="button" class="sp-chip${mine && mine.id === z.id ? " on" : ""}" data-act="screw-spot" data-id="${esc(ev.id)}" data-z="${esc(z.id)}" aria-pressed="${mine && mine.id === z.id ? "true" : "false"}">${esc(z.label)}</button>`).join("");
    const status = mine
      ? `<div class="sp-status"><span>📍 You're at <strong>${esc(mine.label)}</strong>${me.noteAt ? " · " + esc(ago(me.noteAt)) : ""}.<br><span class="tiny sp-who">${esc(spotWho(me, d))}</span></span>
          <span class="sp-status-btns"><button type="button" class="btn sm ghost" data-act="screw-spot-who" data-id="${esc(ev.id)}" data-z="${esc(mine.id)}">Change who</button><button type="button" class="btn sm sc-stop" data-act="screw-spot" data-id="${esc(ev.id)}" data-z="">Stop</button></span></div>`
      : me.note
        ? `<div class="sp-status"><span>Old note: “${esc(me.note)}”. Pick a spot to replace it.</span><button type="button" class="btn sm ghost" data-act="screw-spot" data-id="${esc(ev.id)}" data-z="">Clear</button></div>`
        : `<p class="tiny" style="margin:0 0 8px">Tap your spot on the map. You choose who sees it: friends and matches, people you pick, or anyone at this show.</p>`;
    const lowNote = all.some((z) => z.low) ? " Rail is approximate — we're not sure exactly where the stage barrier sits." : "";
    const foot = (sp.real
      ? `Rough zones we drew, not the venue's official map. Building outline © <a href="https://www.openstreetmap.org/${esc(plan.osm)}" target="_blank" rel="noopener">OpenStreetMap</a> contributors${plan.trimmed ? ", trimmed by us to the part the venue uses" : ""}.`
      : `Generic layout. We don't have ${esc(ev.venue || "this venue")}'s map yet.`) + lowNote;
    return `<div class="sc-card sp-card">${head}${status}
      <button type="button" class="btn sm ghost sc-invite-friend" data-act="screw-invite-friend" data-id="${esc(ev.id)}">Invite a friend</button>
      <div class="sp-plan" style="aspect-ratio:${W.toFixed(1)} / ${H.toFixed(1)};width:min(100%, calc(${boxH}px * ${(W / H).toFixed(3)}))">
        <svg viewBox="0 0 ${W.toFixed(1)} ${H.toFixed(1)}" role="group" aria-label="Venue map. Tap your spot."><path class="sp-bldg" d="${outline}"></path>${rects}</svg></div>
      <div class="sp-row">${chips}</div>
      <div class="tiny sp-foot">${foot}</div></div>`;
  }

  function spotWho(me, d) {
    const a = (me && me.audience) || "all";
    const until = me && me.shareUntil ? " until " + timeLabel(me.shareUntil) : "";
    if (a === "show") return "Everyone going to this show can see this (zone only)" + until + ".";
    if (a === "picked") { const n = (me.picked || []).length; return "Only " + n + (n === 1 ? " person you picked" : " people you picked") + until + "."; }
    return (a === "matches" ? "Your matches here" : a === "friends" ? "Your friends here" : "Your friends and matches here") + " can see this" + until + ".";
  }
  // People who chose "Anyone at this show" (zone and first name only; the server checks going, 18+, blocks and time limits).
  function hereHtml(d) {
    const list = d.here || [];
    if (!list.length) return "";
    return `<div class="label" style="margin-top:18px">Also here, sharing with everyone (${list.length})</div>
      ${list.map((h) => `<div class="sc-member">${avatar(h.user, "av sm")}<div class="grow"><div class="sc-name">${esc(h.user && h.user.name)}</div><div class="sc-note">📍 ${esc(spotName(h.note))}</div></div><span class="tiny">${esc(ago(h.noteAt))}</span></div>`).join("")}
      <p class="tiny">They chose to show their zone to everyone going to this show. Never exact location.</p>`;
  }

  // ---------- views ----------
  function radar(d) {
    const meLoc = d.me && d.me.location;
    if (!meLoc) return "";
    const pts = [];
    d.members.forEach((m) => { if (m.location && !m.location.area) pts.push({ kind: "m", loc: m.location, label: firstName(m.user), u: m.user, fresh: m.location.fresh }); });
    d.pins.forEach((p) => { if (p.lat != null && p.lng != null && !p.area) pts.push({ kind: "p", loc: { lat: p.lat, lng: p.lng }, label: p.label }); });
    if (!pts.length) return "";
    const far = Math.max(60, ...pts.map((p) => meters(meLoc, p.loc)));
    const scale = Math.min(far * 1.15, 3000);
    const R = 120;
    const dots = pts.map((p) => {
      const dist = Math.min(meters(meLoc, p.loc), scale);
      const b = bearing(meLoc, p.loc) * Math.PI / 180;
      const r = (dist / scale) * (R - 14);
      const x = R + r * Math.sin(b), y = R - r * Math.cos(b);
      if (p.kind === "p") return `<g class="sc-rpin"><rect x="${(x - 6).toFixed(1)}" y="${(y - 6).toFixed(1)}" width="12" height="12" rx="2" transform="rotate(45 ${x.toFixed(1)} ${y.toFixed(1)})"></rect><text x="${x.toFixed(1)}" y="${(y + 20).toFixed(1)}">${esc(p.label.length > 16 ? p.label.slice(0, 15) + "…" : p.label)}</text></g>`;
      return `<g class="sc-rdot${p.fresh ? "" : " stale"}"><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="11"></circle><text class="ini" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}">${esc(p.label.charAt(0).toUpperCase())}</text><text x="${x.toFixed(1)}" y="${(y + 25).toFixed(1)}">${esc(p.label.slice(0, 12))}</text></g>`;
    }).join("");
    return `<div class="sc-radar" aria-label="Where your crew is, relative to you">
      <svg viewBox="0 0 ${R * 2} ${R * 2}" role="img"><circle class="ring" cx="${R}" cy="${R}" r="${R - 2}"></circle><circle class="ring" cx="${R}" cy="${R}" r="${(R - 2) * 0.66}"></circle><circle class="ring" cx="${R}" cy="${R}" r="${(R - 2) * 0.33}"></circle>
      <text class="north" x="${R}" y="14">N</text>${dots}<circle class="me" cx="${R}" cy="${R}" r="7"></circle></svg>
      <div class="tiny sc-radar-cap">Edge of the circle ≈ ${distLabel(scale)} · approximate</div></div>`;
  }

  function memberRow(m, meLoc) {
    const loc = m.location;
    // "Venue area" sharers come as venue-only entries: show the venue, never a distance or a link to a point.
    if (loc && loc.area) {
      return `<div class="sc-member">
      ${avatar(m.user, "av sm")}
      <div class="grow"><div class="sc-name">${esc(m.user && m.user.name)} ${isV2() ? relChip(m.relation) : ""}</div>
        <div class="sc-note">${m.note ? "📍 " + esc(m.note) : `<span class="dim">No location note yet</span>`}</div>
        <div class="tiny">At ${esc(loc.venueName || "the venue")} · venue area · ${esc(ago(loc.at))}${loc.fresh ? "" : " (old)"}</div>
      </div>
    </div>`;
    }
    const where = loc ? away(meLoc, loc) : "";
    return `<div class="sc-member">
      ${avatar(m.user, "av sm")}
      <div class="grow"><div class="sc-name">${esc(m.user && m.user.name)} ${isV2() ? relChip(m.relation) : ""}</div>
        <div class="sc-note">${m.note ? "📍 " + esc(m.note) : `<span class="dim">No location note yet</span>`}</div>
        ${loc ? `<div class="tiny">${where ? esc(where) + " · " : ""}GPS ${esc(ago(loc.at))}${loc.fresh ? "" : " (old)"}</div>` : ""}
      </div>
      ${loc ? `<a class="btn sm ghost" href="${esc(mapsUrl(loc, m.user && m.user.name))}" target="_blank" rel="noopener">Map</a>` : ""}
    </div>`;
  }

  function overlayHtml(o) {
    const c = crew();
    const close = `<button class="icon-btn" data-act="close" aria-label="Close">✕</button>`;
    const head = (title) => `<div class="header"><div class="left">${close}<span class="sc-title">${title}</span></div><div class="right"><button class="icon-btn" data-act="screw-refresh" data-id="${esc(o.id)}" aria-label="Refresh">↻</button></div></div>`;
    if (!c || !c.data || String(c.eventId) !== String(o.id)) {
      return `<div class="overlay top-pad sc">${head("Find My Crew")}<div class="scroll pad"><p class="sub"><span class="spin"></span> Finding your crew…</p></div></div>`;
    }
    const d = c.data;
    const ev = d.event || {};
    const drafts = S().drafts || {};
    const top = `<div class="sc-hero"><div class="sc-kicker">Find My Crew</div><div class="sc-show">${esc(ev.name || "This show")}</div>
      <div class="tiny">${esc([ev.venue, ev.city].filter(Boolean).join(" · "))}${d.expiresAt && d.status === "active" ? ` · Clears ${esc(endsLabel(d.expiresAt))}` : ""}</div></div>`;
    let body = "";
    if (d.status === "not_going") {
      body = `<div class="empty"><p>Mark yourself going to this show to open its crew. Your friends and matches who are going will show up here on show day.</p>
        <button class="btn primary" style="margin-top:12px" data-act="event" data-id="${esc(ev.id)}">Open show</button></div>`;
    } else if (d.status === "ended") {
      body = `<div class="empty"><p>This show's crew has ended. Notes, pins and locations were deleted.</p></div>`;
    } else if (d.status === "no_time") {
      body = `<div class="empty"><p>This show doesn't have a start time yet, so its crew can't open.</p></div>`;
    } else if (d.status === "upcoming") {
      body = `<div class="notice">Your crew opens on show day${d.opensAt ? " (" + esc(endsLabel(d.opensAt)) + ")" : ""}. Everything clears at 6 AM the morning after.</div>
        <div class="label" style="margin-top:16px">Going with you (${d.members.length})</div>
        ${d.members.length ? d.members.map((m) => `<div class="sc-member">${avatar(m.user)}<div class="grow sc-name">${esc(m.user && m.user.name)}</div></div>`).join("") : `<p class="tiny">None of your friends or matches are going yet.</p>`}`;
    } else if (d.me && d.me.left) {
      body = `<div class="empty"><p>You left this crew. Nobody can see your notes, pins or location for this show.</p>
        <button class="btn primary" style="margin-top:12px" data-act="screw-rejoin" data-id="${esc(ev.id)}">Rejoin crew</button></div>`;
    } else {
      const me = d.me || {};
      const meLoc = me.location;
      const sharing = Boolean(me.sharing) && wantsShare(ev.id);
      const openPings = d.pings.filter((p) => !p.resolvedAt);
      const myPing = openPings.find((p) => p.mine);
      const alerts = openPings.filter((p) => !p.mine).map((p) => `<div class="sc-alert" role="alert">
          ${avatar(p.by, "av sm")}<div class="grow"><strong>${esc(firstName(p.by))} is lost</strong>
          <div class="tiny">${p.note ? "Last at: " + esc(p.note) + " · " : ""}${esc(ago(p.at))}${p.area ? " · at " + esc(p.venueName || "the venue") : (p.lat != null && meLoc ? " · " + esc(away(meLoc, { lat: p.lat, lng: p.lng })) : "")}</div></div>
          ${p.lat != null && !p.area ? `<a class="btn sm primary" href="${esc(mapsUrl({ lat: p.lat, lng: p.lng }, firstName(p.by)))}" target="_blank" rel="noopener">Find</a>` : ""}</div>`).join("");
      body = `<div class="sc-duo-split">
        <div class="sc-duo-map">
          ${isV2() ? venueMap(d) : radar(d)}
          ${spotPicker(d, ev, me)}
        </div>
        <div class="sc-duo-panel">
          ${alerts}
          ${isV2() ? shareCardV2(d, ev) : `<div class="sc-card row sc-share">
            <div class="grow"><div class="sc-name">Share my location</div><div class="tiny">${sharing ? `On · updates every few minutes while this screen is open${meLoc ? " · sent " + esc(ago(meLoc.at)) : ""}` : "Off · approximate GPS, only your crew sees it, deleted after the show"}</div></div>
            <button class="toggle${sharing ? " on" : ""}" data-act="screw-share-toggle" data-id="${esc(ev.id)}" aria-label="Share my location" aria-pressed="${sharing}"><i></i></button>
          </div>`}
          ${myPing
            ? `<button type="button" class="btn sc-found" data-act="screw-found" data-id="${esc(ev.id)}" data-ping="${esc(myPing.id)}">✓ I found my crew</button><p class="tiny sc-center">Your crew was pinged ${esc(ago(myPing.at))}.</p>`
            : `<button type="button" class="btn sc-lost" data-act="screw-lost" data-id="${esc(ev.id)}"${d.members.length ? "" : " disabled"}>I'm lost</button><p class="tiny sc-center">${d.members.length ? "Pings everyone in your crew with your note" + (sharing ? " and location" : "") + (isV2() ? ", with a notification" : "") + "." : "Nobody from your crew is here yet."}</p>`}
          <button type="button" class="btn ghost" style="margin:10px 0 4px" data-act="open-safety" data-id="${esc(ev.id)}">${S().safetyCheck ? "Open Safety Buddy" : "Start Safety Buddy"}</button>
          ${hereHtml(d)}
          <div class="label" style="margin-top:18px">Your crew here (${d.members.length})</div>
          ${d.members.length ? d.members.map((m) => memberRow(m, meLoc)).join("") : `<p class="tiny">None of your friends or matches going to this show are in the crew yet. Crews include mutual follows and matches who marked “going.”</p>`}
          <div class="row" style="margin-top:18px"><div class="label grow" style="margin:0">Meet-up pins</div></div>
          ${d.pins.length ? d.pins.map((p) => `<div class="sc-pin"><span class="sc-pin-ic">◆</span><div class="grow"><div class="sc-name">${esc(p.label)}</div>
              <div class="tiny">${p.mine ? "Your pin" : esc(firstName(p.by))} · ${esc(ago(p.at))}${p.area ? (p.lat != null ? " · at the venue" : " · venue area") : (p.lat != null && meLoc ? " · " + esc(away(meLoc, { lat: p.lat, lng: p.lng })) : "")}</div></div>
              ${p.lat != null && !p.area ? `<a class="btn sm ghost" href="${esc(mapsUrl({ lat: p.lat, lng: p.lng }, p.label))}" target="_blank" rel="noopener">Map</a>` : ""}
              ${p.mine ? `<button class="icon-btn" data-act="screw-pin-del" data-id="${esc(ev.id)}" data-pin="${esc(p.id)}" aria-label="Remove pin">✕</button>` : ""}</div>`).join("") : `<p class="tiny">No meet-up spot yet. Drop one so everyone knows where to regroup.</p>`}
          <div class="sc-card" style="margin-top:8px">
            <div class="row" style="gap:8px"><input data-field="crewPin" maxlength="40" aria-label="Meet-up spot name" placeholder="Name a meet-up spot" value="${esc(drafts.crewPin || "")}" />
              <button type="button" class="btn sm primary" data-act="screw-pin-add" data-id="${esc(ev.id)}">Drop pin</button></div>
            <div class="tiny" style="margin-top:6px">${sharing && meLoc ? "Pins use your current spot." : "Turn on location to pin your exact spot, or just name it."}</div>
          </div>
          <div class="sc-privacy tiny">${isV2()
            ? `🔒 Notes, pins and I'm lost go to friends and matches going to this show. Your location goes only to the people you chose. Blocking someone hides you from each other. We keep only your latest spot, never a history, and delete everything at ${esc(endsLabel(d.expiresAt))}.`
            : `🔒 Only friends and matches going to this show see this. Blocking someone hides you from each other. Everything here is deleted at ${esc(endsLabel(d.expiresAt))}.`}</div>
          <button type="button" class="btn ghost" style="margin-top:12px" data-act="screw-leave" data-id="${esc(ev.id)}">Leave this crew</button>
        </div>
      </div>`;
    }
    return `<div class="overlay top-pad sc">${head("")}<div class="scroll pad">${top}${body}<div style="height:40px"></div></div></div>${isV2() ? sheetHtml(d) : ""}${inviteSheetHtml()}`;
  }

  async function openVenueMap(eventId) {
    const ev = eventFromState(eventId);
    if (!ev) { ctx.toast("Couldn't load that show.", "err"); return; }
    const prev = S().overlay;
    S().overlay = { type: "venueMap", id: String(eventId), returnTo: prev && prev.type !== "venueMap" ? prev : (prev && prev.returnTo) || null };
    ctx.render();
    ensureZones();
  }
  function venueMapOverlayHtml(o) {
    const ev = eventFromState(o.id) || { id: o.id };
    const close = `<button class="icon-btn" data-act="close" aria-label="Close">✕</button>`;
    const title = ev.venue || ev.name || "Venue map";
    const c = crew();
    const same = c && String(c.eventId) === String(o.id);
    const me = (same && c.data && c.data.me) || {};
    const d = (same && c.data) || { venue: ev.venueId ? { id: ev.venueId, name: ev.venue || "" } : null, event: ev };
    return `<div class="overlay top-pad sc"><div class="header"><div class="left">${close}<span class="sc-title">${esc(title)}</span></div></div>
      <div class="scroll pad">${spotPicker(d, ev, me)}<div style="height:40px"></div></div></div>${sheetHtml(d)}${inviteSheetHtml()}`;
  }

  function eventEntryHtml(e) {
    if (!e || !e.imGoing) return "";
    const today = (S().showCrewToday || []).find((c) => c.event && String(c.event.id) === String(e.id));
    return `<button type="button" class="sc-entry${today ? " live" : ""}" data-act="screw-open" data-id="${esc(e.id)}">
      <span class="sc-entry-ic">◎</span><span class="grow"><strong>Find My Crew</strong><span class="tiny">${today
        ? (today.memberCount ? today.memberCount + (today.memberCount === 1 ? " friend or match going" : " friends & matches going") + " · notes, pins, I'm lost" : "Live today · notes, pins, I'm lost")
        : "Opens on show day for your friends and matches who are going"}</span></span><span class="sc-chev">›</span></button>`;
  }

  function homeBannerHtml() {
    const list = (S().showCrewToday || []).filter((c) => !c.left);
    if (!list.length) return "";
    let dismissed = {};
    try { dismissed = JSON.parse(localStorage.getItem("kandiCrewBannerHide") || "{}"); } catch (_) {}
    const c = list.find((x) => !dismissed[x.event.id + "|" + x.expiresAt]) || null;
    if (!c) return "";
    const faces = (c.members || []).slice(0, 4).map((u) => avatar(u, "av xs")).join("");
    const alert = c.openLost ? `<span class="sc-banner-alert">${c.openLost} lost</span>` : "";
    return `<div class="sc-banner" data-act="screw-open" data-id="${esc(c.event.id)}" role="button" tabindex="0">
      <div class="grow"><div class="sc-kicker"><span>Show day · Find My Crew</span>${alert}</div><div class="sc-banner-show">${esc(c.event.name)}</div>
      <div class="tiny">${c.memberCount ? c.memberCount + (c.memberCount === 1 ? " friend or match is" : " friends and matches are") + " going" : "Share where you are and regroup fast"}</div></div>
      <div class="sc-faces">${faces}</div>
      <button class="icon-btn sc-banner-x" data-act="screw-banner-hide" data-id="${esc(c.event.id + "|" + c.expiresAt)}" aria-label="Hide for today">✕</button></div>`;
  }

  // ---------- actions ----------
  async function openCrew(eventId) {
    const prev = S().overlay;
    S().showCrew = { eventId: String(eventId), data: null, loading: true };
    S().drafts.crewNote = null; S().drafts.crewPin = "";
    S().overlay = { type: "showCrew", id: String(eventId), returnTo: prev && prev.type !== "showCrew" ? prev : (prev && prev.returnTo) || null };
    ctx.render();
    try { await load(eventId); } catch (err) { S().overlay = S().overlay && S().overlay.type === "showCrew" ? S().overlay.returnTo : S().overlay; ctx.render(); throw err; }
    const d = crew() && crew().data;
    if (d && d.v2) { ctx.render(); ensureLive(); return; }
    if (d && d.status === "active" && d.me && !d.me.left && wantsShare(eventId)) {
      if (!d.me.sharing || !d.me.location || !d.me.location.fresh) sendPosition(eventId, true);
    }
    ctx.render();
    ensureGps();
  }
  function setData(data) { const c = crew(); if (c) c.data = data; }
  async function post(eventId, path, body, method) {
    const data = await ctx.api("/api/show-crew/" + enc(eventId) + path, { method: method || "POST", body: body || {} });
    setData(data);
    return data;
  }

  async function handle(act, el) {
    if (!act || act.indexOf("screw-") !== 0) return false;
    const id = el && el.getAttribute("data-id");
    const st = S();
    if (act === "screw-open") { await openCrew(id); return true; }
    if (act === "screw-stop") { await stopShare(id); return true; }
    if (act === "screw-share-start" || act === "screw-share-change") { openSheet(id); return true; }
    if (act === "screw-sheet-close") { st.crewSheet = null; ctx.render(); return true; }
    if (act === "screw-invite-close") { st.crewInvite = null; ctx.render(); return true; }
    if (act === "screw-invite-friend") {
      const ev = eventFromState(id) || {};
      const c = crew();
      const same = c && String(c.eventId) === String(id);
      const d = (same && c.data) || { event: ev, venue: ev.venueId ? { id: ev.venueId, name: ev.venue || "" } : { name: ev.venue || "" } };
      st.crewSheet = null;
      st.crewInvite = { eventId: String(id || ev.id || ""), venue: inviteVenueName(d, ev) };
      ctx.render();
      if (!(st.referral && (st.referral.path || st.referral.code))) {
        try {
          if (ctx.loadReferral) await ctx.loadReferral();
          else if (ctx.api) st.referral = await ctx.api("/api/referral");
        } catch (err) {
          st.referralError = (err && err.message) || "Couldn't load your invite.";
        }
        ctx.render();
      }
      return true;
    }
    if (act === "screw-invite-share") {
      await shareInvite(st.crewInvite && st.crewInvite.venue);
      return true;
    }
    if (act === "screw-explain-ok") {
      try { localStorage.setItem(EXPLAINED_KEY, "1"); } catch (_) {}
      if (st.crewSheet) st.crewSheet.stage = "setup";
      ctx.render(); return true;
    }
    if (act === "screw-aud" && st.crewSheet) {
      st.crewSheet.audience = el.getAttribute("data-t") || "all";
      if (st.crewSheet.audience === "show" && st.crewSheet.minutes == null) st.crewSheet.minutes = 120; // public always has a timer
      ctx.render(); return true;
    }
    if (act === "screw-dur" && st.crewSheet) { const t = el.getAttribute("data-t"); st.crewSheet.minutes = t ? Number(t) : null; ctx.render(); return true; }
    if (act === "screw-prec" && st.crewSheet) { st.crewSheet.precision = el.getAttribute("data-t") === "venue" ? "venue" : "precise"; ctx.render(); return true; }
    if (act === "screw-bg" && st.crewSheet) { st.crewSheet.background = !st.crewSheet.background; ctx.render(); return true; }
    if (act === "screw-pick" && st.crewSheet) {
      const uid = Number(id);
      const list = st.crewSheet.picked;
      const i = list.indexOf(uid);
      if (i >= 0) list.splice(i, 1); else list.push(uid);
      ctx.render(); return true;
    }
    if (act === "screw-share-go" && st.crewSheet) {
      const sh = st.crewSheet;
      const data = await ctx.api("/api/show-crew/" + enc(id) + "/share", { method: "POST", body: {
        audience: sh.audience, picked: sh.audience === "picked" ? sh.picked : [], minutes: sh.minutes, precision: sh.precision, background: Boolean(sh.background && bgPlugin()),
      } });
      const token = data.bgToken || null;
      delete data.bgToken;
      setData(data);
      saveToken(id, token);
      setWantsShare(id, true);
      st.crewSheet = null;
      if (live.eventId === String(id)) stopLive();
      startLive(id, Boolean(token));
      // First fix right away so the crew sees you without waiting for movement.
      if (!bgPlugin() && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition((pos) => sendPoint(String(id), pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy, true), () => {}, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
      }
      ctx.toast("Sharing with " + audienceLine(data.me).toLowerCase() + ".");
      quietToday();
      ctx.render(); return true;
    }
    if (act === "screw-spot-hide") {
      let m = {};
      try { m = JSON.parse(localStorage.getItem(PROMPT_KEY) || "{}"); } catch (_) {}
      m[id] = 1;
      try { localStorage.setItem(PROMPT_KEY, JSON.stringify(m)); } catch (_) {}
      ctx.render(); return true;
    }
    if (act === "screw-banner-hide") {
      let m = {};
      try { m = JSON.parse(localStorage.getItem("kandiCrewBannerHide") || "{}"); } catch (_) {}
      m[id] = 1;
      try { localStorage.setItem("kandiCrewBannerHide", JSON.stringify(m)); } catch (_) {}
      ctx.render(); return true;
    }
    if (act === "screw-refresh") { await load(id); ctx.render(); return true; }
    if (act === "screw-spot") {
      const d = crew() && String(crew().eventId) === String(id) ? crew().data : null;
      const plan = planForEvent(id, d).plan;
      const zid = el.getAttribute("data-z") || "";
      const z = plan ? planZones(plan).find((x) => x.id === zid) : null;
      if (z) await chooseSpot(id, z.label); else await clearSpot(id);
      return true;
    }
    if (act === "screw-spot-who") {
      const d = crew() && String(crew().eventId) === String(id) ? crew().data : null;
      const plan = planForEvent(id, d).plan;
      const z = plan ? planZones(plan).find((x) => x.id === (el.getAttribute("data-z") || "")) : null;
      await chooseSpot(id, z ? z.label : spotName(d && d.me && d.me.note), { ask: true });
      return true;
    }
    if (act === "screw-spot-go" && st.crewSheet && st.crewSheet.mode === "spot") {
      const sh = st.crewSheet;
      const body = { note: "\u{1F4CD} " + sh.label, audience: sh.audience, picked: sh.audience === "picked" ? sh.picked : [], minutes: sh.audience === "show" && sh.minutes == null ? 120 : sh.minutes };
      const data = await ctx.api("/api/show-crew/" + enc(id) + "/spot", { method: "POST", body });
      st.crewSheet = null;
      spotSaved(id, data, "Sharing your spot with " + (sh.audience === "show" ? "everyone at this show" : audienceLine(data.me).toLowerCase().replace(/ · \d+ here$/, "")) + ".");
      return true;
    }
    if (act === "screw-invite" && st.crewSheet) {
      // Open the normal invite screen; the sheet comes back when it closes.
      const sh = st.crewSheet;
      st.spotPending = { sh, t: Date.now(), seen: false };
      st.crewSheet = null;
      const b = document.createElement("button");
      b.setAttribute("data-act", "open-invite");
      const root = document.getElementById("app") || document.body;
      root.appendChild(b); b.click(); b.remove();
      return true;
    }
    if (act === "screw-share-toggle") {
      const d = crew() && crew().data;
      const on = !(d && d.me && d.me.sharing && wantsShare(id));
      if (on) {
        setWantsShare(id, true);
        const ok = await sendPosition(id, false);
        if (!ok) { setWantsShare(id, false); ctx.render(); return true; }
        ctx.toast("Sharing your approximate location with your crew.");
      } else {
        setWantsShare(id, false);
        stopGps();
        await post(id, "/location/stop");
        ctx.toast("Location sharing is off and your last spot was deleted.");
      }
      ctx.render(); ensureGps(); return true;
    }
    if (act === "screw-pin-add") {
      const label = String(st.drafts.crewPin || "").trim();
      if (!label) { ctx.toast("Name the meet-up spot first.", "err"); return true; }
      const d = crew() && crew().data;
      const loc = d && d.me && d.me.sharing && d.me.location && d.me.location.fresh ? d.me.location : null;
      await post(id, "/pins", { label, lat: loc ? loc.lat : null, lng: loc ? loc.lng : null });
      st.drafts.crewPin = "";
      ctx.toast("Pinned “" + label + "” for your crew.");
      ctx.render(); return true;
    }
    if (act === "screw-pin-del") {
      await post(id, "/pins/" + enc(el.getAttribute("data-pin")), null, "DELETE");
      ctx.render(); return true;
    }
    if (act === "screw-lost") {
      const d = crew() && crew().data;
      if (wantsShare(id)) await sendPosition(id, true);
      const note = (d && d.me && d.me.note) || "";
      const data = await post(id, "/lost", { note });
      ctx.toast(data.notified ? "Pinged " + data.notified + (data.notified === 1 ? " person" : " people") + " in your crew." : "Your crew will see it when they open Raveheart.");
      ctx.render(); return true;
    }
    if (act === "screw-found") {
      await post(id, "/pings/" + enc(el.getAttribute("data-ping")) + "/resolve");
      ctx.toast("Nice. Your crew knows you're good.");
      ctx.render(); return true;
    }
    if (act === "screw-leave") {
      if (!window.confirm("Leave this show's crew? Your note, pins and location are deleted and your crew won't see you.")) return true;
      setWantsShare(id, false); stopGps();
      if (live.eventId === String(id)) stopLive();
      saveToken(id, null);
      await post(id, "/leave");
      quietToday();
      ctx.render(); return true;
    }
    if (act === "screw-rejoin") {
      await post(id, "/rejoin");
      quietToday();
      ctx.render(); return true;
    }
    return false;
  }
  function quietToday() { loadToday().then(() => ctx.render()).catch(() => {}); }

  // ---------- tap your spot, from any screen ----------
  // Used by the Find My Crew screen, the Map tab's venue map, and the spot pill. A tap on a zone: if you have no spot
  // yet (or ask to change who sees it) a short sheet asks who can see it; otherwise it just moves your pin.
  function spotChanged(eventId) {
    try { window.dispatchEvent(new CustomEvent("kandi-spot-changed", { detail: { eventId: String(eventId) } })); } catch (_) {}
  }
  function spotSaved(eventId, data, msg) {
    const c = crew();
    if (c && String(c.eventId) === String(eventId) && data && Array.isArray(data.members)) c.data = data;
    if (msg) ctx.toast(msg);
    quietToday();
    spotChanged(eventId);
    ctx.render();
  }
  function whyNot(d) {
    if (!d || d.status === "not_found") return "We couldn't find that show.";
    if (d.status === "not_going") return "Mark yourself going to this show to share your spot.";
    if (d.status === "upcoming") return "Sharing your spot opens on show day.";
    if (d.status === "ended") return "This show's crew has ended.";
    if (d.status === "no_time") return "This show doesn't have a start time yet.";
    if (d.me && d.me.left) return "You left this crew. Open Find My Crew and tap Rejoin to share your spot.";
    return "";
  }
  async function chooseSpot(eventId, label, opts) {
    const id = String(eventId);
    label = String(label || "").trim();
    if (!label) return clearSpot(id);
    let d;
    try { d = await ctx.api("/api/show-crew/" + enc(id)); } catch (err) { ctx.toast((err && err.message) || "Couldn't reach Find My Crew. Try again.", "err"); return false; }
    const c = crew();
    if (c && String(c.eventId) === id) c.data = d;
    const why = whyNot(d);
    if (why) { ctx.toast(why, "err"); return false; }
    const me = d.me || {};
    const note = "\u{1F4CD} " + label;
    if (!d.v2) { // classic Find My Crew: a note for the whole crew, nothing to choose
      const data = await ctx.api("/api/show-crew/" + enc(id) + "/note", { method: "POST", body: { note } });
      spotSaved(id, data, "Your crew can see you at " + label + ".");
      return true;
    }
    if (spotNote(me.note) && !(opts && opts.ask)) {
      // Already sharing a spot: moving it is one tap and keeps who and how long.
      const data = await ctx.api("/api/show-crew/" + enc(id) + "/spot", { method: "POST", body: { note } });
      spotSaved(id, data, "You're at " + label + ". " + spotWho(data.me || me, data).replace(/ can see this/, " can see you"));
      return true;
    }
    S().crewSheet = {
      mode: "spot", eventId: id, stage: "setup", label, d,
      audience: me.audience || "all",
      picked: (me.picked || []).slice(),
      minutes: me.audience === "show" ? 120 : null,
    };
    ctx.render();
    return true;
  }
  async function clearSpot(eventId) {
    const id = String(eventId);
    const d = crew() && String(crew().eventId) === id ? crew().data : null;
    if (!(d ? d.v2 : S().showCrewV2)) { const data = await ctx.api("/api/show-crew/" + enc(id) + "/note", { method: "POST", body: { note: "" } }); spotSaved(id, data, "Your spot was cleared."); return true; }
    const data = await ctx.api("/api/show-crew/" + enc(id) + "/spot", { method: "POST", body: { note: "" } });
    spotSaved(id, data, "Stopped. Nobody can see your spot now.");
    return true;
  }
  // After the invite screen closes, bring the "who can see" sheet back where the person left it.
  async function resumeSpot() {
    const pend = S().spotPending;
    if (!pend) return;
    const o = S().overlay;
    if (o && o.type === "invite") { pend.seen = true; return; }
    if (!pend.seen && Date.now() - pend.t < 2500) return;
    S().spotPending = null;
    const sh = pend.sh;
    try { sh.d = await ctx.api("/api/show-crew/" + enc(sh.eventId)); } catch (_) {}
    if (!S().crewSheet) { S().crewSheet = sh; ctx.render(); }
  }

  // ---------- realtime ----------
  function onWs(msg) {
    if (!msg || msg.type !== "show-crew") return false;
    const c = crew();
    const o = S().overlay;
    const name = (msg.from && msg.from.name) || "Someone in your crew";
    if (msg.kind === "lost") ctx.toast("🆘 " + name + " is lost" + (msg.note ? " · last at " + msg.note : "") + ". Open Find My Crew.", "err");
    else if (msg.kind === "found") ctx.toast(name + " found the crew.");
    else if (msg.kind === "pin" && msg.label) ctx.toast(name + " dropped a pin: " + msg.label);
    if (msg.kind === "location" && Object.prototype.hasOwnProperty.call(msg, "location") && c && c.data && c.data.v2 && String(c.eventId) === String(msg.eventId)) {
      // v2 sends the point itself (or null), so no snapshot reload per ping.
      const m = (c.data.members || []).find((x) => x.user && msg.from && Number(x.user.id) === Number(msg.from.id));
      if (m) m.location = msg.location;
      // Taken off their audience: drop the point on any open lost ping from them too.
      if (msg.location === null) (c.data.pings || []).forEach((p) => { if (p.by && Number(p.by.id) === Number(msg.from && msg.from.id)) { p.lat = null; p.lng = null; } });
      const a = document.activeElement;
      if (o && o.type === "showCrew" && !S().crewSheet && !(a && a.getAttribute && /^crew(Note|Pin)$/.test(a.getAttribute("data-field") || ""))) ctx.render();
      return true;
    }
    if (c && o && o.type === "showCrew" && String(c.eventId) === String(msg.eventId)) {
      load(msg.eventId).then(() => {
        const a = document.activeElement;
        if (a && a.getAttribute && /^crew(Note|Pin)$/.test(a.getAttribute("data-field") || "")) return; // don't yank the keyboard
        ctx.render();
      }).catch(() => {});
    }
    if (msg.kind === "lost" || msg.kind === "found" || msg.kind === "leave" || msg.kind === "join") quietToday();
    return true;
  }

  function notifText(n) {
    if (n.kind !== "crew_lost") return null;
    const who = n.user ? `<strong>${esc(n.user.name)}</strong>` : "<strong>Someone</strong>";
    if (n.resolved) return `${who} found the crew${n.eventName ? " at " + esc(n.eventName) : ""}`;
    return `🆘 ${who} is lost${n.eventName ? " at " + esc(n.eventName) : ""}${n.text ? `: “${esc(n.text)}”` : ""}`;
  }
  function notifAct(n) {
    if (n.kind !== "crew_lost") return null;
    return `data-act="screw-open" data-id="${esc(n.eventId)}"`;
  }

  window.KandiShowCrew = {
    init(c) { ctx = c; },
    overlayHtml, venueMapOverlayHtml, openVenueMap, eventEntryHtml, homeBannerHtml, handle, onWs, loadToday, notifText, notifAct, pillHtml,
    afterRender() { resumeSpot(); if (isV2()) { stopGps(); ensureLive(); } else ensureGps(); drawInviteQr(); },
    chooseSpot, clearSpot,
    inviteVenueName, inviteShareText, inviteShareUrl, shareInvite, inviteSheetHtml, drawInviteQr,
  };
})();
