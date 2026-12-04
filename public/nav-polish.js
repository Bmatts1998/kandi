/* Raveheart — nav v2 polish: show-night card, tonight ticker, cinematic show hero,
   heart burst + haptics, tab/overlay transitions, skeleton loaders.
   Loaded before app.js; app.js calls KandiPolish.init(ctx). Everything here is a no-op
   unless ctx.navV2() is true (iOS build 13+, NAV_V2=1, or ?nav=v2). No network calls,
   no location, no third-party services. */
(function () {
  "use strict";
  let C = null;
  const P = {};
  const on = () => Boolean(C && C.navV2 && C.navV2());
  const reduced = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (_) { return false; } };
  const esc = (s) => (C && C.esc ? C.esc(s) : String(s == null ? "" : s));
  const H = 3600e3;

  P.init = function (ctx) {
    C = ctx;
    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("visibilitychange", () => { if (document.hidden) stopTick(); else tickNow(); });
  };

  // ---------- Haptics (Capacitor Haptics when the native shell has it, else Vibration API) ----------
  P.haptic = function (kind) {
    try {
      const cap = window.Capacitor;
      const Hp = cap && cap.Plugins && cap.Plugins.Haptics;
      if (Hp && cap.isNativePlatform && cap.isNativePlatform()) {
        if (kind === "success") Hp.notification({ type: "SUCCESS" });
        else if (kind === "select") (Hp.selectionChanged ? Hp.selectionChanged() : Hp.impact({ style: "LIGHT" }));
        else Hp.impact({ style: kind === "heavy" ? "HEAVY" : kind === "medium" ? "MEDIUM" : "LIGHT" });
        return;
      }
      if (navigator.vibrate) navigator.vibrate(kind === "success" ? [10, 40, 14] : kind === "medium" ? 14 : 8);
    } catch (_) { /* haptics are a nicety */ }
  };

  // ---------- Heart burst ----------
  function burst(x, y, opts) {
    if (reduced()) return;
    const n = (opts && opts.count) || 10;
    const layer = document.createElement("div");
    layer.className = "np-burst";
    layer.setAttribute("aria-hidden", "true");
    layer.style.left = x + "px"; layer.style.top = y + "px";
    for (let i = 0; i < n; i++) {
      const h = document.createElement("i");
      const a = (Math.PI * 2 * i) / n + (Math.random() - 0.5) * 0.5;
      const d = 46 + Math.random() * 38;
      h.style.setProperty("--dx", Math.cos(a) * d + "px");
      h.style.setProperty("--dy", Math.sin(a) * d - 18 + "px");
      h.style.setProperty("--s", (0.55 + Math.random() * 0.6).toFixed(2));
      h.style.setProperty("--r", Math.round((Math.random() - 0.5) * 70) + "deg");
      h.style.animationDelay = Math.round(Math.random() * 60) + "ms";
      layer.appendChild(h);
    }
    const ring = document.createElement("b"); layer.appendChild(ring);
    document.body.appendChild(layer);
    setTimeout(() => layer.remove(), 900);
  }
  P.burst = burst;

  function onClickCapture(ev) {
    if (!on()) return;
    const el = ev.target && ev.target.closest ? ev.target.closest("[data-act]") : null;
    if (!el) return;
    const act = el.getAttribute("data-act");
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    if (act === "want-like" || act === "like-post" || act === "like") { burst(cx, cy, { count: 12 }); P.haptic("medium"); return; }
    if (act === "toggle-going") {
      const going = el.classList.contains("on") || /going/i.test(el.getAttribute("aria-pressed") === "true" ? "going" : "") || /^Going$/i.test((el.textContent || "").trim());
      if (!going) { burst(cx, cy, { count: 9 }); P.haptic("success"); } else P.haptic("light");
      return;
    }
    if (act === "pass" || act === "rewind") { P.haptic("light"); return; }
    if (act === "tab") { P.haptic("select"); return; }
    if (act === "screw-open" || act === "open-safety" || act === "share-invite") P.haptic("light");
  }

  // ---------- Time helpers ----------
  const DEN = "America/Denver";
  function denverDay(t) {
    try { return new Intl.DateTimeFormat("en-CA", { timeZone: DEN, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t)); }
    catch (_) { return new Date(t).toISOString().slice(0, 10); }
  }
  function startMs(e) { const t = e && e.startsAt ? Date.parse(e.startsAt) : NaN; return Number.isFinite(t) ? t : NaN; }
  function over(e) { try { return C.eventIsOver ? C.eventIsOver(e) : false; } catch (_) { return false; } }
  function isTonight(e, now) {
    const t = startMs(e);
    if (!Number.isFinite(t) || over(e)) return false;
    if (t <= now && now - t < 10 * H) return true; // already started, still on
    return t > now && (t - now < 18 * H || denverDay(t) === denverDay(now));
  }
  function setsOf(e) {
    return (e.sets || []).filter((s) => s && s.startsAt).map((s) => ({ s, t: Date.parse(s.startsAt), end: s.endsAt ? Date.parse(s.endsAt) : NaN }))
      .filter((x) => Number.isFinite(x.t)).sort((a, b) => a.t - b.t);
  }
  // What the countdown points at: your next starred set, else the next set, else doors.
  function nextMoment(e, now) {
    const sets = setsOf(e);
    const onNow = sets.find((x) => x.t <= now && (Number.isFinite(x.end) ? now < x.end : now - x.t < H));
    const mine = sets.find((x) => x.s.imCatching && x.t > now);
    const next = mine || sets.find((x) => x.t > now);
    const doors = startMs(e);
    if (Number.isFinite(doors) && doors > now && (!next || next.t >= doors)) return { label: "Doors", at: doors, live: null };
    if (next) return { label: next.s.artist + (mine ? " · your set" : ""), at: next.t, live: onNow ? onNow.s.artist : null };
    if (onNow) return { label: null, at: null, live: onNow.s.artist };
    return { label: null, at: null, live: Number.isFinite(doors) && doors <= now ? "Live" : null };
  }
  function fmtCount(ms) {
    if (ms < 0) ms = 0;
    const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
    const p = (n) => String(n).padStart(2, "0");
    return "T−" + p(h) + ":" + p(m) + ":" + p(x);
  }

  // ---------- Show-night card (Home + Shows) ----------
  function myNight(now) {
    const list = ((C.state && C.state.events) || []).filter((e) => e.imGoing && isTonight(e, now));
    list.sort((a, b) => startMs(a) - startMs(b));
    return list[0] || null;
  }
  function crewPeople(e) {
    const me = C.state.me ? Number(C.state.me.id) : -1;
    const seen = new Set();
    return [].concat(e.openToMeet || [], e.going || []).filter((p) => p && Number(p.id) !== me && !seen.has(p.id) && seen.add(p.id)).slice(0, 5);
  }
  function artBg(e) {
    if (e.imageUrl) return `background-image:url('${esc(e.imageUrl)}')`;
    return `background:${esc(e.color || "#1a0a00")}`;
  }
  function nightCard(e, now) {
    const m = nextMoment(e, now);
    const people = crewPeople(e);
    const crewEnabled = Boolean(C.crewEnabled && C.crewEnabled());
    const count = m.at
      ? `<div class="np-count"><span class="np-count-lbl">${esc(m.label)}</span><span class="np-count-num" data-np-count="${m.at}">${fmtCount(m.at - now)}</span></div>`
      : "";
    const live = m.live ? `<div class="np-onnow"><span class="np-live-dot"></span>On now · ${esc(m.live)}</div>` : "";
    const pins = people.length
      ? `<div class="np-pins" aria-label="${people.length} from your shows">${people.map((p, i) => `<span class="np-pin" style="--i:${i}">${C.personAvatar(p, "av xs")}</span>`).join("")}<span class="np-pins-txt">${e.goingCount || (e.going || []).length} going</span></div>`
      : "";
    return `<section class="np-night" aria-label="Show night: ${esc(e.name)}">
      <div class="np-night-bg" style="${artBg(e)}" aria-hidden="true"></div><div class="np-night-glow" aria-hidden="true"></div>
      <button type="button" class="np-night-hit" data-act="event" data-id="${esc(e.id)}" aria-label="Open ${esc(e.name)}">
        <span class="np-kicker"><span class="np-live-dot"></span>Show night</span>
        <span class="np-night-title">${esc(e.name)}</span>
        <span class="np-night-meta">${esc(e.venue || "")}</span>
      </button>
      ${live}${count}${pins}
      <div class="np-night-actions">
        ${C.SC ? `<button type="button" class="btn primary" data-act="screw-open" data-id="${esc(e.id)}">Find my crew</button>` : ""}
        ${crewEnabled ? `<button type="button" class="btn np-ghost" data-act="tab" data-id="map">Map</button>` : ""}
      </div>
    </section>`;
  }

  // ---------- Tonight ticker ----------
  function tickerHtml(list) {
    const items = list.slice(0, 8).map((e) => `<button type="button" class="np-tick-item" data-act="event" data-id="${esc(e.id)}"><b>${esc(e.name)}</b><span>${esc(e.venue || "")}${(e.goingCount || 0) > 0 ? " · " + e.goingCount + " going" : ""}</span></button>`).join(`<span class="np-tick-sep" aria-hidden="true">•</span>`);
    const still = reduced() || list.length < 2;
    return `<div class="np-ticker${still ? " still" : ""}" role="region" aria-label="Tonight">
      <span class="np-kicker"><span class="np-live-dot"></span>Tonight</span>
      <div class="np-marquee"><div class="np-track">${items}${still ? "" : `<span class="np-tick-sep" aria-hidden="true">•</span><span class="np-dup" aria-hidden="true">${items.replace(/data-act="event"/g, 'data-act="event" tabindex="-1"')}</span>`}</div></div>
    </div>`;
  }

  P.tonightHtml = function (where) {
    if (!on() || !C.state) return "";
    const now = Date.now();
    const mine = myNight(now);
    if (mine) return nightCard(mine, now);
    const tonight = (C.state.events || []).filter((e) => isTonight(e, now)).sort((a, b) => (b.goingCount || 0) - (a.goingCount || 0));
    if (!tonight.length || where === "home-quiet") return "";
    return tickerHtml(tonight);
  };

  // ---------- Countdown tick (one timer, only while a countdown is on screen) ----------
  let timer = null;
  function stopTick() { if (timer) { clearInterval(timer); timer = null; } }
  function tickNow() {
    const nodes = document.querySelectorAll("[data-np-count]");
    if (!nodes.length) { stopTick(); return; }
    const now = Date.now();
    nodes.forEach((n) => { const at = Number(n.getAttribute("data-np-count")); n.textContent = fmtCount(at - now); });
    if (!timer) timer = setInterval(tickNow, 1000);
  }

  // ---------- Cinematic show page ----------
  P.showPageHtml = function (e, parts) {
    const now = Date.now();
    const kicker = [e.category === "rave" ? "Rave" : "Concert", e.ageLimit || ""].filter(Boolean).join(" · ");
    const tonight = isTonight(e, now) && !over(e);
    const m = tonight ? nextMoment(e, now) : null;
    const count = m && m.at ? `<div class="np-count hero"><span class="np-count-lbl">${esc(m.label)}</span><span class="np-count-num" data-np-count="${m.at}">${fmtCount(m.at - now)}</span></div>` : "";
    const art = e.imageUrl
      ? `<img class="np-hero-img" src="${esc(e.imageUrl)}" alt="" decoding="async">`
      : `<span class="np-hero-emoji" aria-hidden="true">${esc(e.emoji || "✦")}</span>`;
    return `<div class="overlay np-show">
      <div class="np-hero">
        <div class="np-hero-bg" style="${artBg(e)}" aria-hidden="true"></div>
        <div class="np-hero-art">${art}</div>
        <div class="np-hero-shade" aria-hidden="true"></div>
        <button type="button" class="icon-btn np-hero-close" data-act="close" aria-label="Close">✕</button>
        <div class="np-hero-txt">
          ${kicker ? `<div class="np-kicker">${tonight ? '<span class="np-live-dot"></span>' : ""}${esc(kicker)}</div>` : ""}
          <h1 class="np-hero-title">${esc(e.name)}</h1>
          <div class="np-hero-meta">${esc(parts.when)}</div>
          <div class="np-hero-meta">${esc(e.venue || "Venue TBA")}${e.city ? " · " + esc(e.city) : ""}</div>
          ${count}
        </div>
      </div>
      <div class="scroll pad np-show-body">
        ${parts.overNote || ""}
        <div class="np-show-primary">${parts.rsvp}</div>
        ${parts.crew ? `<div class="np-show-crew">${parts.crew}</div>` : ""}
        ${parts.actions ? `<div class="np-show-actions">${parts.actions}</div>` : ""}
        ${parts.meetNote || ""}
        ${parts.lineup ? `<section class="np-sec">${parts.lineup}</section>` : ""}
        <section class="np-sec np-facts">
          <div class="np-fact"><span>Address</span><div>${parts.address}</div></div>
          <div class="np-fact"><span>Tickets</span><div>${parts.tickets}</div></div>
        </section>
        ${parts.admin || ""}
        <section class="np-sec">${parts.goers}</section>
        <section class="np-sec">${parts.photos}</section>
        <div class="np-show-foot">
          <button type="button" class="btn np-ghost" data-act="open-safety" data-id="${esc(e.id)}">${C.state.safetyCheck ? "Open Safety Buddy" : "Start Safety Buddy"}</button>
          <button type="button" class="btn np-ghost" data-act="open-live" data-id="${esc(e.id)}">At-the-show mode</button>
        </div>
        ${parts.upsell || ""}
      </div>
    </div>`;
  };

  // ---------- Skeletons ----------
  P.skeletonHtml = function (tab) {
    const row = () => `<div class="np-sk-row"><i class="np-sk np-sk-thumb"></i><div class="np-sk-lines"><i class="np-sk np-sk-l1"></i><i class="np-sk np-sk-l2"></i></div></div>`;
    if (tab === "discover") return `<div class="np-skel" aria-busy="true" aria-label="Loading"><i class="np-sk np-sk-seg"></i><i class="np-sk np-sk-card"></i></div>`;
    return `<div class="np-skel" aria-busy="true" aria-label="Loading"><i class="np-sk np-sk-seg"></i>${row()}${row()}${row()}${row()}</div>`;
  };

  // ---------- After every render: transitions + countdown ----------
  let lastTab = null, lastOverlay = null;
  P.afterRender = function () {
    if (!on()) { stopTick(); return; }
    const s = C.state || {};
    const motion = !reduced();
    const ov = s.overlay && s.overlay.type ? s.overlay.type + ":" + (s.overlay.id || "") : null;
    if (motion && s.view === "app" && lastTab !== null && s.tab !== lastTab) {
      const sc = document.querySelector(".screen.has-tabs > .scroll, .screen.has-tabs > .cm-slot");
      if (sc) { sc.classList.remove("np-enter"); void sc.offsetWidth; sc.classList.add("np-enter"); }
    }
    if (motion && ov && ov !== lastOverlay) {
      const o = document.querySelector(".screen > .overlay:last-of-type, .screen > .sheet-bg .sheet");
      if (o) o.classList.add("np-rise");
    }
    lastTab = s.tab; lastOverlay = ov;
    tickNow();
  };

  P._test = { nextMoment, isTonight, fmtCount };
  window.KandiPolish = P;
})();
