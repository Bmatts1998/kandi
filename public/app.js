/* Raveheart v1 client */
(function () {
  window.__kandiBooted = true;
  const DAILY = 8;
  const MAX_STORY_VIDEO_SECONDS = 60;
  const MAX_GENRES = 5;
  const GENRES = [
    { id: "dubstep", name: "Dubstep", short: "Dubstep", color: "#b44aff", icon: "diamond" },
    { id: "riddim", name: "Riddim", short: "Riddim", color: "#ff3d9a", icon: "bars" },
    { id: "bass-music", name: "Bass Music", short: "Bass Music", color: "#ff5c00", icon: "bars" },
    { id: "house", name: "House", short: "House", color: "#2ef0ff", icon: "ring" },
    { id: "tech-house", name: "Tech House", short: "Tech Hse", color: "#1ad4c8", icon: "ring" },
    { id: "deep-house", name: "Deep House", short: "Deep", color: "#4d7cff", icon: "ring" },
    { id: "techno", name: "Techno", short: "Techno", color: "#e8e8e8", icon: "ring" },
    { id: "trance", name: "Trance", short: "Trance", color: "#7ad0ff", icon: "spark" },
    { id: "dnb", name: "Drum & Bass", short: "DnB", color: "#b6ff3f", icon: "bars" },
    { id: "hardstyle", name: "Hardstyle", short: "Hardstyle", color: "#ff3b3b", icon: "slash" },
    { id: "trap", name: "Trap", short: "Trap", color: "#ffc14d", icon: "diamond" },
    { id: "future-bass", name: "Future Bass", short: "Future", color: "#ff7ad9", icon: "spark" },
    { id: "melodic-bass", name: "Melodic Bass", short: "Melodic", color: "#ff8aa8", icon: "spark" },
    { id: "big-room", name: "Big Room", short: "Big Room", color: "#ffe14d", icon: "diamond" },
    { id: "progressive-house", name: "Progressive House", short: "Progressive", color: "#3dffd0", icon: "ring" },
    { id: "psytrance", name: "Psytrance", short: "Psytrance", color: "#c8ff3f", icon: "spark" },
    { id: "jungle", name: "Jungle", short: "Jungle", color: "#6dff6a", icon: "bars" },
    { id: "ukg", name: "UKG/Garage", short: "UKG", color: "#ffd56a", icon: "diamond" },
    { id: "hardcore", name: "Hardcore", short: "Hardcore", color: "#ff4d6d", icon: "slash" },
    { id: "lofi", name: "Lo-fi/Downtempo", short: "Lo-fi", color: "#e0b08a", icon: "circle" },
    { id: "disco-funk", name: "Disco/Funk", short: "Disco", color: "#ff7a4a", icon: "circle" },
    { id: "experimental", name: "Experimental", short: "Experimental", color: "#d0b0ff", icon: "slash" },
    { id: "afro-house", name: "Afro House", short: "Afro", color: "#ffb020", icon: "ring" },
    { id: "breaks", name: "Breaks", short: "Breaks", color: "#7affc8", icon: "bars" },
    { id: "midtempo", name: "Midtempo", short: "Midtempo", color: "#6aa8ff", icon: "circle" },
    { id: "color-bass", name: "Color Bass", short: "Color Bass", color: "#ff5cff", icon: "spark" },
    { id: "edm", name: "EDM", short: "EDM", color: "#ff8a1a", icon: "circle" },
    { id: "hip-hop", name: "Hip-Hop", short: "Hip-Hop", color: "#d4924a", icon: "diamond" },
  ];
  const VIBES = GENRES.map((g) => g.id);
  const LOOKING = [
    { id: "date", label: "Dates" },
    { id: "friends", label: "Friends" },
    { id: "crew", label: "Rave crew" },
    { id: "dance", label: "Dance partner" },
  ];
  const MEET_INTENTS = [
    { id: "friends", label: "Friends" },
    { id: "dating", label: "Dating" },
    { id: "both", label: "Both" },
  ];
  const DISCOVER_MODE_KEY = "kandiDiscoverMode";
  const GENDERS = [
    { id: "female", label: "Female" },
    { id: "male", label: "Male" },
    { id: "nonbinary", label: "Nonbinary" },
    { id: "trans", label: "Trans" },
    { id: "agender", label: "Agender" },
    { id: "intersex", label: "Intersex" },
    { id: "other", label: "Other" },
  ];
  const PRONOUNS = ["she/her", "he/him", "they/them", "she/they", "he/they", "any pronouns", "ask me"];
  const INTERESTED_IN = [
    { id: "women", label: "Women" },
    { id: "men", label: "Men" },
    { id: "nonbinary", label: "Nonbinary people" },
    { id: "everyone", label: "Everyone" },
  ];
  // Simple "I am" / "Show me" pickers (signup, profile setup, one-time card, Discover "Change").
  // They store exactly what the app already stores: gender ids from GENDERS and interested_in as a list like ["men"].
  const GENDER_MAIN = [
    { id: "male", label: "Man" },
    { id: "female", label: "Woman" },
    { id: "nonbinary", label: "Non-binary" },
  ];
  const GENDER_MORE = GENDERS.filter((g) => !GENDER_MAIN.some((m) => m.id === g.id));
  const SHOW_ME = [
    { id: "men", label: "Men" },
    { id: "women", label: "Women" },
    { id: "everyone", label: "Everyone" },
  ];
  const KANDI_TRADES = [
    { id: "yes", label: "Always trading" },
    { id: "sometimes", label: "Sometimes" },
    { id: "no", label: "Not really" },
  ];
  const HOBBIES = ["dancing", "DJing", "producing", "kandi making", "photography", "festivals", "afters", "vinyl", "fashion", "thrifting", "hiking", "camping", "yoga", "gym", "skating", "art", "gaming", "travel", "animals", "tattooing"];
  const MAX_TUNES = 5;
  const MAX_POST_PHOTOS = 10;
  const MAX_VIDEO_BYTES = 60 * 1024 * 1024; // after in-app shrinking; the original can be any size
  const MAX_VIDEO_SECONDS = 60;
  const PROMPT_BANK = [
    { id: "goto", q: "My go-to set is..." },
    { id: "moment", q: "Best festival moment..." },
    { id: "findme", q: "You'll find me..." },
    { id: "kandi", q: "The kandi I'm trading says..." },
    { id: "talk", q: "Let's talk if you also..." },
    { id: "plur", q: "PLUR to me means..." },
    { id: "late", q: "My 3am song is..." },
    { id: "looking", q: "I'm looking for someone who..." },
  ];
  const BEADS = ["#ff5c00", "#ff8a1a", "#ffc14d", "#ff3b00", "#ffb020", "#ff7a4a", "#ffffff", "#ffd4b0"];
  const LOOKING_LABEL = Object.fromEntries(LOOKING.map((x) => [x.id, x.label]));

  const GENDER_LABEL = Object.fromEntries(GENDERS.map((x) => [x.id, x.label]));
  const INTERESTED_LABEL = Object.fromEntries(INTERESTED_IN.map((x) => [x.id, x.label]));
  const KANDI_TRADES_LABEL = Object.fromEntries(KANDI_TRADES.map((x) => [x.id, x.label]));
  function genreCatalog() {
    return (state.genreCatalog && state.genreCatalog.length) ? state.genreCatalog : GENRES;
  }
  function genreOf(id) {
    const want = String((id && id.id) || id || "");
    return genreCatalog().find((g) => g.id === want) || null;
  }
  function vibeLabel(v) {
    const g = genreOf(v);
    return (g && (g.short || g.name)) || String(v || "");
  }

  // The retired "Casual" option (stored id "hookup") is never displayed. Stored values are kept
  // untouched so members who picked it can still save their profile.
  function lookingLabel(id) {
    if (id === "hookup" || id === "hookups") return "";
    return LOOKING_LABEL[id] || id;
  }
  function lookingLabels(list) {
    return (Array.isArray(list) ? list : []).map(lookingLabel).filter(Boolean);
  }
  function meetIntentLabel(id) {
    if (id === "friends") return "Friends";
    if (id === "dating") return "Dating";
    if (id === "both") return "Both";
    return "";
  }
  function meetIntentChip(p) {
    const label = meetIntentLabel(p && p.meetIntent);
    if (!label) return "";
    return `<span class="chip soft meet-intent">${esc(label)}</span>`;
  }
  function allowedDiscoverModes(person) {
    const i = (person && person.meetIntent) || "both";
    if (i === "friends") return ["friends"];
    if (i === "dating") return ["dating"];
    return ["friends", "dating"];
  }
  function readStoredDiscoverMode() {
    try { return localStorage.getItem(DISCOVER_MODE_KEY) || ""; } catch (_) { return ""; }
  }
  function discoverMode() {
    const allowed = allowedDiscoverModes(state.me);
    const cur = state.discoverMode || readStoredDiscoverMode();
    if (allowed.includes(cur)) return cur;
    return allowed[0];
  }
  function setDiscoverMode(mode, persist) {
    const allowed = allowedDiscoverModes(state.me);
    const next = allowed.includes(mode) ? mode : allowed[0];
    state.discoverMode = next;
    if (persist !== false) {
      try { localStorage.setItem(DISCOVER_MODE_KEY, next); } catch (_) {}
    }
    return next;
  }
  function meetCopy() {
    return (typeof window !== "undefined" && window.RaveMeetCopy) || {};
  }
  function matchKindLabel(kind) {
    const C = meetCopy();
    if (C.kindLabel) return C.kindLabel(kind);
    if (kind === "friend") return "Friends";
    if (kind === "date") return "Date match";
    return "";
  }
  function isFriendKind(kind) {
    const C = meetCopy();
    if (C.isFriendKind) return C.isFriendKind(kind);
    return kind === "friend";
  }
  function matchKindChip(m) {
    const label = matchKindLabel(m && m.matchKind);
    if (!label) return "";
    return `<span class="chip soft match-kind">${esc(label)}</span>`;
  }
  function matchForUser(userId) {
    return (state.matches || []).find((m) => m.user && Number(m.user.id) === Number(userId));
  }
  function discoverModeBar() {
    const modes = allowedDiscoverModes(state.me);
    const cur = discoverMode();
    if (modes.length < 2) {
      return `<div class="mode-toggle single" aria-label="Discover mode"><span class="on">${cur === "dating" ? "Dating" : "Friends"}</span></div>`;
    }
    return `<div class="mode-toggle" role="tablist" aria-label="Discover mode">${
      modes.map((id) => `<button type="button" role="tab" class="${cur === id ? "on" : ""}" aria-selected="${cur === id ? "true" : "false"}" data-act="set-discover-mode" data-id="${id}">${id === "dating" ? "Dating" : "Friends"}</button>`).join("")
    }</div>`;
  }
  function genderLabel(id) {
    const key = String(id || "").trim().toLowerCase();
    if (key === "man" || key === "male" || key === "m") return "Male";
    if (key === "woman" || key === "female" || key === "w") return "Female";
    return GENDER_LABEL[id] || GENDER_LABEL[key] || id;
  }
  function normGenderId(g) {
    const k = String(g || "").trim().toLowerCase();
    if (k === "man" || k === "m") return "male";
    if (k === "woman" || k === "w") return "female";
    return k;
  }
  // "men" | "women" | "everyone" when the saved list is one of the three simple choices, else "".
  function showMeOf(list) {
    const l = (list || []).map((x) => String(x || "").trim().toLowerCase()).filter(Boolean);
    if (l.includes("everyone")) return "everyone";
    if (l.length === 1 && (l[0] === "men" || l[0] === "women")) return l[0];
    return "";
  }
  // Blank interested_in means everyone in Discover, so the line says so.
  function showMeLabel(list) {
    const l = (list || []).map((x) => String(x || "").trim().toLowerCase()).filter(Boolean);
    if (!l.length || l.includes("everyone")) return "Everyone";
    return l.map((id) => (INTERESTED_LABEL[id] || id)).join(", ");
  }
  // Signup answers must never carry over to the next person who uses this device or browser.
  function resetPickDrafts() {
    state.drafts.gender = "";
    state.drafts.showMe = "";
    state.drafts.genderMore = false;
  }
  function needsPrefs(me) {
    return Boolean(me) && !me.isDemo && (!normGenderId(me.gender) || !(me.interestedIn || []).some((x) => String(x || "").trim()));
  }
  function iAmHtml(sel, more, ctx) {
    const open = more || GENDER_MORE.some((g) => g.id === sel);
    const btn = (g, cls) => `<button type="button" role="radio" aria-checked="${sel === g.id ? "true" : "false"}" class="${cls}${sel === g.id ? " on" : ""}" data-act="pick-iam" data-ctx="${ctx}" data-id="${g.id}">${esc(g.label)}</button>`;
    return `<div class="label pick-label" id="iam-${ctx}">I am</div>
      <div class="pick-big" role="radiogroup" aria-labelledby="iam-${ctx}">${GENDER_MAIN.map((g) => btn(g, "pick-btn")).join("")}</div>
      ${open
        ? `<div class="chips pick-more" role="radiogroup" aria-label="More options">${GENDER_MORE.map((g) => btn(g, "chip")).join("")}</div>`
        : `<button type="button" class="pick-more-link" data-act="iam-more" data-ctx="${ctx}">More options</button>`}`;
  }
  function showMeHtml(sel, ctx) {
    return `<div class="label pick-label" id="showme-${ctx}">Show me</div>
      <div class="pick-big" role="radiogroup" aria-labelledby="showme-${ctx}">${SHOW_ME.map((g) =>
        `<button type="button" role="radio" aria-checked="${sel === g.id ? "true" : "false"}" class="pick-btn${sel === g.id ? " on" : ""}" data-act="pick-showme" data-ctx="${ctx}" data-id="${g.id}">${esc(g.label)}</button>`
      ).join("")}</div>`;
  }
  function showingLineHtml() {
    if (!state.me || discoverMode() !== "dating") return "";
    return `<div class="showing-line" data-testid="showing-line">Showing you: <strong>${esc(showMeLabel(state.me.interestedIn))}</strong> · <button type="button" class="link-btn" data-act="open-showme">Change</button></div>`;
  }
  function viewPrefsCard() {
    const c = state.prefsCard || {};
    const showme = c.mode === "showme";
    const ok = Boolean(c.gender && c.showMe);
    const cur = (state.me && state.me.interestedIn) || [];
    const curNote = showme && !c.showMe && cur.length ? `<p class="tiny" style="margin-top:8px">Right now: ${esc(showMeLabel(cur))}. Tap one to change it.</p>` : "";
    return `<div class="sheet-bg" data-act="close"><div class="sheet prefs-card" data-stop="1" role="dialog" aria-modal="true" aria-label="${showme ? "Show me" : "Two quick questions"}" data-testid="prefs-card"><div class="grab"></div>
      <h2 class="h2">${showme ? "Who do you want to see?" : "Two quick taps"}</h2>
      <p class="sub">${showme ? "This decides who shows up in Discover when you're looking to date." : "Tell us who you are and who you want to see, so Discover shows you the right people."}</p>
      ${showme ? "" : iAmHtml(c.gender || "", c.more, "card")}
      ${showMeHtml(c.showMe || "", "card")}
      ${curNote}
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      ${showme ? "" : `<button type="button" class="btn primary" style="margin-top:18px;width:100%" data-act="save-prefs" ${ok ? "" : "disabled"}>Save</button>`}
      <button type="button" class="btn ghost" style="margin-top:8px;width:100%" data-act="close">${showme ? "Cancel" : "Not now"}</button>
    </div></div>`;
  }
  // One-time card: shows when the app opens while gender or "show me" is still blank. Not for demo users.
  function maybeShowPrefsCard() {
    if (!state.me || state.view !== "app" || !needsPrefs(state.me)) return false;
    if (state.overlay) return false;
    const me = state.me;
    state.prefsCard = { mode: "card", gender: normGenderId(me.gender), showMe: showMeOf(me.interestedIn), more: false };
    state.overlay = { type: "prefsCard" };
    return true;
  }
  async function savePrefsCard() {
    const c = state.prefsCard;
    if (!c || !c.showMe || (c.mode !== "showme" && !c.gender)) return;
    const body = c.mode === "showme" ? { interestedIn: [c.showMe] } : { gender: c.gender, interestedIn: [c.showMe] };
    const data = await api("/api/me", { method: "PUT", body });
    if (data && data.user) state.me = Object.assign({}, state.me, data.user);
    else state.me = Object.assign({}, state.me, c.mode === "showme" ? { interestedIn: [c.showMe] } : { gender: c.gender, interestedIn: [c.showMe] });
    state.overlay = null; state.prefsCard = null; state.err = "";
    render();
    toast("Saved");
    if (state.tab === "discover") { try { await loadFeed(); } catch (_) {} render(); }
  }
  function formatHeight(inches) {
    if (inches == null || inches === "") return "";
    const n = Number(inches);
    if (!Number.isFinite(n)) return "";
    const ft = Math.floor(n / 12);
    const inn = Math.round(n % 12);
    return ft + "\u2032" + inn + "\u2033";
  }
  function heightParts(inches) {
    if (inches == null || inches === "") return { ft: "", inn: "" };
    const n = Number(inches);
    if (!Number.isFinite(n)) return { ft: "", inn: "" };
    return { ft: String(Math.floor(n / 12)), inn: String(Math.round(n % 12)) };
  }

  function parseTuneUrl(raw) {
    const s = String(raw || "").trim();
    if (!s) return null;
    let u;
    try { u = new URL(s); } catch (_) { return null; }
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    if (u.protocol === "http:") u.protocol = "https:";
    const host = String(u.hostname || "").toLowerCase().replace(/^www\./, "");
    if (host === "open.spotify.com" || host === "play.spotify.com") {
      const path = u.pathname.replace(/\/+$/, "");
      const m = path.match(/^(?:\/embed)?(?:\/intl-[a-z0-9-]+)?\/(track|playlist|album)\/([A-Za-z0-9]+)(?:\/.*)?$/i);
      if (!m) return null;
      return { url: "https://open.spotify.com/" + m[1].toLowerCase() + "/" + m[2], embedUrl: "https://open.spotify.com/embed/" + m[1].toLowerCase() + "/" + m[2] + "?theme=0", source: "spotify", kind: m[1].toLowerCase() };
    }
    if (host === "w.soundcloud.com") {
      return parseTuneUrl(u.searchParams.get("url") || "");
    }
    if (host === "soundcloud.com" || host === "m.soundcloud.com") {
      const parts = u.pathname.replace(/\/+$/, "").split("/").filter(Boolean);
      if (parts.length < 2) return null;
      const page = "https://soundcloud.com/" + parts.join("/");
      const params = new URLSearchParams({ url: page, color: "#ff5c00", auto_play: "false", hide_related: "true", show_comments: "false", show_user: "true", show_reposts: "false", show_teaser: "false", visual: "false" });
      return { url: page, embedUrl: "https://w.soundcloud.com/player/?" + params.toString(), source: "soundcloud", kind: parts[1] === "sets" ? "playlist" : "track" };
    }
    if (host === "music.apple.com" || host === "embed.music.apple.com" || host === "itunes.apple.com") {
      const path = u.pathname.replace(/\/+$/, "");
      const m = path.match(/^\/([a-z]{2})\/(song|album|playlist)\/([^/]+)(?:\/([^/]+))?$/i);
      if (!m) return null;
      const rest = m[4] ? m[3] + "/" + m[4] : m[3];
      const songQuery = u.searchParams.get("i");
      const q = songQuery ? ("?i=" + encodeURIComponent(songQuery)) : "";
      const kind = m[2].toLowerCase();
      return { url: "https://music.apple.com/" + m[1].toLowerCase() + "/" + kind + "/" + rest + q, embedUrl: "https://embed.music.apple.com/" + m[1].toLowerCase() + "/" + kind + "/" + rest + q, source: "apple", kind: songQuery ? "song" : kind };
    }
    return null;
  }
  function parseTuneList(arr) {
    const out = [];
    for (const item of (arr || [])) {
      const raw = typeof item === "string" ? item : (item && (item.url || item.embedUrl) || "");
      if (!String(raw).trim()) continue;
      const parsed = parseTuneUrl(typeof item === "string" ? item : raw);
      if (!parsed) return { error: true, tunes: out };
      if (!out.some((t) => t.url === parsed.url)) out.push(parsed);
      if (out.length >= MAX_TUNES) break;
    }
    return { error: false, tunes: out };
  }
  function tuneFrameHeight(tune) {
    if (!tune) return 152;
    if (tune.source === "spotify" && (tune.kind === "playlist" || tune.kind === "album")) return 352;
    if (tune.source === "apple" && (tune.kind === "playlist" || tune.kind === "album")) return 450;
    if (tune.source === "soundcloud") return 166;
    return 152;
  }
  function tuneSourceLabel(src) {
    return src === "spotify" ? "Spotify" : src === "soundcloud" ? "SoundCloud" : src === "apple" ? "Apple Music" : "Open in app";
  }
  // ---- Favorite song (Apple Music preview, capped at ~15s with a fade) ----
  const SONG_CAP_S = 15;
  const SONG_FADE_S = 1.6;
  const songAudio = { el: null, key: "", raf: 0, stopTimer: 0, ctx: null, gain: null, analyser: null, graphEl: null, graphFailed: false, volOk: null };
  function songArt(url, px) {
    return String(url || "").replace(/\/\d+x\d+bb\.jpg$/, "/" + px + "x" + px + "bb.jpg");
  }
  function volumeIsSettable() {
    if (songAudio.volOk != null) return songAudio.volOk;
    try { const a = document.createElement("audio"); a.volume = 0.5; songAudio.volOk = Math.abs(a.volume - 0.5) < 0.01; } catch (_) { songAudio.volOk = false; }
    return songAudio.volOk;
  }
  function songPaint() {
    const key = songAudio.key;
    document.querySelectorAll("[data-song-key]").forEach((n) => {
      const on = Boolean(key) && n.getAttribute("data-song-key") === key;
      n.classList.toggle("playing", on);
      const btn = n.querySelector(".song-play");
      if (btn) { btn.setAttribute("aria-pressed", on ? "true" : "false"); btn.setAttribute("aria-label", (on ? "Pause preview of " : "Play preview of ") + (btn.getAttribute("data-title") || "song")); }
      const bar = n.querySelector(".song-progress i");
      if (bar && !on) bar.style.width = "0%";
    });
  }
  function songTick() {
    const el = songAudio.el;
    if (!el || !songAudio.key) return;
    const t = Math.max(0, el.currentTime || 0);
    const bar = document.querySelector('[data-song-key="' + songAudio.key.replace(/"/g, "") + '"] .song-progress i');
    if (bar) bar.style.width = Math.min(100, (t / SONG_CAP_S) * 100) + "%";
    const left = SONG_CAP_S - t;
    const level = left < SONG_FADE_S ? Math.max(0, left / SONG_FADE_S) : 1;
    if (songAudio.gain && songAudio.graphEl === el) { try { songAudio.gain.gain.value = level; } catch (_) {} }
    else if (volumeIsSettable()) { try { el.volume = level; } catch (_) {} }
    if (t >= SONG_CAP_S) { stopSong(); return; }
    songAudio.raf = requestAnimationFrame(songTick);
  }
  function stopSong() {
    const el = songAudio.el;
    cancelAnimationFrame(songAudio.raf);
    clearTimeout(songAudio.stopTimer);
    songAudio.key = "";
    if (el) { try { el.pause(); } catch (_) {} }
    document.querySelectorAll("[data-song-key].loading").forEach((x) => x.classList.remove("loading"));
    songPaint();
  }
  // iOS ignores audio.volume, so on iOS 17+ route through Web Audio for the fade
  // (audioSession "playback" keeps it audible with the silent switch on). Any trouble → plain audio.
  function ensurePlaybackSession() {
    try {
      if (typeof navigator !== "undefined" && navigator.audioSession) navigator.audioSession.type = "playback";
    } catch (_) {}
  }
  function wantGraph() {
    return !volumeIsSettable() && typeof navigator !== "undefined" && navigator.audioSession && (window.AudioContext || window.webkitAudioContext);
  }
  function freshSongEl() {
    const a = new Audio();
    a.preload = "auto";
    a.setAttribute("playsinline", "");
    a.setAttribute("webkit-playsinline", "");
    a.addEventListener("ended", () => { if (songAudio.el === a) stopSong(); });
    a.addEventListener("error", () => { if (songAudio.el === a && songAudio.key) { stopSong(); toast("That preview won't play right now.", "err"); } });
    return a;
  }
  function toggleSong(btn) {
    const key = btn.getAttribute("data-key") || "";
    const src = btn.getAttribute("data-src") || "";
    if (!src) return;
    if (songAudio.key === key) { stopSong(); return; }
    stopSong();
    ensurePlaybackSession();
    document.querySelectorAll("video").forEach((v) => { try { if (!v.paused) v.pause(); } catch (_) {} });
    if (!songAudio.el) songAudio.el = freshSongEl();
    let el = songAudio.el;
    if (wantGraph() && !songAudio.graphFailed) {
      try {
        if (!songAudio.ctx) {
          ensurePlaybackSession();
          const AC = window.AudioContext || window.webkitAudioContext;
          songAudio.ctx = new AC();
        }
        if (songAudio.graphEl !== el) {
          el.crossOrigin = "anonymous";
          const node = songAudio.ctx.createMediaElementSource(el);
          songAudio.gain = songAudio.ctx.createGain();
          songAudio.analyser = songAudio.ctx.createAnalyser();
          node.connect(songAudio.gain); songAudio.gain.connect(songAudio.analyser); songAudio.analyser.connect(songAudio.ctx.destination);
          songAudio.graphEl = el;
        }
        if (songAudio.ctx.state === "suspended") songAudio.ctx.resume().catch(() => {});
        songAudio.gain.gain.value = 1;
      } catch (_) {
        songAudio.graphFailed = true; songAudio.gain = null; songAudio.analyser = null;
        el = songAudio.el = freshSongEl();
      }
    }
    if (el.getAttribute("src") !== src) el.src = src;
    try { el.currentTime = 0; } catch (_) {}
    if (volumeIsSettable()) { try { el.volume = 1; } catch (_) {} }
    songAudio.key = key;
    songPaint();
    const p = el.play();
    if (p && p.catch) p.catch(() => { if (songAudio.key === key && songAudio.el === el) { stopSong(); toast("Tap play again to hear the preview.", "err"); } });
    songAudio.raf = requestAnimationFrame(songTick);
    // Backstop for the 15s cap, counted from when sound actually starts (previews can take a moment to load).
    const n = btn.closest("[data-song-key]");
    if (n) n.classList.add("loading");
    el.addEventListener("playing", () => {
      document.querySelectorAll("[data-song-key].loading").forEach((x) => x.classList.remove("loading"));
      clearTimeout(songAudio.stopTimer);
      if (songAudio.key === key) songAudio.stopTimer = setTimeout(() => { if (songAudio.key === key) stopSong(); }, (SONG_CAP_S + 2) * 1000);
    }, { once: true });
    // If the Web Audio route turns out silent (some WebKit builds), switch to plain audio once.
    if (songAudio.gain && songAudio.analyser && songAudio.graphEl === el) {
      setTimeout(() => {
        if (songAudio.key !== key || songAudio.el !== el || (el.currentTime || 0) < 0.8) return;
        const buf = new Uint8Array(songAudio.analyser.fftSize);
        try { songAudio.analyser.getByteTimeDomainData(buf); } catch (_) { return; }
        if (buf.every((v) => v === 128)) {
          const at = el.currentTime;
          try { el.pause(); } catch (_) {}
          songAudio.graphFailed = true;
          const plain = songAudio.el = freshSongEl();
          plain.src = src;
          try { plain.currentTime = at; } catch (_) {}
          plain.play().catch(() => { if (songAudio.key === key) stopSong(); });
        }
      }, 1500);
    }
  }
  // ---- Spotify (catalog search + official embed player) ----
  // Spotify logo: use as supplied (no recoloring beyond Spotify Green), never smaller than 21px.
  const SP_PATH = "M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z";
  function spIcon(px) {
    const n = Math.max(21, px || 21);
    return `<svg class="sp-ico" width="${n}" height="${n}" viewBox="0 0 24 24" role="img" aria-label="Spotify"><path fill="currentColor" d="${SP_PATH}"/></svg>`;
  }
  const SP_ID_RE = /^[A-Za-z0-9]{22}$/;
  function isSpotify(x) { return Boolean(x) && x.source === "spotify"; }
  function sameSong(a, b) { return Boolean(a && b) && String(a.trackId) === String(b.trackId) && isSpotify(a) === isSpotify(b); }
  function sameArtist(a, b) { return Boolean(a && b) && String(a.artistId) === String(b.artistId) && isSpotify(a) === isSpotify(b); }
  function spOpenUrl(song) { return SP_ID_RE.test(String(song.trackId || "")) ? "https://open.spotify.com/track/" + song.trackId : ""; }
  // The official Spotify player lives outside the re-rendered app tree so it keeps playing while the UI redraws.
  function closeSpDock() {
    const d = document.getElementById("sp-dock");
    if (d) d.remove();
    document.body.classList.remove("sp-dock-on");
  }
  function openSpDock(btn) {
    const id = btn.getAttribute("data-id") || "";
    if (!SP_ID_RE.test(id)) return;
    const cur = document.getElementById("sp-dock");
    if (cur && cur.getAttribute("data-id") === id) { closeSpDock(); return; }
    stopSong();
    closeSpDock();
    const title = btn.getAttribute("data-title") || "Song";
    const artist = btn.getAttribute("data-artist") || "";
    const dock = document.createElement("div");
    dock.id = "sp-dock"; dock.className = "sp-dock"; dock.setAttribute("data-id", id);
    dock.setAttribute("role", "region"); dock.setAttribute("aria-label", "Spotify player");
    dock.innerHTML = `<div class="sp-dock-head">
        <span class="sp-dock-nm"><b>${esc(title)}</b>${artist ? " · " + esc(artist) : ""}</span>
        <a class="sp-dock-open" href="https://open.spotify.com/track/${id}" target="_blank" rel="noopener noreferrer">${spIcon(21)}<span>Open in Spotify</span></a>
        <button type="button" class="icon-btn sp-dock-x" aria-label="Close Spotify player">${kIcon("x")}</button>
      </div>
      <iframe class="sp-dock-frame" src="https://open.spotify.com/embed/track/${id}?utm_source=generator&theme=0" title="Spotify player for ${esc(title)}" height="80" loading="eager" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"></iframe>`;
    dock.querySelector(".sp-dock-x").addEventListener("click", closeSpDock);
    document.body.appendChild(dock);
    const tb = document.querySelector(".tabbar");
    const h = tb && tb.getClientRects().length && getComputedStyle(tb).visibility !== "hidden" ? Math.round(tb.getBoundingClientRect().height) : 0;
    dock.style.bottom = h + "px";
    document.body.classList.add("sp-dock-on");
  }
  function spCredit(text) { return `<p class="tiny sp-credit">${spIcon(21)}<span>${text}</span></p>`; }
  function songCard(song, key, opts) {
    if (!song || !song.title) return "";
    opts = opts || {};
    const k = esc(key + "-" + song.trackId);
    const playing = songAudio.key === key + "-" + song.trackId;
    const art = song.artworkUrl ? `style="background-image:url('${esc(songArt(song.artworkUrl, opts.compact ? 300 : 600))}')"` : "";
    const play = isSpotify(song)
      ? `<button type="button" class="song-play" data-act="song-spotify" data-id="${esc(song.trackId)}" data-title="${esc(song.title)}" data-artist="${esc(song.artist)}" aria-label="Play ${esc(song.title)} in the Spotify player"><span class="ic-play" aria-hidden="true"></span><span class="ic-pause" aria-hidden="true"></span></button>`
      : song.previewUrl
      ? `<button type="button" class="song-play" data-act="song-play" data-key="${k}" data-src="${esc(song.previewUrl)}" data-title="${esc(song.title)}" aria-pressed="${playing ? "true" : "false"}" aria-label="${playing ? "Pause" : "Play"} preview of ${esc(song.title)}"><span class="ic-play" aria-hidden="true"></span><span class="ic-pause" aria-hidden="true"></span></button>`
      : "";
    const am = isSpotify(song) ? (spOpenUrl(song) ? `<a class="song-am sp-open" href="${esc(spOpenUrl(song))}" target="_blank" rel="noopener noreferrer">${spIcon(21)}<span>Listen on Spotify ↗</span></a>` : "")
      : song.trackViewUrl ? `<a class="song-am" href="${esc(song.trackViewUrl)}" target="_blank" rel="noopener noreferrer">Listen on Apple Music ↗</a>` : "";
    return `<div class="song-card${opts.compact ? " compact" : ""}${playing ? " playing" : ""}" data-song-key="${k}">
      <div class="song-art" ${art}>${play}</div>
      <div class="song-meta">${opts.label === false ? "" : `<div class="label">${esc(opts.label || "Favorite song")}</div>`}
        <div class="song-title">${esc(song.title)}</div>
        <div class="song-artist">${esc(song.artist)}</div>
        ${am}
        ${song.previewUrl ? `<div class="song-progress" aria-hidden="true"><i></i></div>` : ""}
      </div>
    </div>`;
  }
  // ---- Profile videos: inline, muted first, never full-screen; one at a time ----
  const MAX_PROFILE_VIDEOS = 3;
  const vidPlayer = { el: null, key: "", sound: false, holdPause: false };
  function mediaOf(p) { return (p && Array.isArray(p.media) ? p.media : (p && p.photos) || []).filter(Boolean); }
  function videosOf(p) { return mediaOf(p).filter((m) => m.type === "video" && m.url); }
  function fmtDur(s) { s = Math.round(Number(s) || 0); return s ? Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0") : ""; }
  function videoTileHtml(entry, key, opts) {
    opts = opts || {};
    const on = vidPlayer.key === key;
    const bg = entry.poster ? `background-image:url('${esc(mediaUrl(entry.poster, opts.big ? 1080 : 480))}')` : "background:#111";
    return `<div class="vid-tile${opts.big ? " big" : ""}${opts.cls ? " " + opts.cls : ""}${on ? " playing" : ""}${on && vidPlayer.sound ? " sound" : ""}" data-video-key="${esc(key)}" data-src="${esc(entry.url)}" data-poster="${esc(entry.poster ? mediaUrl(entry.poster, 1080) : "")}" style="${bg}">
      <button type="button" class="vid-hit" data-act="video-tap" data-key="${esc(key)}" aria-label="${on ? "Pause video" : "Play video, muted"}"></button>
      <span class="vid-badge" aria-hidden="true">${kIcon("play")}</span>
      ${entry.duration ? `<span class="vid-dur" aria-hidden="true">${fmtDur(entry.duration)}</span>` : ""}
      <button type="button" class="vid-sound" data-act="video-sound" data-key="${esc(key)}" aria-label="${on && vidPlayer.sound ? "Mute video" : "Turn on sound"}">
        <span class="off">${kIcon("soundOff")}</span><span class="on">${kIcon("soundOn")}</span>
      </button>
      ${opts.extra || ""}
    </div>`;
  }
  function paintVideoTiles() {
    document.querySelectorAll("[data-video-key]").forEach((n) => {
      const on = Boolean(vidPlayer.key) && n.getAttribute("data-video-key") === vidPlayer.key;
      n.classList.toggle("playing", on);
      n.classList.toggle("sound", on && vidPlayer.sound);
      const b = n.querySelector(".vid-hit");
      if (b) b.setAttribute("aria-label", on ? "Pause video" : "Play video, muted");
      const s = n.querySelector(".vid-sound");
      if (s) s.setAttribute("aria-label", on && vidPlayer.sound ? "Mute video" : "Turn on sound");
    });
  }
  function stopVideo() {
    const v = vidPlayer.el;
    vidPlayer.el = null; vidPlayer.key = ""; vidPlayer.sound = false;
    if (v) {
      try { v.pause(); } catch (_) {}
      try { v.removeAttribute("src"); v.load(); } catch (_) {}
      try { v.remove(); } catch (_) {}
    }
    paintVideoTiles();
  }
  function videoTileFor(key) {
    return Array.from(document.querySelectorAll("[data-video-key]")).find((n) => n.getAttribute("data-video-key") === key) || null;
  }
  function unmuteVideoEl(v) {
    if (!v) return Promise.resolve();
    ensurePlaybackSession();
    // iOS WKWebView often ignores the muted *property* if the muted *attribute* remains.
    v.defaultMuted = false;
    v.removeAttribute("muted");
    v.muted = false;
    const pr = v.play();
    return pr && pr.catch ? pr.catch(() => {}) : Promise.resolve();
  }
  function startVideo(key, withSound) {
    const tile = videoTileFor(key);
    if (!tile) return;
    if (vidPlayer.key === key && vidPlayer.el) {
      if (withSound && !vidPlayer.sound) {
        vidPlayer.sound = true;
        vidPlayer.holdPause = true;
        stopSong();
        unmuteVideoEl(vidPlayer.el).then(() => { setTimeout(() => { if (vidPlayer.key === key) vidPlayer.holdPause = false; }, 400); });
        paintVideoTiles();
      }
      return;
    }
    stopVideo();
    const v = document.createElement("video");
    v.className = "vid-el";
    v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "true");
    v.setAttribute("disablepictureinpicture", ""); v.setAttribute("disableremoteplayback", "");
    v.preload = "auto";
    if (withSound) {
      ensurePlaybackSession();
      v.muted = false; v.defaultMuted = false;
    } else {
      v.muted = true; v.defaultMuted = true; v.setAttribute("muted", "");
    }
    if (tile.getAttribute("data-poster")) v.poster = tile.getAttribute("data-poster");
    v.addEventListener("ended", () => { if (vidPlayer.el === v) stopVideo(); });
    v.addEventListener("error", () => { if (vidPlayer.el === v) { stopVideo(); toast("That video won't play right now.", "err"); } });
    v.addEventListener("pause", () => {
      if (vidPlayer.el !== v || v.ended || !document.contains(v) || vidPlayer.holdPause) return;
      stopVideo();
    });
    v.src = tile.getAttribute("data-src");
    vidPlayer.el = v; vidPlayer.key = key; vidPlayer.sound = Boolean(withSound); vidPlayer.holdPause = Boolean(withSound);
    tile.appendChild(v);
    const pr = withSound ? unmuteVideoEl(v) : v.play();
    if (pr && pr.catch) pr.catch(() => { if (vidPlayer.el === v) { stopVideo(); toast("Tap the video again to play it."); } });
    if (withSound) setTimeout(() => { if (vidPlayer.key === key) vidPlayer.holdPause = false; }, 400);
    paintVideoTiles();
  }
  function videoTap(key) {
    if (vidPlayer.key === key && vidPlayer.el) { stopVideo(); return; }
    startVideo(key, false);
  }
  function videoSound(key) {
    if (vidPlayer.key === key && vidPlayer.el) {
      if (vidPlayer.sound) {
        vidPlayer.sound = false;
        vidPlayer.holdPause = true;
        const v = vidPlayer.el;
        v.muted = true; v.defaultMuted = true; v.setAttribute("muted", "");
        setTimeout(() => { if (vidPlayer.key === key) vidPlayer.holdPause = false; }, 400);
        paintVideoTiles();
        return;
      }
      startVideo(key, true);
      return;
    }
    startVideo(key, true);
  }
  // After every render: keep the playing video in its tile, or stop it if the tile is gone.
  function syncVideo() {
    if (!vidPlayer.key) return;
    const tile = videoTileFor(vidPlayer.key);
    if (!tile || !vidPlayer.el) { stopVideo(); return; }
    if (vidPlayer.el.parentNode !== tile) tile.appendChild(vidPlayer.el);
    paintVideoTiles();
  }
  function profileVideos(p, keyPrefix) {
    const vids = videosOf(p);
    if (!vids.length) return "";
    return `<section class="prof-videos"><div class="label">Videos</div><div class="vid-row">${vids.map((v, i) => videoTileHtml(v, keyPrefix + "-v" + i)).join("")}</div></section>`;
  }

  // ---- Shows I'm going to: one compact field + a searchable multi-select sheet ----
  function eventIsOver(e, now) {
    if (!e) return false;
    if (e.isPast) return true;
    const t = Date.parse(e.overAt || "");
    if (!Number.isFinite(t)) return false;
    return (now != null ? now : Date.now()) >= t;
  }
  function liveEvents(list) {
    const now = Date.now();
    return (list || []).filter((e) => e && e.id && !e.isExample && !eventIsOver(e, now));
  }
  function rememberEvent(ev) {
    if (!ev || !ev.id) return ev;
    state.knownEvents = state.knownEvents || {};
    state.knownEvents[String(ev.id)] = ev;
    return ev;
  }
  function pickableEvents() { return liveEvents(state.events); }
  function adminEventList() {
    const list = (state.adminEvents && state.adminEvents.length) ? state.adminEvents : (state.events || []);
    return list.filter((e) => e && e.id && !e.isExample);
  }
  function goingIds() {
    const mine = new Set(((state.me && state.me.events) || []).map(String));
    return pickableEvents().filter((e) => {
      if (e.imGoing === false) return false;
      return e.imGoing || mine.has(String(e.id));
    }).map((e) => String(e.id));
  }
  function compactUpcomingFromEvent(e) {
    if (!e) return null;
    return {
      id: e.id,
      eventKey: e.eventKey || e.event_key || "",
      name: e.name,
      date: e.date || "",
      startsAt: e.startsAt || e.starts_at || "",
      venue: e.venue || "",
      city: e.city || "",
      emoji: e.emoji || "",
      category: e.category || "concert",
      overAt: e.overAt || "",
      isPast: Boolean(e.isPast),
    };
  }
  function applyMyShows(eventsIds, upcomingShows) {
    if (!state.me) return;
    if (Array.isArray(eventsIds)) state.me.events = eventsIds.map(String);
    if (Array.isArray(upcomingShows)) state.me.upcomingShows = upcomingShows;
    if (state.profile && state.profile.user && Number(state.profile.user.id) === Number(state.me.id)) {
      state.profile.user.events = state.me.events;
      state.profile.user.upcomingShows = state.me.upcomingShows;
      state.profile.upcomingShows = state.me.upcomingShows;
    }
  }
  function applyRsvpResult(id, going, data) {
    const sid = String(id);
    const ev = (state.events || []).find((x) => String(x.id) === sid);
    if (ev) {
      ev.imGoing = going;
      if (!going) ev.imOpenToMeet = false;
      if (ev.goingCount != null) ev.goingCount = Math.max(0, Number(ev.goingCount) + (going ? 1 : -1));
    }
    if (data && (Array.isArray(data.events) || Array.isArray(data.upcomingShows))) {
      applyMyShows(data.events, data.upcomingShows);
      return;
    }
    if (!state.me) return;
    const list = ((state.me.events || []).map(String)).filter((x) => x !== sid);
    state.me.events = going ? list.concat(sid) : list;
    let shows = (state.me.upcomingShows || []).filter((s) => String(s.id) !== sid && String(s.eventKey || "") !== String((ev && ev.eventKey) || ""));
    if (going) {
      const card = compactUpcomingFromEvent(ev) || (state.me.upcomingShows || []).find((s) => String(s.id) === sid);
      if (card && !shows.some((s) => String(s.id) === sid)) shows = shows.concat([card]);
    }
    applyMyShows(state.me.events, shows);
  }
  function showDayLabel(e) {
    const day = String(e.date || "").split(" · ")[0].trim();
    let year = "";
    try {
      if (e.startsAt) {
        const y = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", year: "numeric" }).format(new Date(e.startsAt));
        if (y !== String(new Date().getFullYear())) year = ", " + y;
      }
    } catch (_) {}
    if (/\b20\d\d\b/.test(day)) year = "";
    return day ? day + year : "Date TBA";
  }
  function showTimeLabel(e) {
    const parts = String(e.date || "").split(" · ");
    return e.timeTba ? "Time TBA" : (parts[1] || "").trim();
  }
  function showPickerMode(where) {
    if (where === "post" || where === "story" || where === "filter" || where === "live") return where;
    return "going";
  }
  function taggedShowId(mode) {
    if (mode === "post") return String(state.drafts.postEvent || "");
    if (mode === "story") return String(state.drafts.storyEvent || "");
    return "";
  }
  function parseEventFilter(val) {
    const v = String(val || "all");
    if (!v || v === "all") return { type: "all", ids: [] };
    if (v === "same") return { type: "same", ids: [] };
    return { type: "ids", ids: v.split(",").map((s) => s.trim()).filter(Boolean) };
  }
  function eventFilterValue(ids) {
    const list = (ids || []).map(String).filter(Boolean);
    return list.length ? list.join(",") : "all";
  }
  function filterShowIds() {
    return parseEventFilter(state.filters && state.filters.event).ids;
  }
  function showPickerField(where) {
    const mode = showPickerMode(where);
    const tagId = taggedShowId(mode);
    let idList;
    if (mode === "going") idList = goingIds();
    else if (mode === "filter") idList = filterShowIds();
    else if (mode === "live") idList = state.live && state.live.eventId ? [String(state.live.eventId)] : [];
    else idList = tagId ? [tagId] : [];
    const ids = new Set(idList.map(String));
    const sel = pickableEvents().filter((e) => ids.has(String(e.id)));
    const n = sel.length;
    const loading = !state.eventsLoaded && !pickableEvents().length;
    let summary = "Loading shows…";
    if (!loading) {
      if (mode === "going" || mode === "filter") summary = n ? n + (n === 1 ? " show" : " shows") + " picked" : (mode === "filter" ? "Choose shows" : "Choose shows");
      else summary = n ? eventChipLabel(sel[0]) : "Choose a show";
    }
    return `<div class="show-field" data-where="${esc(where || "")}">
      <button type="button" class="show-field-btn" data-act="show-pick-open" data-id="${esc(mode)}" aria-haspopup="dialog" ${loading ? "disabled" : ""}>
        ${kIcon("events")}<span class="grow">${esc(summary)}</span>${kIcon("down")}
      </button>
      ${n ? `<div class="show-chips">${sel.map((e) => `<span class="show-chip">${e.emoji ? `<span aria-hidden="true">${esc(e.emoji)}</span>` : ""}<span class="show-chip-name">${esc(eventChipLabel(e))}</span><button type="button" class="show-chip-x" data-act="show-unpick" data-id="${esc(e.id)}" data-mode="${esc(mode)}" aria-label="Remove ${esc(e.name)}">×</button></span>`).join("")}</div>` : ""}
    </div>`;
  }
  function viewShowPicker() {
    const sp = state.showPicker;
    if (!sp) return "";
    const sel = new Set(sp.sel);
    const groups = [];
    let cur = null;
    pickableEvents().forEach((e) => {
      const day = showDayLabel(e);
      if (!cur || cur.day !== day) { cur = { day, items: [] }; groups.push(cur); }
      cur.items.push(e);
    });
    const body = groups.map((g) => `<div class="show-group"><div class="show-day">${esc(g.day)}</div>${g.items.map((e) => {
      const on = sel.has(String(e.id));
      const q = [e.name, e.venue, e.city, (e.artists || []).join(" "), (e.genres || []).join(" "), g.day].join(" ").toLowerCase();
      const meta = [showTimeLabel(e), e.venue].filter(Boolean).join(" · ");
      return `<button type="button" class="show-opt${on ? " on" : ""}" role="option" aria-selected="${on}" data-act="show-pick-toggle" data-id="${esc(e.id)}" data-q="${esc(q)}" data-cat="${esc(e.category || "")}">
        <span class="show-check" aria-hidden="true">${kIcon("check")}</span>
        <span class="show-opt-text"><span class="show-opt-name">${e.emoji ? esc(e.emoji) + " " : ""}${esc(e.name)}</span><span class="show-opt-meta">${esc(meta)}</span></span>
      </button>`;
    }).join("")}</div>`).join("");
    const n = sel.size;
    const mode = sp.mode || "going";
    const title = mode === "going" ? "Shows I'm going to" : (mode === "filter" ? "Filter by shows" : (mode === "live" ? "You're at" : "Tag a rave or concert"));
    const multi = mode === "going" || mode === "filter";
    return `<div class="sheet-bg show-pick-bg"><div class="sheet show-pick" data-stop="1" role="dialog" aria-modal="true" aria-label="${esc(title)}"><div class="grab"></div>
      <div class="show-pick-head"><h2 class="h2">${esc(title)}</h2><button type="button" class="icon-btn" data-act="show-pick-cancel" aria-label="Close without saving">✕</button></div>
      <label class="show-search">${kIcon("search")}<input type="search" data-field="showPickQ" aria-label="Search shows" placeholder="Search shows, artists, venues" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="search" value="${esc(sp.q || "")}" /></label>
      <div class="seg event-cats show-pick-cats">
        <button type="button" class="${sp.cat === "all" ? "on" : ""}" data-act="show-pick-cat" data-id="all">All</button>
        <button type="button" class="${sp.cat === "rave" ? "on" : ""}" data-act="show-pick-cat" data-id="rave">Raves &amp; EDM</button>
        <button type="button" class="${sp.cat === "concert" ? "on" : ""}" data-act="show-pick-cat" data-id="concert">Concerts</button>
      </div>
      <div class="show-pick-list" role="listbox" aria-multiselectable="${multi ? "true" : "false"}" aria-label="Upcoming shows">${body || `<p class="muted">No upcoming shows are listed right now.</p>`}
        <p class="muted show-pick-empty" hidden>No shows match that search.</p></div>
      <div class="show-pick-foot"><button type="button" class="btn primary" data-act="show-pick-done">${n ? "Done · " + n + (n === 1 ? " show" : " shows") : "Done"}</button></div>
    </div></div>`;
  }
  function filterShowPicker() {
    const sp = state.showPicker;
    const sheet = document.querySelector(".show-pick");
    if (!sp || !sheet) return;
    const words = String(sp.q || "").toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    sheet.querySelectorAll(".show-group").forEach((g) => {
      let any = 0;
      g.querySelectorAll(".show-opt").forEach((o) => {
        const q = o.getAttribute("data-q") || "";
        const ok = (sp.cat === "all" || o.getAttribute("data-cat") === sp.cat) && words.every((w) => q.includes(w));
        o.hidden = !ok;
        if (ok) any++;
      });
      g.hidden = !any;
      shown += any;
    });
    const empty = sheet.querySelector(".show-pick-empty");
    if (empty) empty.hidden = shown > 0;
    sheet.querySelectorAll("[data-act=show-pick-cat]").forEach((b) => b.classList.toggle("on", b.getAttribute("data-id") === sp.cat));
  }
  function paintShowPickCount() {
    const sp = state.showPicker;
    const b = document.querySelector("[data-act=show-pick-done]");
    if (!sp || !b) return;
    if (sp.mode === "post" || sp.mode === "story" || sp.mode === "live") {
      const ev = pickableEvents().find((e) => String(e.id) === String(sp.sel[0] || ""));
      b.textContent = ev ? "Done · " + ev.name : "Done";
      return;
    }
    const n = sp.sel.length;
    b.textContent = n ? "Done · " + n + (n === 1 ? " show" : " shows") : "Done";
  }
  async function saveGoing(nextIds) {
    const before = new Set(goingIds());
    const after = new Set(nextIds.map(String));
    const changes = [];
    after.forEach((id) => { if (!before.has(id)) changes.push([id, true]); });
    before.forEach((id) => { if (!after.has(id)) changes.push([id, false]); });
    let failed = 0;
    for (const [id, going] of changes) {
      try {
        const data = await api("/api/events/" + encodeURIComponent(id) + "/going", { method: "POST", body: { going } });
        applyRsvpResult(id, going, data);
      } catch (_) { failed++; }
    }
    return { changed: changes.length, failed };
  }

  const MAX_SONGS = 5;
  const MAX_ARTISTS = 5;
  function mySongs(p) {
    const list = p && Array.isArray(p.songs) ? p.songs : (p && p.favoriteSong ? [p.favoriteSong] : []);
    return list.filter((x) => x && x.title).slice(0, MAX_SONGS);
  }
  function songPlayBtn(song, k, sm) {
    if (isSpotify(song)) return `<button type="button" class="song-play${sm ? " sm" : ""}" data-act="song-spotify" data-id="${esc(song.trackId)}" data-title="${esc(song.title)}" data-artist="${esc(song.artist)}" aria-label="Play ${esc(song.title)} in the Spotify player"><span class="ic-play" aria-hidden="true"></span><span class="ic-pause" aria-hidden="true"></span></button>`;
    if (!song.previewUrl) return "";
    const playing = songAudio.key === k;
    return `<button type="button" class="song-play${sm ? " sm" : ""}" data-act="song-play" data-key="${esc(k)}" data-src="${esc(song.previewUrl)}" data-title="${esc(song.title)}" aria-pressed="${playing ? "true" : "false"}" aria-label="${playing ? "Pause" : "Play"} preview of ${esc(song.title)}"><span class="ic-play" aria-hidden="true"></span><span class="ic-pause" aria-hidden="true"></span></button>`;
  }
  // One row in a "My songs" list: art + play, title/artist, then Apple Music link or edit controls.
  function songListRow(song, key, i, opts) {
    opts = opts || {};
    const k = key + "-" + song.trackId;
    const playing = songAudio.key === k;
    let right = "";
    if (opts.edit) {
      const n = opts.count || 0;
      right = `<div class="song-edit-btns">
        <button type="button" class="icon-btn" data-act="song-up" data-id="${i}" aria-label="Move ${esc(song.title)} up"${i === 0 ? " disabled" : ""}>${kIcon("up")}</button>
        <button type="button" class="icon-btn" data-act="song-down" data-id="${i}" aria-label="Move ${esc(song.title)} down"${i >= n - 1 ? " disabled" : ""}>${kIcon("down")}</button>
        <button type="button" class="icon-btn" data-act="song-remove" data-id="${i}" aria-label="Remove ${esc(song.title)}">${kIcon("x")}</button></div>`;
    } else if (isSpotify(song) && spOpenUrl(song)) {
      right = `<a class="icon-btn song-am-link sp-link" href="${esc(spOpenUrl(song))}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(song.title)} in Spotify">${spIcon(24)}</a>`;
    } else if (song.trackViewUrl) {
      right = `<a class="icon-btn song-am-link" href="${esc(song.trackViewUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(song.title)} in Apple Music">${kIcon("external")}</a>`;
    }
    return `<div class="song-row list${playing ? " playing" : ""}" data-song-key="${esc(k)}">
      ${opts.edit ? `<span class="song-num" aria-hidden="true">${i + 1}</span>` : ""}
      <div class="song-thumb" style="background-image:url('${esc(songArt(song.artworkUrl, 160))}')">${songPlayBtn(song, k, true)}</div>
      <div class="grow song-row-meta"><div class="song-title">${esc(song.title)}</div><div class="song-artist">${esc(song.artist)}</div><div class="song-progress" aria-hidden="true"><i></i></div></div>
      ${right}
    </div>`;
  }
  function myArtists(p) {
    const list = (p && p.topArtists) || [];
    return list.filter((x) => x && x.name).slice(0, MAX_ARTISTS);
  }
  function artistTiles(list, opts) {
    opts = opts || {};
    if (!(list && list.length)) return "";
    return `<div class="artist-tiles">${list.map((a, i) => {
      const art = a.artworkUrl ? `<span class="artist-av" style="background-image:url('${esc(songArt(a.artworkUrl, 200))}')"></span>` : `<span class="artist-av letter">${esc((a.name || "?").charAt(0))}</span>`;
      const inner = `${art}<span class="artist-nm">${esc(a.name)}</span>`;
      if (opts.edit) {
        return `<span class="artist-tile">${inner}<button type="button" class="artist-x" data-act="artist-remove" data-id="${i}" aria-label="Remove ${esc(a.name)}">×</button></span>`;
      }
      const href = a.artistUrl && /^https:\/\/(music\.apple\.com|open\.spotify\.com)\//.test(a.artistUrl) ? a.artistUrl : "";
      return href
        ? `<a class="artist-tile" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
        : `<span class="artist-tile">${inner}</span>`;
    }).join("")}</div>`;
  }
  function artistCredit(list) {
    const sp = list.some(isSpotify);
    const ap = list.some((x) => !isSpotify(x));
    if (sp && ap) return spCredit("Artists from Spotify and Apple Music");
    if (sp) return spCredit("Artists from Spotify");
    return `<p class="tiny song-credit">From Apple Music search</p>`;
  }
  function profileArtists(p) {
    const list = myArtists(p);
    if (!list.length) return "";
    return `<section class="prof-artists"><div class="label">Top artists</div>${artistTiles(list)}${artistCredit(list)}</section>`;
  }
  function discoverArtists(p) {
    const list = myArtists(p);
    if (!list.length) return "";
    return `<div class="disco-artists"><div class="label">Top artists</div>${artistTiles(list)}</div>`;
  }
  function songCredit(list) {
    let h = "";
    if (list.some(isSpotify)) h += spCredit("Songs from Spotify. Tap play to listen in the Spotify player.");
    if (list.some((x) => !isSpotify(x))) h += `<p class="tiny song-credit">15-second previews from Apple Music</p>`;
    return h;
  }
  function profileSongs(p, keyPrefix) {
    const list = mySongs(p);
    if (!list.length) return "";
    if (list.length === 1) return `<section class="prof-song">${songCard(list[0], keyPrefix)}</section>`;
    return `<section class="prof-song"><div class="label">My songs</div><div class="song-list">${list.map((x, i) => songListRow(x, keyPrefix, i)).join("")}</div>${songCredit(list)}</section>`;
  }
  // Discover: the first song as a card, then the rest as a strip of small album-art tiles.
  function discoverSongs(p) {
    const list = mySongs(p);
    if (!list.length) return "";
    const key = "d" + p.id;
    let html = songCard(list[0], key, { compact: true, label: list.length > 1 ? "My songs" : "Favorite song" });
    if (list.length > 1) {
      html += `<div class="song-strip">${list.slice(1).map((x) => {
        const k = key + "-" + x.trackId;
        return `<div class="song-tile${songAudio.key === k ? " playing" : ""}" data-song-key="${esc(k)}" title="${esc(x.title)} · ${esc(x.artist)}"><div class="song-thumb" style="background-image:url('${esc(songArt(x.artworkUrl, 160))}')">${songPlayBtn(x, k, true)}</div><div class="song-tile-nm">${esc(x.title)}</div></div>`;
      }).join("")}</div>`;
    }
    return html;
  }
  function songSearchRow(song, i) {
    const k = "s-" + song.trackId;
    const playing = songAudio.key === k;
    const sp = isSpotify(song);
    const thumbPlay = sp
      ? `<button type="button" class="song-play sm" data-act="song-spotify" data-id="${esc(song.trackId)}" data-title="${esc(song.title)}" data-artist="${esc(song.artist)}" aria-label="Play ${esc(song.title)} in the Spotify player"><span class="ic-play" aria-hidden="true"></span><span class="ic-pause" aria-hidden="true"></span></button>`
      : (song.previewUrl ? `<button type="button" class="song-play sm" data-act="song-play" data-key="${esc(k)}" data-src="${esc(song.previewUrl)}" data-title="${esc(song.title)}" aria-label="Play preview of ${esc(song.title)}"><span class="ic-play" aria-hidden="true"></span><span class="ic-pause" aria-hidden="true"></span></button>` : "");
    const added = ((state.editDraft && state.editDraft.songs) || []).some((x) => sameSong(x, song));
    return `<div class="song-row${playing ? " playing" : ""}" data-song-key="${esc(k)}">
      <div class="song-thumb" style="background-image:url('${esc(songArt(song.artworkUrl, 120))}')">${thumbPlay}</div>
      <div class="grow song-row-meta"><div class="song-title">${esc(song.title)}</div><div class="song-artist">${esc(song.artist)}${song.album && !sp ? " · " + esc(song.album) : ""}</div>${sp ? "" : `<div class="song-progress" aria-hidden="true"><i></i></div>`}</div>
      ${sp && spOpenUrl(song) ? `<a class="sp-link" href="${esc(spOpenUrl(song))}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(song.title)} in Spotify">${spIcon(21)}</a>` : ""}
      ${added
        ? `<span class="tiny song-added">Added</span>`
        : `<button type="button" class="btn sm primary" data-act="song-pick" data-id="${i}" aria-label="Add ${esc(song.title)}">Add</button>`}
    </div>`;
  }
  function editSongPicker() {
    const d = state.editDraft || {};
    const list = d.songs || [];
    const ss = state.songSearch || { results: [] };
    let html = `<div class="label" style="margin-top:12px">My songs</div>
      <p class="tiny" style="margin-bottom:8px">Add up to ${MAX_SONGS}. People can play a 15-second clip of each, and your first song shows on your Discover card.</p>`;
    if (list.length) html += `<div class="song-list edit">${list.map((x, i) => songListRow(x, "e", i, { edit: true, count: list.length })).join("")}</div>`;
    if (list.length >= MAX_SONGS) return html + `<p class="tiny" style="margin-top:8px">That's ${MAX_SONGS}. Remove one to add another.</p>`;
    if (!ss.open) return html + `<button type="button" class="btn ghost" style="margin-top:10px" data-act="song-change">${list.length ? "Add another song" : "Add a song"}</button>`;
    html += `<div class="row" style="margin-top:10px"><input data-field="songQuery" type="search" enterkeyhint="search" placeholder="Search a song or artist" aria-label="Search a song or artist" value="${esc(state.drafts.songQuery || "")}" autocomplete="off" autocorrect="off" spellcheck="false" />
      <button type="button" class="btn sm primary" data-act="song-search">Search</button></div>`;
    if (ss.loading) html += `<p class="tiny" style="margin-top:8px"><span class="spin"></span> Searching…</p>`;
    if (ss.error) html += `<div class="err">${esc(ss.error)}</div>`;
    if (!ss.loading && ss.q && !ss.error && !(ss.results || []).length) html += `<p class="tiny" style="margin-top:8px">No songs found for “${esc(ss.q)}”. Try the artist name too.</p>`;
    if ((ss.results || []).length) {
      html += `<div class="song-results">${ss.results.map(songSearchRow).join("")}</div>`;
      if (ss.hasMore) html += `<button type="button" class="btn sm ghost sp-more" data-act="song-more"${ss.loadingMore ? " disabled" : ""}>${ss.loadingMore ? "Loading…" : "Show more"}</button>`;
      html += ss.source === "spotify" ? spCredit("Search results from Spotify. Tap play to listen in the Spotify player.") : `<p class="tiny" style="margin-top:6px">Previews courtesy of Apple Music.</p>`;
    }
    if (list.length) html += `<button type="button" class="btn sm ghost" style="margin-top:8px" data-act="song-cancel-change">Done adding</button>`;
    return html;
  }

  function editArtistPicker() {
    const d = state.editDraft || {};
    const list = d.artists || [];
    const ss = state.artistSearch || { results: [] };
    let html = `<div class="label" style="margin-top:16px">Top artists</div>
      <p class="tiny" style="margin-bottom:8px">Add up to ${MAX_ARTISTS}. They show as small tiles next to My songs on your profile and Discover card.</p>`;
    if (list.length) html += artistTiles(list, { edit: true });
    if (list.length >= MAX_ARTISTS) return html + `<p class="tiny" style="margin-top:8px">That's ${MAX_ARTISTS}. Remove one to add another.</p>`;
    html += `<div class="row" style="margin-top:10px"><input data-field="artistQuery" type="search" enterkeyhint="search" placeholder="Search an artist or DJ" aria-label="Search an artist" value="${esc(state.drafts.artistQuery || "")}" autocomplete="off" autocorrect="off" spellcheck="false" />
      <button type="button" class="btn sm primary" data-act="artist-search">Search</button></div>`;
    if (ss.loading) html += `<p class="tiny" style="margin-top:8px"><span class="spin"></span> Searching…</p>`;
    if (ss.error) html += `<div class="err">${esc(ss.error)}</div>`;
    if (!ss.loading && ss.q && !ss.error && !(ss.results || []).length) html += `<p class="tiny" style="margin-top:8px">No artists found for “${esc(ss.q)}”.</p>`;
    if ((ss.results || []).length) html += `<div class="artist-results">${ss.results.map((a, i) => {
      const on = list.some((x) => sameArtist(x, a));
      const art = a.artworkUrl ? `<span class="artist-av" style="background-image:url('${esc(songArt(a.artworkUrl, 200))}')"></span>` : `<span class="artist-av letter">${esc((a.name || "?").charAt(0))}</span>`;
      const btn = `<button type="button" class="artist-result${on ? " on" : ""}" data-act="artist-pick" data-id="${i}" ${on ? "disabled" : ""}>${art}<span class="grow">${esc(a.name)}</span>${on ? "<span class=\"tiny\">Added</span>" : ""}</button>`;
      const link = isSpotify(a) && a.artistUrl ? `<a class="sp-link" href="${esc(a.artistUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${esc(a.name)} in Spotify">${spIcon(21)}</a>` : "";
      return `<div class="artist-result-row">${btn}${link}</div>`;
    }).join("")}</div>${ss.hasMore ? `<button type="button" class="btn sm ghost sp-more" data-act="artist-more"${ss.loadingMore ? " disabled" : ""}>${ss.loadingMore ? "Loading…" : "Show more"}</button>` : ""}${ss.source === "spotify" ? spCredit("Artists from Spotify.") : `<p class="tiny" style="margin-top:6px">Artist info from Apple Music search.</p>`}`;
    return html;
  }

  function profileTunes(tunes) {
    const list = (tunes || []).filter((t) => t && t.embedUrl);
    if (!list.length) return "";
    return `<section class="prof-tunes"><div class="label">My Tunes</div>` + list.map((t) => {
      const h = tuneFrameHeight(t);
      return `<div class="tune-card">
        <iframe class="tune-frame" src="${esc(t.embedUrl)}" title="My Tunes player" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" style="height:${h}px"></iframe>
        <a class="tune-open" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Open in ${esc(tuneSourceLabel(t.source))}</a>
      </div>`;
    }).join("") + `</section>`;
  }
  function profileCrewSlot() {
    const onOther = Boolean(state.overlay && state.overlay.type === "profile" && state.profile && state.profile.user && !state.profile.user.isMe);
    const list = onOther ? (state.profileCrews || []) : ((state.crews && state.crews.mine) || []);
    const inbox = (!onOther && state.crewInbox) || { invites: [], requests: [] };
    let html = `<section class="prof-crew" data-crew-slot>`;
    html += `<div class="row"><div class="grow"><div class="label" style="margin:0">${kIcon("users", "pf-ico")}Crew</div>
      <div class="tiny">${onOther ? "Groups they're part of." : "Tag friends, join a rave group, and see who's in whose crew."}</div></div>`;
    if (!onOther) html += `<button type="button" class="btn sm ghost" data-act="open-groups">See all</button>`;
    html += `</div>`;
    if (!onOther && (inbox.invites || []).length) {
      html += `<div class="notice" style="margin-top:10px">${inbox.invites.length} crew invite${inbox.invites.length === 1 ? "" : "s"} waiting.
        <button type="button" class="btn sm primary" style="margin-top:8px" data-act="open-groups">Review</button></div>`;
    }
    if (!onOther && (inbox.requests || []).length) {
      html += `<div class="tiny" style="margin-top:8px">${inbox.requests.length} join request${inbox.requests.length === 1 ? "" : "s"} for your crews.</div>`;
    }
    html += `<div class="crew-row" style="margin-top:10px">${list.map((c) => crewChip(c)).join("")}`;
    if (!onOther) html += `<button type="button" class="crew-chip add" data-act="create-group"><span class="crew-av emoji">＋</span><span class="crew-chip-name">New crew</span></button>`;
    else if (!list.length) html += `<span class="tiny">Not in a crew yet.</span>`;
    html += `</div></section>`;
    return html;
  }

  function startEditDraft() {
    const me = state.me || {};
    const ht = heightParts(me.heightIn);
    state.editDraft = {
      gender: me.gender || "",
      pronouns: me.pronouns || "",
      sex: me.sex || "",
      interestedIn: (me.interestedIn || []).slice(),
      meetIntent: me.meetIntent || "both",
      vibes: (me.vibes || []).slice(),
      looking: (me.looking || []).slice(),
      hobbies: (me.hobbies || []).slice(),
      kandiTrades: me.kandiTrades || "",
      songs: mySongs(me).slice(),
      artists: myArtists(me).slice(),
    };
    state.songSearch = { q: "", results: [], loading: false, error: "", open: false };
    state.artistSearch = { q: "", results: [], loading: false, error: "" };
    state.drafts.songQuery = "";
    state.drafts.artistQuery = "";
    state.drafts.editName = me.name || "";
    state.drafts.editBio = me.bio || "";
    state.drafts.editAge = me.age != null ? String(me.age) : "";
    state.drafts.editDob = me.dateOfBirth || "";
    state.drafts.editHomeLocation = me.homeLocation || "";
    if (state.cityTyping) state.cityTyping.edit = false;
    state.drafts.editHeightFt = ht.ft;
    state.drafts.editHeightIn = ht.inn;
    state.drafts.editFavoriteArtists = me.favoriteArtists || "";
    state.drafts.editFavoriteFestival = me.favoriteFestival || "";
    state.drafts.editFavoriteVenue = me.favoriteVenue || "";
    state.drafts.editFavoriteHangout = me.favoriteHangout || "";
    state.drafts.editRaveTotem = me.raveTotem || "";
    state.drafts.editYearsRaving = me.yearsRaving || "";
    state.drafts.editInstagram = me.instagram ? "@" + me.instagram : "";
    state.drafts.editFacebook = me.facebook && !String(me.facebook).startsWith("id:") ? me.facebook : (me.facebookUrl || "");
    state.drafts.editSpotify = me.spotifyUrl || (me.spotify ? ("https://open.spotify.com/user/" + me.spotify) : "");
    state.drafts.editCustomHobby = "";
    const tuneUrls = (me.favoriteTunes || []).map((x) => x.url || "");
    for (let i = 0; i < MAX_TUNES; i++) state.drafts["editTune" + i] = tuneUrls[i] || "";
  }

  function collectEditFields() {
    const d = state.editDraft || {};
    const ageRaw = String(state.drafts.editAge || "").trim();
    const age = ageRaw ? Number(ageRaw) : null;
    if (ageRaw && (!Number.isInteger(age) || age < 18 || age > 99)) {
      return { error: "Raveheart is 18+. Enter an age between 18 and 99." };
    }
    const ft = String(state.drafts.editHeightFt || "").trim();
    const inn = String(state.drafts.editHeightIn || "").trim();
    let heightIn = null;
    if (ft || inn) {
      const ftN = Number(ft);
      const inN = Number(inn || "0");
      if (!Number.isInteger(ftN) || ftN < 4 || ftN > 7 || !Number.isInteger(inN) || inN < 0 || inN > 11) {
        return { error: "Pick a height in feet and inches, or leave it blank." };
      }
      heightIn = ftN * 12 + inN;
    }
    const tuneRaw = [];
    for (let i = 0; i < MAX_TUNES; i++) tuneRaw.push(state.drafts["editTune" + i] || "");
    const parsedTunes = parseTuneList(tuneRaw);
    if (parsedTunes.error) {
      return { error: "Each My Tunes link needs to be a Spotify, SoundCloud, or Apple Music track, playlist, or album." };
    }
    const body = {
      name: state.drafts.editName,
      bio: state.drafts.editBio,
      age,
      dateOfBirth: String(state.drafts.editDob || "").trim(),
      homeLocation: String(state.drafts.editHomeLocation || "").trim(),
      gender: d.gender || "",
      pronouns: d.pronouns || "",
      interestedIn: d.interestedIn || [],
      meetIntent: d.meetIntent || "both",
      vibes: d.vibes || [],
      looking: d.looking || [],
      hobbies: d.hobbies || [],
      favoriteArtists: state.drafts.editFavoriteArtists || "",
      favoriteFestival: state.drafts.editFavoriteFestival || "",
      favoriteVenue: state.drafts.editFavoriteVenue || "",
      favoriteHangout: state.drafts.editFavoriteHangout || "",
      kandiTrades: d.kandiTrades || "",
      raveTotem: state.drafts.editRaveTotem || "",
      yearsRaving: state.drafts.editYearsRaving || "",
      heightIn,
      favoriteTunes: parsedTunes.tunes,
      songs: (d.songs || []).slice(0, MAX_SONGS),
      instagram: String(state.drafts.editInstagram || "").trim(),
      facebook: String(state.drafts.editFacebook || "").trim(),
      spotify: String(state.drafts.editSpotify || "").trim(),
      topArtists: (d.artists || []).slice(0, MAX_ARTISTS),
    };
    // Utah-only: changing home location to somewhere outside Utah is refused (saving the same location is fine).
    if (body.homeLocation && body.homeLocation !== String((state.me && state.me.homeLocation) || "").trim() && window.RaveCities && window.RaveCities.utahCheck) {
      const u = window.RaveCities.utahCheck(cityIndex, body.homeLocation);
      if (u.status === "not_utah") return { error: window.RaveCities.UTAH_ONLY_MESSAGE };
    }
    const socialErr = socialFieldError("instagram", body.instagram) || socialFieldError("facebook", body.facebook) || socialFieldError("spotify", body.spotify);
    if (socialErr) return { error: socialErr };
    return { body, parsedTunes };
  }

  // Light client check + preview links; the server re-validates and stores only a clean handle.
  function socialHandle(kind, raw) {
    const s = String(raw || "").trim();
    if (!s) return "";
    if (kind === "spotify") {
      const uri = s.match(/^spotify:user:([A-Za-z0-9._-]+)$/i);
      if (uri) return uri[1];
      if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s)) return null;
      if (!s.includes("/") && !/^https?:/i.test(s) && !/^spotify:/i.test(s)) return null;
      let u; try { u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); } catch (_) { return null; }
      if (!/^(open|play)\.spotify\.com$/i.test(u.hostname)) return null;
      const parts = u.pathname.split("/").filter(Boolean);
      if ((parts[0] || "").toLowerCase() !== "user" || !parts[1]) return null;
      return /^[A-Za-z0-9._-]{2,80}$/.test(parts[1]) ? parts[1] : null;
    }
    const hosts = kind === "instagram" ? /^(www\.|m\.)?(instagram\.com|instagr\.am)$/i : /^(www\.|m\.|web\.|mbasic\.)?(facebook\.com|fb\.com)$/i;
    if (/^[a-z][a-z0-9+.-]*:/i.test(s) || s.includes("/") || /\.(com|net|org|am|co|io|me|app|link)$/i.test(s)) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https?:\/\//i.test(s)) return null;
      let u; try { u = new URL(/^https?:\/\//i.test(s) ? s : "https://" + s); } catch (_) { return null; }
      if (!hosts.test(u.hostname)) return null;
      const first = u.pathname.split("/").filter(Boolean)[0] || "";
      if (kind === "facebook" && first.toLowerCase() === "profile.php") { const id = u.searchParams.get("id") || ""; return /^\d{3,20}$/.test(id) ? "id:" + id : null; }
      return socialHandle(kind, first);
    }
    const h = s.replace(/^@+/, "").toLowerCase();
    if (kind === "instagram") return /^[a-z0-9._]{1,30}$/.test(h) ? h : null;
    if (/^\d{5,20}$/.test(h)) return "id:" + h;
    return /^[a-z0-9.]{3,50}$/.test(h) ? h : null;
  }
  function socialFieldError(kind, raw) {
    if (socialHandle(kind, raw) !== null) return "";
    if (kind === "instagram") return "Instagram must be your @handle or an instagram.com profile link.";
    if (kind === "spotify") return "Spotify must be your profile link (open.spotify.com/user/…) or a spotify:user: link.";
    return "Facebook must be your username or a facebook.com profile link.";
  }
  function socialLinksHtml(p, opts) {
    opts = opts || {};
    const ig = p.instagramUrl || (p.instagram ? "https://www.instagram.com/" + p.instagram + "/" : "");
    const fb = p.facebookUrl || (p.facebook ? (String(p.facebook).startsWith("id:") ? "https://www.facebook.com/profile.php?id=" + String(p.facebook).slice(3) : "https://www.facebook.com/" + p.facebook) : "");
    const sp = p.spotifyUrl || (p.spotify ? "https://open.spotify.com/user/" + encodeURIComponent(p.spotify) : "");
    const safe = (u, re) => { try { const x = new URL(u); return x.protocol === "https:" && re.test(x.hostname) ? x.toString() : ""; } catch (_) { return ""; } };
    const igU = safe(ig, /^(www\.)?instagram\.com$/i);
    const fbU = safe(fb, /^(www\.)?facebook\.com$/i);
    const spU = safe(sp, /^(open|play)\.spotify\.com$/i);
    if (!igU && !fbU && !spU) return "";
    const compact = Boolean(opts.compact);
    const igIcon = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.4" cy="6.6" r="1.3" fill="currentColor"/></svg>`;
    const fbIcon = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.9.3-1.5 1.6-1.5h1.6V4.4c-.3 0-1.2-.1-2.3-.1-2.3 0-3.9 1.4-3.9 4v2.2H7.9v3h2.6V21h3z"/></svg>`;
    const spIcon = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.52 17.34c-.24.36-.66.48-1.02.24-2.82-1.74-6.36-2.1-10.56-1.14-.42.12-.78-.18-.9-.54-.12-.42.18-.78.54-.9 4.56-1.02 8.52-.6 11.64 1.32.42.18.48.66.3 1.02zm1.44-3.18c-.3.42-.84.54-1.26.24-3.24-1.98-8.16-2.58-11.94-1.38-.48.12-.96-.18-1.08-.66-.12-.48.18-.96.66-1.08 4.32-1.32 9.72-.66 13.38 1.62.36.18.54.78.24 1.26zm.12-3.3C15.24 8.4 8.82 8.16 5.16 9.3c-.6.18-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.54.3.72 1.02.42 1.56-.3.48-1.02.66-1.56.36z"/></svg>`;
    const btn = (cls, url, label, icon, text) =>
      `<a class="social-btn ${cls}${compact ? " icon-only" : ""}" href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(label)}">${icon}${compact ? "" : `<span>${esc(text)}</span>`}</a>`;
    return `<div class="social-links${compact ? " compact" : ""}">${igU ? btn("ig", igU, "Open " + (p.name || "their") + "'s Instagram", igIcon, "@" + (p.instagram || "")) : ""}${spU ? btn("sp", spU, "Open " + (p.name || "their") + "'s Spotify", spIcon, "Spotify") : ""}${fbU && !compact ? btn("fb", fbU, "Open " + (p.name || "their") + "'s Facebook", fbIcon, (p.facebook && !String(p.facebook).startsWith("id:") ? p.facebook : "Facebook")) : ""}</div>`;
  }

  function draftPreviewUser() {
    const collected = collectEditFields();
    if (collected.error) return collected;
    const me = state.me || {};
    const soc = state.profile && state.profile.user && Number(state.profile.user.id) === Number(me.id) ? state.profile.user : me;
    const b = collected.body;
    const preview = Object.assign({}, me, b, {
      name: String(b.name || "").trim() || me.name,
      photos: me.photos || [],
      username: me.username,
      id: me.id,
      followerCount: soc.followerCount,
      followingCount: soc.followingCount,
      upcomingShows: me.upcomingShows || soc.upcomingShows,
      upcomingHidden: me.showUpcoming === false,
      showUpcoming: me.showUpcoming,
      favoriteTunes: b.favoriteTunes,
      instagram: socialHandle("instagram", b.instagram) || "",
      instagramUrl: "",
      facebook: socialHandle("facebook", b.facebook) || "",
      facebookUrl: "",
      spotify: socialHandle("spotify", b.spotify) || "",
      spotifyUrl: "",
      topArtists: b.topArtists || [],
    });
    return { user: preview };
  }

  // Any-size video: shrink it in the app (public/video-prep.js) while the user writes the caption.
  function videoPrepText(job) {
    if (!job) return "";
    if (job.phase === "uploading") return `Uploading video ${job.uploadPct || 0}%…`;
    if (job.phase === "error") return job.error || "Couldn't get that video ready.";
    if (job.phase === "ready") {
      const r = job.result || {};
      return "Video ready ✓" + (r.trimmed ? " (first 60 seconds)" : "");
    }
    return `Getting your video ready… ${job.pct || 0}% · keep Raveheart open`;
  }
  function paintVideoPrep(job) {
    document.querySelectorAll(".video-prep").forEach((node) => {
      node.textContent = videoPrepText(job);
      node.classList.toggle("err", job.phase === "error");
    });
  }
  function startVideoPrep(file, maxSeconds, meta, onReady) {
    const KV = window.KandiVideo;
    const job = { file, pct: 0, phase: "prep", error: "", result: null, uploadPct: 0, ctrl: typeof AbortController !== "undefined" ? new AbortController() : null };
    if (!KV) {
      job.phase = "ready";
      job.result = { file, poster: null, trimmed: false };
      job.promise = Promise.resolve(job.result);
      return job;
    }
    job.promise = KV.prepare(file, {
      maxSeconds,
      meta: meta || undefined,
      maxBytes: MAX_VIDEO_BYTES,
      signal: job.ctrl ? job.ctrl.signal : undefined,
      onProgress: (pct) => { if (job.phase === "prep") { job.pct = pct; paintVideoPrep(job); } },
    }).then((r) => {
      job.result = r;
      job.phase = "ready";
      if (r && onReady) { try { onReady(r); } catch (_) {} }
      paintVideoPrep(job);
      if (r && r.noAudio && r.transcoded) toast("Heads up: this phone couldn't keep the sound on that video.", "warn");
      return r;
    }, (err) => {
      if (err && err.name === "AbortError") { job.phase = "cancelled"; return null; }
      job.phase = "error";
      job.error = (err && err.message) || "Couldn't get that video ready. Try another one.";
      paintVideoPrep(job);
      toast(job.error, "err");
      throw err;
    });
    job.promise.catch(() => {});
    return job;
  }
  function cancelVideoPrep(job) {
    if (job && job.phase === "prep" && job.ctrl) { try { job.ctrl.abort(); } catch (_) {} }
  }
  async function awaitVideoPrep(job) {
    if (!job) return null;
    if (job.result) return job.result;
    paintVideoPrep(job);
    const r = await job.promise;
    if (!r) throw new Error("Video was removed.");
    return r;
  }

  function clearComposerMedia() {
    const media = state.composerMedia || {};
    cancelVideoPrep(media.prep);
    (media.previews || []).forEach((u) => {
      if (u && String(u).startsWith("blob:")) { try { URL.revokeObjectURL(u); } catch (_) {} }
    });
    state.composerMedia = { photos: [], video: null, poster: null, previews: [] };
    state.drafts.postFile = null;
    state.drafts.postPreview = "";
  }

  function readVideoMeta(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error("Choose a short video."));
      if (file.size > MAX_VIDEO_BYTES) return reject(new Error("That video is over 50 MB. Try a shorter clip."));
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("playsinline", "");
      let done = false;
      const finish = (err, meta) => {
        if (done) return;
        done = true;
        if (err) {
          try { URL.revokeObjectURL(url); } catch (_) {}
          reject(err);
        } else {
          resolve(meta);
        }
      };
      const capture = () => {
        const duration = v.duration;
        if (Number.isFinite(duration) && duration > MAX_VIDEO_SECONDS + 0.5) {
          finish(new Error("Videos can be up to 60 seconds."));
          return;
        }
        try {
          const canvas = document.createElement("canvas");
          const w = v.videoWidth || 640;
          const h = v.videoHeight || 360;
          canvas.width = w;
          canvas.height = h;
          canvas.getContext("2d").drawImage(v, 0, 0, w, h);
          canvas.toBlob((blob) => {
            const preview = canvas.toDataURL("image/jpeg", 0.85);
            try { URL.revokeObjectURL(url); } catch (_) {}
            finish(null, { duration, poster: blob, preview });
          }, "image/jpeg", 0.85);
        } catch (_) {
          try { URL.revokeObjectURL(url); } catch (e) {}
          finish(null, { duration, poster: null, preview: "" });
        }
      };
      v.onloadeddata = () => {
        const t = Math.min(0.15, (v.duration && Number.isFinite(v.duration) ? v.duration : 1) / 4);
        try { v.currentTime = t; } catch (_) { capture(); }
      };
      v.onseeked = capture;
      v.onerror = () => finish(new Error("Couldn't read that video."));
      setTimeout(() => { if (!done) finish(new Error("Couldn't read that video.")); }, 8000);
      v.src = url;
    });
  }

  function findPost(id) {
    const lists = [state.homePosts || [], (state.profile && state.profile.posts) || [], state.openPost ? [state.openPost] : []];
    for (const list of lists) {
      const found = list.find((p) => String(p.id) === String(id));
      if (found) return found;
    }
    return null;
  }

  function findEvent(id) {
    const fromKnown = state.knownEvents && state.knownEvents[String(id)];
    if (fromKnown) return fromKnown;
    const fromList = (state.events || []).concat(state.adminEvents || []).find((x) => String(x.id) === String(id));
    if (fromList) return fromList;
    const fromUpcoming = []
      .concat((state.me && state.me.upcomingShows) || [])
      .concat((state.profile && (state.profile.upcomingShows || (state.profile.user && state.profile.user.upcomingShows))) || [])
      .find((x) => x && String(x.id) === String(id));
    if (fromUpcoming) {
      const going = Boolean(state.me && (state.me.events || []).map(String).includes(String(id)));
      return Object.assign({ going: [], color: "linear-gradient(135deg,#1a0a00,#ff5c00)", imGoing: going, category: "", artists: [], imageUrl: "", ageLimit: "" }, fromUpcoming);
    }
    const lists = [state.homePosts || [], (state.profile && state.profile.posts) || [], state.openPost ? [state.openPost] : []];
    for (const list of lists) {
      for (const p of list) {
        if (p.event && String(p.event.id) === String(id)) {
          return Object.assign({
            going: [],
            color: "linear-gradient(135deg,#1a0a00,#ff5c00)",
            imGoing: false,
            category: "",
            artists: [],
            imageUrl: "",
            ageLimit: "",
            city: p.event.city || "",
            venue: p.event.venue || "",
          }, p.event);
        }
      }
    }
    return null;
  }

  function viewerMediaOf(p) {
    return (mediaOf(p) || []).filter((m) => m && ((m.type === "video" && m.url) || (m.type === "file" && m.url) || m.gradient || m.emoji));
  }
  function viewerIndexFor(p, match) {
    const items = viewerMediaOf(p);
    if (match && match.url) {
      const i = items.findIndex((m) => m.url === match.url);
      if (i >= 0) return i;
    }
    return items.length ? 0 : -1;
  }
  function openPhotoViewer(person, index) {
    const items = viewerMediaOf(person).map((m) => ({
      type: (m.type === "video" && m.url) ? "video" : ((m.type === "file" && m.url) ? "file" : "emoji"),
      url: m.url || "",
      poster: m.poster || "",
      gradient: m.gradient || "",
      emoji: m.emoji || "",
      caption: m.caption || "",
    }));
    if (!items.length) return;
    const i = Math.max(0, Math.min(items.length - 1, Number(index) || 0));
    try { stopVideo(); } catch (_) {}
    const meId = state.me && state.me.id;
    state.photoViewer = { items, index: i, userId: person && person.id && Number(person.id) !== Number(meId) ? Number(person.id) : null };
    render();
  }
  function closePhotoViewer() {
    if (!state.photoViewer) return;
    state.photoViewer = null;
    render();
  }
  function photoViewerSlideHtml(item) {
    if (!item) return "";
    if (item.type === "video" && item.url) {
      return `<video class="mv-media" src="${esc(mediaUrl(item.url))}"${item.poster ? ` poster="${esc(mediaUrl(item.poster, 1080))}"` : ""} playsinline webkit-playsinline controls preload="auto" autoplay></video>`;
    }
    if (item.type === "file" && item.url) {
      return `<img class="mv-media" src="${esc(mediaUrl(item.url, 1600))}" alt="">`;
    }
    const g = item.gradient || "linear-gradient(160deg,#111,#ff5c00)";
    return `<div class="mv-media mv-emoji" style="background:${esc(g)}"><span>${esc(item.emoji || "")}</span></div>`;
  }
  // TAKE IT DOWN Act entry point: opens the public request form with this item filled in.
  function ncImageLink(ref) {
    return `<a class="nc-image-link" data-testid="nc-image-link" href="/report-image?ref=${encodeURIComponent(ref || "")}">Report an image shared without consent <span aria-hidden="true">›</span></a>`;
  }
  function photoViewerHtml() {
    const pv = state.photoViewer;
    if (!pv || !pv.items || !pv.items.length) return "";
    const i = pv.index || 0;
    const item = pv.items[i];
    const n = pv.items.length;
    return `<div class="media-viewer" data-photo-viewer="1" role="dialog" aria-modal="true" aria-label="Photo viewer">
      <button type="button" class="icon-btn mv-close" data-act="photo-view-close" aria-label="Close">✕</button>
      ${pv.userId && item && item.type !== "emoji" ? `<button type="button" class="btn sm ghost mv-report" data-act="report-photo" aria-label="Report this photo">Report photo</button>` : ""}
      ${n > 1 ? `<div class="mv-counter" aria-live="polite">${i + 1} / ${n}</div>` : ""}
      <div class="mv-stage">
        <div class="mv-frame">${photoViewerSlideHtml(item)}</div>
      </div>
    </div>`;
  }
  function photoViewerPerson(src, userId) {
    if (src === "discover") return state.feed && state.feed[0];
    if (src === "preview") {
      try {
        const built = draftPreviewUser();
        return (built && built.user) || state.me;
      } catch (_) { return state.me; }
    }
    if (src === "me") return state.me;
    if (src === "profile" && state.profile && state.profile.user) return state.profile.user;
    const id = userId != null ? String(userId) : "";
    if (id && state.profile && state.profile.user && String(state.profile.user.id) === id) return state.profile.user;
    if (id && state.me && String(state.me.id) === id) return state.me;
    if (state.feed && state.feed[0] && String(state.feed[0].id) === id) return state.feed[0];
    return state.me;
  }

  function profilePhotoStrip(photos, keyPrefix, viewOpts) {
    const list = (photos || []).filter(Boolean);
    if (!list.length) return "";
    const src = viewOpts && viewOpts.src;
    const editTap = Boolean(viewOpts && viewOpts.editTap);
    const open = (i) => editTap ? ` data-act="ie-open" data-id="photos"` : (src ? ` data-act="photo-view" data-src="${esc(src)}" data-id="${i}"` : "");
    let vi = 0;
    return `<div class="photo-strip" aria-label="Photos and videos">` + list.map((ph, i) => {
      if (ph.type === "video" && ph.url) {
        if (src) {
          const bg = ph.poster ? `background-image:url('${esc(mediaUrl(ph.poster, 480))}')` : "background:#111";
          return `<button type="button" class="vid-tile photo-strip-item" style="${bg}"${open(i)} aria-label="Play video">
            <span class="vid-badge" aria-hidden="true">${kIcon("play")}</span>
            ${ph.duration ? `<span class="vid-dur" aria-hidden="true">${fmtDur(ph.duration)}</span>` : ""}
          </button>`;
        }
        return videoTileHtml(ph, (keyPrefix || "ps") + "-s" + (vi++), { cls: "photo-strip-item" });
      }
      if (ph.type === "file" && ph.url) return `<button type="button" class="photo-strip-item"${open(i)} ${lazyBg(ph.url, 320)} aria-label="${editTap ? "Edit photos" : "View photo"}"></button>`;
      const bg = ph.gradient ? `background:${esc(ph.gradient)}` : "background:#141414";
      return `<button type="button" class="photo-strip-item"${open(i)} style="${bg}" aria-label="View photo"><span>${esc(ph.emoji || "")}</span></button>`;
    }).join("") + `</div>`;
  }

  function profileFact(label, value) {
    if (!value) return "";
    return `<div class="prof-fact"><div class="label">${esc(label)}</div><div class="prof-fact-val">${esc(value)}</div></div>`;
  }

  function profileDetails(p, compact) {
    if (!p) return "";
    const chips = [];
    if (p.age) chips.push(`<span class="chip soft">${esc(p.age)}</span>`);
    if (meetIntentChip(p)) chips.push(meetIntentChip(p));
    if (p.gender) chips.push(`<span class="chip soft">${esc(genderLabel(p.gender))}</span>`);
    if (p.pronouns) chips.push(`<span class="chip soft">${esc(p.pronouns)}</span>`);
    const height = formatHeight(p.heightIn);
    if (height) chips.push(`<span class="chip soft">${esc(height)}</span>`);
    (p.hobbies || []).forEach((h) => chips.push(`<span class="chip soft">${esc(h)}</span>`));
    const looking = lookingLabels(p.looking).join(", ");
    const interested = (p.interestedIn || []).map((id) => INTERESTED_LABEL[id] || id).join(", ");
    const trades = p.kandiTrades ? (KANDI_TRADES_LABEL[p.kandiTrades] || p.kandiTrades) : "";
    let html = "";
    if (chips.length) html += `<div class="chips prof-chips">${chips.join("")}</div>`;
    html += `<div class="prof-facts">`;
    html += profileFact("Interested in", interested);
    html += profileFact("Looking for", meetIntentLabel(p.meetIntent) || "");
    html += profileFact("Open to", looking);
    html += profileFact("Hobbies", (p.hobbies || []).join(", "));
    html += profileFact("Favorite artists / DJs", p.favoriteArtists);
    html += profileFact("Favorite festival or show", p.favoriteFestival);
    html += profileFact("Favorite venue", p.favoriteVenue);
    html += profileFact("Favorite hangout", p.favoriteHangout);
    html += profileFact("Kandi trades", trades);
    html += profileFact("Rave totem", p.raveTotem);
    html += profileFact("Years raving", p.yearsRaving ? (String(p.yearsRaving).match(/year/i) ? p.yearsRaving : p.yearsRaving + " years") : "");
    html += `</div>`;
    if (!compact) {
      (p.prompts || []).forEach((pr) => {
        html += `<div class="prompt" style="padding-bottom:20px;margin-top:12px"><div class="q">${esc(pr.q)}</div><div class="a" style="font-size:18px">${esc(pr.a)}</div></div>`;
      });
    }
    return html;
  }

  function gridTile(post) {
    const play = post.videoUrl ? `<span class="grid-play" aria-hidden="true">▶</span>` : "";
    const src = post.posterUrl || post.photoUrl || ((post.photoUrls || [])[0]);
    if (src) {
      return `<button type="button" class="grid-tile" ${lazyBg(src, 320)} data-act="open-post" data-id="${post.id}" aria-label="Open post">${play}</button>`;
    }
    const txt = post.caption || (post.event && post.event.name) || "Post";
    return `<button type="button" class="grid-tile" data-act="open-post" data-id="${post.id}" aria-label="Open post"><span class="txt">${esc(String(txt).slice(0, 80))}</span></button>`;
  }

  function postGrid(posts, emptyText) {
    if (!posts || !posts.length) return `<div class="empty">${emptyText}</div>`;
    return `<div class="post-grid">` + posts.map(gridTile).join("") + `</div>`;
  }

  function storyRingWrap(inner, user, size) {
    const id = user && user.id != null ? String(user.id) : "";
    const sz = size || "lg";
    if (!user || !userHasStory(user.id)) {
      return `<div class="avatar-ring avatar-ring-${sz}" data-story-ring data-user-id="${esc(id)}">${inner}</div>`;
    }
    const ring = storyRingFor(user.id);
    const unseen = ring ? (ring.unseen !== false && !(ring.user && ring.user.isMe)) : true;
    return `<button type="button" class="avatar-ring avatar-ring-${sz} av-story-ring${unseen ? "" : " seen"}" data-story-ring data-user-id="${esc(id)}" data-act="open-story" data-id="${esc(id)}" aria-label="View story">${inner}</button>`;
  }

  function postsToolbar(posts) {
    const view = state.profilePostView === "list" ? "list" : "grid";
    const n = (posts || []).length;
    const count = n ? (n === 1 ? "1 post" : n + " posts") : "No posts yet";
    return `<div class="posts-toolbar">
      <div class="posts-heading"><div class="label" style="margin:0">${kIcon("grid", "pf-ico")}Posts</div><div class="tiny">${esc(count)}</div></div>
      <div class="post-view-toggle" role="group" aria-label="Post layout">
        <button type="button" class="${view === "grid" ? "on" : ""}" data-act="post-view" data-id="grid" aria-label="Grid view" aria-pressed="${view === "grid" ? "true" : "false"}">▦</button>
        <button type="button" class="${view === "list" ? "on" : ""}" data-act="post-view" data-id="list" aria-label="List view" aria-pressed="${view === "list" ? "true" : "false"}">☰</button>
      </div>
    </div>`;
  }

  function profilePosts(posts, isMe) {
    const list = posts || [];
    const empty = isMe
      ? "No posts yet. Tap New post to share a photo, a video, or a rave you're going to — just like a regular feed post."
      : "No posts yet.";
    const toolbar = postsToolbar(list);
    if (!list.length) return toolbar + `<div class="empty pf-empty"><p class="tiny">${empty}</p></div>`;
    if (state.profilePostView === "list") {
      return toolbar + `<div class="profile-feed">` + list.map(postCard).join("") + `</div>`;
    }
    return toolbar + postGrid(list, empty);
  }

  // ---- Profile page: one scrolling page of clearly labeled sections (shared by You, other people, and the edit preview) ----
  function pfSection(id, title, bodyHtml, opts) {
    if (!bodyHtml) return "";
    opts = opts || {};
    const icon = opts.icon ? kIcon(opts.icon, "pf-ico") : "";
    const head = title
      ? `<div class="pf-head"><h3 class="pf-title">${icon}<span>${esc(title)}</span></h3>${opts.action || ""}</div>`
      : "";
    return `<section class="pf-sec" id="pf-${esc(id)}" data-pf="${esc(id)}">${head}${bodyHtml}</section>`;
  }

  function pfEmpty(icon, text, btnLabel, act, actId) {
    const btn = btnLabel
      ? `<button type="button" class="btn sm ghost" data-act="${esc(act || "")}"${actId != null ? ` data-id="${esc(actId)}"` : ""}>${esc(btnLabel)}</button>`
      : "";
    return `<div class="pf-empty">${icon ? kIcon(icon, "pf-empty-ico") : ""}<p class="tiny">${esc(text)}</p>${btn}</div>`;
  }

  function profileCoverPhoto(p) {
    const media = mediaOf(p) || [];
    const file = media.find((m) => m && m.type === "file" && m.url);
    if (file) return file;
    const av = mainPhotoOf(p);
    if (av && av.type === "file" && av.url) return av;
    return av || null;
  }

  function profileAboutBody(p, isMe) {
    const chips = [];
    if (p.gender) chips.push(`<span class="chip soft">${esc(genderLabel(p.gender))}</span>`);
    const height = formatHeight(p.heightIn);
    if (height) chips.push(`<span class="chip soft">${esc(height)}</span>`);
    (p.hobbies || []).forEach((h) => chips.push(`<span class="chip soft">${esc(h)}</span>`));
    const looking = lookingLabels(p.looking).join(", ");
    const interested = (p.interestedIn || []).map((id) => INTERESTED_LABEL[id] || id).join(", ");
    const trades = p.kandiTrades ? (KANDI_TRADES_LABEL[p.kandiTrades] || p.kandiTrades) : "";
    const years = p.yearsRaving ? (String(p.yearsRaving).match(/year/i) ? p.yearsRaving : p.yearsRaving + " years") : "";
    const facts = [
      profileFact("Looking for", p.meetIntent === "both" ? "Friends and dating" : (meetIntentLabel(p.meetIntent) || "")),
      profileFact("Interested in", interested),
      profileFact("Open to", looking),
      profileFact("Years raving", years),
      profileFact("Kandi trades", trades),
      profileFact("Rave totem", p.raveTotem),
      profileFact("Favorite artists / DJs", p.favoriteArtists),
      profileFact("Favorite festival or show", p.favoriteFestival),
      profileFact("Favorite venue", p.favoriteVenue),
      profileFact("Favorite hangout", p.favoriteHangout),
    ].join("");
    let html = "";
    if (p.bio) html += `<p class="prof-bio">${esc(p.bio)}</p>`;
    else if (isMe) html += `<p class="muted prof-bio">${navV2() ? "No bio yet." : "No bio yet. Tap Edit profile to add one."}</p>`;
    if (navV2()) {
      // One list of short lines instead of a grid of tiny uppercase labels.
      const lines = [
        ["Looking for", p.meetIntent === "both" ? "Friends and dating" : (meetIntentLabel(p.meetIntent) || "")],
        ["Interested in", interested], ["Open to", looking], ["Raving", years], ["Kandi", trades], ["Totem", p.raveTotem],
        ["Artists", p.favoriteArtists], ["Favorite show", p.favoriteFestival], ["Venue", p.favoriteVenue], ["Hangout", p.favoriteHangout],
      ].filter((x) => x[1]);
      if (chips.length) html += `<div class="chips prof-chips">${chips.join("")}</div>`;
      if (lines.length) html += `<div class="pf-lines prof-facts">${lines.map((x) => `<div class="pf-line"><span class="pf-line-k">${esc(x[0])}</span><span class="pf-line-v">${esc(x[1])}</span></div>`).join("")}</div>`;
      html += socialLinksHtml(p);
    } else {
    if (chips.length) html += `<div class="chips prof-chips">${chips.join("")}</div>`;
    if (facts) html += `<div class="prof-facts">${facts}</div>`;
    }
    (p.prompts || []).forEach((pr) => {
      if (!pr || !pr.q || !pr.a) return;
      html += `<div class="prompt pf-prompt"><div class="q">${esc(pr.q)}</div><div class="a">${esc(pr.a)}</div></div>`;
    });
    return html;
  }

  // ---- Inline profile editing on your own profile (Boston, Dec 15 2026) ----
  // Tap a field on your own profile to edit it right there, with Save / Cancel for that field.
  // Every save goes through the same PUT /api/me (or photo) endpoints and the same checks as Edit Profile.
  // The full Edit Profile screen stays reachable as a fallback.
  const IE_LABELS = {
    name: "Name", age: "Age", dob: "Birthday", pronouns: "Pronouns", city: "Home city", bio: "Bio",
    details: "Gender, height and hobbies", genres: "Genre badges", lookingFor: "Looking for", interested: "Interested in",
    openTo: "Open to", years: "Years raving", trades: "Kandi trades", totem: "Rave totem", artistsText: "Favorite artists / DJs",
    festival: "Favorite festival or show", venue: "Favorite venue", hangout: "Favorite hangout", prompts: "Prompts",
    photos: "Photos & videos", songs: "My songs", topArtists: "Top artists", tunes: "My Tunes", socials: "Socials",
  };
  const IE_TEXT = {
    name: { draft: "editName", key: "name", max: 40 },
    bio: { draft: "editBio", key: "bio", area: true, max: 500, ph: "A little about you..." },
    years: { draft: "editYearsRaving", key: "yearsRaving", max: 40, ph: "e.g. 6" },
    totem: { draft: "editRaveTotem", key: "raveTotem", max: 160, ph: "How do people find you in the crowd?" },
    artistsText: { draft: "editFavoriteArtists", key: "favoriteArtists", max: 200, ph: "Who do you play on repeat?" },
    festival: { draft: "editFavoriteFestival", key: "favoriteFestival", max: 120, ph: "e.g. Das Energi, CRSSD" },
    venue: { draft: "editFavoriteVenue", key: "favoriteVenue", max: 120, ph: "e.g. The Great Saltair, Soundwell" },
    hangout: { draft: "editFavoriteHangout", key: "favoriteHangout", max: 120, ph: "Where do you post up?" },
  };

  function ieActive() { return state.inlineEdit || null; }
  function ieIsOpen(field) { const ie = ieActive(); return Boolean(ie && ie.field === field); }
  function ieSaved(field) {
    return state.inlineSaved && state.inlineSaved.field === field ? ' <span class="ie-saved" role="status">Saved ✓</span>' : "";
  }
  // Only your own profile page (You tab, or your own profile opened as an overlay). Never the "as others see it" preview.
  function ieOwnPageShown() {
    if (!state.me || state.view !== "app") return false;
    if (state.overlay) return state.overlay.type === "profile" && state.profile && state.profile.user && Boolean(state.profile.user.isMe);
    return state.tab === "you";
  }
  function ieHit(field, inner, opts) {
    opts = opts || {};
    const label = "Edit " + (IE_LABELS[field] || field).toLowerCase();
    return '<div class="ie-hit' + (opts.cls ? " " + opts.cls : "") + '" role="button" tabindex="0" data-act="ie-open" data-id="' + esc(field) + '" aria-label="' + esc(label) + '">' +
      '<div class="ie-hit-body">' + inner + "</div>" + '<span class="ie-pencil" aria-hidden="true">✎</span></div>' + ieSaved(field);
  }
  function ieAdd(field, text) {
    return '<div class="ie-hit ie-add" role="button" tabindex="0" data-act="ie-open" data-id="' + esc(field) + '"><span class="ie-add-txt">+ ' + esc(text) + "</span></div>" + ieSaved(field);
  }
  function ieActions(field, saveLabel) {
    const ie = ieActive() || {};
    return '<div class="ie-actions">' +
      (field === "photos" ? "" : '<button type="button" class="btn sm primary" data-act="ie-save" data-id="' + esc(field) + '"' + (ie.saving ? " disabled" : "") + ">" + esc(ie.saving ? "Saving…" : (saveLabel || "Save")) + "</button>") +
      '<button type="button" class="btn sm ghost" data-act="ie-cancel" data-id="' + esc(field) + '">' + (field === "photos" ? "Done" : "Cancel") + "</button></div>";
  }
  function ieWrap(field, body) {
    const ie = ieActive() || {};
    return '<div class="ie-editor" data-ie-editor="' + esc(field) + '" role="group" aria-label="Edit ' + esc(IE_LABELS[field] || field) + '">' +
      '<div class="ie-title">' + esc(IE_LABELS[field] || field) + "</div>" + body +
      (ie.err && ie.field === field ? '<div class="err ie-err" role="alert">' + esc(ie.err) + "</div>" : "") +
      ieActions(field) + "</div>";
  }
  function ieChips(items, selected, act, single) {
    const isOn = (id) => single ? String(selected == null ? "" : selected) === String(id) : (Array.isArray(selected) && selected.includes(id));
    return '<div class="chips">' + items.map((it) => {
      const id = typeof it === "string" ? it : it.id;
      const lab = typeof it === "string" ? it : it.label;
      return '<button type="button" class="chip' + (isOn(id) ? " on" : "") + '" data-act="' + act + '" data-id="' + esc(id) + '">' + esc(lab) + "</button>";
    }).join("") + "</div>";
  }
  function iePromptsEditor() {
    const ie = ieActive() || {};
    const list = ie.prompts || [];
    let html = "";
    list.forEach((pr, i) => {
      html += '<div class="prompt ie-prompt"><div class="q">' + esc(pr.q) + "</div>" +
        '<textarea data-field="iePromptAns' + i + '" maxlength="300" aria-label="Answer: ' + esc(pr.q) + '" placeholder="Your answer...">' + esc(state.drafts["iePromptAns" + i] != null ? state.drafts["iePromptAns" + i] : (pr.a || "")) + "</textarea>" +
        '<button type="button" class="tiny ie-remove" data-act="ie-prompt-remove" data-i="' + i + '">Remove</button></div>';
    });
    if (list.length < 3) {
      const avail = PROMPT_BANK.filter((q) => !list.some((x) => x.id === q.id));
      html += '<div class="label" style="margin-top:8px">' + (list.length ? "Add another prompt" : "Pick a prompt") + "</div>";
      html += '<div class="chips">' + avail.map((q) => '<button type="button" class="chip' + (ie.promptQ === q.id ? " on" : "") + '" data-act="ie-prompt-pick" data-id="' + esc(q.id) + '">' + esc(q.q) + "</button>").join("") + "</div>";
      if (ie.promptQ) {
        html += '<textarea data-field="iePromptA" maxlength="300" aria-label="Your answer" placeholder="Your answer..." style="margin-top:10px">' + esc(state.drafts.iePromptA || "") + "</textarea>" +
          '<button type="button" class="btn sm ghost" style="margin-top:8px" data-act="ie-prompt-add">Add this prompt</button>';
      }
    }
    return html;
  }
  function ieEditor(field) {
    const d = state.editDraft || {};
    const dr = state.drafts;
    let body = "";
    if (IE_TEXT[field]) {
      const t = IE_TEXT[field];
      const v = esc(dr[t.draft] || "");
      body = t.area
        ? '<textarea data-field="' + t.draft + '" maxlength="' + t.max + '" aria-label="' + esc(IE_LABELS[field]) + '" placeholder="' + esc(t.ph || "") + '">' + v + "</textarea>"
        : '<input data-field="' + t.draft + '" maxlength="' + t.max + '" aria-label="' + esc(IE_LABELS[field]) + '" placeholder="' + esc(t.ph || "") + '" value="' + v + '" />';
    } else if (field === "age") {
      body = '<input data-field="editAge" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" aria-label="Age (18+)" placeholder="Age" value="' + esc(dr.editAge || "") + '" />' +
        '<p class="tiny">Raveheart is 18+.</p>';
    } else if (field === "dob") {
      body = '<input data-field="editDob" type="date" aria-label="Birthday" value="' + esc(dr.editDob || "") + '" /><p class="tiny">Used to confirm you\'re 18+. Only you can see your birthday.</p>';
    } else if (field === "city") {
      body = '<span class="utah-hint" data-testid="utah-hint">Utah only</span>' + cityPickerHtml("edit");
    } else if (field === "pronouns") {
      body = ieChips(PRONOUNS.map((x) => ({ id: x, label: x })), d.pronouns, "edit-set-pronouns", true);
    } else if (field === "details") {
      const ft = dr.editHeightFt || "";
      const inn = dr.editHeightIn || "";
      const ftOpts = ["", "4", "5", "6", "7"].map((v) => '<option value="' + v + '"' + (ft === v ? " selected" : "") + ">" + (v ? v + " ft" : "—") + "</option>").join("");
      const inOpts = [""].concat(["0","1","2","3","4","5","6","7","8","9","10","11"]).map((v) => '<option value="' + v + '"' + (inn === v ? " selected" : "") + ">" + (v === "" ? "—" : v + " in") + "</option>").join("");
      const hobbySet = Array.from(new Set(HOBBIES.concat(d.hobbies || [])));
      body = '<div class="label">Gender</div>' + ieChips(GENDERS, d.gender, "edit-set-gender", true) +
        '<div class="label" style="margin-top:14px">Height</div><div class="row height-row"><select data-field="editHeightFt" aria-label="Height in feet">' + ftOpts + "</select>" +
        '<select data-field="editHeightIn" aria-label="Height in inches">' + inOpts + "</select></div>" +
        '<div class="label" style="margin-top:14px">Hobbies</div>' + ieChips(hobbySet, d.hobbies || [], "edit-toggle-hobby", false) +
        '<div class="row" style="margin-top:8px"><input data-field="editCustomHobby" placeholder="Add your own hobby" value="' + esc(dr.editCustomHobby || "") + '" />' +
        '<button type="button" class="btn sm ghost" data-act="edit-add-hobby">Add</button></div>';
    } else if (field === "genres") {
      body = '<p class="tiny" style="margin-bottom:8px">Pick up to ' + MAX_GENRES + ". (" + (d.vibes || []).length + "/" + MAX_GENRES + ")</p>" +
        '<div class="chips">' + genreCatalog().map((g) => '<button type="button" class="chip genre-pick g-' + esc(g.id) + ((d.vibes || []).includes(g.id) ? " on" : "") + '" data-act="edit-toggle-vibe" data-id="' + esc(g.id) + '">' + esc(g.name) + "</button>").join("") + "</div>";
    } else if (field === "lookingFor") {
      body = ieChips(MEET_INTENTS, d.meetIntent || "both", "edit-set-meet-intent", true);
    } else if (field === "interested") {
      body = ieChips(INTERESTED_IN, d.interestedIn, "edit-toggle-interested", false);
    } else if (field === "openTo") {
      body = ieChips(LOOKING, d.looking, "edit-toggle-look", false);
    } else if (field === "trades") {
      body = ieChips(KANDI_TRADES, d.kandiTrades, "edit-set-trades", true);
    } else if (field === "prompts") {
      body = iePromptsEditor();
    } else if (field === "photos") {
      const me = state.me || { photos: [] };
      body = '<div style="display:flex;justify-content:center;margin:4px 0 16px">' + profileAvatarEditor(me) + "</div>" + photoEditor(mediaOf(me)) +
        '<p class="tiny">Photo changes save right away.</p>';
    } else if (field === "songs") {
      body = editSongPicker();
    } else if (field === "topArtists") {
      body = editArtistPicker();
    } else if (field === "tunes") {
      body = '<p class="tiny">Paste up to ' + MAX_TUNES + " links from Spotify, SoundCloud, or Apple Music.</p>";
      for (let i = 0; i < MAX_TUNES; i++) {
        body += '<input data-field="editTune' + i + '" type="url" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false" aria-label="My Tunes link ' + (i + 1) + '" placeholder="Paste a Spotify, SoundCloud, or Apple Music link" value="' + esc(dr["editTune" + i] || "") + '" style="margin-top:8px" />';
      }
    } else if (field === "socials") {
      body = '<input data-field="editInstagram" aria-label="Instagram handle" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="120" placeholder="Instagram @handle or link" value="' + esc(dr.editInstagram || "") + '" />' +
        '<input data-field="editSpotify" aria-label="Spotify profile" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" placeholder="Spotify profile URL or spotify:user:…" value="' + esc(dr.editSpotify || "") + '" style="margin-top:8px" />' +
        '<input data-field="editFacebook" aria-label="Facebook profile" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" placeholder="Facebook username or profile link" value="' + esc(dr.editFacebook || "") + '" style="margin-top:8px" />';
    }
    return ieWrap(field, body);
  }
  // Copy what's typed in the open editor into the drafts (so chip taps that re-render don't lose typing).
  function ieSyncDom() {
    const box = document.querySelector("[data-ie-editor]");
    if (!box) return;
    box.querySelectorAll("[data-field]").forEach((n) => { state.drafts[n.getAttribute("data-field")] = n.value; });
  }
  function ieOpen(field) {
    if (!IE_LABELS[field] || !state.me) return;
    startEditDraft();
    const me = state.me;
    const ie = { field, err: "", saving: false };
    if (field === "prompts") {
      ie.prompts = (me.prompts || []).map((p) => Object.assign({}, p));
      ie.promptQ = "";
      state.drafts.iePromptA = "";
      ie.prompts.forEach((p, i) => { state.drafts["iePromptAns" + i] = p.a || ""; });
    }
    state.inlineEdit = ie;
    state.inlineSaved = null;
    state.uploadError = field === "photos" ? "" : state.uploadError;
    render();
    const first = document.querySelector("[data-ie-editor] input:not([type=file]), [data-ie-editor] textarea");
    if (first && (IE_TEXT[field] || field === "age")) { try { first.focus({ preventScroll: true }); } catch (_) { first.focus(); } }
    const ed = document.querySelector("[data-ie-editor]");
    if (ed && ed.scrollIntoView) { try { ed.scrollIntoView({ block: "nearest" }); } catch (_) {} }
  }
  function ieClose() {
    state.inlineEdit = null;
    render();
  }
  function iePromptDraftList() {
    const ie = ieActive();
    if (!ie || ie.field !== "prompts") return [];
    return (ie.prompts || []).map((p, i) => Object.assign({}, p, { a: String(state.drafts["iePromptAns" + i] != null ? state.drafts["iePromptAns" + i] : (p.a || "")).trim() }));
  }
  // Build the PUT /api/me body for one field from the same drafts Edit Profile uses, with the same client checks.
  function ieCollect(field) {
    const me = state.me || {};
    const d = state.editDraft || {};
    const dr = state.drafts;
    if (IE_TEXT[field]) {
      const t = IE_TEXT[field];
      const v = String(dr[t.draft] == null ? "" : dr[t.draft]);
      if (field === "name" && v.trim().replace(/\s+/g, " ").length < 2) return { error: "Name is required." };
      return { body: { [t.key]: v } };
    }
    if (field === "age") {
      const ageRaw = String(dr.editAge || "").trim();
      const age = ageRaw ? Number(ageRaw) : null;
      if (ageRaw && (!Number.isInteger(age) || age < 18 || age > 99)) return { error: "Raveheart is 18+. Enter an age between 18 and 99." };
      return { body: { age } };
    }
    if (field === "dob") {
      const raw = String(dr.editDob || "").trim();
      if (raw) {
        const dt = new Date(raw + "T00:00:00");
        if (!Number.isNaN(dt.getTime())) {
          const now = new Date();
          let a = now.getFullYear() - dt.getFullYear();
          const m = now.getMonth() - dt.getMonth();
          if (m < 0 || (m === 0 && now.getDate() < dt.getDate())) a--;
          if (a < 18) return { error: "Raveheart is 18+. Check the birthday you entered." };
        }
      }
      return { body: { dateOfBirth: raw } };
    }
    if (field === "city") {
      const homeLocation = String(dr.editHomeLocation || "").trim();
      if (homeLocation && homeLocation !== String(me.homeLocation || "").trim() && window.RaveCities && window.RaveCities.utahCheck) {
        const u = window.RaveCities.utahCheck(cityIndex, homeLocation);
        if (u.status === "not_utah") return { error: window.RaveCities.UTAH_ONLY_MESSAGE };
      }
      return { body: { homeLocation } };
    }
    if (field === "pronouns") return { body: { pronouns: d.pronouns || "" } };
    if (field === "details") {
      const ft = String(dr.editHeightFt || "").trim();
      const inn = String(dr.editHeightIn || "").trim();
      let heightIn = null;
      if (ft || inn) {
        const ftN = Number(ft);
        const inN = Number(inn || "0");
        if (!Number.isInteger(ftN) || ftN < 4 || ftN > 7 || !Number.isInteger(inN) || inN < 0 || inN > 11) return { error: "Pick a height in feet and inches, or leave it blank." };
        heightIn = ftN * 12 + inN;
      }
      return { body: { gender: d.gender || "", heightIn, hobbies: d.hobbies || [] } };
    }
    if (field === "genres") return { body: { vibes: d.vibes || [] } };
    if (field === "lookingFor") return { body: { meetIntent: d.meetIntent || "both" } };
    if (field === "interested") return { body: { interestedIn: d.interestedIn || [] } };
    if (field === "openTo") return { body: { looking: d.looking || [] } };
    if (field === "trades") return { body: { kandiTrades: d.kandiTrades || "" } };
    if (field === "songs") return { body: { songs: (d.songs || []).slice(0, MAX_SONGS) } };
    if (field === "topArtists") return { body: { topArtists: (d.artists || []).slice(0, MAX_ARTISTS) } };
    if (field === "tunes") {
      const tuneRaw = [];
      for (let i = 0; i < MAX_TUNES; i++) tuneRaw.push(dr["editTune" + i] || "");
      const parsed = parseTuneList(tuneRaw);
      if (parsed.error) return { error: "Each My Tunes link needs to be a Spotify, SoundCloud, or Apple Music track, playlist, or album." };
      return { body: { favoriteTunes: parsed.tunes } };
    }
    if (field === "socials") {
      const body = {
        instagram: String(dr.editInstagram || "").trim(),
        facebook: String(dr.editFacebook || "").trim(),
        spotify: String(dr.editSpotify || "").trim(),
      };
      const socialErr = socialFieldError("instagram", body.instagram) || socialFieldError("facebook", body.facebook) || socialFieldError("spotify", body.spotify);
      if (socialErr) return { error: socialErr };
      return { body };
    }
    if (field === "prompts") {
      const ie = ieActive() || {};
      let list = iePromptDraftList();
      if (list.some((p) => !p.a)) return { error: "Write an answer for each prompt, or remove it." };
      // A picked prompt with an answer that wasn't added yet is included.
      const q = ie.promptQ ? PROMPT_BANK.find((x) => x.id === ie.promptQ) : null;
      const pendingA = String(dr.iePromptA || "").trim();
      if (q && pendingA && list.length < 3 && !list.some((x) => x.id === q.id)) list = list.concat({ id: q.id, q: q.q, a: pendingA });
      return { body: { prompts: list } };
    }
    return { error: "Nothing to save." };
  }
  async function ieSave(field) {
    const ie = ieActive();
    if (!ie || ie.field !== field || ie.saving) return;
    ieSyncDom();
    const got = ieCollect(field);
    if (got.error) { ie.err = got.error; render(); return; }
    ie.saving = true; ie.err = ""; render();
    try {
      const data = await api("/api/me", { method: "PUT", body: got.body });
      if (data && data.user) state.me = data.user;
      state.inlineEdit = null;
      state.inlineSaved = { field };
      if (state.overlay && state.overlay.type === "profile" && state.me) { try { await loadProfile(state.me.id); } catch (_) {} }
      render();
      setTimeout(() => {
        if (state.inlineSaved && state.inlineSaved.field === field) { state.inlineSaved = null; if (!isTypingInField()) render(); }
      }, 2500);
    } catch (err) {
      if (err && err.data && (err.data.code === "age_blocked" || err.data.code === "terms_required" || err.data.code === "screening_notice_required")) {
        state.inlineEdit = null;
        throw err;
      }
      const cur = ieActive();
      if (cur) { cur.saving = false; cur.err = (err && err.message) || "Couldn't save. Try again."; }
      render();
    }
  }
  // Own-profile "About" with every detail tappable.
  function ieAboutBody(p) {
    const out = [];
    const slot = (field, inner, addText) => {
      if (ieIsOpen(field)) { out.push(ieEditor(field)); return; }
      if (inner) out.push(ieHit(field, inner));
      else if (addText) out.push(ieAdd(field, addText));
    };
    if (ieIsOpen("bio")) out.push(ieEditor("bio"));
    else if (p.bio) out.push(ieHit("bio", '<p class="prof-bio">' + esc(p.bio) + "</p>"));
    else out.push(ieAdd("bio", "Add a bio"));

    const chips = [];
    if (p.gender) chips.push('<span class="chip soft">' + esc(genderLabel(p.gender)) + "</span>");
    const height = formatHeight(p.heightIn);
    if (height) chips.push('<span class="chip soft">' + esc(height) + "</span>");
    (p.hobbies || []).forEach((h) => chips.push('<span class="chip soft">' + esc(h) + "</span>"));
    slot("details", chips.length ? '<div class="chips prof-chips">' + chips.join("") + "</div>" : "", "Add gender, height and hobbies");

    const looking = lookingLabels(p.looking).join(", ");
    const interested = (p.interestedIn || []).map((id) => INTERESTED_LABEL[id] || id).join(", ");
    const trades = p.kandiTrades ? (KANDI_TRADES_LABEL[p.kandiTrades] || p.kandiTrades) : "";
    const years = p.yearsRaving ? (String(p.yearsRaving).match(/year/i) ? p.yearsRaving : p.yearsRaving + " years") : "";
    const rows = [
      ["lookingFor", "Looking for", p.meetIntent === "both" ? "Friends and dating" : (meetIntentLabel(p.meetIntent) || "")],
      ["interested", "Interested in", interested],
      ["openTo", "Open to", looking],
      ["years", "Years raving", years],
      ["trades", "Kandi trades", trades],
      ["totem", "Rave totem", p.raveTotem],
      ["artistsText", "Favorite artists / DJs", p.favoriteArtists],
      ["festival", "Favorite festival or show", p.favoriteFestival],
      ["venue", "Favorite venue", p.favoriteVenue],
      ["hangout", "Favorite hangout", p.favoriteHangout],
    ];
    const facts = [];
    rows.forEach(([field, label, value]) => {
      if (ieIsOpen(field)) { facts.push(ieEditor(field)); return; }
      facts.push(ieHit(field, value ? profileFact(label, value) : '<div class="prof-fact"><div class="label">' + esc(label) + '</div><div class="prof-fact-val ie-empty">+ Add</div></div>'));
    });
    if (facts.length) out.push('<div class="prof-facts ie-facts">' + facts.join("") + "</div>");

    const prompts = (p.prompts || []).filter((pr) => pr && pr.q && pr.a);
    if (ieIsOpen("prompts")) out.push(ieEditor("prompts"));
    else if (prompts.length) {
      out.push(ieHit("prompts", prompts.map((pr) => '<div class="prompt pf-prompt"><div class="q">' + esc(pr.q) + '</div><div class="a">' + esc(pr.a) + "</div></div>").join("")));
      if (prompts.length < 3) out.push(ieAdd("prompts", "Add a prompt"));
    } else out.push(ieAdd("prompts", "Add a prompt"));

    // Private details: only shown on your own profile.
    const priv = [];
    const me = state.me || {};
    [["dob", "Birthday", me.dateOfBirth || ""]].forEach(([field, label, value]) => {
      if (ieIsOpen(field)) { priv.push(ieEditor(field)); return; }
      priv.push(ieHit(field, '<div class="prof-fact"><div class="label">' + esc(label) + ' <span class="tiny">(only you see this)</span></div><div class="prof-fact-val' + (value ? "" : " ie-empty") + '">' + esc(value || "+ Add") + "</div></div>"));
    });
    out.push('<div class="prof-facts ie-private">' + priv.join("") + "</div>");
    return out.join("");
  }
  function ieHeroName(p) {
    const badges = verifiedBadge(p) + ambassadorBadge(p) + founderBadge(p);
    let html = "";
    if (ieIsOpen("name")) html += ieEditor("name");
    else html += ieHit("name", '<span class="nm-txt">' + esc(p.name) + "</span>", { cls: "ie-inline" }) + ieSaved("name");
    if (ieIsOpen("age")) html += ieEditor("age");
    else if (p.age) html += '<span class="nm-age">, </span>' + ieHit("age", '<span class="nm-txt">' + esc(p.age) + "</span>", { cls: "ie-inline" }) + ieSaved("age");
    else html += ieHit("age", '<span class="nm-txt ie-empty">, + age</span>', { cls: "ie-inline" });
    return html + badges;
  }
  function ieHeroMeta(p) {
    const bits = [];
    if (p.username) bits.push('<span class="ie-static">@' + esc(p.username) + "</span>");
    if (ieIsOpen("pronouns")) bits.push(ieEditor("pronouns"));
    else bits.push(ieHit("pronouns", "<span>" + esc(p.pronouns || "+ pronouns") + "</span>", { cls: "ie-inline" + (p.pronouns ? "" : " ie-add") }));
    if (ieIsOpen("city")) bits.push(ieEditor("city"));
    else bits.push(ieHit("city", "<span>" + esc(p.homeLocation || "+ home city") + "</span>", { cls: "ie-inline" + (p.homeLocation ? "" : " ie-add") }));
    return bits.join('<span class="ie-dot"> · </span>');
  }

  function profilePreview(p, posts, opts) {
    opts = opts || {};
    const isMe = Boolean(opts.isMe);
    // Inline editing: only on your own profile page, never in the "as others see it" preview.
    const ie = isMe && !opts.asOthers && Boolean(state.me) && Number(p.id) === Number(state.me.id);
    // Your own profile overlay shows the same data as the You tab, so photo changes show right away.
    if (ie && opts.overlay && state.me) p = Object.assign({}, p, state.me, { followerCount: p.followerCount, followingCount: p.followingCount, isMe: true });
    const keyPrefix = (opts.asOthers ? "pv" : "p") + p.id;
    const soc = opts.counts || {};
    const followerCount = soc.followerCount != null ? soc.followerCount : 0;
    const followingCount = soc.followingCount != null ? soc.followingCount : 0;
    const pronouns = p.pronouns ? esc(p.pronouns) : "";
    let actions = "";
    if (isMe) {
      actions = `<div class="pf-actions">
        ${ie && !navV2() ? `<p class="tiny ie-hint">Tap any part of your profile to edit it.</p>` : ""}
        <button type="button" class="btn ${ie ? "sm ghost" : "primary"} pf-edit" data-act="edit-profile">Edit profile</button>
        <div class="pf-actions-row">
          <button type="button" class="btn sm ghost" data-act="open-composer" data-id="you">New post</button>
          <button type="button" class="btn sm ghost" data-act="trade-open">Trade</button>
          <button type="button" class="btn sm ghost" data-act="sf-open-code">My code</button>
          ${hidePurchases() ? "" : `<button type="button" class="btn sm ghost" data-act="upgrade">${navV2() ? "Plus" : "Raveheart Plus"}</button>`}
        </div></div>`;
    } else if (opts.actionsHtml) {
      actions = `<div class="pf-actions"><div class="pf-actions-row">${opts.actionsHtml}</div></div>`;
    }
    const vSrc = opts.asOthers ? "preview" : (isMe ? "me" : "profile");
    const cover = profileCoverPhoto(p);
    const hasPhoto = Boolean(cover && cover.type === "file" && cover.url);
    const coverIdx = viewerIndexFor(p, cover);
    const canView = coverIdx >= 0;
    const viewAttrs = canView ? ` data-act="photo-view" data-src="${esc(vSrc)}" data-id="${coverIdx}" role="button" tabindex="0" aria-label="View photo"` : "";
    const coverBg = hasPhoto
      ? lazyBg(cover.url, 1080)
      : `style="background:${esc((cover && cover.gradient) || "linear-gradient(165deg,#140800 0%,#3a1400 42%,#ff5c00 140%)")}"`;
    const metaBits = [];
    if (p.username) metaBits.push("@" + esc(p.username));
    if (pronouns) metaBits.push(pronouns);
    if (p.homeLocation) metaBits.push(esc(p.homeLocation));
    let html = `<div class="pf-page">`;
    // 1. Hero: cover photo with name overlaid, then stats and actions
    html += `<div class="pf-hero">
      <div class="pf-cover${hasPhoto ? " has-photo" : " no-photo"}"${viewAttrs} ${coverBg}>
        <div class="pf-cover-shade" aria-hidden="true"></div>
        ${!hasPhoto && cover && cover.emoji ? `<div class="pf-cover-emoji" aria-hidden="true">${esc(cover.emoji)}</div>` : ""}
        <div class="pf-cover-meta">
          ${storyRingWrap(personAvatar(p, "av prof-av"), p, "lg")}
          <div class="pf-id">
            <div class="nm">${ie ? ieHeroName(p) : personName(p)}</div>
            ${ie ? `<div class="pf-handle ie-handle">${ieHeroMeta(p)}</div>` : (metaBits.length ? `<div class="pf-handle">${metaBits.join(" · ")}</div>` : "")}
          </div>
        </div>
      </div>
      <div class="pf-hero-body">
        ${ie ? (ieIsOpen("genres") ? ieEditor("genres") : (genreRow(p) ? ieHit("genres", genreRow(p, { tappable: false })) : ieAdd("genres", "Add genre badges"))) : genreRow(p)}
        ${ie ? (ieIsOpen("socials") ? ieEditor("socials") : (socialLinksHtml(p) ? `<div class="ie-socials">${socialLinksHtml(p)}${ieHit("socials", `<span class="ie-edit-link">Edit socials</span>`, { cls: "ie-inline" })}</div>` : ieAdd("socials", "Add Instagram, Spotify or Facebook"))) : (navV2() ? "" : socialLinksHtml(p))}
        <div class="counts pf-stats">
          <span><strong>${followerCount}</strong><span class="tiny">followers</span></span>
          <span><strong>${followingCount}</strong><span class="tiny">following</span></span>
          <span><strong>${(posts || []).length}</strong><span class="tiny">posts</span></span>
        </div>
        ${actions}
      </div>
    </div>`;
    // 2. About
    html += pfSection("about", "About", ie ? ieAboutBody(p) : profileAboutBody(p, isMe), { icon: "user" });
    // 3. Photos & videos
    const strip = profilePhotoStrip(viewerMediaOf(p), keyPrefix, { src: vSrc });
    if (ie) {
      const photosAct = `<button type="button" class="btn sm ghost ie-sec-btn" data-act="${ieIsOpen("photos") ? "ie-cancel" : "ie-open"}" data-id="photos">${ieIsOpen("photos") ? "Done" : "Edit photos"}</button>`;
      const photosBody = ieIsOpen("photos")
        ? ieEditor("photos")
        : (strip ? `<div class="ie-photos-view">${profilePhotoStrip(viewerMediaOf(p), keyPrefix, { src: vSrc, editTap: true })}</div>${ieSaved("photos")}` : ieAdd("photos", "Add photos and a profile video"));
      html += pfSection("media", "Photos & videos", photosBody, { icon: "photo", action: photosAct });
    } else
    html += pfSection("media", "Photos & videos", strip || (isMe ? pfEmpty("photo", "Add photos and a profile video in Edit profile.", "Add photos", "edit-profile") : ""), { icon: "photo" });
    // 4. Music
    const music = profileSongs(p, keyPrefix) + profileArtists(p) + profileTunes(p.favoriteTunes);
    if (ie) {
      const songs = profileSongs(p, keyPrefix);
      const arts = profileArtists(p);
      const tunes = profileTunes(p.favoriteTunes);
      const part = (field, inner, addText) => ieIsOpen(field) ? ieEditor(field) : (inner ? ieHit(field, inner) : ieAdd(field, addText));
      const body = part("songs", songs, "Add songs") + part("topArtists", arts, "Add top artists") + part("tunes", tunes, "Add My Tunes links");
      html += pfSection("music", "Music", body, { icon: "music" });
    } else
    html += pfSection("music", "Music", music || (isMe ? pfEmpty("music", "Add the songs and artists you play on repeat.", "Add songs", "edit-profile") : ""), { icon: "music" });
    // 5. Upcoming shows
    let shows = Array.isArray(p.upcomingShows) ? p.upcomingShows : [];
    if (isMe) {
      const rsvpIds = new Set(((p.events || (state.me && state.me.events) || []).map(String)));
      const liveGoing = new Set((state.events || []).filter((e) => e.imGoing).map((e) => String(e.id)));
      const liveKnown = new Set((state.events || []).map((e) => String(e.id)));
      // Profile shows must have an active event_going RSVP. Don't keep a row
      // just because a stale in-memory events list still has imGoing.
      shows = shows.filter((s) => {
        const sid = String(s.id);
        if (!rsvpIds.has(sid)) return false;
        if (liveKnown.has(sid)) return liveGoing.has(sid);
        return true;
      });
      (state.events || []).forEach((e) => {
        if (e.imGoing && rsvpIds.has(String(e.id)) && !shows.some((s) => String(s.id) === String(e.id))) shows.push(e);
      });
    }
    const expand = state.profileExpand || {};
    html += pfSection("shows", "Upcoming shows", upcomingBlock(shows, { hidden: Boolean(p.upcomingHidden) || (isMe && p.showUpcoming === false), mine: isMe && !opts.asOthers, noLabel: true, limit: 3, expanded: Boolean(expand.shows) })
      + (ie ? `<div class="ie-shows"><div class="label" style="margin-top:10px">Shows I'm going to</div><p class="tiny" style="margin-bottom:6px">Saves right away.</p>${showPickerField("edit")}</div>` : ""), { icon: "events" });
    // 6. Kandi collection
    if (window.KandiTrades && KandiTrades.collectionHtml) html += pfSection("kandi", "", KandiTrades.collectionHtml(p, isMe, { limit: 6, expanded: Boolean(expand.kandi) }));
    // 7. Crew
    html += pfSection("crew", "", profileCrewSlot());
    // 8. Posts
    html += pfSection("posts", "", profilePosts(posts, isMe));
    // 9. Safety & account (your own page only)
    if (isMe && !opts.asOthers) html += profileAccountLinks();
    html += `</div>`;
    return html;
  }

  function profileAccountLinks() {
    const me = state.me || {};
    const row = (act, title, sub, attrs) => `<button type="button" class="set-row" data-act="${act}" ${attrs || ""}><div class="grow"><div>${title}</div>${navV2() ? "" : `<div class="tiny">${sub}</div>`}</div><span aria-hidden="true">›</span></button>`;
    const verifiedSub = me.verified
      ? "Selfie-verified badge is on your profile"
      : (me.verificationStatus === "pending" ? "Selfie submitted — we're reviewing it" : "Take a live selfie so people know you're real");
    const safetyOn = Boolean(state.safetyCheck);
    return `<section class="pf-sec" id="pf-account" data-pf="account">
      <div class="pf-head"><h3 class="pf-title">${kIcon("shield", "pf-ico")}<span>Safety &amp; account</span></h3></div>
      <div class="set-group pf-links">
        ${safetyOn ? "" : row("open-safety", "Safety Buddy", "Pick someone to look out for you at a show")}
        ${row("open-get-verified", me.verified ? "You're verified" : "Get verified", verifiedSub)}
        ${row("open-groups", "Rave groups", "Form a crew or join one")}
        ${navV2() ? "" : row("open-settings", "Settings", "Account, privacy, email, log out, delete account")}
      </div>
    </section>`;
  }


  const state = {
    view: "boot",
    me: null,
    likesLeft: DAILY,
    likedIds: new Set(),
    tab: "home",
    feedTab: "following",
    homePosts: [],
    topRavers: [],
    storyRings: [],
    storyViewer: null,
    profile: null,
    profileTab: "posts",
    profileExpand: { shows: false, kandi: false },
    editDraft: null,
    openPost: null,
    overlayBack: null,
    composerMedia: { photos: [], video: null, poster: null, previews: [] },
    composerReturn: "home",
    profilePostView: "grid",
    comments: [],
    commentPostId: null,
    heartBurst: null,
    overlay: null,
    feed: [],
    inbound: { locked: true, count: 0, people: [] },
    matches: [],
    events: [],
    eventsUpdatedAt: null,
    notifs: [],
    lineupOpen: {},
    lineupView: {},
    lineupDay: {},
    notifUnread: 0,
    unreadMsgs: 0,
    unreadByUser: {},
    loaded: {},
    eventCategory: "all",
    live: { on: false },
    nearby: [],
    chat: [],
    chatWith: null,
    chatDisappear: false,
    chatSheet: null,
    chatLightbox: null,
    photoViewer: null,
    blocked: [],
    locationShare: null,
    typingFrom: null,
    chatReadReceipts: true,
    blockedContacts: [],
    dateMatches: null,
    safetyCheck: null,
    safetyIncoming: [],
    safetyBuddies: [],
    safetyAlert: null,
    crews: { mine: [], discover: [] },
    crewInbox: { invites: [], requests: [] },
    friendReqs: { incoming: [], outgoing: [] },
    friendSearch: { q: "", people: [], done: false, busy: false },
    profileFriend: null,
    group: null,
    groupMessages: [],
    crewBadges: {},
    profileCrews: [],
    crewPeople: [],
    drafts: { user: "", pass: "", name: "", age: "", dateOfBirth: "", email: "", gender: "", showMe: "", genderMore: false, forgotLogin: "", verifyEmail: "", setEmail: "", comment: "", chat: "", promptQ: "", promptA: "", caption: "", postEvent: "", postPreview: "", commentText: "", reportReason: "", editName: "", editBio: "", editAge: "", editFavoriteArtists: "", editFavoriteFestival: "", editFavoriteVenue: "", editFavoriteHangout: "", editRaveTotem: "", editYearsRaving: "", filterAgeMin: "18", filterAgeMax: "99", claimPreview: "", storyText: "", storyEvent: "", storyReply: "", crewName: "", crewBio: "", crewScene: "", crewEmoji: "🧡", crewJoinMode: "public", crewSearch: "", friendSearch: "", crewChat: "", agreeTerms: false, safetyInterval: "120", safetyTime: "", safetyNote: "", safetyShareGps: false },
    uploadingPhoto: false,
    uploadProgress: null,
    uploadError: "",
    onboardStep: 0,
    discoverMode: "",
    filters: { event: "all", sets: "all", genre: "all", gender: "all", ageMin: 18, ageMax: 99 },
    billing: "monthly",
    pendingPlan: "plus",
    plans: null,
    founding: null,
    err: "",
    info: "",
    genreCatalog: null,
    genrePeople: [],
    genreEvents: [],
  };

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function personGenres(person, opts) {
    opts = opts || {};
    if (!person) return "";
    const rawList = (person.vibes && person.vibes.length)
      ? person.vibes
      : (person.genres || []).map((g) => (g && g.id) || g);
    const max = opts.max != null ? opts.max : (opts.compact ? 2 : 5);
    const items = [];
    const seen = new Set();
    for (const raw of (rawList || [])) {
      const g = genreOf(raw);
      if (!g || seen.has(g.id)) continue;
      seen.add(g.id);
      items.push(g);
      if (items.length >= max) break;
    }
    if (!items.length) return "";
    const compact = opts.compact ? " compact" : "";
    const tap = opts.tappable !== false;
    return items.map((g) => {
      const id = esc(g.id);
      const label = esc(g.short || g.name || g.id);
      const cls = "genre-badge g-" + id + compact;
      const title = esc(g.name || label);
      const ic = `<span class="gb-ic ${esc(g.icon || "circle")}" aria-hidden="true"></span><span class="gb-nm">${label}</span>`;
      if (!tap) return `<span class="${cls}" title="${title}">${ic}</span>`;
      // Span, not <button>: these often sit next to tappable rows, and a nested button breaks layout.
      return `<span role="button" tabindex="0" class="${cls}" data-act="open-genre" data-id="${id}" title="${title}" aria-label="${label} genre. See people and events.">${ic}</span>`;
    }).join("");
  }
  function genreRow(person, opts) {
    const html = personGenres(person, opts);
    if (!html) return "";
    return `<div class="genre-row${opts && opts.compact ? " compact" : ""}">${html}</div>`;
  }
  function formatUpdatedAgo(iso) {
    if (!iso) return "";
    const ms = Date.now() - Date.parse(iso);
    if (Number.isNaN(ms)) return "";
    const mins = Math.max(0, Math.round(ms / 60000));
    if (mins < 1) return "Updated just now";
    if (mins === 1) return "Updated 1 min ago";
    if (mins < 60) return "Updated " + mins + " min ago";
    const hrs = Math.round(mins / 60);
    if (hrs === 1) return "Updated 1 hr ago";
    if (hrs < 24) return "Updated " + hrs + " hr ago";
    const days = Math.round(hrs / 24);
    return days === 1 ? "Updated 1 day ago" : "Updated " + days + " days ago";
  }
  function eventThumb(e) {
    if (e.imageUrl) return `<img src="${esc(e.imageUrl)}" alt="" width="56" height="56" loading="lazy" decoding="async">`;
    return esc(e.emoji || "✺");
  }
  function eventWhen(e) {
    if (e.timeTba) {
      const datePart = String(e.date || "").replace(/\s*·\s*Time TBA/i, "").replace(/\s*·\s*\d.*/, "").trim();
      return (datePart || "Date TBA") + " · Time TBA";
    }
    return e.date || "Date TBA";
  }
  // Only real https links from the server's allowlisted sellers become buttons.
  function eventTicketHref(e) {
    return e && typeof e.ticketUrl === "string" && /^https:\/\//i.test(e.ticketUrl) ? e.ticketUrl : "";
  }
  function eventTicketPrice(e) {
    const p = e && e.ticketPrice;
    if (!p || !(Number(p.from) > 0)) return "";
    const n = Number(p.from);
    return "from $" + (Number.isInteger(n) ? String(n) : n.toFixed(2));
  }
  function eventTicketLabel(e) {
    if (!eventTicketHref(e)) return "Tickets TBA";
    const via = e.ticketKind === "resale" ? "Resale tickets via " : "Tickets via ";
    const base = e.ticketSeller ? via + e.ticketSeller : "Tickets";
    const price = eventTicketPrice(e);
    return price ? base + " · " + price : base;
  }
  function eventMapsHref(e) {
    if (!e || !e.address) return "";
    return e.mapsUrl || ("https://maps.apple.com/?q=" + encodeURIComponent((e.venue ? e.venue + ", " : "") + e.address));
  }
  function eventAddressLine(e) {
    const place = e.address || "Address TBA";
    const href = eventMapsHref(e);
    if (href) {
      return `<a class="event-addr" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(place)}</a>`;
    }
    return `<span class="event-addr tba">Address TBA</span>`;
  }
  function eventTicketLine(e) {
    const label = eventTicketLabel(e);
    if (!eventTicketHref(e)) return `<span class="event-tix-line tba">${esc(label)}</span>`;
    return `<span class="event-tix-line">${esc(label)}</span>`;
  }
  function eventActions(e) {
    const tix = eventTicketHref(e)
      ? `<a class="btn sm event-tix" href="${esc(eventTicketHref(e))}" target="_blank" rel="noopener noreferrer">Get tickets</a>`
      : "";
    const ics = e.icsUrl
      ? `<a class="btn sm ghost event-cal-btn" href="${esc(e.icsUrl)}">Add to Calendar</a>`
      : "";
    const gcal = e.googleCalendarUrl
      ? `<a class="btn sm ghost event-cal-btn" href="${esc(e.googleCalendarUrl)}" target="_blank" rel="noopener noreferrer">Google Calendar</a>`
      : "";
    const invite = `<button type="button" class="btn sm ghost" data-act="show-invite-open" data-id="${esc(e.id)}">Invite friends</button>`;
    const venueMap = `<button type="button" class="btn sm ghost" data-act="venue-map-open" data-id="${esc(e.id)}">View venue map</button>`;
    const mapsHref = eventMapsHref(e);
    const maps = mapsHref
      ? `<a class="btn sm ghost event-maps-btn" href="${esc(mapsHref)}" target="_blank" rel="noopener noreferrer">View in Maps</a>`
      : "";
    return `<div class="event-actions">${invite}${tix}${ics}${gcal}${venueMap}${maps}</div>`;
  }

  function eventChipLabel(e) {
    if (!e) return "";
    if (e.chip) return e.chip;
    const name = String(e.name || "").replace(/\s+/g, " ").trim();
    const short = name.length > 22 ? name.slice(0, 20).trim() + "…" : name;
    const raw = e.startsAt || e.date || "";
    let wd = "";
    try {
      if (raw) wd = new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short" }).format(new Date(raw));
    } catch (_) {}
    if (!wd && /\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i.test(String(e.date || ""))) {
      wd = String(e.date).match(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/i)[1];
    }
    return wd ? short + " · " + wd : short;
  }
  function avatarStack(people, max) {
    max = max || 5;
    const list = (people || []).slice(0, max);
    if (!list.length) return "";
    const extra = Math.max(0, (people || []).length - list.length);
    return `<div class="av-stack">${list.map((p) => personAvatar(p, "av xs")).join("")}${extra ? `<span class="av-more">+${extra}</span>` : ""}</div>`;
  }
  function rsvpToggles(e) {
    if (eventIsOver(e)) {
      if (!e.imGoing) return `<div class="rsvp-box"><p class="tiny">This show has ended.</p></div>`;
      return `<div class="rsvp-box">
        <p class="tiny">This show has ended.</p>
        <div class="rsvp-item"><div class="grow"><div class="rsvp-label">I'm going</div><div class="tiny">Turn this off to remove it from your list.</div></div>
          <button type="button" class="toggle${e.imGoing ? " on" : ""}" data-act="toggle-going" data-id="${esc(e.id)}" aria-pressed="${e.imGoing ? "true" : "false"}" aria-label="I'm going"><i></i></button></div>
      </div>`;
    }
    return `<div class="rsvp-box">
      <div class="rsvp-item"><div class="grow"><div class="rsvp-label">I'm going</div></div>
        <button type="button" class="toggle${e.imGoing ? " on" : ""}" data-act="toggle-going" data-id="${esc(e.id)}" aria-pressed="${e.imGoing ? "true" : "false"}" aria-label="I'm going"><i></i></button></div>
      <div class="rsvp-item"><div class="grow"><div class="rsvp-label">Open to meet up</div>
        <div class="tiny">Let people at this show know they can say hi</div></div>
        <button type="button" class="toggle${e.imOpenToMeet ? " on" : ""}" data-act="toggle-meet" data-id="${esc(e.id)}" aria-pressed="${e.imOpenToMeet ? "true" : "false"}" aria-label="Open to meet up"><i></i></button></div>
    </div>`;
  }
  function hasLiked(id) {
    const n = Number(id);
    if (!n) return false;
    if (state.likedIds && state.likedIds.has(n)) return true;
    return false;
  }
  function rememberLiked(id) {
    const n = Number(id);
    if (!n) return;
    if (!state.likedIds) state.likedIds = new Set();
    state.likedIds.add(n);
  }
  function markLikedOnLists(id) {
    const n = Number(id);
    const stamp = (p) => {
      if (p && Number(p.id) === n) p.likedByMe = true;
    };
    (state.nearby || []).forEach(stamp);
    (state.events || []).forEach((e) => {
      (e.going || []).forEach(stamp);
      (e.openToMeet || []).forEach(stamp);
    });
    if (state.overlay && state.overlay.type === "event") {
      const ev = (typeof findEvent === "function" && state.overlay.id) ? findEvent(state.overlay.id) : null;
      if (ev) {
        (ev.going || []).forEach(stamp);
        (ev.openToMeet || []).forEach(stamp);
      }
    }
  }
  function goerActions(p) {
    if (state.me && Number(state.me.id) === Number(p.id)) return `<span class="tiny">You</span>`;
    const matched = (state.matches || []).some((m) => m.user && Number(m.user.id) === Number(p.id));
    if (matched) return `<button type="button" class="btn sm primary" data-act="chat" data-id="${p.id}">Message</button>`;
    if (p.likedByMe || hasLiked(p.id)) return `<span class="tiny">${discoverMode() === "friends" ? "Added" : "Liked"}</span>`;
    return `<button type="button" class="btn sm primary" data-act="want-like" data-id="${p.id}" data-type="photo" data-target="0">${esc((meetCopy().likeButtonText && meetCopy().likeButtonText(discoverMode())) || (discoverMode() === "friends" ? "Add" : "Like"))}</button>`;
  }
  // Profile screen actions: friends get "Invite to a show"; everyone else gets "Add friend" (a request they accept).
  function profileActions(u) {
    const f = state.profileFriend && Number(state.profileFriend.id) === Number(u.id) ? state.profileFriend.state : "";
    const matched = (state.matches || []).some((m) => m.user && Number(m.user.id) === Number(u.id));
    if (matched) return `<button type="button" class="btn sm primary" data-act="chat" data-id="${u.id}">Message</button><button type="button" class="btn sm ghost" data-act="invite-person-show" data-id="${u.id}">Invite to a show</button>`;
    const like = discoverMode() === "friends" && f === "can_add" ? "" : goerActions(u);
    if (f === "can_add") return like + `<button type="button" class="btn sm primary" data-act="friend-add" data-id="${u.id}">Add friend</button>`;
    if (f === "pending_in") return like + `<button type="button" class="btn sm primary" data-act="friend-accept" data-id="${u.id}">Accept friend request</button>`;
    if (f === "pending_out") return like + `<span class="tiny friend-sent">Friend request sent</span>`;
    return like;
  }
  // One "Who's going" section: a Here now group on top (opt-in only), then Who's going and Open to meet.
  function goingSectionHtml(e, v2) {
    const head = (label, n, sub) => v2
      ? `<div class="np-sec-head"${sub ? ' style="margin-top:20px"' : ""}><h3>${esc(label === "Who's going" ? "Going" : label)}</h3><span class="muted">${n || ""}</span></div>`
      : `<div class="label"${sub ? ' style="margin-top:16px"' : ""}>${esc(label)} (${n})</div>`;
    if (window.KandiShowFriends) return KandiShowFriends.goingSectionHtml(e, { goerRow, head, v2 });
    return head("Who's going", e.goingCount != null ? e.goingCount : (e.going || []).length)
      + ((e.going || []).length ? e.going.map((p) => goerRow(p)).join("") : `<p class="tiny">No one has marked this show yet. Be the first.</p>`)
      + ((e.openToMeet || []).length ? head("Open to meet", e.openCount != null ? e.openCount : e.openToMeet.length, true) + e.openToMeet.map((p) => goerRow(p)).join("") : "");
  }
  function goerRow(p) {
    const note = p.openToMeet
      ? `<div class="tiny">Open to meet${p.meetNote ? " · " + esc(p.meetNote) : ""}</div>`
      : (p.vibes && p.vibes.length ? `<div class="tiny">${p.vibes.slice(0, 3).map(esc).join(" · ")}</div>` : "");
    return `<div class="goer card">
      <button type="button" class="goer-main" data-act="open-profile" data-id="${p.id}">
        ${personAvatar(p, "av sm")}
        <div class="grow"><div style="font-weight:700">${esc(p.name)}${p.age ? ", " + p.age : ""}${p.isDemo ? ` <span class="tiny">demo</span>` : ""}${isVip() && p.subscription === "vip" ? ' <span class="vip">Priority</span>' : ""}</div>${genreRow(p, { compact: true, max: 2, tappable: false })}${note}</div>
      </button>
      <div class="goer-actions">${goerActions(p)}</div>
    </div>`;
  }
  function bothGoingLine(shared, meetPlan) {
    if (!(shared && shared.length)) return "";
    const first = shared[0];
    const more = shared.length > 1 ? ` +${shared.length - 1} more` : "";
    let html = `<div class="meet-banner">You're both going to ${esc(first.name)}${more}</div>`;
    if (meetPlan && (meetPlan.spot || meetPlan.time)) {
      const evName = (meetPlan.event && meetPlan.event.name) || first.name;
      html += `<div class="meet-plan">Meet: ${esc(meetPlan.spot || evName)}${meetPlan.time ? " at " + esc(meetPlan.time) : ""}</div>`;
    }
    return html;
  }
  function upcomingBlock(shows, opts) {
    opts = opts || {};
    const lab = opts.noLabel ? "" : `<div class="label">Upcoming shows</div>`;
    if (opts.hidden) return `${lab}<div class="pf-empty"><p class="tiny">This person hides their upcoming shows.</p></div>`;
    const live = liveEvents(shows);
    if (!(live && live.length)) {
      if (!opts.mine) return "";
      return `${lab}<div class="pf-empty">${kIcon("events", "pf-empty-ico")}<p class="tiny">Pick your shows in Edit profile or the Events tab and they'll show up here.</p>
        <button type="button" class="btn sm ghost" data-act="tab" data-id="events">Open Events</button></div>`;
    }
    const all = live.slice();
    const limit = opts.limit || 0;
    const expanded = Boolean(opts.expanded);
    const list = (limit && !expanded && all.length > limit) ? all.slice(0, limit) : all;
    let html = `${lab}<div class="upcoming-list">${list.map((e) =>
      `<button type="button" class="upcoming-row" data-act="event" data-id="${esc(e.id)}">${esc(e.emoji || "✺")} <span class="grow">${esc(e.name)}</span><span class="tiny">${esc(e.date || eventChipLabel(e))}</span></button>`
    ).join("")}</div>`;
    if (limit && all.length > limit) {
      html += expanded
        ? `<button type="button" class="btn sm ghost pf-more" data-act="pf-expand" data-id="shows">Show less</button>`
        : `<button type="button" class="btn sm ghost pf-more" data-act="pf-expand" data-id="shows">See all ${all.length}</button>`;
    }
    return html;
  }


  // ---- Design system: one consistent line-icon set (24px grid, 1.75 stroke) ----
  const KICON_PATHS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>',
    discover: '<path d="M12 3c.6 3.9 2.1 5.4 6 6-3.9.6-5.4 2.1-6 6-.6-3.9-2.1-5.4-6-6 3.9-.6 5.4-2.1 6-6Z"/><path d="M18.5 15.5c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5Z"/>',
    heart: '<path d="M12 20.5s-7.5-4.4-9.2-9.3C1.7 7.9 3.9 4.5 7.4 4.5c2 0 3.5 1.1 4.6 2.7 1.1-1.6 2.6-2.7 4.6-2.7 3.5 0 5.7 3.4 4.6 6.7-1.7 4.9-9.2 9.3-9.2 9.3Z"/>',
    events: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    map: '<path d="M9 4.5 3.5 6.8v12.7L9 17.2l6 2.3 5.5-2.3V4.5L15 6.8 9 4.5z"/><path d="M9 4.5v12.7M15 6.8v12.7"/>',
    chat: '<path d="M20.5 11.6a8.4 8.4 0 0 1-12.3 7.5L3.5 20.5l1.4-4.4A8.4 8.4 0 1 1 20.5 11.6Z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5c1.2-3.8 4.3-5.5 8-5.5s6.8 1.7 8 5.5"/>',
    bell: '<path d="M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 2H4.5l1.5-2Z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/>',
    share: '<path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6 6 18"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    more: '<circle cx="5.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="18.5" cy="12" r="1.2" fill="currentColor" stroke="none"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    rewind: '<path d="M4 4v5h5"/><path d="M5.1 15a7.5 7.5 0 1 0 .5-6.3L4 9"/>',
    up: '<path d="M6 14l6-6 6 6"/>',
    play: '<path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor"/>',
    soundOff: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    soundOn: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4v-5Z"/><path d="M16 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2.5"/><path d="M16 10.5l5-3v9l-5-3"/>',
    down: '<path d="M6 10l6 6 6-6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v4.5A1.5 1.5 0 0 1 16.5 20h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    shield: '<path d="M12 3.5 5.5 6.2v5.1c0 4.2 2.8 7.9 6.5 8.7 3.7-.8 6.5-4.5 6.5-8.7V6.2L12 3.5Z"/><path d="M9.3 12.2 11 14l3.8-4.3"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="8.5" cy="10.2" r="1.5"/><path d="M7 19l5.4-5.4a1.6 1.6 0 0 1 2.3 0L21 15.5"/>',
    music: '<path d="M9 18.5a2.5 2.5 0 1 1-2.2-.5V7l12-2.4V15"/><path d="M19 15a2.5 2.5 0 1 1-2.2-.5"/><path d="M9 7V18"/>',
    users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.8-3.4 3.2-5 5.5-5s4.7 1.6 5.5 5"/><circle cx="17" cy="8.5" r="2.4"/><path d="M16.2 14.2c2 .4 3.7 1.8 4.3 4.8"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    bead: '<circle cx="7" cy="12" r="3"/><circle cx="12" cy="12" r="3"/><circle cx="17" cy="12" r="3"/>',
  };
  function kIcon(name, extraClass) {
    const d = KICON_PATHS[name];
    if (!d) return "";
    return `<svg class="kic${extraClass ? " " + extraClass : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
  }
  // Older templates still write text glyphs into icon buttons; swap them for the line icons as they render.
  const GLYPH_ICONS = { "✕": "x", "‹": "back", "↗": "share", "⋯": "more", "⚙": "settings", "＋": "plus", "+": "plus", "🎙": "mic", "🔔": "bell", "♡": "heart", "♥": "heart:filled", "✓": "check", "✔": "check", "↺": "rewind", "💬": "chat", "✺": "sliders" };
  const ICON_SCOPE = ".icon-btn, .heart-fab, .round, .post-actions > button, .fab-post";
  function iconize(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll(ICON_SCOPE).forEach((el) => {
      if (el.classList.contains("hot")) return;
      const t = el.firstChild;
      if (!t || t.nodeType !== 3) return;
      const g = t.nodeValue.replace(/[\uFE0E\uFE0F\s]/g, "");
      const hit = GLYPH_ICONS[g];
      if (!hit) return;
      const [name, mod] = hit.split(":");
      const span = document.createElement("span");
      span.className = "kic-wrap";
      span.setAttribute("aria-hidden", "true");
      span.innerHTML = kIcon(name, mod === "filled" ? "filled" : "");
      el.replaceChild(span, t);
    });
  }
  function startIconizer() {
    const root = document.getElementById("app");
    if (!root || typeof MutationObserver === "undefined") return;
    iconize(root);
    new MutationObserver(() => iconize(root)).observe(root, { childList: true, subtree: true });
  }
  // Dynamic Type: on iOS, follow the system text size (clamped so layouts stay intact).
  function applyDynamicType() {
    try {
      const iOS = /iPhone|iPad|iPod/.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      if (!iOS || !window.CSS || !CSS.supports("font", "-apple-system-body")) return;
      const probe = document.createElement("span");
      probe.style.cssText = "font:-apple-system-body;position:absolute;visibility:hidden";
      probe.textContent = "A";
      document.body.appendChild(probe);
      const px = parseFloat(getComputedStyle(probe).fontSize) || 17;
      probe.remove();
      const base = Math.max(15, Math.min(21, px * 16 / 17));
      document.documentElement.style.fontSize = base.toFixed(2) + "px";
    } catch (_) { /* keep default 16px */ }
  }
  function beads(n, size) {
    n = n || 8;
    return '<div class="beads" aria-hidden="true">' + Array.from({ length: n }, (_, i) =>
      `<span class="bead ${size || ""}" style="color:${BEADS[i % BEADS.length]};background:${BEADS[i % BEADS.length]}"></span>`
    ).join("") + "</div>";
  }
  // ---- network: timeouts, cold-start retries, global loading bar ----
  let inflight = 0;
  let busyTimer = null;
  function netStart() {
    inflight += 1;
    if (!busyTimer) busyTimer = setTimeout(() => { document.body.classList.add("net-busy"); }, 350);
  }
  function netEnd() {
    inflight = Math.max(0, inflight - 1);
    if (!inflight) { clearTimeout(busyTimer); busyTimer = null; document.body.classList.remove("net-busy"); }
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function friendlyNetError() {
    const e = new Error(navigator.onLine === false
      ? "You're offline. Reconnect and try again."
      : "Raveheart is taking too long to answer. The server may be waking up — try again in a few seconds.");
    e.network = true;
    return e;
  }
  // Utah 13-67-103: member-to-member requests the server guards until the no-background-screening
  // notice is acknowledged (src/screening-notice.js). The client list is UX only; the server enforces.
  const SCREENING_GUARDED_PATHS = [
    /^\/api\/chats\/[^/]+$/, /^\/api\/chats\/[^/]+\/disappear$/,
    /^\/api\/groups\/[^/]+\/(messages|invite|join)$/, /^\/api\/groups\/[^/]+\/requests\/[^/]+\/accept$/,
    /^\/api\/posts\/[^/]+\/(comments|like)$/, /^\/api\/users\/[^/]+\/follow$/, /^\/api\/stories\/[^/]+\/reply$/,
    /^\/api\/like$/, /^\/api\/friends\/request$/, /^\/api\/friends\/scan$/, /^\/api\/events\/[^/]+\/here-now\/add$/,
    /^\/api\/events\/[^/]+\/invite$/, /^\/api\/events\/invites\/[^/]+\/respond$/, /^\/api\/matches\/[^/]+\/meet$/,
    /^\/api\/trades\/offers\/[^/]+\/(join|event|ready)$/, /^\/api\/show-crew\/[^/]+\/(note|pins)$/,
  ];
  function screeningGuardedRequest(path, method, opts) {
    if (method !== "POST") return false;
    const p = String(path || "").split("?")[0];
    if (/^\/api\/friends\/requests\/[^/]+\/respond$/.test(p)) {
      const b = opts && opts.body;
      return Boolean(b && typeof b === "object" && (b.accept === true || b.accept === "true" || b.response === "accept"));
    }
    return SCREENING_GUARDED_PATHS.some((re) => re.test(p));
  }
  // Shared wrapper: shows the notice before a guarded request when the server says it's needed,
  // and if the server still answers 403 screening_notice_required, shows the server's notice,
  // records the acknowledgement, and retries the original request once.
  async function api(path, opts) {
    opts = opts || {};
    const method = String(opts.method || "GET").toUpperCase();
    if (state.me && screeningGuardedRequest(path, method, opts) && screeningNoticeRequired()) {
      const ok = await askScreeningNotice(null);
      if (!ok) { const e = new Error("Please read the safety notice first."); e.status = 403; e.data = { code: "screening_notice_required" }; throw e; }
    }
    try {
      return await apiCore(path, opts);
    } catch (err) {
      if (err && err.status === 403 && err.data && err.data.code === "screening_notice_required" && state.me && !opts.screeningRetried) {
        const ok = await askScreeningNotice(err.data.notice || null);
        if (ok) return apiCore(path, Object.assign({}, opts, { screeningRetried: true }));
      }
      // Harassment word list (server side): "Are you sure?" with Send / Edit. Send re-sends with confirm=1.
      if (err && err.status === 409 && err.data && err.data.code === "are_you_sure" && !opts.abuseConfirmed) {
        const send = await askAreYouSure(err.data.error || "");
        if (send) return api(path, Object.assign({}, opts, { abuseConfirmed: true, body: withConfirm(opts.body) }));
        const quiet = new Error("");
        quiet.status = 409;
        quiet.data = { code: "are_you_sure_edit" };
        throw quiet;
      }
      throw err;
    }
  }
  function withConfirm(body) {
    if (typeof FormData !== "undefined" && body instanceof FormData) { body.set("confirm", "1"); return body; }
    if (body && typeof body === "object") return Object.assign({}, body, { confirm: 1 });
    return { confirm: 1 };
  }
  // A small standalone sheet (outside render()) so a re-render can't drop it.
  function askAreYouSure(message) {
    return new Promise((resolve) => {
      const bg = document.createElement("div");
      bg.className = "sheet-bg abuse-confirm";
      bg.setAttribute("role", "dialog");
      bg.setAttribute("aria-modal", "true");
      bg.style.zIndex = "10050";
      bg.innerHTML = `<div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">Are you sure?</h2>
        <p class="sub">${esc(message || "This message may come across as hurtful or threatening. You can edit it, or send it anyway.")}</p>
        <button type="button" class="btn primary" style="margin-top:14px;width:100%" data-abuse="send">Send</button>
        <button type="button" class="btn ghost" style="margin-top:8px;width:100%" data-abuse="edit">Edit</button></div>`;
      const done = (val) => { try { bg.remove(); } catch (_) {} resolve(val); };
      bg.addEventListener("click", (e) => {
        e.stopPropagation();
        const b = e.target && e.target.closest ? e.target.closest("[data-abuse]") : null;
        if (b) return done(b.getAttribute("data-abuse") === "send");
        if (e.target === bg) done(false);
      }, true);
      document.body.appendChild(bg);
      const first = bg.querySelector('[data-abuse="edit"]');
      if (first) try { first.focus(); } catch (_) {}
    });
  }
  // "It's fine" on a flagged message is remembered on this device.
  function abuseFineKey(kind, id) { return kind + ":" + id; }
  function abuseFineSet() {
    try { return new Set(JSON.parse(localStorage.getItem("kandi-abuse-fine") || "[]")); } catch (_) { return new Set(); }
  }
  function abuseIsFine(kind, id) { return abuseFineSet().has(abuseFineKey(kind, id)); }
  function abuseMarkFine(key) {
    const set = abuseFineSet();
    set.add(key);
    try { localStorage.setItem("kandi-abuse-fine", JSON.stringify(Array.from(set).slice(-500))); } catch (_) {}
  }
  function abusePromptHtml(kind, msgId, userId) {
    if (abuseIsFine(kind, msgId)) return "";
    const reportAct = kind === "chat" ? `data-act="abuse-report-msg" data-id="${Number(msgId)}"` : `data-act="abuse-report-user" data-id="${Number(userId)}"`;
    return `<div class="abuse-prompt" data-abuse-key="${esc(abuseFineKey(kind, msgId))}" role="group" aria-label="Does this bother you?">
      <span>Does this bother you?</span>
      <button type="button" class="abuse-btn" ${reportAct}>Report</button>
      <button type="button" class="abuse-btn" data-act="abuse-fine" data-id="${esc(abuseFineKey(kind, msgId))}">It's fine</button>
    </div>`;
  }
  // In-chat safety nudge (server flag CHAT_SAFETY_NUDGES, off by default; m.nudge only arrives while it's on).
  // Shown to the recipient under a received message. "It's fine" is remembered on this device (key "nudge:<id>",
  // crew "nudge:crew:<id>", in the same store as the harassment prompt).
  const NUDGE_COPY = {
    money: { title: "This message mentions money.", body: "Never send money, gift cards or crypto to someone you haven't met in person, even if they have a good reason." },
    off_app: { title: "This message moves the chat off Raveheart.", body: "Take your time. Scammers often push people to another app or a phone number fast. You can keep chatting here until you're comfortable." },
  };
  function nudgeFineKey(kind, msgId) { return kind === "crew" ? "nudge:crew:" + Number(msgId) : "nudge:" + Number(msgId); }
  function nudgePromptHtml(kind, msgId, userId, nudgeKind) {
    const copy = NUDGE_COPY[nudgeKind];
    if (!copy || !msgId) return "";
    const key = nudgeFineKey(kind, msgId);
    if (abuseFineSet().has(key)) return "";
    const reportAct = kind === "crew" ? `data-act="nudge-report-user" data-id="${Number(userId)}"` : `data-act="nudge-report-msg" data-id="${Number(msgId)}"`;
    return `<div class="nudge-prompt" data-nudge-key="${esc(key)}" role="group" aria-label="${esc(copy.title)}">
      <div class="nudge-prompt-text"><strong>${esc(copy.title)}</strong><span>${esc(copy.body)}</span></div>
      <button type="button" class="abuse-btn" ${reportAct}>Report</button>
      <button type="button" class="abuse-btn" data-act="open-safety-tips">Safety tips</button>
      <button type="button" class="abuse-btn" data-act="nudge-fine" data-id="${esc(key)}">It's fine</button>
    </div>`;
  }
  async function apiCore(path, opts) {
    opts = opts || {};
    const method = String(opts.method || "GET").toUpperCase();
    const isForm = typeof FormData !== "undefined" && opts.body instanceof FormData;
    const body = opts.body && typeof opts.body !== "string" && !isForm ? JSON.stringify(opts.body) : opts.body;
    const headers = Object.assign({}, isForm ? {} : { "Content-Type": "application/json" }, opts.headers || {});
    if (isNativeIos() && !headers["X-Kandi-Client"]) headers["X-Kandi-Client"] = "ios";
    if (isNativeAndroid() && !headers["X-Kandi-Client"]) headers["X-Kandi-Client"] = "android";
    const attempts = method === "GET" ? 3 : 2;
    if (navigator.onLine === false) throw friendlyNetError();
    netStart();
    try {
      for (let i = 0; i < attempts; i++) {
        const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timer = ctrl ? setTimeout(() => ctrl.abort(), opts.timeout || 45000) : null;
        let res;
        try {
          res = await fetch(path, { method, credentials: "include", cache: "no-store", headers, body, signal: ctrl ? ctrl.signal : undefined });
        } catch (err) {
          clearTimeout(timer);
          // Only retry writes when the request never reached the server (offline / DNS / cold start reset).
          if (i < attempts - 1 && (method === "GET" || !(err && err.name === "AbortError"))) { await sleep(1200 * (i + 1)); continue; }
          throw friendlyNetError();
        }
        clearTimeout(timer);
        if ((res.status === 502 || res.status === 503 || res.status === 504) && i < attempts - 1) { await sleep(1500 * (i + 1)); continue; }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          const err = new Error(data.error || (res.status >= 500 ? "Something went wrong on our side. Try again." : res.statusText || "Request failed"));
          err.status = res.status;
          err.data = data;
          if (res.status === 403 && data && data.code === "banned") {
            state.bannedMessage = data.error || "";
            if (state.view !== "banned") { state.view = "banned"; state.overlay = null; render(); }
          }
          if (res.status === 403 && data && data.code === "invite_only" && data.signedIn) {
            // Invite-only: this account isn't approved yet. Only the invite-only screen (log out / delete account) works.
            state.inviteUsername = data.username || (state.me && state.me.username) || state.inviteUsername || "";
            if (state.view !== "inviteOnly") {
              state.view = "inviteOnly"; state.overlay = null; state.err = ""; state.info = ""; state.inviteDelete = false;
              if (ws) { try { ws.close(); } catch (_) {} ws = null; }
              render();
            }
          }
          if (res.status === 403 && data && data.code === "age_blocked") {
            if (data.user) state.me = Object.assign({}, state.me || {}, data.user);
            else if (state.me) state.me.ageCheck = data.ageCheck || { status: "under18" };
            if (state.view !== "ageBlocked") {
              state.view = "ageBlocked"; state.overlay = null; state.err = "";
              render();
            }
          }
          if (res.status === 403 && data && data.code === "email_unverified" && state.me && state.view !== "verify" && state.view !== "ageBlocked") {
            state.me.emailLocked = true;
            state.view = "verify"; state.overlay = null; state.err = "";
            render();
          }
          if (res.status === 403 && data && data.code === "terms_required" && state.me && state.view !== "termsAccept" && state.view !== "verify" && state.view !== "ageBlocked" && ((method === "POST" && /^\/api\/(chats\/\d+|groups\/\d+\/messages)(\?|$)/.test(path)) || state.firstSendPending) && !state.screeningSheet && termsSendBoxApplies()) {
            // Send-time case: keep the chat open and show the terms as a box over it.
            state.termsSendBox = true;
            render();
          } else if (res.status === 403 && data && data.code === "terms_required" && state.me && state.view !== "termsAccept" && state.view !== "verify" && state.view !== "ageBlocked" && !(state.screeningSheet && termsSendBoxApplies())) {
            if (data.user) state.me = Object.assign({}, state.me, data.user);
            else state.me.needsTerms = true;
            rememberTermsReturn();
            // Keep the blocked action (not a read) so it can run again once the member agrees.
            if (method !== "GET") state.termsRetry = { path, opts };
            state.view = "termsAccept"; state.overlay = null; state.err = "";
            render();
          }
          if (res.status === 403 && data && data.code === "selfie_required" && state.me) {
            if (data.selfie) state.me.selfie = data.selfie;
            const note = data.error || "";
            setTimeout(() => { openGetVerified({ gateNote: note }); }, 0);
          }
          if (res.status === 401 && state.view === "app" && !/^\/api\/(login|signup|claim)/.test(path)) {
            state.me = null; state.view = "auth"; state.overlay = null; resetPickDrafts();
            state.err = "Your session ended. Log in again.";
            render();
          }
          throw err;
        }
        return data;
      }
    } finally {
      netEnd();
    }
  }
  let toastTimer = null;
  function toast(msg, kind) {
    if (!msg) return;
    // The gate screen is already up for this error; don't stack a red toast on it.
    if (state.view === "termsAccept" && /^Please agree to the updated Terms of Service/.test(String(msg))) return;
    let el = document.getElementById("kandi-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "kandi-toast";
      el.setAttribute("role", "status");
      el.setAttribute("aria-live", "polite");
      document.body.appendChild(el);
    }
    el.className = "toast show" + (kind ? " " + kind : "");
    el.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.className = "toast"; }, 4200);
  }

  let ws;
  let wsRetry = 0;
  let wsTimer = null;
  function isTypingInField() {
    const a = document.activeElement;
    return !!(a && a.getAttribute && a.getAttribute("data-field"));
  }
  function chatComposerFocused() {
    const a = document.activeElement;
    if (!a || !a.getAttribute || a.getAttribute("data-field") !== "chat") return false;
    const wrap = document.querySelector(".chat-composer-wrap");
    return !!(wrap && wrap.contains(a));
  }
  function isOpenChatFrom(msg) {
    if (!(state.overlay && state.overlay.type === "chat")) return false;
    if (msg && msg.matchId != null && state.chatMatchId != null && Number(msg.matchId) === Number(state.chatMatchId)) return true;
    if (msg && msg.from && state.chatWith && Number(msg.from.id) === Number(state.chatWith.id)) return true;
    return false;
  }
  function quiet(promise) {
    return Promise.resolve(promise).then(() => { if (!isTypingInField()) render(); }).catch(() => {});
  }
  // ---- Push notifications (native app only). Every function here is a no-op in a normal browser. ----
  // wantAsk: the "Get notified?" sheet is due and shows as soon as no other sheet is open.
  // dismissed: closed without choosing this session (asked again next launch, not marked asked).
  const pushState = { listening: false, pending: null, wantAsk: false, dismissed: false };
  // A tapped web notification opens /?push=<json> when no Raveheart window was open.
  function pushDataClean(d) {
    const out = {};
    if (!d || typeof d !== "object") return null;
    ["type", "userId", "matchId", "crewId", "eventId", "kind", "checkId", "reportId"].forEach((k) => {
      if (d[k] != null && d[k] !== "") out[k] = String(d[k]).slice(0, 80);
    });
    return out.type ? out : null;
  }
  try {
    const qp = new URLSearchParams(location.search);
    if (qp.has("push")) {
      pushState.pending = pushDataClean(JSON.parse(qp.get("push") || "{}"));
      qp.delete("push");
      const rest = qp.toString();
      history.replaceState({}, "", location.pathname + (rest ? "?" + rest : "") + location.hash);
    }
  } catch (_) { /* bad link: ignore */ }
  function pushPlugin() {
    try {
      const cap = window.Capacitor;
      if (!cap || typeof cap.isNativePlatform !== "function" || !cap.isNativePlatform()) return null;
      const p = cap.Plugins && cap.Plugins.PushNotifications;
      return p && typeof p.register === "function" ? p : null;
    } catch (_) { return null; }
  }
  function pushPlatform() {
    try { return window.Capacitor.getPlatform() === "android" ? "android" : "ios"; } catch (_) { return "ios"; }
  }
  // ---- Web Push (website and Home Screen web app). Same shape as the native plugin:
  // checkPermissions / requestPermissions / register. Only where PushManager exists,
  // so on iPhone only the Home Screen app (iOS 16.4+), never a normal Safari tab. ----
  let webPushApi = null;
  let webPushKey = null; // null = not fetched yet, "" = web push is off on the server
  function webPushSupported() {
    try {
      if (window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform()) return false;
      return Boolean(window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window);
    } catch (_) { return false; }
  }
  function isIosBrowserTab() {
    try {
      if (window.Capacitor && typeof window.Capacitor.isNativePlatform === "function" && window.Capacitor.isNativePlatform()) return false;
      const ua = navigator.userAgent || "";
      const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
      const standalone = navigator.standalone === true || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
      return ios && !standalone && !("PushManager" in window);
    } catch (_) { return false; }
  }
  async function webPushServerKey() {
    if (webPushKey !== null) return webPushKey;
    try {
      const r = await fetch("/api/push/web/key", { cache: "no-store", credentials: "same-origin" });
      const j = await r.json();
      webPushKey = j && j.enabled && j.publicKey ? String(j.publicKey) : "";
    } catch (_) { return ""; }
    return webPushKey;
  }
  function b64uToBytes(b64u) {
    const pad = "=".repeat((4 - (b64u.length % 4)) % 4);
    const raw = atob((b64u + pad).replace(/-/g, "+").replace(/_/g, "/"));
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }
  function webPerm() {
    const p = Notification.permission;
    return p === "granted" ? "granted" : p === "denied" ? "denied" : "prompt";
  }
  function webPushAdapter() {
    if (!webPushSupported()) return null;
    if (webPushApi) return webPushApi;
    webPushApi = {
      web: true,
      async checkPermissions() {
        // Server off (no VAPID keys) means nothing to offer, so never prompt.
        if (!(await webPushServerKey())) return { receive: "unavailable" };
        return { receive: webPerm() };
      },
      async requestPermissions() {
        const r = await Notification.requestPermission();
        return { receive: r === "granted" ? "granted" : r === "denied" ? "denied" : "prompt" };
      },
      async register() {
        const key = await webPushServerKey();
        if (!key || webPerm() !== "granted") return;
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (sub) {
          // Subscribed under an older key: start over so the server can reach it.
          try {
            const k = sub.options && sub.options.applicationServerKey;
            if (k) {
              const a = new Uint8Array(k), b = b64uToBytes(key);
              if (a.length !== b.length || a.some((v, i) => v !== b[i])) { await sub.unsubscribe(); sub = null; }
            }
          } catch (_) { /* keep it */ }
        }
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uToBytes(key) });
        const json = sub.toJSON();
        try { localStorage.setItem("rh_webpush_endpoint", json.endpoint || ""); } catch (_) {}
        await api("/api/push/web/subscribe", { method: "POST", body: { subscription: { endpoint: json.endpoint, keys: json.keys || {} } } });
      },
    };
    return webPushApi;
  }
  // Native plugin in the iOS/Android app, Web Push in a browser that supports it, else null.
  function pushApi() {
    return pushPlugin() || webPushAdapter();
  }
  async function pushSendToken(token) {
    try { localStorage.setItem("rh_push_token", token); } catch (_) {}
    try { await api("/api/push/register", { method: "POST", body: { token, platform: pushPlatform() } }); } catch (_) {}
  }
  async function pushForgetToken() {
    if (!pushPlugin() && webPushSupported()) {
      let endpoint = "";
      try { endpoint = localStorage.getItem("rh_webpush_endpoint") || ""; localStorage.removeItem("rh_webpush_endpoint"); } catch (_) {}
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg && (await reg.pushManager.getSubscription());
        if (sub) { endpoint = endpoint || sub.endpoint; await sub.unsubscribe(); }
      } catch (_) {}
      if (endpoint) { try { await api("/api/push/web/unsubscribe", { method: "POST", body: { endpoint } }); } catch (_) {} }
      return;
    }
    let token = "";
    try { token = localStorage.getItem("rh_push_token") || ""; } catch (_) {}
    if (!token) return;
    try { await api("/api/push/unregister", { method: "POST", body: { token } }); } catch (_) {}
  }
  function pushListen(p) {
    if (pushState.listening) return;
    pushState.listening = true;
    try {
      p.addListener("registration", (t) => { if (t && t.value) pushSendToken(String(t.value)); });
      p.addListener("registrationError", () => {});
      p.addListener("pushNotificationReceived", () => { /* app is open: the websocket already shows a toast */ });
      p.addListener("pushNotificationActionPerformed", (ev) => {
        const d = ev && ev.notification && ev.notification.data;
        if (d) pushOpen(d);
      });
    } catch (_) {}
  }
  // Tapping a notification: open the chat, crew chat, match, or the Likes tab.
  async function pushOpen(d) {
    if (!(state.view === "app" && state.me)) { pushState.pending = d; return; }
    pushState.pending = null;
    const fake = (v) => ({ getAttribute: (k) => (k === "data-id" ? String(v) : null) });
    try {
      if (d.type === "crew-message" && d.crewId) await handle("open-group", fake(d.crewId));
      else if ((d.type === "message" || d.type === "match") && d.userId) { await loadMatches(); await handle("chat", fake(d.userId)); }
      else if (d.type === "like") await handle("tab", fake("likes"));
      else if (d.type === "lineup" && d.eventId) await handle("event", fake(d.eventId));
      else if (d.type === "show-crew" && d.eventId && SC) await SC.handle("screw-open", fake(d.eventId));
      else if (d.type === "safety") {
        if (d.kind === "safety_due") {
          await loadSafety();
          if (state.safetyCheck) { state.overlay = { type: "safetyActive" }; render(); }
        } else if (d.checkId) await handle("open-safety-alert", fake(d.checkId));
      }
    } catch (_) {}
  }
  async function pushInit() {
    const p = pushApi();
    if (!p || !state.me) return;
    if (!p.web) pushListen(p);
    if (state.me.pushEnabled === false) return;
    let perm = "";
    try { perm = (await p.checkPermissions()).receive; } catch (_) { return; }
    if (perm === "granted") { try { await p.register(); } catch (_) {} return; }
    // First launch too: ask once the app has settled.
    if (perm === "prompt") setTimeout(pushMaybeAsk, 2500);
  }
  // Friendly heads-up first, because iOS only lets us show the real prompt once.
  // "Asked" is saved only when they tap Not now. Tapping outside, or the sheet never
  // getting a chance to show, leaves it due for the next launch.
  function pushAskedBefore() {
    try { return Boolean(localStorage.getItem("rh_push_asked_v2")); } catch (_) { return false; }
  }
  function pushMaybeAsk() {
    const p = pushApi();
    if (!p || !state.me || state.me.pushEnabled === false || pushState.dismissed || pushAskedBefore()) return;
    p.checkPermissions().then((r) => {
      if (r.receive !== "prompt") { pushState.wantAsk = false; return; }
      pushState.wantAsk = true;
      // Another sheet is open (or they're typing): render() shows it once that closes.
      if (!state.overlay && state.view === "app" && !isTypingInField()) render();
    }).catch(() => {});
  }
  function pushAskOverlay() {
    if (!pushState.wantAsk || pushState.dismissed || !state.me || state.view !== "app") return null;
    if (state.me.pushEnabled === false || pushAskedBefore() || !pushApi()) { pushState.wantAsk = false; return null; }
    pushState.wantAsk = false;
    return { type: "pushAsk" };
  }
  async function pushAllow() {
    const p = pushApi();
    if (!p) return false;
    try {
      // Browsers only show the permission prompt straight from a tap, so ask before any await.
      const webAsk = p.web && webPerm() === "prompt" ? p.requestPermissions() : null;
      let perm = webAsk ? (await webAsk).receive : (await p.checkPermissions()).receive;
      if (perm === "prompt") perm = (await p.requestPermissions()).receive;
      if (perm !== "granted") return false;
      await p.register();
      return true;
    } catch (_) { return false; }
  }
  function sendVisibility() {
    if (ws && ws.readyState === 1) { try { ws.send(JSON.stringify({ type: "visibility", visible: !document.hidden })); } catch (_) {} }
  }
  document.addEventListener("visibilitychange", sendVisibility);
  function connectWs() {
    if (!state.me || state.me.emailLocked || isAgeBlocked(state.me)) return;
    if (ws && (ws.readyState === 0 || ws.readyState === 1)) return;
    clearTimeout(wsTimer);
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    try {
      ws = new WebSocket(proto + "//" + location.host + "/ws");
    } catch (_) {
      ws = null;
      return;
    }
    ws.onopen = () => { wsRetry = 0; sendVisibility(); if (pushApi()) pushInit(); };
    ws.onclose = (ev) => {
      ws = null;
      if (!state.me || ev.code === 4001 || ev.code === 4004) return;
      wsRetry = Math.min(wsRetry + 1, 6);
      wsTimer = setTimeout(connectWs, 1000 * Math.pow(2, wsRetry - 1));
    };
    ws.onerror = () => { /* onclose handles reconnects */ };
    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.type === "message-update" && msg.message) {
        const i = (state.chat || []).findIndex((m) => Number(m.id) === Number(msg.message.id));
        if (i >= 0) state.chat[i] = msg.message;
        refreshOpenChat();
      } else if (msg.type === "message") {
        if (isOpenChatFrom(msg)) {
          if (msg.message && !state.chat.some((m) => m.id === msg.message.id)) state.chat.push(msg.message);
          refreshOpenChat({ scroll: true });
          if (state.chatWith) markChatRead(state.chatWith.id);
        } else {
          quiet(Promise.all([loadMatches(), loadUnread()]));
          toast("New message" + (msg.from && msg.from.name ? " from " + msg.from.name : ""));
        }
      } else if (msg.type === "match") {
        quiet(Promise.all([loadMatches(), loadFeed()]));
        setTimeout(pushMaybeAsk, 2500);
        toast((meetCopy().toastText && meetCopy().toastText(msg.matchKind, msg.user && msg.user.name)) || ((matchKindLabel(msg.matchKind) || (isFriendKind(msg.matchKind) ? "You're friends now!" : "It's a match")) + (msg.user && msg.user.name ? (isFriendKind(msg.matchKind) ? ". Welcome " + msg.user.name + " to your crew" : " with " + msg.user.name) : "") + (isFriendKind(msg.matchKind) ? ". Check Chats." : "! Check Chats.")));
      } else if (msg.type === "like") {
        quiet(Promise.all([loadInbound(), loadNotifs()]));
      } else if (msg.type === "unmatch") {
        if (state.overlay && state.overlay.type === "chat" && state.chatWith && Number(state.chatWith.id) === Number(msg.userId)) { const endedKind = (matchForUser(msg.userId) || {}).matchKind; state.overlay = null; toast((meetCopy().unmatchToast && meetCopy().unmatchToast(endedKind)) || (isFriendKind(endedKind) ? "You're no longer friends." : "This match ended.")); }
        quiet(Promise.all([loadMatches(), loadUnread()]));
      } else if (msg.type === "meet-plan") {
        quiet(loadMatches());
        if (state.overlay && (state.overlay.type === "chat" || state.overlay.type === "meetSpot") && Number(msg.matchId) === Number(state.chatMatchId)) {
          state.chatMeetPlan = msg.meetPlan;
        }
        toast((msg.from && msg.from.name ? msg.from.name : "Someone") + " picked a meet spot.");
        if (isChatOpen() && isTypingInField()) refreshOpenChat();
        else render();
      } else if (msg.type === "disappear") {
        if (Number(msg.matchId) === Number(state.chatMatchId)) {
          state.chatDisappear = Boolean(msg.disappear);
          if (msg.message && !state.chat.some((m) => Number(m.id) === Number(msg.message.id))) state.chat.push(msg.message);
          refreshOpenChat({ scroll: true });
        }
      } else if (msg.type === "typing" || msg.type === "typing-stop") {
        // Only the person in the open 1:1 chat can show as typing.
        const inChat = state.overlay && state.overlay.type === "chat" && state.chatWith && Number(state.chatWith.id) === Number(msg.userId);
        if (inChat && Number(msg.matchId) === Number(state.chatMatchId)) {
          clearTimeout(typingHideTimer);
          if (msg.type === "typing") {
            const was = state.typingFrom;
            state.typingFrom = Number(msg.userId);
            typingHideTimer = setTimeout(() => { state.typingFrom = null; paintTyping(); }, 3500);
            if (!was) paintTyping();
          } else if (state.typingFrom) { state.typingFrom = null; paintTyping(); }
        }
      } else if (msg.type === "messages-read") {
        if (msg.readReceipts !== undefined) state.chatReadReceipts = msg.readReceipts !== false;
        if (Number(msg.matchId) === Number(state.chatMatchId)) {
          (msg.messageIds || []).forEach((id) => {
            const m = state.chat.find((x) => Number(x.id) === Number(id));
            if (m) m.readAt = msg.readAt;
          });
          refreshOpenChat();
        }
      } else if (msg.type === "messages-deleted") {
        const ids = new Set((msg.messageIds || []).map(Number));
        const before = state.chat.length;
        if (Number(msg.matchId) === Number(state.chatMatchId) || state.chat.some((m) => ids.has(Number(m.id)))) {
          state.chat = state.chat.filter((m) => !ids.has(Number(m.id)));
          if (state.chatLightbox && ids.has(Number(state.chatLightbox.messageId))) state.chatLightbox = null;
          if (state.chat.length !== before) refreshOpenChat();
        }
        quiet(Promise.all([loadMatches(), loadUnread()]));
      } else if (msg.type === "crew-message") {
        const onGroup = state.overlay && state.overlay.type === "group" && state.group && state.group.group && Number(state.group.group.id) === Number(msg.crewId);
        if (onGroup && msg.message && !(state.groupMessages || []).some((m) => m.id === msg.message.id)) {
          const row = Object.assign({}, msg.message, { from: msg.from });
          state.groupMessages = (state.groupMessages || []).concat([row]);
          if (!appendCrewMessage(row)) render();
        } else {
          toast("New crew message" + (msg.from && msg.from.name ? " from " + msg.from.name : ""));
        }
      } else if (msg.type === "show-crew") {
        if (SC) SC.onWs(msg);
        if (CM) CM.onWs(msg);
      } else if (msg.type === "friend-request") {
        quiet(Promise.all([loadFriendReqs(), loadNotifs()]));
        toast((msg.from && msg.from.name ? msg.from.name : "Someone") + " wants to be friends");
      } else if (msg.type === "crew-invite") {
        quiet(loadCrewInbox());
        if (msg.accepted && msg.group) toast("You're in " + msg.group.name);
        else toast((msg.from && msg.from.name ? msg.from.name + " tagged you in " : "You're invited to ") + ((msg.group && msg.group.name) || "a crew"));
      } else if (msg.type === "safety") {
        quiet(Promise.all([loadSafety(), loadNotifs()]));
        const who = msg.from && msg.from.name ? msg.from.name : "A friend";
        if (msg.kind === "safety_help") toast(who + " says they need help" + (msg.eventLabel ? " at " + msg.eventLabel : "") + ".", "err");
        else if (msg.kind === "safety_missed") toast(who + " missed a Safety Buddy check-in" + (msg.eventLabel ? " at " + msg.eventLabel : "") + ".", "warn");
        else if (msg.kind === "safety_ok") toast(who + " checked in: I'm good.");
        else if (msg.kind === "safety_ended") toast(msg.reason === "home" ? who + " made it home." : who + " ended Safety Buddy.");
        else if (msg.kind === "safety_started") toast(who + " picked you as their Safety Buddy.");
        else if (msg.kind === "safety_due") {
          toast(msg.text || "You good? Tap I'm good.", "warn");
          if (!(state.overlay && (state.overlay.type === "chat" || state.overlay.type === "safetyHelpConfirm" || state.overlay.type === "safetySetup" || state.overlay.type === "safetyActive"))) {
            state.overlay = { type: "safetyActive", nag: true, returnTo: state.overlay };
            render();
          }
        }
        if ((msg.kind === "safety_help" || msg.kind === "safety_missed") && !(state.overlay && (state.overlay.type === "chat" || state.overlay.type === "safetyHelpConfirm"))) {
          state.safetyAlert = msg;
          state.overlay = { type: "safetyIncoming", alert: msg, returnTo: state.overlay };
          render();
        }
      } else if (window.KandiTrades && KandiTrades.onMessage) {
        KandiTrades.onMessage(msg);
      }
    };
  }
  // ---- Typing indicator + read receipts (Priority 2) ----
  let typingHideTimer = null;
  let typingSentAt = 0;
  function wsSend(obj) {
    try { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch (_) {}
  }
  function sendTyping() {
    if (!(state.overlay && state.overlay.type === "chat" && state.chatWith)) return;
    const now = Date.now();
    if (now - typingSentAt < 2000) return;
    typingSentAt = now;
    wsSend({ type: "typing", toUserId: Number(state.chatWith.id) });
  }
  function sendTypingStop() {
    if (!typingSentAt || !state.chatWith) return;
    typingSentAt = 0;
    wsSend({ type: "typing-stop", toUserId: Number(state.chatWith.id) });
  }
  function typingHtml() {
    const on = Boolean(state.typingFrom && state.chatWith && Number(state.typingFrom) === Number(state.chatWith.id));
    const name = state.chatWith ? String(state.chatWith.name || "").split(/\s+/)[0] : "";
    return `<div class="typing-indicator${on ? " on" : ""}" data-testid="typing-indicator" aria-live="polite"${on ? "" : " hidden"}>${on ? `<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>${esc(name || "They")} is typing…` : ""}</div>`;
  }
  function paintTyping() {
    const el = document.querySelector(".typing-indicator");
    if (!el) return;
    const tmp = document.createElement("div");
    tmp.innerHTML = typingHtml();
    if (tmp.firstElementChild) el.replaceWith(tmp.firstElementChild);
  }
  function readReceiptsOn() {
    return !(state.me && state.me.readReceiptsEnabled === false);
  }

  function markChatRead(id) {
    if (!id) return;
    const pending = (state.chat || []).filter((m) => Number(m.fromId) !== Number(state.me && state.me.id) && m.attachType !== "system" && !m.readAt).map((m) => m.id);
    api("/api/chats/" + id + "/read", { method: "POST", body: pending.length ? { messageIds: pending } : {} }).then((r) => {
      let changed = false;
      if (r && r.unread) { state.unreadMsgs = r.unread.total || 0; state.unreadByUser = r.unread.byUser || {}; changed = true; }
      const at = r && r.readAt;
      if (r && r.readReceipts !== undefined) state.chatReadReceipts = r.readReceipts !== false;
      (r && r.readIds || []).forEach((mid) => {
        const m = state.chat.find((x) => Number(x.id) === Number(mid));
        if (m && !m.readAt) { m.readAt = at; changed = true; }
      });
      if (changed) refreshOpenChat();
    }).catch(() => {});
  }
  function scrollChatToEnd() {
    const log = document.querySelector(".chat-log");
    if (log) log.scrollTop = log.scrollHeight;
  }
  // Chat fallback: if the socket is down (Render sleeping, network change), poll the open chat.
  setInterval(() => {
    if (document.hidden || !state.me || !state.overlay) return;
    if (isTypingInField()) return;
    if (isChatOpen() && state.chatWith) {
      if (ws && ws.readyState === 1) return;
      const id = state.chatWith.id;
      api("/api/chats/" + id).then((data) => {
        if (!isChatOpen() || !state.chatWith || state.chatWith.id !== id) return;
        const ids = (data.messages || []).map((m) => m.id).join(",");
        const cur = state.chat.map((m) => m.id).join(",");
        if (ids !== cur || Boolean(data.disappear) !== Boolean(state.chatDisappear)) {
          state.chat = data.messages || [];
          state.chatDisappear = Boolean(data.disappear);
          refreshOpenChat({ scroll: true });
        }
      }).catch(() => {});
      return;
    }
    if (state.overlay.type === "group" && state.group && state.group.membership === "member" && state.group.group) {
      if (ws && ws.readyState === 1) return;
      const gid = state.group.group.id;
      api("/api/groups/" + gid + "/messages").then((data) => {
        if (!state.overlay || state.overlay.type !== "group" || !state.group || !state.group.group || Number(state.group.group.id) !== Number(gid)) return;
        if ((data.messages || []).length !== (state.groupMessages || []).length) { state.groupMessages = data.messages || []; render(); }
      }).catch(() => {});
    }
  }, 5000);
  document.addEventListener("visibilitychange", () => { if (document.hidden) stopSong(); });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.view === "verify" && state.me) { handle("verify-check", null, { quiet: true }); return; }
    if (document.hidden || !state.me || state.view !== "app") return;
    if (!state.selfieCheckedAt || Date.now() - state.selfieCheckedAt > 2 * 60 * 1000) {
      state.selfieCheckedAt = Date.now();
      api("/api/verification").then((d) => {
        if (!d || !d.selfie || !state.me) return;
        const was = JSON.stringify(state.me.selfie || null);
        state.me.selfie = d.selfie;
        state.me.verificationStatus = d.status || "";
        state.me.verified = Boolean(d.verified);
        if (JSON.stringify(d.selfie) !== was) render();
      }).catch(() => {});
    }
    connectWs();
    quiet(Promise.all([loadInbound(), loadMatches(), loadNotifs()]));
  });

  function loadAuthConfig() {
    return api("/api/auth/config", { timeout: 20000 }).then((cfg) => { state.authConfig = cfg || {}; if (state.view === "auth") render(); }).catch(() => {});
  }
  // Signed in but still waiting on the confirmation email: only the "check your email" screen.
  function enterVerify() {
    state.view = "verify"; state.overlay = null; state.err = ""; state.info = "";
    state.drafts.verifyEmail = (state.me && state.me.email) || "";
    if (ws) { try { ws.close(); } catch (_) {} ws = null; }
    render();
  }
  function isAgeBlocked(me) {
    return Boolean(me && me.ageCheck && me.ageCheck.status === "under18");
  }
  function enterAgeBlocked() {
    state.view = "ageBlocked"; state.overlay = null; state.err = ""; state.info = "";
    if (ws) { try { ws.close(); } catch (_) {} ws = null; }
    render();
  }
  function needsTermsAccept(me) {
    return Boolean(me && me.needsTerms);
  }
  // Non-blocking banner (TERMS_REACCEPT_GATE on, member on an older Terms version). It replaces the launch
  // screen: the full gate screen shows only after a blocked action returns terms_required, or when the
  // member taps this banner.
  function termsBannerHtml() {
    if (!state.me || !needsTermsAccept(state.me) || state.view !== "app" || state.termsSendBox) return "";
    return `<div class="terms-banner" data-testid="terms-banner" role="status"><span>We updated our Terms — review and agree</span><button type="button" class="terms-banner-btn" data-act="open-terms-accept" data-testid="terms-banner-open">Review</button></div>`;
  }
  // Remember where the member was (and the blocked action, if any) so the app can put them back after they agree.
  function rememberTermsReturn() {
    if (state.view === "app") state.termsReturn = { view: "app", overlay: state.overlay, tab: state.tab };
  }
  function enterTermsAccept() {
    rememberTermsReturn();
    state.view = "termsAccept"; state.overlay = null; state.err = ""; state.info = "";
    if (ws) { try { ws.close(); } catch (_) {} ws = null; }
    render();
  }
  function appleAgePlugin() {
    try {
      const cap = window.Capacitor;
      if (!cap) return null;
      return (cap.Plugins && cap.Plugins.DeclaredAgeRange) || null;
    } catch (_) { return null; }
  }
  // Android: Google Play Age Signals (native plugin PlayAgeSignals, mobile/plugins/play-age-signals).
  // Same requestAgeRange() shape as the iOS plugin; results go to the same POST /api/age-check
  // with provider "google_play".
  function playAgePlugin() {
    try {
      const cap = window.Capacitor;
      if (!cap) return null;
      return (cap.Plugins && cap.Plugins.PlayAgeSignals) || null;
    } catch (_) { return null; }
  }
  function ageProvider() { return isNativeAndroid() && !isNativeIos() ? "google_play" : "apple"; }
  function agePlugin() { return ageProvider() === "google_play" ? playAgePlugin() : appleAgePlugin(); }
  function isNativeAgeApp() { return isNativeIos() || isNativeAndroid(); }
  function shouldRequestAppleAge(me) {
    if (!isNativeAgeApp() || !me) return false;
    const ac = me.ageCheck || {};
    if (ac.locked || ac.status === "under18" || ac.status === "over18") return false;
    // The server decides when to ask again: never checked, 12 months after a decline, or 30 days
    // after an "unavailable" result. A device/build reason ("unavailable" because of an old iOS or a
    // build without the plugin) is asked at most once per app version, which only this device can tell.
    if (ac.needsCheck === false) return false;
    if (ac.status === "unavailable" && ageAskedThisVersion()) return false;
    return true;
  }
  // Re-ask limits for the age request (Utah Code 13-76-202(2), Cal. Civ. 1798.501(e)). The server owns the
  // 12-month (declined) and 30-day (unavailable) windows for signed-in members. This device keeps the one
  // thing the server can't know: the app version it last asked on. A new account is always asked.
  const AGE_ASKED_KEY = "rh_age_asked";
  const AGE_VERSION_REASONS = ["ios_version", "sdk", "plugin_missing", "web"];
  const AGE_DECLINED_MS = 365 * 86400000;
  const AGE_UNAVAILABLE_MS = 30 * 86400000;
  function ageAppVersion() {
    const i = state.appInfo || {};
    return i.version ? String(i.version) + "+" + String(i.build || "") : "unknown";
  }
  function readAgeAsked() {
    try {
      const v = JSON.parse(localStorage.getItem(AGE_ASKED_KEY) || "null");
      return v && typeof v === "object" ? v : null;
    } catch (_) { return null; }
  }
  function rememberAgeAsked(result) {
    try {
      const st = result && result.status;
      if (st !== "declined" && st !== "unavailable") { localStorage.removeItem(AGE_ASKED_KEY); return; }
      localStorage.setItem(AGE_ASKED_KEY, JSON.stringify({ status: st, reason: st === "unavailable" ? String(result.reason || "unavailable") : "", version: ageAppVersion(), at: Date.now() }));
    } catch (_) {}
  }
  // True when the last "unavailable" result was a device/build reason and this app version already asked.
  function ageAskedThisVersion() {
    const v = readAgeAsked();
    return Boolean(v && v.status === "unavailable" && AGE_VERSION_REASONS.includes(v.reason) && v.version === ageAppVersion());
  }
  // Signed-out launches: don't ask again inside the same limits (declined 12 months; device/build reasons once
  // per app version; any other unavailable reason 30 days).
  function ageAskLimited() {
    const v = readAgeAsked();
    if (!v) return false;
    const age = Date.now() - Number(v.at || 0);
    if (age < 0) return false;
    if (v.status === "declined") return age < AGE_DECLINED_MS;
    if (v.status === "unavailable") return AGE_VERSION_REASONS.includes(v.reason) ? v.version === ageAppVersion() : age < AGE_UNAVAILABLE_MS;
    return false;
  }
  // A launch-time answer that already says this person is under 18 (a closed range under 18, or a shared range that
  // doesn't reach 18). It counts as actual knowledge: sign-up is not offered.
  function launchSignalUnder18(v) {
    if (!v || !v.status) return false;
    const lower = v.lowerBound == null || v.lowerBound === "" ? null : Number(v.lowerBound);
    const upper = v.upperBound == null || v.upperBound === "" ? null : Number(v.upperBound);
    if (v.status === "under18") return true;
    if (v.status === "over18" || v.status === "declined" || v.status === "unavailable" || v.status === "review") return false;
    if (v.status !== "sharing") return false;
    if (lower != null && lower >= 18) return false;
    // Google Play: only a closed range under 18 is a clear minor (anything else goes to review on the server).
    if ((v.provider || "apple") === "google_play") return upper != null && upper < 18;
    return true;
  }
  // Texas Bus. & Com. Code 121.055(b): the phone keeps (and sends) only the status derived from the store's answer,
  // never the range bounds or the declaration. Mirrors resolveSubmission in src/age-check.js. An "over18" that
  // comes with no bounds is read as under18 here (the safe direction).
  function ageBound(v) {
    if (v == null || v === "") return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 && n <= 130 ? n : null;
  }
  function deriveAgeStatus(r) {
    if (!r) return "unavailable";
    const raw = String(r.status || "").trim().toLowerCase().replace(/[\s-]/g, "_");
    const p = String(r.provider || "").trim().toLowerCase().replace(/[\s-]/g, "_");
    const provider = (p === "google" || p === "googleplay" || p === "play" || p === "google_play") ? "google_play" : "apple";
    const lower = ageBound(r.lowerBound != null ? r.lowerBound : (r.ageLower != null ? r.ageLower : r.lower));
    const upper = ageBound(r.upperBound != null ? r.upperBound : (r.ageUpper != null ? r.ageUpper : r.upper));
    if (raw === "declined" || raw === "declined_sharing" || raw === "declinedsharing") return "declined";
    if (raw === "unavailable" || raw === "not_available" || raw === "error") return "unavailable";
    if (raw === "review" && provider === "google_play") return "review";
    if (raw === "under18") return "under18";
    if (raw === "sharing" || raw === "over18") {
      if (lower != null && lower >= 18) return "over18";
      if (raw === "over18") return "under18";
      if (provider === "google_play") return upper != null && upper < 18 ? "under18" : "review";
      return "under18";
    }
    return "unavailable";
  }
  // What POST /api/age-check gets: the derived status, the short reason code and the provider. No bounds.
  function ageCheckBody(r, status) {
    const body = { status: status || deriveAgeStatus(r) };
    if (r && r.reason) body.reason = r.reason;
    if (r && r.provider) body.provider = r.provider;
    return body;
  }
  // The native sheet can hang on some devices. If it does, skip it for the rest of
  // this launch only, and still submit its answer if it arrives late.
  let agePluginHungThisLaunch = false;
  let agePluginPending = null;
  try { localStorage.removeItem("rh_age_plugin_hung"); } catch (_) {}
  function applyAgeCheckResult(data) {
    if (data && data.user) state.me = Object.assign({}, state.me || {}, data.user);
    else if (data && data.ageCheck && state.me) state.me.ageCheck = data.ageCheck;
    if (isAgeBlocked(state.me)) { enterAgeBlocked(); return; }
    // Ambiguous Google Play result: the account is held for selfie review (blocking selfie screen).
    if (data && data.ageCheck && data.ageCheck.status === "review" && state.me && state.me.selfie && state.me.selfie.blocked) { render(); return; }
    syncSignificantChange();
  }
  // Apple Significant Change API (PermissionKit / Declared Age Range, iOS 26.4+).
  // Bump the id when a release adds something Apple would treat as a significant change.
  const SIGNIFICANT_CHANGE = {
    id: "2026-12-push-crew-safety",
    description: "This update adds push notifications, Find My Crew location sharing with friends you choose at a show, and new safety tools for reporting messages, photos, and misconduct.",
  };
  let significantChangeBusy = false;
  async function syncSignificantChange() {
    try {
      if (significantChangeBusy || !isNativeIos() || !state.me || isAgeBlocked(state.me)) return;
      const plugin = appleAgePlugin();
      if (!plugin || typeof plugin.requestSignificantChange !== "function") return;
      const done = state.me.notices && state.me.notices.significantChange;
      if (done && done.id === SIGNIFICANT_CHANGE.id) return;
      significantChangeBusy = true;
      const ac = state.me.ageCheck || {};
      const r = await plugin.requestSignificantChange({ description: SIGNIFICANT_CHANGE.description, isMinor: ac.status === "under18" });
      const status = (r && r.status) || "unavailable";
      await api("/api/significant-change", { method: "POST", body: { id: SIGNIFICANT_CHANGE.id, status, reason: (r && r.reason) || "" } });
      if (["acknowledged", "asked_parent", "not_required"].includes(status) && state.me) {
        state.me.notices = Object.assign({}, state.me.notices || {}, { significantChange: { id: SIGNIFICANT_CHANGE.id, status } });
      }
    } catch (_) { /* never block the app on this */ }
    finally { significantChangeBusy = false; }
  }
  // Cal. Civ. 1798.501(d)(1)(A) (AB 1043/AB 1856, from Jan 1, 2027): request the age-range
  // signal when the app is launched, not only after sign-in. On a launch with nobody signed
  // in, ask Apple once and keep only the result on this device; it is sent with the first
  // sign-in or sign-up so the member isn't asked twice (Utah 13-76-202(2) limits re-asks).
  const AGE_LAUNCH_KEY = "rh_age_launch";
  function storedLaunchAge() {
    try {
      let v = JSON.parse(localStorage.getItem(AGE_LAUNCH_KEY) || "null");
      // An entry saved by an older app version may hold the range bounds and declaration. Convert it to the
      // derived status, drop those fields and save it back (it keeps its time, so it still expires after 30 days).
      if (v && typeof v === "object" && (v.status === "sharing" || "lowerBound" in v || "upperBound" in v || "declaration" in v)) {
        v = { status: deriveAgeStatus(v), reason: v.reason, provider: v.provider, at: v.at, source: v.source || "launch" };
        try { localStorage.setItem(AGE_LAUNCH_KEY, JSON.stringify(v)); } catch (_) {}
      }
      if (v && v.status && v.status !== "unavailable" && Date.now() - Number(v.at || 0) < 30 * 86400000) return v;
    } catch (_) {}
    return null;
  }
  async function requestLaunchAgeSignal() {
    try {
      if (!isNativeAgeApp() || state.me || storedLaunchAge() || agePluginPending || ageAskLimited()) return;
      const plugin = agePlugin();
      if (!plugin || typeof plugin.requestAgeRange !== "function") return;
      const native = Promise.resolve(plugin.requestAgeRange({ ageGate: 18 }));
      agePluginPending = native;
      const r = await native.finally(() => { agePluginPending = null; });
      if (r && r.status) {
        rememberAgeAsked(r);
        const keep = { status: deriveAgeStatus(Object.assign({}, r, { provider: r.provider || ageProvider() })), reason: r.reason, provider: r.provider || ageProvider(), at: Date.now(), source: "launch" };
        try { localStorage.setItem(AGE_LAUNCH_KEY, JSON.stringify(keep)); } catch (_) {}
      }
    } catch (_) { /* never block the sign-in screen */ }
  }
  async function syncAppleAgeCheck(opts) {
    opts = opts || {};
    if (!isNativeAgeApp() || !state.me) return;
    if (!opts.force && !shouldRequestAppleAge(state.me)) { syncSignificantChange(); return; }
    const plugin = agePlugin();
    let result;
    const launch = !opts.force ? storedLaunchAge() : null;
    if (launch) {
      result = Object.assign({}, launch);
      delete result.at; delete result.source;
      try { localStorage.removeItem(AGE_LAUNCH_KEY); } catch (_) {}
    } else if (agePluginPending || (agePluginHungThisLaunch && !opts.force)) {
      // Already waiting on (or stuck in) the native sheet this launch; don't stack another.
      return;
    } else if (!plugin || typeof plugin.requestAgeRange !== "function") {
      if (!opts.force && state.me.ageCheck && state.me.ageCheck.status === "unavailable") return;
      result = { status: "unavailable", reason: "plugin_missing", provider: ageProvider() };
    } else {
      try {
        // Never let a stuck native sheet freeze login or app start: stop waiting after 6s,
        // record "unavailable" (asked again next launch), and keep listening for the real answer.
        let timer;
        let timedOut = false;
        const native = Promise.resolve(plugin.requestAgeRange({ ageGate: 18 }));
        agePluginPending = native;
        native.then((late) => {
          agePluginPending = null;
          if (!timedOut || !late || !late.status) return;
          api("/api/age-check", { method: "POST", body: ageCheckBody(late) }).then(applyAgeCheckResult).catch((err) => {
            if (err && err.data && err.data.code === "age_blocked") applyAgeCheckResult(err.data);
          });
        }, () => { agePluginPending = null; });
        try {
          result = await Promise.race([
            native,
            new Promise((resolve) => { timer = setTimeout(() => {
              timedOut = true;
              agePluginHungThisLaunch = true;
              resolve({ status: "unavailable", reason: "plugin_timeout", provider: ageProvider() });
            }, 6000); }),
          ]);
        } finally { clearTimeout(timer); }
      } catch (_) {
        result = { status: "unavailable", reason: "plugin_error", provider: ageProvider() };
      }
    }
    if (!launch) rememberAgeAsked(result || { status: "unavailable", reason: "empty" });
    try {
      // The stored launch entry already holds the derived status (deriveAgeStatus ran when it was saved or
      // converted), so it is sent as is; deriving it again would read a bound-less over18 as under18.
      const sent = result || { status: "unavailable", reason: "empty", provider: ageProvider() };
      const data = await api("/api/age-check", { method: "POST", body: ageCheckBody(sent, launch ? launch.status : null) });
      applyAgeCheckResult(data);
    } catch (err) {
      if (err && err.data && err.data.code === "age_blocked") applyAgeCheckResult(err.data);
    }
  }
  function isAdminPath() {
    return /^\/admin\/(verify|invites|lineups|reports|access)\/?$/.test(location.pathname || "");
  }
  function adminSectionFromPath() {
    if (/\/admin\/access\/?$/.test(location.pathname || "")) return "access";
    if (/\/admin\/reports\/?$/.test(location.pathname || "")) return "reports";
    if (/\/admin\/invites\/?$/.test(location.pathname || "")) return "invites";
    if (/\/admin\/lineups\/?$/.test(location.pathname || "")) return "lineups";
    return "verify";
  }
  async function loadAdminVerifications(status) {
    const st = status || "pending";
    state.adminVerify = Object.assign({}, state.adminVerify || {}, { status: st, loading: true, requests: (state.adminVerify && state.adminVerify.requests) || [] });
    render();
    try {
      const data = await api("/api/admin/verifications?status=" + encodeURIComponent(st));
      state.adminVerify = { status: st, loading: false, requests: (data && data.requests) || [] };
    } catch (err) {
      state.adminVerify = { status: st, loading: false, requests: [], error: err.message || "Couldn't load requests." };
      toast(err.message || "Couldn't load requests.", "err");
      if (err.status === 404) { state.view = "app"; history.replaceState({}, "", "/"); }
    }
    render();
  }
  async function loadAdminAccess() {
    state.adminAccess = Object.assign({ invites: [], accounts: [], counts: {} }, state.adminAccess || {}, { loading: true });
    render();
    try {
      const data = await api("/api/admin/access");
      state.adminAccess = { loading: false, gateOn: data.gateOn, invites: data.invites || [], accounts: data.accounts || [], counts: data.counts || {} };
    } catch (err) {
      state.adminAccess = { loading: false, invites: [], accounts: [], counts: {}, error: err.message || "Couldn't load access." };
      toast(err.message || "Couldn't load access.", "err");
      if (err.status === 404) { state.view = "app"; history.replaceState({}, "", "/"); }
    }
    render();
  }
  async function loadAdminReferrals() {
    state.adminReferrals = Object.assign({}, state.adminReferrals || {}, { loading: true, referrers: (state.adminReferrals && state.adminReferrals.referrers) || [] });
    render();
    try {
      const data = await api("/api/admin/referrals");
      state.adminReferrals = { loading: false, goal: (data && data.goal) || 6, referrers: (data && data.referrers) || [] };
    } catch (err) {
      state.adminReferrals = { loading: false, referrers: [], error: err.message || "Couldn't load referrers." };
      toast(err.message || "Couldn't load referrers.", "err");
      if (err.status === 404) { state.view = "app"; history.replaceState({}, "", "/"); }
    }
    render();
  }
  async function loadAdminLineups(eventId) {
    const evId = eventId != null ? eventId : (state.adminLineups && state.adminLineups.eventId) || "";
    state.adminLineups = Object.assign({}, state.adminLineups || {}, { loading: true, eventId: evId, sets: (state.adminLineups && state.adminLineups.sets) || [], pending: (state.adminLineups && state.adminLineups.pending) || [] });
    render();
    try {
      await loadAdminEvents();
      const q = evId ? "/api/admin/sets?status=all&eventId=" + encodeURIComponent(evId) : "/api/admin/sets?status=all";
      const all = evId ? await api(q) : { sets: [] };
      state.adminLineups = { loading: false, eventId: evId, pending: [], sets: (all && all.sets) || [] };
    } catch (err) {
      state.adminLineups = { loading: false, eventId: evId, pending: [], sets: [], error: err.message || "Couldn't load lineups." };
      toast(err.message || "Couldn't load lineups.", "err");
      if (err.status === 404) { state.view = "app"; history.replaceState({}, "", "/"); }
    }
    render();
  }
  async function loadAdminReports(status) {
    const st = status || (state.adminReports && state.adminReports.status) || "open";
    state.adminReports = Object.assign({}, state.adminReports || {}, { status: st, loading: true, reports: (state.adminReports && state.adminReports.reports) || [] });
    render();
    try {
      const [data, td] = await Promise.all([
        api("/api/admin/reports?status=" + encodeURIComponent(st)),
        api("/api/admin/takedowns?status=" + (st === "resolved" ? "closed" : st)).catch(() => null),
      ]);
      state.adminReports = { status: st, loading: false, open: data.open || 0, reports: data.reports || [] };
      state.adminTakedowns = td ? { open: td.open || 0, requests: td.requests || [], retentionDays: td.retentionDays, loadedAt: Date.now() } : null;
      startTakedownClock();
    } catch (err) {
      state.adminReports = { status: st, loading: false, reports: [], error: err.message || "Couldn't load reports." };
    }
    render();
  }
  async function openAdminSection(section) {
    const sec = ["invites", "lineups", "reports", "access"].includes(section) ? section : "verify";
    state.adminSection = sec;
    state.view = "adminVerify";
    history.replaceState({}, "", "/admin/" + sec);
    render();
    if (sec === "access") await loadAdminAccess();
    else if (sec === "reports") await loadAdminReports();
    else if (sec === "invites") await loadAdminReferrals();
    else if (sec === "lineups") {
      if (!state.eventsLoaded) try { await loadEvents(); } catch (_) {}
      await loadAdminLineups((state.adminLineups && state.adminLineups.eventId) || "");
    }
    else await loadAdminVerifications((state.adminVerify && state.adminVerify.status) || "pending");
  }
  async function maybeOpenAdmin() {
    if (!(state.pendingAdmin || isAdminPath())) return false;
    const section = state.pendingAdminSection || adminSectionFromPath();
    state.pendingAdmin = false;
    state.pendingAdminSection = "";
    if (state.me && state.me.isAdmin) {
      await openAdminSection(section);
      return true;
    }
    if (isAdminPath()) history.replaceState({}, "", "/");
    return false;
  }
  async function loadReferral() {
    try {
      state.referral = await api("/api/referral");
    } catch (err) {
      state.referral = { error: err.message || "Couldn't load your invite." };
    }
  }
  async function loadJoinFromUrl() {
    const m = (location.pathname || "").match(/^\/join\/([^/]+)\/?$/);
    if (!m) return false;
    const code = decodeURIComponent(m[1] || "").trim();
    try {
      const data = await api("/api/referral/preview/" + encodeURIComponent(code), { timeout: 20000 });
      state.pendingReferral = { code: data.code, name: data.name };
      state.drafts.referralCode = data.code;
      return "ok";
    } catch (e) {
      state.pendingReferral = null;
      state.err = e.message || "That invite code isn't valid.";
      return "invalid";
    }
  }
  async function loadShowFromUrl() {
    const m = (location.pathname || "").match(/^\/s\/([^/]+)\/?$/);
    if (!m) return false;
    const id = decodeURIComponent(m[1] || "");
    history.replaceState({}, "", "/");
    try {
      const data = await api("/api/shows/" + encodeURIComponent(id), { timeout: 20000 });
      state.pendingShow = { event: data.show };
      return data.signedIn ? "signed-in" : "signed-out";
    } catch (e) {
      state.pendingShow = null;
      state.err = e.message || "That show link isn't working anymore.";
      return "invalid";
    }
  }
  async function openPendingShow() {
    const ev = state.pendingShow && state.pendingShow.event;
    if (!ev || !state.me || state.view !== "app") return;
    if (!(state.events || []).some((x) => String(x.id) === String(ev.id))) {
      state.events = [ev].concat(state.events || []);
    }
    state.pendingShow = null;
    state.tab = "events";
    state.overlay = { type: "event", id: ev.id };
    try { await loadEventPosts(ev.id); } catch (_) {}
    render();
  }
  async function loadShareFromUrl() {
    const m = (location.pathname || "").match(/^\/u\/([A-Za-z0-9_]{3,20})\/?$/);
    if (!m) return false;
    const token = new URLSearchParams(location.search).get("k") || "";
    history.replaceState({}, "", "/");
    try {
      const data = await api("/api/share/" + encodeURIComponent(m[1]) + "?k=" + encodeURIComponent(token), { timeout: 20000 });
      state.pendingShare = { profile: data.profile, token, following: data.following, isMe: data.isMe };
      return data.signedIn ? "signed-in" : "signed-out";
    } catch (e) {
      state.pendingShare = null;
      state.err = e.message || "This profile link isn't working anymore.";
      return "invalid";
    }
  }
  async function boot() {
    if (navigator.onLine === false) {
      state.view = "offline";
      state.err = "Can't reach Raveheart right now.";
      render();
      return;
    }
    loadAuthConfig();
    // Invite link (https://raveheart.app/invite/CODE): remember the code; it fills the sign-up form when signed out.
    {
      const im = (location.pathname || "").match(/^\/invite\/([A-Za-z0-9-]{6,40})\/?$/);
      if (im) { state.pendingInvite = im[1]; try { history.replaceState({}, "", "/"); } catch (_) {} }
      // Bare shared links /join and /invite (no code): open sign-up when signed out, the app when signed in.
      if (/^\/(join|invite)\/?$/i.test(location.pathname || "")) { state.pendingBareJoin = true; try { history.replaceState({}, "", "/"); } catch (_) {} }
    }
    // App-open intro (nav v2 only, every open, no skip). Browser preview (?nav=v2) is known right away;
    // the iOS build gate is known once the App plugin answers.
    if (navV2() && window.KandiIntro) window.KandiIntro.play();
    await detectNavV2Native();
    if (navV2() && window.KandiIntro) window.KandiIntro.play();
    const showLink = await loadShowFromUrl();
    if (showLink === "signed-out" || showLink === "invalid") {
      let meOk = false;
      if (showLink === "invalid") { try { const me0 = await api("/api/me", { timeout: 20000 }); applyMe(me0); meOk = true; } catch (_) {} }
      if (!meOk) { state.view = "showLanding"; render(); return; }
      toast(state.err || "That show link isn't working anymore.", "err"); state.err = "";
    }
    const joinLink = await loadJoinFromUrl();
    if (joinLink === "ok" || joinLink === "invalid") {
      let meOk = false;
      try { const me0 = await api("/api/me", { timeout: 20000 }); applyMe(me0); meOk = true; } catch (_) {}
      if (!meOk) {
        state.view = "joinLanding";
        render();
        return;
      }
      if (joinLink === "invalid") {
        toast(state.err || "That invite code isn't valid.", "err");
        state.err = "";
      } else if (state.pendingReferral && state.me) {
        history.replaceState({}, "", "/");
        const code = state.pendingReferral.code;
        state.pendingReferral = null;
        try {
          const data = await api("/api/friends/request", { method: "POST", body: { code } });
          const name = (data.person && data.person.name) || "them";
          if (data.state === "matched") toast("You're friends with " + name + " now");
          else toast("Friend request sent to " + name + ". They have to accept before you're friends.");
        } catch (e) {
          toast((e && e.message) || "Couldn't add that friend.", "err");
        }
      }
    }
    const share = await loadShareFromUrl();
    if (share === "signed-out" || share === "invalid") {
      let meOk = false;
      if (share === "invalid") { try { const me0 = await api("/api/me", { timeout: 20000 }); applyMe(me0); meOk = true; } catch (_) {} }
      if (!meOk) { state.view = "shareLanding"; render(); return; }
      toast(state.err || "That profile link isn't working anymore.", "err"); state.err = "";
    }
    const claimToken = (function () {
      const path = location.pathname || "";
      const m = path.match(/^\/claim\/([^/]+)\/?$/);
      if (m) return decodeURIComponent(m[1]);
      const q = new URLSearchParams(location.search).get("claim");
      if (q) return q;
      const h = (location.hash || "").replace(/^#/, "");
      if (h.startsWith("claim=")) return h.slice(6);
      return "";
    })();
    if (claimToken) {
      state.claimToken = claimToken;
      state.drafts.claimPass = "";
      state.drafts.claimAge = "";
      try {
        const info = await api("/api/claim/" + encodeURIComponent(claimToken));
        state.claim = info;
        state.view = "claim";
      } catch (e) {
        state.err = e.message || "That setup link is invalid or expired.";
        state.view = "auth";
      }
      render();
      return;
    }
    let me;
    state.bootSlow = 0;
    const slow1 = setTimeout(() => { if (state.view === "boot") { state.bootSlow = 1; render(); } }, 5000);
    const slow2 = setTimeout(() => { if (state.view === "boot") { state.bootSlow = 2; render(); } }, 20000);
    try {
      me = await api("/api/me", { timeout: 20000 });
    } catch (e) {
      clearTimeout(slow1); clearTimeout(slow2); state.bootSlow = 0;
      state.view = e && e.status === 401 ? "auth" : (e && e.status === 403 && e.data && e.data.code === "invite_only" ? "inviteOnly" : "offline");
      if (state.view === "inviteOnly") { state.inviteUsername = (e.data && e.data.username) || ""; state.err = ""; render(); return; }
      if (state.view === "auth" && state.pendingInvite) { state.drafts.inviteCode = state.pendingInvite; state.overlay = { type: "signup" }; state.pendingInvite = ""; }
      if (state.view === "auth" && state.pendingBareJoin) { state.pendingBareJoin = false; state.overlay = { type: "signup" }; }
      if (state.view === "auth" && isAdminPath()) { state.pendingAdmin = true; state.pendingAdminSection = adminSectionFromPath(); }
      if (state.view === "auth") setTimeout(() => { requestLaunchAgeSignal(); }, 800);
      state.err = state.view === "offline" ? (e.message || "Can't reach Raveheart right now.") : "";
      render();
      return;
    }
    clearTimeout(slow1); clearTimeout(slow2); state.bootSlow = 0;
    applyMe(me);
    if (isAgeBlocked(state.me)) { enterAgeBlocked(); return; }
    if (state.me && state.me.emailLocked) { enterVerify(); await syncAppleAgeCheck(); return; }
    await syncAppleAgeCheck();
    if (isAgeBlocked(state.me)) return;
    if (isAdminPath() && state.me && state.me.isAdmin) {
      connectWs();
      await openAdminSection(adminSectionFromPath());
      return;
    }
    if (isAdminPath()) history.replaceState({}, "", "/");
    state.view = needsOnboard(state.me) ? "onboard" : "app";
    if (state.view === "onboard") state.onboardStep = onboardResumeStep(state.me);
    connectWs();
    render();
    await refreshAll();
    if (state.me) render();
    await openPendingShow();
    await openPendingMap();
    if (pushState.pending) pushOpen(pushState.pending);
    // Shared links: /?post=123 opens the post, /?u=5 opens a profile.
    // Stripe Checkout returns to /?billing=success|cancel.
    const qs = new URLSearchParams(location.search);
    const billingStatus = qs.get("billing");
    if (billingStatus && !hidePurchases()) {
      if (billingStatus === "success") {
        const sessionId = qs.get("session_id") || qs.get("sessionId") || "";
        try {
          if (sessionId) {
            const data = await api("/api/billing/sync", { method: "POST", body: { sessionId } });
            if (data && data.user) state.me = data.user;
          }
        } catch (_) {}
        if (state.view === "app") state.overlay = { type: "purchased" };
      }
      history.replaceState({}, "", location.pathname || "/");
    } else if (state.view === "app" && qs.get("open") === "membership" && !hidePurchases()) {
      history.replaceState({}, "", "/");
      state.overlay = { type: "membership" };
    } else if (state.view === "app" && qs.get("open") === "upgrade" && !hidePurchases()) {
      // "Add a card" link in the founding free-Plus email.
      history.replaceState({}, "", "/");
      state.overlay = { type: "upgrade", reason: "upgrade" };
      if (state.me && (state.me.isFounder || state.me.isBeta)) state.billing = "founding";
      quiet(Promise.all([loadPlans(), loadFounding()]));
    } else if (state.view === "app" && (qs.get("post") || qs.get("u"))) {
      history.replaceState({}, "", "/");
      try {
        if (qs.get("post")) await handle("open-comments", { getAttribute: (k) => (k === "data-id" ? qs.get("post") : null) });
        else await handle("open-profile", { getAttribute: (k) => (k === "data-id" ? qs.get("u") : null) });
      } catch (_) {}
    } else if (window.KandiTrades && KandiTrades.consumeDeepLink) {
      try { await KandiTrades.consumeDeepLink(); } catch (_) {}
    }
    if (window.KandiTrades && KandiTrades.resumePending) {
      try { await KandiTrades.resumePending(); } catch (_) {}
    }
    if (maybeShowAmbassadorNotice() || maybeShowPrefsCard() || maybeShowAfterDateCheckin()) render();
  }
  function applyMe(data) {
    state.me = data.user;
    if (state.me && data.readReceiptsEnabled !== undefined) state.me.readReceiptsEnabled = data.readReceiptsEnabled !== false;
    if (data.navV2 !== undefined) state.navV2Server = Boolean(data.navV2);
    state.deletionBlocked = Boolean(data.deletionBlocked);
    if (state.me && Array.isArray(data.upcomingShows)) state.me.upcomingShows = data.upcomingShows;
    if (state.me && Array.isArray(data.events)) state.me.events = data.events.map(String);
    state.likesLeft = data.likesLeft == null ? null : data.likesLeft;
    if (data.live) state.live = data.live;
    if (data.locationShare !== undefined) state.locationShare = data.locationShare;
    if (data.genreCatalog) state.genreCatalog = data.genreCatalog;
    else if (data.genres) state.genreCatalog = data.genres;
    if (data.launchBanner) state.launchBanner = data.launchBanner;
    if (data.afterDateCheckin !== undefined) state.afterDateCheckin = data.afterDateCheckin || null;
    if (state.me) setDiscoverMode(state.discoverMode || readStoredDiscoverMode(), true);
  }
  // After a refresh or re-login mid-onboarding, pick up where they left off instead of step 1.
  function onboardResumeStep(u) {
    if (!u || !u.homeLocation) return 0;
    if (!(u.vibes || []).length) return 1;
    if (!(u.looking || []).length || !u.meetIntent || !normGenderId(u.gender) || !(u.interestedIn || []).length) return 2;
    if (!(u.prompts || []).length) return 3;
    return 5;
  }
  function needsOnboard(u) {
    return !u || !u.age || u.needsProfile || !u.vibes.length || !u.looking.length || !u.prompts.length;
  }
  function isPlus() {
    const me = state.me;
    if (!me) return false;
    if (me.complimentaryActive || (me.founding && me.founding.complimentaryActive)) return true;
    if (me.plusUntil && Date.parse(me.plusUntil) > Date.now()) return true;
    return me.subscription === "plus" || me.subscription === "vip";
  }
  function founderBadge(person) {
    if (!person || !person.isFounder) return "";
    if (isNativeIos()) return ` <span class="founder-badge">Founding member</span>`;
    const n = person.foundingNumber ? " #" + person.foundingNumber : "";
    return ` <span class="founder-badge">Founding${n}</span>`;
  }
  function foundingStatusLine(person, cap) {
    if (!person || !person.isFounder) return "";
    const months = person.isBeta ? 12 : 3;
    const n = person.foundingNumber ? "#" + person.foundingNumber : "";
    const of = " of " + (cap || 3000);
    return "Founding member: Plus free for " + months + " months" + (n ? ", " + n + of : "");
  }
  function verifiedBadge(person) {
    if (!person || !person.verified) return "";
    return ` <span class="verified-badge" title="Selfie-verified" aria-label="Verified">${kIcon("check")}</span>`;
  }
  function ambassadorBadge(person) {
    if (!person || !person.ambassador) return "";
    return ` <span class="ambassador-badge">Ambassador</span>`;
  }
  function personName(person) {
    if (!person) return "";
    return `${esc(person.name)}${person.age ? ", " + person.age : ""}${verifiedBadge(person)}${ambassadorBadge(person)}${founderBadge(person)}`;
  }
  // After-date check-in (Hinge style; server flag AFTER_DATE_CHECKIN, off by default). The server only sends a
  // prompt after a Safety Buddy night or a show meetup just ended; "Report something" opens the report flow.
  function maybeShowAfterDateCheckin() {
    const c = state.afterDateCheckin;
    if (!c || !state.me || state.view !== "app") return false;
    if (state.overlay) return state.overlay.type === "afterDateCheckin";
    state.overlay = { type: "afterDateCheckin", checkin: c };
    return true;
  }
  function viewAfterDateCheckin(o) {
    const c = (o && o.checkin) || {};
    const where = c.type === "meetup"
      ? (c.otherName ? "Your meetup with " + c.otherName + (c.label ? " at " + c.label : "") : (c.label ? "Your meetup at " + c.label : "Your meetup"))
      : (c.label ? "Your Safety Buddy night at " + c.label : "Your Safety Buddy night");
    return `<div class="overlay top-pad" data-testid="after-date-checkin"><div class="header"><div class="left"><span style="font-weight:600">Check-in</span></div></div>
      <div class="scroll pad">
        <div class="invite-card">
          <p class="tiny">${esc(where)}</p>
          <h2 class="h2" style="font-size:22px;margin-top:6px">${esc(c.prompt || "How did it go? Report anything that felt off.")}</h2>
          <button type="button" class="btn danger" style="margin-top:18px;width:100%" data-act="after-date-report">Report something</button>
          <button type="button" class="btn ghost" style="margin-top:8px;width:100%" data-act="after-date-dismiss">It went fine</button>
          <p class="tiny" style="margin-top:12px">This is optional. In an emergency, call 911.</p>
        </div>
      </div></div>`;
  }
  async function answerAfterDateCheckin(action) {
    const c = state.afterDateCheckin;
    state.afterDateCheckin = null;
    if (c && c.type && c.id) {
      try { await api("/api/after-date-checkin/" + encodeURIComponent(c.type) + "/" + encodeURIComponent(c.id), { method: "POST", body: { action } }); } catch (_) {}
    }
    return c;
  }
  function maybeShowAmbassadorNotice() {
    if (!state.me || !state.me.ambassadorNotice) return false;
    if (state.view !== "app") return false;
    if (state.overlay && state.overlay.type === "ambassadorNotice") return true;
    state.overlay = { type: "ambassadorNotice", returnTo: state.overlay };
    return true;
  }
  function trustNote() {
    return `<p class="trust-note">${kIcon("shield")}<span>Real people only. Every profile can be selfie-verified, and we review reports and remove fakes and scammers fast.</span></p>`;
  }
  async function openGetVerified(opts) {
    if (!state.me) return;
    if (state.overlay && state.overlay.type === "getVerified" && !state.overlay.loading) {
      if (opts && opts.gateNote) { state.overlay.gateNote = opts.gateNote; render(); }
      return;
    }
    const returnTo = state.overlay && state.overlay.type === "settings" ? state.overlay : null;
    state.overlay = { type: "getVerified", returnTo, loading: true, gateNote: (opts && opts.gateNote) || "" };
    render();
    try {
      const data = await api("/api/verification");
      if (data.selfie && state.me) state.me.selfie = data.selfie;
      if (state.me && data.status != null) state.me.verificationStatus = data.status || "";
      state.overlay = Object.assign({}, state.overlay, {
        loading: false,
        status: data.status || "",
        pose: data.pose || {},
        latest: data.latest || null,
        retake: false,
      });
    } catch (err) {
      state.overlay = Object.assign({}, state.overlay, { loading: false });
      toast(err.message || "Couldn't open verification.", "err");
    }
    render();
  }
  function selfieInfo() {
    return (state.me && state.me.selfie) || null;
  }
  // Friendly nudge for anyone without a badge. Dismissing hides it for 3 days.
  function selfieBannerHtml() {
    const s = selfieInfo();
    if (!s || !s.showBanner || s.blocked) return "";
    if (s.state === "pending") {
      return `<div class="nudge selfie-nudge"><span class="selfie-nudge-ic">${kIcon("check")}</span><div class="grow"><strong>Selfie in review</strong><p>${s.mustVerify ? "You can like and message as soon as it's approved." : "Your verified badge shows up once it's approved."}</p></div></div>`;
    }
    let hidden = 0;
    try { hidden = Number(localStorage.getItem("rh-hide-selfie-banner") || 0); } catch (_) {}
    if (!s.mustVerify && hidden && Date.now() - hidden < 3 * 24 * 3600 * 1000) return "";
    const line = s.mustVerify
      ? "Take a quick selfie to get a verified badge and start liking and messaging."
      : "Take a quick selfie to get a verified badge.";
    // SELFIE_BEFORE_MESSAGING (server flag, off by default): messagingLocked is only ever true while it's on.
    const bannerLine = s.messagingLocked ? "Take a quick selfie to send messages." : (s.state === "rejected" ? "Your last selfie didn't match. Try another quick one." : line);
    return `<div class="nudge selfie-nudge"><span class="selfie-nudge-ic">${kIcon("check")}</span><div class="grow"><strong>Verify you're real</strong><p>${esc(bannerLine)}</p></div>
      <button type="button" class="btn sm primary" data-act="open-get-verified">Verify</button>
      ${s.mustVerify ? "" : `<button type="button" class="icon-btn" data-act="dismiss-selfie-banner" aria-label="Dismiss">✕</button>`}</div>`;
  }
  // One line above the composer when SELFIE_BEFORE_MESSAGING locks sending (never shown while the flag is off).
  // The input stays enabled; the server is the gate.
  function messagingSelfieHintHtml() {
    const s = selfieInfo();
    if (!s || !s.messagingLocked) return "";
    if (s.state === "pending") return `<div class="selfie-msg-hint"><span class="grow">Selfie in review. You can send messages once it's approved.</span></div>`;
    return `<div class="selfie-msg-hint"><span class="grow">Verify with a selfie to send messages.</span><button type="button" class="btn sm primary" data-act="open-get-verified">Verify</button></div>`;
  }
  function dobBannerHtml() {
    const me = state.me || {};
    if (!me.needsDateOfBirth) return "";
    let hidden = 0;
    try { hidden = Number(localStorage.getItem("rh-hide-dob-banner") || 0); } catch (_) {}
    if (hidden && Date.now() - hidden < 3 * 24 * 3600 * 1000) return "";
    return `<div class="nudge selfie-nudge"><div class="grow"><strong>Add your date of birth</strong><p>${navV2() ? "Raveheart is 18+." : "Raveheart is 18+. Please confirm your birthday so we can keep the community safe. You can keep using the app in the meantime."}</p></div>
      <button type="button" class="btn sm primary" data-act="open-dob-prompt">Add</button>
      <button type="button" class="icon-btn" data-act="dismiss-dob-banner" aria-label="Dismiss">✕</button></div>`;
  }
  function emailNudgeHtml() {
    const me = state.me || {};
    if (!me.emailNudge) return "";
    let hidden = 0;
    try { hidden = Number(localStorage.getItem("rh-hide-email-nudge") || 0); } catch (_) {}
    if (hidden && Date.now() - hidden < 3 * 24 * 3600 * 1000) return "";
    return `<div class="nudge selfie-nudge"><div class="grow"><strong>Confirm your email</strong><p>${navV2() ? "So we can reach you about your account." : "Add a confirmation so we can reach you about your account. You can keep using Raveheart without it."}</p></div>
      <button type="button" class="btn sm primary" data-act="open-email">Confirm</button>
      <button type="button" class="icon-btn" data-act="dismiss-email-nudge" aria-label="Dismiss">✕</button></div>`;
  }
  function viewDobPrompt() {
    const me = state.me || {};
    return `<div class="overlay" data-act="close-dob-prompt"><div class="sheet" onclick="event.stopPropagation()">
      <h2 class="h2">Date of birth</h2>
      <p class="sub">Raveheart is 18+. We calculate your age from your birthday. This is a soft request — you can dismiss it and keep using the app.</p>
      <label class="label" for="prompt-dob" style="margin-top:16px">Date of birth</label>
      <input id="prompt-dob" data-field="promptDob" type="date" aria-label="Date of birth" value="${esc(state.drafts.promptDob || me.dateOfBirth || "")}" max="${esc(maxAdultDob())}" style="margin-top:8px" />
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      <button type="button" class="btn primary" style="margin-top:16px;width:100%" data-act="save-dob-prompt">Save birthday</button>
      <button type="button" class="btn ghost" style="margin-top:8px;width:100%" data-act="close-dob-prompt">Not now</button>
    </div></div>`;
  }
  // Blocking screen for accounts an admin flagged "verification required".
  function viewTermsAccept() {
    return `<div class="screen splash top-pad" data-testid="terms-accept"><div class="inner auth-card">
      <h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">We updated our Terms</h2>
      <p class="sub">We added a child-safety policy to our Terms of Service. Please read the updates and agree to keep using Raveheart.</p>
      <p class="sub" style="margin-top:14px"><a href="/terms">Terms of Service</a> · <a href="/privacy">Privacy Policy</a> · <a href="/acceptable-use">Acceptable Use Policy</a></p>
      ${state.err ? `<div class="err" style="margin-top:12px">${esc(state.err)}</div>` : ""}
      <button type="button" class="btn primary" data-act="accept-terms" style="margin-top:20px">I agree</button>
    </div></div>`;
  }
  function viewSelfieGate() {
    const o = state.overlay;
    if (o && o.type === "getVerified") return viewGetVerified(o, { gate: true });
    const me = state.me || {};
    const s = selfieInfo() || {};
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      <div class="selfie-gate-ic">${kIcon("check")}</div>
      <h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">Verify you're real</h2>
      <p class="sub">To keep Raveheart safe, we need a quick selfie before you keep going. It takes a few seconds and gets you a verified badge.</p>
      ${s.state === "rejected" ? `<div class="notice warn" style="margin-top:12px">Your last selfie didn't match your profile photos. Try again with a clear photo of your face.</div>` : ""}
      <button type="button" class="btn primary" data-act="open-get-verified" style="margin-top:20px">Take a selfie</button>
      <p class="tiny" style="margin-top:10px">Your selfie stays private. Only our review team sees it.</p>
      <button type="button" class="btn ghost" data-act="logout" style="margin-top:16px">Log out</button>
      <p class="tiny" style="margin-top:16px">@${esc(me.username || "")} · <a href="/support" style="color:var(--muted)">Support</a></p>
    </div></div>`;
  }
  function verifyStatusCopy(status) {
    if (status === "approved") return "You're selfie-verified. The badge shows on your profile and in Discover.";
    if (status === "pending") return "We're reviewing your selfie. This usually doesn't take long.";
    if (status === "stale") return "Your main photo changed, so we need a new selfie to keep your badge.";
    if (status === "rejected") return "That selfie didn't match your profile photos closely enough. Try again with a clear live photo.";
    return "Take a live selfie in the pose we show you. We keep it private and only use it to verify you.";
  }
  function isVip() { return state.me && state.me.subscription === "vip"; }
  function isNativeIos() {
    try {
      const cap = window.Capacitor;
      if (cap) {
        const platform = typeof cap.getPlatform === "function" ? cap.getPlatform() : "";
        if (platform === "ios") return true;
        if (typeof cap.isNativePlatform === "function" && cap.isNativePlatform() && platform !== "android") {
          const ua = navigator.userAgent || "";
          if (/iPhone|iPad|iPod/i.test(ua)) return true;
        }
      }
    } catch (_) { /* ignore */ }
    const ua = navigator.userAgent || "";
    return /Capacitor/i.test(ua) && /iPhone|iPad|iPod/i.test(ua);
  }
  function isNativeAndroid() {
    try {
      const cap = window.Capacitor;
      if (cap && typeof cap.getPlatform === "function" && cap.getPlatform() === "android") return true;
    } catch (_) { /* ignore */ }
    const ua = navigator.userAgent || "";
    return /Capacitor/i.test(ua) && /Android/i.test(ua);
  }
  // Hide Raveheart+ prices and purchase surfaces in the iOS and Android store
  // apps (Apple IAP / Google Play Billing rules). Existing Plus perks still apply.
  function iosIapPlugin() {
    if (!isNativeIos()) return null;
    const cap = window.Capacitor;
    return (cap && cap.Plugins && cap.Plugins.RaveheartIAP) || null;
  }
  function iosIapEnabled() {
    if (!isNativeIos()) return false;
    if (state.plans && state.plans.store === "apple_iap" && state.plans.paymentsEnabled) return true;
    if (state.me && state.me.billing && state.me.billing.iapEnabled) return true;
    return false;
  }
  function hidePurchases() {
    if (isNativeAndroid()) return true;
    if (isNativeIos()) return !iosIapEnabled();
    return false;
  }
  let iapListenerAttached = false;
  function ensureIapUpdatesListener() {
    if (iapListenerAttached || !iosIapEnabled()) return;
    const plugin = iosIapPlugin();
    if (!plugin || typeof plugin.addListener !== "function") return;
    iapListenerAttached = true;
    try {
      plugin.addListener("transactionUpdated", async (ev) => {
        if (!ev || !ev.signedTransactionInfo || !state.me) return;
        try {
          const data = await api("/api/iap/verify", { method: "POST", body: { signedTransactionInfo: ev.signedTransactionInfo } });
          if (data && data.ok) {
            if (data.user) state.me = data.user;
            if (ev.transactionId && typeof plugin.finishTransaction === "function") {
              try { await plugin.finishTransaction({ transactionId: String(ev.transactionId) }); } catch (_) {}
            }
            render();
          }
        } catch (_) { /* ignore background sync errors */ }
      });
    } catch (_) { /* ignore */ }
  }
  async function loadIapProducts() {
    if (!iosIapEnabled()) return;
    const plugin = iosIapPlugin();
    if (!plugin || typeof plugin.getProducts !== "function") return;
    const catalog = (state.plans && state.plans.catalog) || {};
    const ids = [];
    if (Array.isArray(catalog.plans)) catalog.plans.forEach((p) => { if (p && p.productId) ids.push(p.productId); });
    if (catalog.founding && catalog.founding.productId) ids.push(catalog.founding.productId);
    if (!ids.length) return;
    try {
      const res = await plugin.getProducts({ productIds: ids });
      const map = {};
      if (res && Array.isArray(res.products)) {
        res.products.forEach((p) => { if (p && p.id) map[p.id] = p; });
      }
      state.iapProducts = map;
      render();
    } catch (_) { /* keep fallback catalog prices */ }
  }
  function isNativeApp() {
    return isNativeIos() || isNativeAndroid();
  }
  // Plain page loads inside the store apps (Terms, Support, Refund policy) carry no custom header,
  // so leave a cookie the server uses to leave website-payment wording out of those pages.
  try {
    if (isNativeApp()) {
      const plat = isNativeIos() ? "ios" : "android";
      if (document.cookie.indexOf("rh_native=" + plat) < 0) document.cookie = "rh_native=" + plat + "; Path=/; Max-Age=31536000; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
    }
  } catch (_) { /* ignore */ }
  function isIosSafari() {
    const ua = navigator.userAgent || "";
    const iOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const standalone = window.matchMedia("(display-mode: standalone)").matches || Boolean(navigator.standalone);
    if (isNativeIos()) return false; // already the App Store app: never suggest Safari's Add to Home Screen
    return iOS && !standalone && !localStorage.getItem("kandi-hide-ios-tip");
  }
  function iosTip() {
    if (!isIosSafari()) return "";
    return `<div class="ios-tip"><strong>Add Raveheart to your Home Screen</strong>
      <p>In Safari, tap the Share button (the square with the arrow), then <b>Add to Home Screen</b>. Raveheart opens like a real app, with its own icon and a black splash.</p>
      <div class="row"><button class="btn sm primary" data-act="dismiss-ios-tip">Got it</button></div></div>`;
  }

  function timeAgo(iso) {
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return "";
    const mins = Math.max(0, Math.round((Date.now() - t) / 60000));
    if (mins < 1) return "just now";
    if (mins < 60) return mins + "m";
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + "h";
    const days = Math.round(hrs / 24);
    if (days < 7) return days + "d";
    return days + "d";
  }
  function mediaUrl(url, width) {
    if (!url || String(url).startsWith("blob:") || String(url).startsWith("data:")) return url;
    let u = String(url).replace(/[?&](o|w)=[^&]*/g, "").replace(/\?&/, "?").replace(/[?&]$/, "");
    if (/\.(mp4|m4v|mov|webm|qt)(?:\?|$)/i.test(u)) return u;
    const w = width == null ? 1280 : Number(width);
    if (!Number.isFinite(w) || w <= 0) return u;
    return u + (u.indexOf("?") >= 0 ? "&" : "?") + "w=" + Math.round(w);
  }
  function thumbUrl(url) { return mediaUrl(url, 320); }
  function lazyBg(url, width) {
    const src = mediaUrl(url, width);
    if (!src) return "";
    return `data-bg="${esc(src)}"`;
  }
  function hydrateLazy(root) {
    const nodes = Array.from((root || document).querySelectorAll("[data-bg]:not([data-bg-on])"));
    if (!nodes.length) return;
    const apply = (el) => {
      const u = el.getAttribute("data-bg");
      if (!u || el.getAttribute("data-bg-on")) return;
      el.style.backgroundImage = 'url("' + u + '")';
      el.setAttribute("data-bg-on", "1");
    };
    if (!("IntersectionObserver" in window)) { nodes.forEach(apply); return; }
    if (!hydrateLazy.io) {
      hydrateLazy.io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting || entry.intersectionRatio > 0) {
            apply(entry.target);
            hydrateLazy.io.unobserve(entry.target);
          }
        }
      }, { rootMargin: "240px 0px", threshold: 0.01 });
    }
    nodes.forEach((el) => hydrateLazy.io.observe(el));
  }
  function avatarEl(av, cls, emojiFallback) {
    cls = cls || "av";
    if (av && av.type === "file" && av.url) return `<span class="${cls}" style="background-image:url('${esc(thumbUrl(av.url))}')"></span>`;
    const g = (av && av.gradient) || "linear-gradient(160deg,#111,#ff5c00)";
    const e = (av && av.emoji) || emojiFallback || "●";
    return `<span class="${cls}" style="background:${g}">${esc(e)}</span>`;
  }
  function hasRealPhoto(photos) {
    return (photos || []).some((ph) => ph && ph.type === "file" && ph.url);
  }
  function initialOf(p) {
    const name = (p && (p.name || p.username)) || "?";
    return (String(name).trim().charAt(0) || "?").toUpperCase();
  }
  function mainPhotoOf(p) {
    if (p && p.avatar) return p.avatar;
    const photos = (p && p.photos) || [];
    return photos[0] || null;
  }
  function personAvatar(p, cls) {
    return avatarEl(mainPhotoOf(p), cls || "av", initialOf(p));
  }
  function photoThumbStyle(ph) {
    if (ph && ph.type === "file" && ph.url) return `background-image:url('${esc(thumbUrl(ph.url))}')`;
    return `background:${esc((ph && ph.gradient) || "#1a1a1a")}`;
  }
  function uploadBusy() {
    if (!state.uploadingPhoto) {
      return state.uploadError ? `<div class="err upload-err" role="alert">${esc(state.uploadError)}</div>` : "";
    }
    const prep = state.storyDraft && state.storyDraft.prep;
    if (prep && (prep.phase === "prep" || prep.phase === "error")) return `<div class="upload-busy"><span class="spin"></span>Finishing your video first…</div>`;
    const pct = state.uploadProgress == null ? "" : " " + state.uploadProgress + "%";
    return `<div class="upload-busy"><span class="spin"></span>Uploading${pct}…</div>`;
  }
  function setUploadProgress(pct) {
    state.uploadProgress = pct;
    const node = document.querySelector(".upload-busy");
    if (node) node.innerHTML = `<span class="spin"></span>Uploading${pct == null ? "" : " " + pct + "%"}…`;
  }
  let fileInputSeq = 0;
  function hiddenFileInput(kind, label, opts) {
    opts = opts || {};
    const id = "kandi-file-" + kind + "-" + (++fileInputSeq);
    const accept = opts.accept || "image/*";
    const multiple = opts.multiple ? " multiple" : "";
    const input = `<input id="${id}" class="file-sr" type="file" accept="${esc(accept)}" data-act-file="${kind}"${multiple} ${state.uploadingPhoto ? "disabled" : ""} aria-label="${esc(label)}" />`;
    return { id, input };
  }
  function profileAvatarEditor(p) {
    const file = hiddenFileInput("upload-photo-main", "Set or change your main profile photo");
    return `${file.input}<label class="prof-avatar-wrap" for="${file.id}" title="Change your main photo">
      ${personAvatar(p, "av prof-av")}
      <span class="cam-badge" aria-hidden="true">📷</span>
    </label>`;
  }
  function photoEditor(photos) {
    const list = photos || [];
    const nPhotos = list.filter((ph) => ph.type !== "video").length;
    const nVideos = list.length - nPhotos;
    const empty = Math.max(0, 6 - nPhotos);
    let slots = list.map((ph, i) => {
      const isVid = ph.type === "video";
      const style = isVid ? (ph.poster ? `background-image:url('${esc(thumbUrl(ph.poster))}')` : "background:#111") : photoThumbStyle(ph);
      const inner = isVid
        ? `<span class="slot-vid" aria-hidden="true">${kIcon("play")}</span>${ph.duration ? `<span class="vid-dur">${fmtDur(ph.duration)}</span>` : ""}`
        : ((ph.type === "file" && ph.url) ? "" : `<span style="font-size:36px;display:grid;place-items:center;height:100%">${esc(ph.emoji || initialOf(state.me))}</span>`);
      const canLeft = i > 0 && !(isVid && i === 1);
      const canRight = i < list.length - 1 && !(i === 0 && list[1] && list[1].type === "video");
      return `<div class="photo-slot${i === 0 ? " main" : ""}${isVid ? " video" : ""}" style="${style}" draggable="true" data-drag-i="${i}">
        ${i === 0 ? `<span class="main-tag">Main</span>` : ""}
        ${isVid ? `<span class="main-tag vid-tag">Video</span>` : ""}
        ${inner}
        <button class="slot-x" type="button" data-act="del-photo" data-i="${i}" aria-label="Remove ${isVid ? "video" : "photo"}">×</button>
        <div class="slot-tools">
          ${canLeft ? `<button type="button" data-act="photo-left" data-i="${i}" aria-label="Move left">‹</button>` : ""}
          ${canRight ? `<button type="button" data-act="photo-right" data-i="${i}" aria-label="Move right">›</button>` : ""}
          ${i > 0 && !isVid ? `<button type="button" data-act="photo-main" data-i="${i}">Set as main</button>` : ""}
        </div>
      </div>`;
    }).join("");
    const addFile = hiddenFileInput("upload-photo", "Add a profile photo");
    for (let i = 0; i < empty; i++) {
      slots += `<label class="photo-slot add" for="${addFile.id}"><span>+</span></label>`;
    }
    const canVideo = nPhotos > 0 && nVideos < MAX_PROFILE_VIDEOS && window.KandiVideo;
    const addVid = canVideo ? hiddenFileInput("upload-video", "Add a profile video", { accept: "video/*" }) : null;
    return `<div class="photo-editor">
      ${addFile.input}${addVid ? addVid.input : ""}
      <div class="photo-grid">${slots}</div>
      ${addVid ? `<label class="btn ghost add-video-btn" for="${addVid.id}">${kIcon("video")}<span>Add a video</span></label>` : ""}
      <p class="photo-hint">${nPhotos}/6 photos · ${nVideos}/${MAX_PROFILE_VIDEOS} videos (up to 60 seconds each). Drag or use the arrows to reorder. Your first slot is always a photo.${nPhotos ? "" : " Add a photo first to add videos."} Any size is fine — we shrink it automatically.</p>
      ${state.videoUpload ? `<div class="upload-busy video-up"><span class="spin"></span>${esc(state.videoUpload.text || "Getting your video ready…")}</div>` : uploadBusy()}
    </div>`;
  }

  async function directPut(file, purpose, extra) {
    const presign = await api("/api/media/presign", { method: "POST", body: Object.assign({ purpose, mime: file.type || "application/octet-stream", bytes: file.size }, extra || {}) });
    if (!presign || !presign.url) throw new Error("Couldn't start a direct upload.");
    const headers = Object.assign({}, presign.headers || {});
    const r = await fetch(presign.url, { method: presign.method || "PUT", headers, body: file });
    if (!r.ok) throw new Error("Direct upload failed (" + r.status + ").");
    return presign;
  }
  async function directUploadProfileVideo(prepared, onProgress) {
    if (onProgress) onProgress(5);
    const video = await directPut(prepared.file, "video");
    if (onProgress) onProgress(70);
    let posterKey = "", posterFileId = "";
    if (prepared.poster) {
      try {
        const poster = await directPut(prepared.poster, "poster");
        posterKey = poster.key;
        posterFileId = poster.fileId;
      } catch (_) { /* poster is optional */ }
    }
    if (onProgress) onProgress(90);
    return api("/api/me/video", { method: "POST", body: {
      key: video.key,
      fileId: video.fileId,
      mime: prepared.file.type || "video/mp4",
      duration: Math.round(prepared.duration || 0),
      posterKey,
      posterFileId,
    } });
  }
  async function uploadProfileVideo(file) {
    if (state.uploadingPhoto || state.videoUpload) return;
    const KV = window.KandiVideo;
    if (!KV || !KV.isVideoFile(file)) { toast("Choose a video from your library.", "err"); return; }
    const vids = videosOf(state.me);
    if (vids.length >= MAX_PROFILE_VIDEOS) { toast("You can add up to " + MAX_PROFILE_VIDEOS + " videos. Remove one to add another.", "warn"); return; }
    const job = { text: "Getting your video ready… 0% · keep Raveheart open" };
    state.videoUpload = job;
    state.uploadingPhoto = true;
    state.uploadError = "";
    render();
    const paint = () => { document.querySelectorAll(".video-up").forEach((n) => { n.innerHTML = `<span class="spin"></span>${esc(job.text)}`; }); };
    try {
      const meta = await KV.probe(file).catch(() => ({ duration: 0 }));
      const prepared = await KV.prepare(file, { meta, maxSeconds: MAX_VIDEO_SECONDS, maxBytes: MAX_VIDEO_BYTES, onProgress: (pct) => { job.text = "Getting your video ready… " + pct + "% · keep Raveheart open"; paint(); } });
      const fd = new FormData();
      fd.append("video", prepared.file, prepared.file.name || "clip.mp4");
      if (prepared.poster) fd.append("poster", prepared.poster, "poster.jpg");
      if (prepared.duration) fd.append("duration", String(Math.round(prepared.duration)));
      job.text = "Uploading video 0%…"; paint();
      let data = null;
      if (state.me && state.me.objectStorage && state.me.objectStorage.directUpload) {
        try { data = await directUploadProfileVideo(prepared, (pct) => { job.text = "Uploading video " + pct + "%…"; paint(); }); }
        catch (err) { console.warn("direct video upload failed, using server:", err && err.message); data = null; }
      }
      if (!data) data = await KV.upload("/api/me/video", fd, (pct) => { job.text = "Uploading video " + pct + "%…"; paint(); });
      if (!data.user) throw new Error("Upload failed");
      state.me = data.user;
      toast(prepared.trimmed ? "Video added (first 60 seconds)" : "Video added");
    } catch (err) {
      state.uploadError = (err && err.message) || "Couldn't add that video. Try another one.";
      toast(state.uploadError, "err");
    } finally {
      state.videoUpload = null;
      state.uploadingPhoto = false;
      render();
    }
  }
  function u16(buf, i, le) {
    return le ? (buf[i] | (buf[i + 1] << 8)) : ((buf[i] << 8) | buf[i + 1]);
  }
  function u32(buf, i, le) {
    return le ? (buf[i] | (buf[i + 1] << 8) | (buf[i + 2] << 16) | (buf[i + 3] << 24)) >>> 0
      : ((buf[i] << 24) | (buf[i + 1] << 16) | (buf[i + 2] << 8) | buf[i + 3]) >>> 0;
  }
  function ascii(buf, i, n) {
    return String.fromCharCode.apply(null, buf.subarray(i, i + n));
  }
  function readExifOrientation(buf, offset, length) {
    if (offset + 8 > buf.length) return 1;
    if (ascii(buf, offset, 4) !== "Exif") return 1;
    const tiff = offset + 6;
    const le = ascii(buf, tiff, 2) === "II";
    if (!le && ascii(buf, tiff, 2) !== "MM") return 1;
    let dir = tiff + u32(buf, tiff + 4, le);
    if (dir + 2 > buf.length) return 1;
    const entries = u16(buf, dir, le);
    dir += 2;
    for (let i = 0; i < entries; i++) {
      const pos = dir + i * 12;
      if (pos + 12 > buf.length) break;
      if (u16(buf, pos, le) === 0x0112) return u16(buf, pos + 8, le) || 1;
    }
    return 1;
  }
  function probeImage(buf) {
    if (!buf || buf.length < 16) return null;
    if (buf[0] === 0xff && buf[1] === 0xd8) {
      let i = 2;
      let orientation = 1;
      while (i + 8 < buf.length) {
        if (buf[i] !== 0xff) break;
        const marker = buf[i + 1];
        if (marker === 0xda) break;
        const len = (buf[i + 2] << 8) | buf[i + 3];
        if (marker === 0xe1 && i + 4 + 6 < buf.length) {
          try { orientation = readExifOrientation(buf, i + 4, len - 2) || 1; } catch (_) {}
        }
        if ((marker >= 0xc0 && marker <= 0xc3) || marker === 0xc5 || marker === 0xc6 || marker === 0xc7 || marker === 0xc9 || marker === 0xca || marker === 0xcb) {
          const height = (buf[i + 5] << 8) | buf[i + 6];
          const width = (buf[i + 7] << 8) | buf[i + 8];
          return { width, height, orientation };
        }
        if (len < 2) break;
        i += 2 + len;
      }
      return null;
    }
    if (buf[0] === 0x89 && ascii(buf, 1, 3) === "PNG" && buf.length >= 24) {
      return { width: u32(buf, 16, false), height: u32(buf, 20, false), orientation: 1 };
    }
    if (ascii(buf, 0, 3) === "GIF" && buf.length >= 10) {
      return { width: u16(buf, 6, true), height: u16(buf, 8, true), orientation: 1 };
    }
    if (ascii(buf, 0, 4) === "RIFF" && ascii(buf, 8, 4) === "WEBP" && buf.length >= 30) {
      if (ascii(buf, 12, 4) === "VP8X") return { width: (buf[24] | (buf[25] << 8) | (buf[26] << 16)) + 1, height: (buf[27] | (buf[28] << 8) | (buf[29] << 16)) + 1, orientation: 1 };
      if (ascii(buf, 12, 4) === "VP8L") {
        const n = buf[21] | (buf[22] << 8) | (buf[23] << 16) | (buf[24] << 24);
        return { width: (n & 0x3fff) + 1, height: ((n >> 14) & 0x3fff) + 1, orientation: 1 };
      }
      if (ascii(buf, 12, 4) === "VP8 " && buf.length >= 30) return { width: u16(buf, 26, true) & 0x3fff, height: u16(buf, 28, true) & 0x3fff, orientation: 1 };
    }
    if (ascii(buf, 4, 4) === "ftyp") {
      const end = Math.min(buf.length, 262144);
      for (let i = 8; i + 16 < end; i++) {
        if (ascii(buf, i, 4) !== "ispe") continue;
        const width = u32(buf, i + 8, false);
        const height = u32(buf, i + 12, false);
        if (width > 0 && width < 200000 && height > 0 && height < 200000) return { width, height, orientation: 1 };
      }
    }
    return null;
  }
  function sizeCanvas(orient, srcW, srcH, maxDim) {
    const swap = orient >= 5 && orient <= 8;
    const dispW = swap ? srcH : srcW;
    const dispH = swap ? srcW : srcH;
    const scale = Math.min(1, maxDim / Math.max(dispW, dispH));
    return { width: Math.max(1, Math.round(dispW * scale)), height: Math.max(1, Math.round(dispH * scale)), scale, swap };
  }
  function drawOriented(ctx, img, orient, dw, dh) {
    switch (orient) {
      case 2: ctx.translate(dw, 0); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, dw, dh); break;
      case 3: ctx.translate(dw, dh); ctx.rotate(Math.PI); ctx.drawImage(img, 0, 0, dw, dh); break;
      case 4: ctx.translate(0, dh); ctx.scale(1, -1); ctx.drawImage(img, 0, 0, dw, dh); break;
      case 5: ctx.rotate(0.5 * Math.PI); ctx.scale(1, -1); ctx.drawImage(img, 0, 0, dh, dw); break;
      case 6: ctx.translate(dw, 0); ctx.rotate(0.5 * Math.PI); ctx.drawImage(img, 0, 0, dh, dw); break;
      case 7: ctx.translate(dw, dh); ctx.rotate(0.5 * Math.PI); ctx.scale(1, -1); ctx.drawImage(img, 0, 0, dh, dw); break;
      case 8: ctx.translate(0, dh); ctx.rotate(-0.5 * Math.PI); ctx.drawImage(img, 0, 0, dh, dw); break;
      default: ctx.drawImage(img, 0, 0, dw, dh);
    }
  }
  async function blobFromCanvas(canvas, quality) {
    if (canvas.toBlob) {
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob) return blob;
    }
    const dataUrl = canvas.toDataURL("image/jpeg", quality);
    const bin = atob(dataUrl.split(",")[1] || "");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: "image/jpeg" });
  }
  async function encodeJpegLoop(canvas) {
    const maxBytes = Math.round(1.5 * 1024 * 1024);
    const qualities = [0.86, 0.8, 0.74, 0.68, 0.6, 0.52];
    let last = null;
    for (const q of qualities) {
      last = await blobFromCanvas(canvas, q);
      if (last && last.size <= maxBytes) return last;
    }
    return last;
  }
  function scaleCanvas(src, maxDim) {
    const scale = Math.min(1, maxDim / Math.max(src.width, src.height));
    if (scale >= 1) return src;
    const next = document.createElement("canvas");
    next.width = Math.max(1, Math.round(src.width * scale));
    next.height = Math.max(1, Math.round(src.height * scale));
    next.getContext("2d").drawImage(src, 0, 0, next.width, next.height);
    return next;
  }
  async function decodeToCanvas(file, maxDim) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const probed = probeImage(buf);
    const pixels = probed ? probed.width * probed.height : 0;
    const huge = pixels > 16 * 1000 * 1000 || file.size > 8 * 1024 * 1024;
    if (typeof createImageBitmap === "function") {
      const opts = { imageOrientation: "from-image", resizeQuality: "medium" };
      if (probed && probed.width && probed.height) {
        if (probed.width >= probed.height) opts.resizeWidth = Math.max(1, Math.min(probed.width, maxDim));
        else opts.resizeHeight = Math.max(1, Math.min(probed.height, maxDim));
      } else {
        opts.resizeWidth = maxDim;
      }
      try {
        const bmp = await createImageBitmap(file, opts);
        const scale = Math.min(1, maxDim / Math.max(bmp.width, bmp.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bmp.width * scale));
        canvas.height = Math.max(1, Math.round(bmp.height * scale));
        canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
        if (bmp.close) try { bmp.close(); } catch (_) {}
        return canvas;
      } catch (_) { /* fall through */ }
      if (!huge) {
        try {
          const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
          let canvas = document.createElement("canvas");
          const sized = sizeCanvas(1, bmp.width, bmp.height, maxDim);
          canvas.width = sized.width;
          canvas.height = sized.height;
          canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
          if (bmp.close) try { bmp.close(); } catch (_) {}
          return canvas;
        } catch (_) { /* fall through */ }
      }
    }
    if (huge) return null;
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("decode"));
        el.src = url;
      });
      const nw = img.naturalWidth || img.width;
      const nh = img.naturalHeight || img.height;
      let orient = 1;
      if (probed && probed.orientation >= 5 && probed.orientation <= 8 && nw === probed.width && nh === probed.height) {
        orient = probed.orientation;
      }
      const canvas = document.createElement("canvas");
      if (orient >= 5 && orient <= 8) {
        const scale = Math.min(1, maxDim / Math.max(nh, nw));
        canvas.width = Math.max(1, Math.round(nh * scale));
        canvas.height = Math.max(1, Math.round(nw * scale));
      } else {
        const scale = Math.min(1, maxDim / Math.max(nw, nh));
        canvas.width = Math.max(1, Math.round(nw * scale));
        canvas.height = Math.max(1, Math.round(nh * scale));
      }
      const ctx = canvas.getContext("2d");
      if (orient > 1) drawOriented(ctx, img, orient, canvas.width, canvas.height);
      else ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas;
    } catch (_) {
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  async function compressImage(file) {
    if (!file) throw new Error("Choose a photo to upload.");
    const edges = [1600, 1080, 960];
    let canvas = await decodeToCanvas(file, edges[0]);
    if (!canvas) return null;
    for (let i = 0; i < edges.length; i++) {
      if (Math.max(canvas.width, canvas.height) > edges[i]) canvas = scaleCanvas(canvas, edges[i]);
      const blob = await encodeJpegLoop(canvas);
      if (blob && blob.size <= Math.round(1.5 * 1024 * 1024)) {
        return new File([blob], "photo.jpg", { type: "image/jpeg" });
      }
      if (i === edges.length - 1 && blob) return new File([blob], "photo.jpg", { type: "image/jpeg" });
    }
    return null;
  }
  function postPhoto(file, asMain) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/me/photo");
      xhr.withCredentials = true;
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) setUploadProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || "{}"); } catch (_) {}
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else if (xhr.status === 401) reject(new Error("You're signed out. Fully close the app, log in again, and then add the photo."));
        else reject(new Error(data.error || "Couldn't upload that photo. Try another one from your library."));
      };
      xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
      const fd = new FormData();
      fd.append("photo", file);
      if (asMain) fd.append("main", "1");
      xhr.send(fd);
    });
  }
  async function uploadProfilePhoto(file, asMain) {
    if (state.uploadingPhoto) return;
    const existing = (state.me && state.me.photos) || [];
    if (existing.length >= 6) {
      state.uploadError = "You can add up to 6 photos. Remove one to add another.";
      render();
      return;
    }
    state.uploadingPhoto = true;
    state.uploadProgress = 0;
    state.uploadError = "";
    render();
    try {
      let ready = null;
      try { ready = await compressImage(file); } catch (_) { ready = null; }
      const data = await postPhoto(ready || file, asMain);
      if (!data.user) throw new Error("Upload failed");
      state.me = data.user;
    } catch (err) {
      state.uploadError = err.message || "Couldn't add that photo. Try another one from your library, or take a new photo.";
      if (typeof toast === "function") toast(state.uploadError, "err");
    } finally {
      state.uploadingPhoto = false;
      state.uploadProgress = null;
      render();
    }
  }
  async function refreshAll() {
    const results = await Promise.allSettled([loadHome(), loadFeed(), loadInbound(), loadMatches(), loadEvents(), loadBlocks(), loadCrews(), loadCrewInbox(), loadNotifs(), loadPlans(), loadFounding(), loadReferral(), loadSafety()]);
    state.loaded.home = true;
    const failed = results.find((r) => r.status === "rejected");
    if (failed && state.me) toast((failed.reason && failed.reason.message) || "Some things didn't load. Pull down or switch tabs to retry.", "warn");
  }
  async function loadPlans() {
    try {
      state.plans = await api("/api/plans");
      if (iosIapEnabled()) {
        ensureIapUpdatesListener();
        quiet(loadIapProducts());
      }
    } catch (_) {
      if (!state.plans) state.plans = { paymentsEnabled: false, store: "disabled", plans: {} };
    }
  }
  async function loadFounding() {
    try {
      state.founding = await api("/api/plus/founding");
    } catch (_) {
      if (!state.founding) state.founding = { cap: 3000, claimed: 0, left: 3000, open: true };
    }
  }


  function formatPlusUntil(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  }
  function viewUpgrade() {
    if (hidePurchases()) {
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Close">✕</button><span class="wordmark grad" style="font-size:15px">Raveheart</span></div></div>
        <div class="scroll pad">${beads(8)}
        <h2 class="h2" style="text-align:center;margin:12px 0 6px">This version is free</h2>
        <p class="sub" style="text-align:center">Discover, events, chat, crews, and the rest of Raveheart are free to use. Paid plans are not sold in this version of the app.</p>
        <button type="button" class="btn primary" style="margin-top:18px" data-act="close">Back to Raveheart</button>
        </div></div>`;
    }
    const me = state.me || {};
    const founding = state.founding || { cap: 3000, claimed: 0, left: 3000, open: true };
    const catalog = (state.plans && (state.plans.catalog || state.plans)) || {};
    const offers = (catalog.plans && Array.isArray(catalog.plans) ? catalog.plans : (catalog.plus && catalog.plus.offers)) || [
      { key: "plus_monthly", interval: "monthly", name: "Monthly", label: "$7.99/mo", period: "per month", hint: "Billed every month" },
      { key: "plus_3mo", interval: "3mo", name: "3 months", label: "$19.99", period: "every 3 months", hint: "Billed every 3 months" },
      { key: "plus_6mo", interval: "6mo", name: "6 months", label: "$34.99", period: "every 6 months", hint: "Billed every 6 months" },
      { key: "plus_yearly", interval: "yearly", name: "Yearly", label: "$69.99/year", period: "per year", hint: "Best value — billed once a year" },
    ];
    const foundingOffer = catalog.founding || { label: "$4.99/mo", period: "per month", amount: 4.99 };
    const features = (catalog.features || ["Unlimited likes", "See who likes you", "Advanced filters", "5 rewinds / day"]);
    const pending = state.billing || "monthly";
    const ios = isNativeIos();
    const canBuy = !ios && paymentsEnabled();
    const left = founding.left != null ? Number(founding.left) : 3000;
    const cap = founding.cap || 3000;
    const spots = `<div class="founding-spots"><span class="num">${esc(String(left))}</span> of ${esc(String(cap))} founding spots left</div>`;
    // Matches /pricing: free Plus ends on its own with no charge unless the member adds a card and agrees.
    const freeEndsLine = canBuy
      ? "It ends on its own, with no charge, unless you add a card and agree to the terms. With a card, your founding rate is " + esc(foundingOffer.label) + ", locked in for as long as you stay subscribed, and nothing is charged until your free Plus ends."
      : "It ends on its own, with no charge. Adding a card to keep Plus at your founding rate of " + esc(foundingOffer.label) + " isn't available yet.";
    let status = "";
    if (me.isFounder) {
      status = `<div class="notice ok" style="text-align:center;margin:12px 0">
        <div>${founderBadge(me)} ${esc(foundingStatusLine(me, cap))}</div>
        <p class="tiny" style="margin-top:6px">${me.complimentaryActive || (me.plusUntil && Date.parse(me.plusUntil) > Date.now())
          ? "Plus is included free until " + esc(formatPlusUntil(me.plusUntil)) + ". " + freeEndsLine
          : "Your founding rate is " + esc(foundingOffer.label) + ", locked in for as long as you stay subscribed, and you keep it if you cancel and come back."}</p>
      </div>`;
    } else if (me.isBeta) {
      status = `<div class="notice ok" style="text-align:center;margin:12px 0">
        <div><span class="founder-badge">Beta tester</span></div>
        <p class="tiny" style="margin-top:6px">${me.complimentaryActive || (me.plusUntil && Date.parse(me.plusUntil) > Date.now())
          ? "Plus is included free until " + esc(formatPlusUntil(me.plusUntil)) + ". " + freeEndsLine + " Thanks for helping test Raveheart."
          : "Your rate is " + esc(foundingOffer.label) + ", locked in for as long as you stay subscribed, and you keep it if you cancel and come back. Thanks for helping test Raveheart."}</p>
      </div>`;
    } else if (founding.open !== false) {
      status = `<div class="notice" style="text-align:center;margin:12px 0">The first ${esc(String(cap))} members get 3 months of Plus free, with no card needed. ${canBuy ? "It ends on its own unless you add a card and agree to the terms." : "It ends on its own, with no charge."} Founding members keep ${esc(foundingOffer.label)} if they subscribe, even if they cancel and come back. ${spots}</div>`;
    } else {
      status = `<div class="notice" style="text-align:center;margin:12px 0">Founding spots are all claimed. You can still get Raveheart+ below.</div>`;
    }
    const planCards = offers.map((o) => {
      const on = pending === o.interval ? " on" : "";
      return `<button type="button" class="plan${on}" data-act="billing" data-id="${esc(o.interval)}">
        <div class="tiny">${esc(o.name).toUpperCase()}</div>
        <div class="price">${esc((ios && o.productId && state.iapProducts && state.iapProducts[o.productId] && state.iapProducts[o.productId].displayPrice) || o.label)}</div>
        <div class="tiny">${esc(o.period)}</div>
        ${o.interval === "yearly" ? `<div class="tiny" style="color:var(--orange2);font-weight:700;margin-top:6px">Best value</div>` : ""}
      </button>`;
    }).join("");
    const founderRateCard = (me.isFounder || me.isBeta) ? `<button type="button" class="plan${pending === "founding" ? " on" : ""}" data-act="billing" data-id="founding">
        <div class="tiny">FOUNDING RATE</div>
        <div class="price">${esc((ios && foundingOffer.productId && state.iapProducts && state.iapProducts[foundingOffer.productId] && state.iapProducts[foundingOffer.productId].displayPrice) || foundingOffer.label)}</div>
        <div class="tiny">${esc(foundingOffer.period || "per month")}</div>
      </button>` : "";
    let cta;
    if (ios && iosIapEnabled()) {
      const iapLabel = pending === "founding" ? "Subscribe at the founding rate" : "Subscribe with Apple";
      const iapLinks = `<a href="/terms#subscriptions" target="_blank" rel="noopener">Terms</a> · <a href="/refund-policy" target="_blank" rel="noopener">Refund policy</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy</a>`;
      cta = `<button type="button" class="btn primary" style="margin-top:16px" data-act="buy" data-testid="iap-buy">${iapLabel}</button>
        <button type="button" class="btn ghost" style="margin-top:8px" data-act="iap-restore" data-testid="iap-restore">Restore Purchases</button>
        ${me.billing && me.billing.store === "apple" ? `<button type="button" class="btn ghost" style="margin-top:8px" data-act="iap-manage" data-testid="iap-manage">Manage Subscription</button>` : ""}
        <p class="tiny" style="text-align:center;margin-top:10px">Payment is charged to your Apple Account and renews automatically unless canceled at least 24 hours before the end of the current period. Manage or cancel anytime in App Store Subscriptions. ${iapLinks}</p>`;
    } else if (ios) {
      cta = `<p class="sub" style="text-align:center;margin-top:18px">Available soon in the App Store. When it launches, Raveheart+ will use Apple In-App Purchase — we will never ask you to pay outside the App Store.</p>
        <button type="button" class="btn primary" style="margin-top:14px" data-act="close">Back to Raveheart</button>`;
    } else if (canBuy) {
      const t = state.billingTerms && state.billingTerms.forPlan === pending ? state.billingTerms.terms : null;
      const blocked = state.billingTerms && state.billingTerms.forPlan === pending ? state.billingTerms.blocked : null;
      const label = pending === "founding" ? (t && t.trial ? "Add a card at the founding rate" : "Continue to checkout at the founding rate") : "Continue to checkout";
      if (!t) quiet(loadBillingTerms(pending));
      const agreed = Boolean(state.billingConsent && state.billingConsent === pending && t && !blocked);
      const policyLinks = `<a href="/terms#subscriptions" target="_blank" rel="noopener">Terms</a> · <a href="/refund-policy" target="_blank" rel="noopener">Refund policy</a> · <a href="/privacy" target="_blank" rel="noopener">Privacy</a>`;
      cta = `<div class="card sub-terms" data-testid="sub-terms" style="margin-top:16px;text-align:left">
          <div class="label" style="margin:0 0 6px">Subscription terms</div>
          ${t ? `<ul style="margin:0;padding-left:18px">${t.lines.map((l) => `<li class="tiny" style="margin:4px 0;color:var(--text)">${esc(l)}</li>`).join("")}</ul>
          <p class="tiny" style="margin-top:8px">Full details: ${policyLinks}</p>` : `<p class="tiny">Loading the terms…</p>`}
        </div>
        ${blocked ? `<div class="notice" data-testid="sub-blocked" style="margin-top:12px;text-align:left">${esc(blocked.error || "")}</div>` : ""}
        <label class="sub-consent" style="display:flex;gap:10px;align-items:flex-start;margin-top:12px;text-align:left">
          <input type="checkbox" data-act="sub-consent" data-id="${esc(pending)}" data-testid="sub-consent" ${agreed ? "checked" : ""} ${t && !blocked ? "" : "disabled"} style="margin-top:3px;width:20px;height:20px;accent-color:var(--orange)" />
          <span class="tiny" style="color:var(--text)">${t && t.consent ? esc(t.consent) : `I agree to these terms, including automatic renewal${t && t.trial ? " after the founding members' free Raveheart+ period" : ""} at ${t ? esc(t.price) + " " + esc(t.period) : "the price shown"} until I cancel.`}${t && t.trial ? ` <span data-testid="sub-consent-links">${policyLinks}</span>` : ""}</span>
        </label>
        <button type="button" class="btn primary" style="margin-top:14px" data-act="buy" data-testid="buy" ${agreed ? "" : "disabled aria-disabled=\"true\""}>${label}</button>
        ${me.billing && me.billing.managed ? `<button type="button" class="btn ghost" style="margin-top:8px" data-act="manage-billing">Manage membership</button>` : ""}
        <p class="tiny" style="text-align:center;margin-top:10px">Secure checkout is handled by Stripe. Cancel anytime from Settings.</p>`;
    } else {
      cta = `<button type="button" class="btn primary" style="margin-top:18px" data-act="close">Back to Raveheart</button>
        <p class="tiny" style="text-align:center;margin-top:10px">Plans are set. Website checkout turns on once payments are connected.</p>`;
    }
    return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Close">✕</button><span class="wordmark grad" style="font-size:15px">Raveheart Plus</span></div></div>
      <div class="scroll pad upgrade-screen">${beads(8)}
      <h2 class="h2" style="text-align:center;margin:12px 0 6px">Upgrade to Raveheart Plus</h2>
      <p class="sub" style="text-align:center">Unlimited likes, see who likes you, filters and rewinds.</p>
      ${status}
      <div class="card" style="margin-top:8px">${features.map((f) => `<div class="feat"><span>${esc(f)}</span><span class="tiny">✓</span></div>`).join("")}</div>
      <div class="upgrade-plans">${founderRateCard}${planCards}</div>
      ${cta}
      </div></div>`;
  }

  async function loadBillingTerms(pending) {
    const key = pending || "monthly";
    if (state.billingTermsLoading === key) return;
    state.billingTermsLoading = key;
    try {
      const q = key === "founding" ? "plan=founding&interval=founding" : "plan=plus&interval=" + encodeURIComponent(key);
      const data = await api("/api/billing/terms?" + q);
      if (data && data.terms) { state.billingTerms = { forPlan: key, terms: data.terms, blocked: data.blocked || null }; render(); }
    } catch (_) { /* the buy button stays disabled */ }
    finally { state.billingTermsLoading = null; }
  }
  function viewMembership(o) {
    const b = (state.me && state.me.billing) || {};
    const fmt = (iso) => formatPlusUntil(iso);
    const back = `<button class="icon-btn" data-act="close" aria-label="Back">‹</button>`;
    let body;
    if (o.done) {
      const d = o.done;
      body = `<h2 class="h2" style="margin:8px 0">Membership canceled</h2>
        <p class="sub" data-testid="cancel-done">${d.refunded ? "You canceled within 3 business days, so we refunded your payment in full." : (d.refundPending ? "You canceled within 3 business days, so you'll get a full refund within 10 days." : (d.endsAt ? "You won't be charged again. You keep Raveheart+ until " + esc(fmt(d.endsAt)) + "." : "You won't be charged again."))}</p>
        <p class="tiny" style="margin-top:8px">We emailed you a confirmation.</p>
        <button type="button" class="btn primary" style="margin-top:16px" data-act="close">Done</button>`;
    } else if (o.confirm) {
      body = `<h2 class="h2" style="margin:8px 0">Cancel Raveheart+?</h2>
        <p class="sub">${b.inRefundWindow ? "You're within 3 business days of subscribing, so this ends Raveheart+ now and refunds your payment in full." : (b.status === "trialing" ? "Your free Raveheart+ ends now and you won't be charged." : "Renewal turns off now. You keep Raveheart+ until " + esc(fmt(b.periodEnd) || "the end of your paid period") + ".")}</p>
        <button type="button" class="btn danger" style="margin-top:16px;width:100%" data-act="cancel-membership-confirm" data-testid="cancel-confirm">Cancel membership</button>
        <button type="button" class="btn ghost" style="margin-top:8px;width:100%" data-act="close">Go back</button>`;
    } else if (b.store === "apple") {
      // Apple In-App Purchase: Apple decides and issues refunds, so no automatic refund here.
      body = `<h2 class="h2" style="margin:8px 0">Your membership</h2>
        <p class="sub">You bought Raveheart+ through Apple.</p>
        ${iosIapEnabled() ? `<button type="button" class="btn primary" style="margin-top:12px;width:100%" data-act="iap-manage" data-testid="iap-manage">Manage Subscription</button><button type="button" class="btn ghost" style="margin-top:8px;width:100%" data-act="iap-restore" data-testid="iap-restore">Restore Purchases</button>` : ""}
        <div class="card" style="margin-top:12px;text-align:left" data-testid="apple-refund-steps">
          <div class="label" style="margin:0 0 6px">Cancel or ask for a refund</div>
          <p class="tiny" style="color:var(--text)">To stop renewal: iPhone Settings → your name → Subscriptions → Raveheart+ → Cancel Subscription.</p>
          <p class="tiny" style="margin-top:8px;color:var(--text)">Apple handles refunds for App Store purchases. To ask Apple for a refund, including within 3 business days of buying:</p>
          <ol class="tiny" style="margin:6px 0 0;padding-left:18px;color:var(--text)">
            <li>Go to <a href="https://reportaproblem.apple.com" target="_blank" rel="noopener">reportaproblem.apple.com</a> and sign in with the Apple Account you used to buy.</li>
            <li>Choose “Request a refund” and pick a reason.</li>
            <li>Select your Raveheart+ purchase and submit. Apple emails you its decision.</li>
          </ol>
        </div>
        <p class="tiny" style="margin-top:12px"><a href="/refund-policy#apple-refunds">Refund policy</a></p>`;
    } else {
      const status = b.cancelAtPeriodEnd ? "Canceled. Access ends " + esc(fmt(b.periodEnd)) + "." : (b.status === "trialing" ? "Free Raveheart+ until " + esc(fmt(b.trialEnd)) + ", then it renews automatically." : (b.periodEnd ? "Renews automatically on " + esc(fmt(b.periodEnd)) + "." : "Active."));
      body = `<h2 class="h2" style="margin:8px 0">Your membership</h2>
        <p class="sub">${status}</p>
        ${b.cancelable ? `<button type="button" class="btn danger" style="margin-top:16px;width:100%" data-act="cancel-membership" data-testid="cancel-membership">Cancel membership</button>` : ""}
        ${b.managed ? `<button type="button" class="btn ghost" style="margin-top:8px;width:100%" data-act="manage-billing">Payment method and receipts</button>` : ""}
        <p class="tiny" style="margin-top:12px">Cancel anytime here. Within 3 business days of subscribing you get a full refund. <a href="/refund-policy">Refund policy</a></p>`;
    }
    return `<div class="overlay top-pad"><div class="header"><div class="left">${back}<span style="font-weight:600">Membership</span></div></div><div class="scroll pad">${body}</div></div>`;
  }
  function paymentsEnabled() {
    if (hidePurchases()) return false;
    if (state.me && state.me.billing && state.me.billing.paymentsEnabled) return true;
    return Boolean(state.plans && state.plans.paymentsEnabled);
  }
  async function loadStories() {
    try {
      const data = await api("/api/stories");
      state.storyRings = data.rings || [];
    } catch (_) {
      if (!state.storyRings) state.storyRings = [];
    }
  }
  async function loadHome() {
    const tab = state.feedTab === "popular" ? "popular" : "following";
    const [feed, top] = await Promise.all([
      api("/api/feed/" + tab),
      tab === "popular" ? api("/api/feed/top-ravers") : Promise.resolve({ people: state.topRavers || [] }),
      loadStories(),
      SC ? SC.loadToday() : null,
      navV2() && !state.referral ? loadReferral() : null,
    ]);
    state.homePosts = feed.posts || [];
    if (tab === "popular") state.topRavers = top.people || [];
  }
  async function loadProfile(userId) {
    const data = await api("/api/users/" + userId);
    state.profile = data;
    try {
      const st = await api("/api/stories/user/" + userId);
      if (data.user) data.user.hasActiveStory = Boolean(st.hasActiveStory);
      const existing = (state.storyRings || []).find((r) => Number(r.user && r.user.id) === Number(userId));
      if (st.stories && st.stories.length) {
        const ring = { user: st.user, stories: st.stories, unseen: (st.stories || []).some((s) => !s.viewed && !(st.user && st.user.isMe)), storyCount: st.stories.length };
        if (existing) Object.assign(existing, ring);
        else state.storyRings = (state.storyRings || []).concat([ring]);
      }
    } catch (_) {}
    try {
      const crews = await api("/api/users/" + userId + "/crews");
      state.profileCrews = crews.crews || [];
    } catch (_) {
      state.profileCrews = [];
    }
    if (window.KandiTrades && KandiTrades.loadForProfile) {
      try { await KandiTrades.loadForProfile(userId); } catch (_) {}
    }
  }
  async function loadFeed() {
    const q = new URLSearchParams();
    if (state.filters.genre && state.filters.genre !== "all") q.set("genre", state.filters.genre);
    if (state.filters.event && state.filters.event !== "all") q.set("event", state.filters.event);
    if (state.filters.sets && state.filters.sets !== "all") q.set("sets", state.filters.sets);
    if (state.filters.gender && state.filters.gender !== "all") q.set("gender", state.filters.gender);
    q.set("mode", discoverMode());
    const ageMin = Number(state.filters.ageMin);
    const ageMax = Number(state.filters.ageMax);
    if (Number.isFinite(ageMin) && ageMin > 18) q.set("ageMin", String(ageMin));
    if (Number.isFinite(ageMax) && ageMax < 99) q.set("ageMax", String(ageMax));
    const data = await api("/api/discover?" + q.toString());
    if (Array.isArray(data.likedIds)) state.likedIds = new Set(data.likedIds.map(Number));
    state.feed = (data.people || []).filter((p) => !hasLiked(p.id));
    if (data.likesLeft != null) state.likesLeft = data.likesLeft;
    const ids = (state.feed || []).map((p) => p.id);
    if (ids.length) await loadCrewBadges(ids);
  }
  async function loadInbound() {
    state.inbound = await api("/api/likes-received");
  }
  async function loadMatches() {
    const data = await api("/api/matches");
    state.matches = data.matches;
  }
  async function loadEvents() {
    const data = await api("/api/events");
    state.events = data.events || [];
    state.eventsUpdatedAt = data.updatedAt || null;
    state.eventsLoaded = true;
    (state.events || []).forEach(rememberEvent);
  }
  async function loadEventById(id) {
    if (!id) return null;
    const have = findEvent(id);
    if (have && (have.going || have.venue || have.overAt)) return have;
    try {
      const data = await api("/api/events/" + encodeURIComponent(id));
      if (data && data.event) return rememberEvent(data.event);
    } catch (_) {}
    return findEvent(id);
  }
  async function loadAdminEvents() {
    if (!(state.me && state.me.isAdmin)) return;
    try {
      const data = await api("/api/events?includePast=1");
      state.adminEvents = data.events || [];
      (state.adminEvents || []).forEach(rememberEvent);
    } catch (_) {}
  }
  function denverLocalInput(iso) {
    const raw = String(iso || "").trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw + "T00:00";
    const t = Date.parse(raw);
    if (!Number.isFinite(t)) return "";
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(t));
    const get = (ty) => ((parts.find((p) => p.type === ty) || {}).value || "");
    return get("year") + "-" + get("month") + "-" + get("day") + "T" + get("hour") + ":" + get("minute");
  }
  async function loadFriendReqs() {
    try {
      const d = await api("/api/friends/requests");
      state.friendReqs = { incoming: d.incoming || [], outgoing: d.outgoing || [] };
    } catch (_) { /* requests are optional */ }
  }
  async function loadNotifs() {
    loadFriendReqs();
    const data = await api("/api/notifications");
    state.notifs = data.notifications || [];
    state.notifUnread = data.unreadCount || 0;
    state.unreadMsgs = data.unreadMessages || 0;
    state.unreadByUser = data.unreadByUser || {};
  }
  async function loadUnread() {
    const data = await api("/api/chat/unread");
    state.unreadMsgs = data.total || 0;
    state.unreadByUser = data.byUser || {};
  }

  async function loadSafety() {
    if (!state.me) return;
    try {
      const data = await api("/api/safety");
      state.safetyCheck = data.check || null;
      state.safetyIncoming = data.incoming || [];
      maybeSafetyReminder();
    } catch (_) { /* keep last known check */ }
  }
  async function loadSafetyBuddies(eventId) {
    const data = await api("/api/safety/buddies" + (eventId ? "?eventId=" + encodeURIComponent(eventId) : ""));
    // Closest first: crew, then friends, then matches. The first one is the default buddy.
    const rank = { crew: 0, friend: 1, match: 2 };
    const people = (data.people || []).slice().sort((a, b) => (rank[a.source] != null ? rank[a.source] : 3) - (rank[b.source] != null ? rank[b.source] : 3) || String(a.name || "").localeCompare(String(b.name || "")));
    state.safetyBuddies = people;
    const ids = new Set(people.map((u) => String(u.id)));
    const kept = (state.drafts.safetyBuddies || []).map(String).filter((id) => ids.has(id)).slice(0, 1);
    state.drafts.safetyBuddies = kept.length || state.drafts.safetyLinkOnly || !people.length ? kept : [String(people[0].id)];
    return state.safetyBuddies;
  }
  function safetyDisclaimer() {
    return `<p class="safety-disclaimer">Safety Buddy is not an emergency service and nobody is watching it for you. If you or someone else is in danger, <a href="tel:911">call 911</a>.</p>`;
  }
  function formatSafetyWhen(iso, tz) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    try {
      return d.toLocaleString(undefined, { timeZone: tz || undefined, weekday: "short", hour: "numeric", minute: "2-digit" });
    } catch (_) {
      return d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
    }
  }
  function formatSafetyClock(iso, tz) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    try { return d.toLocaleTimeString(undefined, { timeZone: tz || undefined, hour: "numeric", minute: "2-digit" }); }
    catch (_) { return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }); }
  }
  function safetyVenueCard(v) {
    if (!v || !(v.name || v.address)) return "";
    const addr = [v.address, v.city].filter(Boolean).join(", ");
    return `<div class="label" style="margin-top:14px">Venue</div>
      <div class="safety-venue">
        <div class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg></div>
        <div class="grow"><div style="font-weight:600">${esc(v.name || "Venue")}</div>${addr ? `<div class="tiny">${esc(addr)}</div>` : ""}</div>
        ${v.mapsUrl ? `<a class="btn sm ghost" href="${esc(v.mapsUrl)}" target="_blank" rel="noopener">Maps</a>` : ""}
      </div>`;
  }
  function safetyBuddyFirst(c) {
    const b = c && (c.buddies || [])[0];
    return b && b.name ? String(b.name).split(/\s+/)[0] : "";
  }
  function safetyPhaseLabel(check) {
    const phase = (check && check.phase) || "";
    if (phase === "missed") return "Check-in is overdue";
    if (phase === "grace") return "Check in now";
    if (phase === "due_soon") return "Check-in due soon";
    if (check && check.dueAt) return "Next check-in " + formatSafetyWhen(check.dueAt, check.timezone);
    return "Safety Buddy is on";
  }
  function safetyDock() {
    const c = state.safetyCheck;
    if (!c || state.view !== "app") return "";
    if (state.overlay && (state.overlay.type === "chat" || state.overlay.type === "safetySetup" || state.overlay.type === "safetyActive" || state.overlay.type === "safetyHelpConfirm")) return "";
    const phase = c.phase || "ok";
    const cls = phase === "missed" ? "missed" : (phase === "grace" || phase === "due_soon" ? "grace" : "");
    return `<div class="safety-dock ${cls}" role="status">
      <button type="button" class="grow left-btn" data-act="open-safety">
        <div class="nm">Safety Buddy</div>
        <div class="tiny">${esc(safetyPhaseLabel(c))}${c.eventLabel ? " · " + esc(c.eventLabel) : ""}</div>
      </button>
      <button type="button" class="btn sm primary" data-act="safety-checkin" data-id="${c.id}">I'm good</button>
    </div>`;
  }
  function safetyEventsCard() {
    const c = state.safetyCheck;
    if (c) {
      return `<div class="safety-card">
        <div class="safety-phase">On</div>
        <div class="nm" style="margin-top:4px">Safety Buddy is on</div>
        <div class="tiny" style="margin-top:4px">${esc(safetyPhaseLabel(c))}${c.eventLabel ? " · " + esc(c.eventLabel) : ""}</div>
        <div class="row" style="margin-top:10px;gap:8px">
          <button type="button" class="btn sm primary" data-act="safety-checkin" data-id="${c.id}">I'm good</button>
          <button type="button" class="btn sm ghost" data-act="open-safety">Details</button>
        </div>
      </div>`;
    }
    return `<div class="safety-card">
      <div class="nm">Safety Buddy</div>
      <p class="tiny" style="margin-top:4px">Pick one person to look out for you tonight. If you miss a check-in, they get an alert with your last location.</p>
      <button type="button" class="btn sm primary" style="margin-top:10px" data-act="open-safety">Start Safety Buddy</button>
    </div>`;
  }
  function maybeSafetyReminder() {
    const c = state.safetyCheck;
    if (!c || c.status !== "active") return;
    if (!(c.phase === "grace" || c.phase === "missed")) return;
    if (state.overlay && (state.overlay.type === "safetyActive" || state.overlay.type === "safetyHelpConfirm" || state.overlay.type === "safetySetup" || state.overlay.type === "chat")) return;
    if (state.safetyNagFor === c.id + ":" + c.dueAt) return;
    state.safetyNagFor = c.id + ":" + c.dueAt;
    state.overlay = { type: "safetyActive", nag: true, returnTo: state.overlay };
  }
  function safetyDueAtFromTime(hhmm) {
    const m = String(hhmm || "").trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const now = new Date();
    const due = new Date(now);
    due.setHours(Number(m[1]), Number(m[2]), 0, 0);
    if (due.getTime() <= now.getTime() - 30 * 1000) due.setDate(due.getDate() + 1);
    return due.toISOString();
  }
  async function requestSafetyGps() {
    if (!navigator.geolocation) return null;
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
      );
    });
  }
  function selectedSafetyBuddyIds() {
    const picked = state.drafts.safetyBuddies || [];
    return picked.map(Number).filter(Boolean);
  }
  function safetySourceLabel(src) {
    if (src === "crew") return "Crew";
    if (src === "friend") return "Friend";
    if (src === "match") return "Match";
    return "Buddy";
  }
  // ---- Nav v2: Home, Discover, Likes, Shows, Map, Messages, Profile in the tab bar,
  // with Chats + Invite also in the top bar, and the lighter visual pass. On for the iOS app from build 13
  // (the 1.3 TestFlight line), or for everyone once the server sets NAV_V2=1.
  // In a browser, ?nav=v2 previews it and ?nav=v1 turns the preview off.
  const NAV_V2_MIN_IOS_BUILD = 13;
  try {
    const q = new URLSearchParams(location.search).get("nav");
    if (q === "v2") localStorage.setItem("rh-nav-v2", "1");
    else if (q === "v1") localStorage.removeItem("rh-nav-v2");
  } catch (_) { /* ignore */ }
  function navV2() {
    if (state.navV2Native || state.navV2Server) return true;
    try { return localStorage.getItem("rh-nav-v2") === "1"; } catch (_) { return false; }
  }
  async function detectNavV2Native() {
    try {
      const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (App && typeof App.getInfo === "function") {
        const info = await App.getInfo();
        if (info) {
          state.appInfo = { version: String(info.version || ""), build: String(info.build || "") };
          if (isNativeIos()) {
            const build = parseInt(info.build, 10);
            state.navV2Native = Number.isFinite(build) && build >= NAV_V2_MIN_IOS_BUILD;
          }
        }
      }
    } catch (_) { /* older shells without the App plugin keep the classic layout */ }
    if (!(state.appInfo && state.appInfo.version)) {
      try {
        const v = await api("/api/version", { timeout: 8000 });
        if (v && v.build) state.webBuild = String(v.build);
      } catch (_) { /* leave the footer on a bare "Raveheart" */ }
    }
  }
  // Native shells show the real marketing version and build from the installed app
  // (iOS 1.3 build 13+ still gates nav v2 the same way; this label just reports the truth).
  // The website falls back to the short web build from /api/version.
  function appVersionLabel() {
    const info = state.appInfo || {};
    if (info.version) {
      const v = String(info.version).replace(/^v/i, "");
      const b = info.build ? " (" + String(info.build) + ")" : "";
      return "Raveheart v" + esc(v) + esc(b);
    }
    if (state.webBuild) return "Raveheart " + esc(state.webBuild);
    return "Raveheart";
  }
  function navChatsBtn() {
    const n = state.unreadMsgs || 0;
    const fresh = !n && (state.matches || []).some((m) => !m.lastMessage);
    const badge = n ? `<span class="badge" aria-hidden="true">${n > 99 ? "99+" : n}</span>` : (fresh ? `<span class="badge dot" aria-hidden="true"></span>` : "");
    return `<button type="button" class="icon-btn nav-chats" data-act="tab" data-id="matches" aria-label="Chats${n ? ", " + n + " unread" : ""}">${kIcon("chat")}${badge}</button>`;
  }
  // Invite entry in the top bar of every main page, in both nav modes. A dot-count shows
  // friend requests waiting for you.
  function inviteTopBtn() {
    const n = (state.friendReqs && state.friendReqs.incoming || []).length;
    const badge = n ? `<span class="badge" aria-hidden="true">${n > 9 ? "9+" : n}</span>` : "";
    return `<button type="button" class="icon-btn nav-invite" data-act="open-invite" aria-label="Invite friends${n ? ", " + n + " friend request" + (n === 1 ? "" : "s") : ""}">${kIcon("users")}${badge}</button>`;
  }
  function navTopBtns() {
    return inviteTopBtn() + (state.tab === "matches" ? "" : navChatsBtn());
  }
  function bellBtn() {
    const n = state.notifUnread;
    return `<button class="icon-btn bell" data-act="open-notifs" aria-label="Notifications${n ? ", " + n + " new" : ""}">🔔${n ? `<span class="badge">${n > 99 ? "99+" : n}</span>` : ""}</button>`;
  }
  function notifText(n) {
    if (SC && n.kind === "crew_lost") return SC.notifText(n);
    const who = n.user ? `<strong>${esc(n.user.name)}</strong>` : "<strong>Someone</strong>";
    if (n.kind === "like") return n.user ? `${who} liked your ${n.targetType === "prompt" ? "prompt" : (/^v\d/.test(String(n.targetId || "")) ? "video" : "photo")}${n.text ? `: “${esc(n.text)}”` : ""}` : `${who} liked your profile. <span class="tiny">${esc((meetCopy().hiddenLikeHint && meetCopy().hiddenLikeHint(!hidePurchases() && paymentsEnabled())) || (!hidePurchases() && paymentsEnabled() ? "See who with Raveheart+" : "Keep exploring Discover. If you connect back, you can start chatting."))}</span>`;
    if (n.kind === "match") {
      const C = meetCopy();
      if (C.notifPlain) return esc(C.notifPlain(n.matchKind, n.user ? n.user.name : "someone")).replace(esc(n.user ? n.user.name : "someone"), who);
      if (isFriendKind(n.matchKind)) return `You're friends now! Welcome ${who} to your crew.`;
      return `${matchKindLabel(n.matchKind) || "You matched"} with ${who}. Say hi!`;
    }
    if (n.kind === "friend_request") return `${who} wants to be friends`;
    if (n.kind === "lineup_times") return `Set times are up for <strong>${esc(n.eventName || "a show")}</strong>. See who plays when.`;
    if (n.kind === "post_like") return `${who} liked your post`;
    if (n.kind === "comment") return `${who} commented: “${esc(n.text)}”`;
    if (n.kind === "follow") return `${who} started following you`;
    if (n.kind === "safety_started") return `${who} picked you as their Safety Buddy${n.eventLabel ? " for " + esc(n.eventLabel) : " tonight"}`;
    if (n.kind === "safety_missed") return `${esc(n.text || ( (n.user ? n.user.name : "A friend") + " missed a Safety Buddy check-in"))}`;
    if (n.kind === "safety_help") return `${esc(n.text || ( (n.user ? n.user.name : "A friend") + " says they need help"))}`;
    if (n.kind === "safety_ok") return `${who} checked in: I'm good`;
    if (n.kind === "safety_ended") return `${esc(n.text || ( (n.user ? n.user.name : "A friend") + " ended Safety Buddy"))}`;
    return who;
  }
  function notifAct(n) {
    if (SC && n.kind === "crew_lost") return SC.notifAct(n);
    if (n.kind === "like" && !n.user) return `data-act="tab" data-id="likes"`;
    if (n.kind === "like") return `data-act="tab" data-id="likes"`;
    if (n.kind === "match") return `data-act="chat" data-id="${n.user.id}"`;
    if (n.kind === "friend_request") return `data-act="open-invite"`;
    if (n.kind === "lineup_times") return `data-act="event" data-id="${esc(n.eventId || "")}"`;
    if (n.kind === "post_like" || n.kind === "comment") return `data-act="open-comments" data-id="${n.postId}"`;
    if (String(n.kind || "").startsWith("safety_")) return n.checkId ? `data-act="open-safety-alert" data-id="${n.checkId}"` : `data-act="open-safety"`;
    return `data-act="open-profile" data-id="${n.user.id}"`;
  }
  function skeletonPosts(n) {
    return Array.from({ length: n || 3 }, () => `<div class="post skeleton" aria-hidden="true"><div class="post-hd"><span class="sk sk-av"></span><span class="sk sk-line"></span></div><div class="sk sk-photo"></div><div class="sk sk-line" style="margin:12px 14px;width:60%"></div></div>`).join("");
  }
  async function shareProfileUrl(url) {
    try {
      if (navigator.share) { await navigator.share({ title: "Follow me on Raveheart", text: "Here's my Raveheart profile — tap to follow me.", url }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    let copied = false;
    try { await navigator.clipboard.writeText(url); copied = true; } catch (_) {}
    state.overlay = { type: "shareShow", url, copied, returnTo: state.overlay };
    render();
  }
  function shareCardHtml(sc, signedIn) {
    const p = sc.profile || {};
    let actions;
    if (sc.isMe) actions = `<p class="muted" style="margin-top:14px">This is your own share link. Send it to people you want to follow you.</p><button class="btn ghost" style="margin-top:10px" data-act="share-close">Close</button>`;
    else if (!signedIn) actions = `<button class="btn primary" style="margin-top:16px" data-act="share-signup">Create an account to follow</button><button class="btn ghost" style="margin-top:8px" data-act="share-login">I already have an account</button>`;
    else if (sc.following) actions = `<div class="notice ok" style="margin-top:14px">You're following ${esc(p.name || "them")}.</div><button class="btn primary" style="margin-top:10px" data-act="share-view-profile">View profile</button><button class="btn ghost" style="margin-top:8px" data-act="share-close">Done</button>`;
    else actions = `<button class="btn primary" style="margin-top:16px" data-act="share-follow">Follow ${esc(p.name || "")}</button><button class="btn ghost" style="margin-top:8px" data-act="share-close">Not now</button>`;
    return `<div class="share-card">
      <div class="share-av">${personAvatar(p, "av prof-av")}</div>
      <div class="nm" style="font-size:24px;font-weight:600;margin-top:12px">${esc(p.name || "")}${p.age ? ", " + esc(p.age) : ""}</div>
      <div class="muted">@${esc(p.username || "")}${p.homeLocation ? " · " + esc(p.homeLocation) : ""}</div>
      <div style="margin-top:8px;display:flex;justify-content:center">${genreRow(p, { compact: true, max: 3, tappable: false })}</div>
      ${p.favoriteSong ? `<div style="margin-top:14px;text-align:left">${songCard(p.favoriteSong, "sh" + p.id, { compact: true })}</div>` : ""}
      <p class="tiny" style="margin-top:12px">${esc(p.name || "They")} shared this link with you.</p>
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      ${actions}
    </div>`;
  }
  async function shareLink(path, title) {
    const url = location.origin + path;
    try {
      if (navigator.share) { await navigator.share({ title: title || "Raveheart", url }); return; }
    } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(url); toast("Link copied"); }
    catch (_) { toast(url); }
  }
  async function loadEventPosts(id) {
    try {
      const data = await api("/api/events/" + encodeURIComponent(id) + "/posts");
      state.eventPosts = { id, posts: data.posts || [] };
    } catch (_) {
      state.eventPosts = { id, posts: [] };
    }
  }
  function applyEventSets(eventId, data) {
    const ev = findEvent(eventId);
    if (!ev || !data) return;
    ev.sets = data.sets || [];
    ev.pendingSets = data.pending || [];
    ev.setsCount = (ev.sets || []).length;
    if (data.lineup) ev.lineup = data.lineup;
  }
  async function loadEventSets(id) {
    try {
      const data = await api("/api/events/" + encodeURIComponent(id) + "/sets");
      applyEventSets(id, data);
    } catch (_) {}
  }
  async function loadBlocks() {
    const data = await api("/api/blocks");
    state.blocked = data.blocked;
  }
  async function loadBlockedContacts() {
    try { const data = await api("/api/blocked-contacts"); state.blockedContacts = data.contacts || []; } catch (_) { state.blockedContacts = state.blockedContacts || []; }
  }
  async function loadCrews() {
    const data = await api("/api/groups");
    state.crews = { mine: data.mine || [], discover: data.discover || [] };
    const mine = state.crews.mine || [];
    state.crewBadges[String(state.me && state.me.id)] = mine;
  }
  async function loadCrewInbox() {
    try {
      state.crewInbox = await api("/api/groups/inbox");
    } catch (_) {
      state.crewInbox = { invites: [], requests: [] };
    }
  }
  async function loadCrewBadges(ids) {
    const list = (ids || []).filter(Boolean);
    if (!list.length) return;
    try {
      const data = await api("/api/groups/for-users?ids=" + list.map(String).join(","));
      state.crewBadges = Object.assign({}, state.crewBadges, data.byUser || {});
    } catch (_) { /* badges are optional */ }
  }
  async function loadGroup(id) {
    const data = await api("/api/groups/" + id);
    state.group = data;
    if (data && data.membership === "member") {
      try {
        const chat = await api("/api/groups/" + id + "/messages");
        state.groupMessages = chat.messages || [];
      } catch (_) {
        state.groupMessages = [];
      }
    } else {
      state.groupMessages = [];
    }
    return data;
  }
  function crewChip(c, extraClass) {
    const photo = c.photoUrl
      ? `<span class="crew-av" ${lazyBg(c.photoUrl, 320)}></span>`
      : `<span class="crew-av emoji">${esc(c.emoji || "🧡")}</span>`;
    return `<button type="button" class="crew-chip${extraClass ? " " + extraClass : ""}" data-act="open-group" data-id="${c.id}" aria-label="${esc(c.name)}">${photo}<span class="crew-chip-name">${esc(c.name)}</span></button>`;
  }
  function crewBadgesHtml(userId) {
    const list = (state.crewBadges && state.crewBadges[String(userId)]) || [];
    if (!list.length) return "";
    return `<div class="crew-badges">${list.slice(0, 3).map((c) =>
      `<button type="button" class="crew-badge" data-act="open-group" data-id="${c.id}">${esc(c.emoji || "🧡")} ${esc(c.name)}</button>`
    ).join("")}</div>`;
  }
  function crewSection(list, title, empty) {
    if (!(list || []).length) return empty || "";
    return `<div class="label">${esc(title || "Crew")}</div><div class="crew-row">${list.map((c) => crewChip(c)).join("")}</div>`;
  }
  const CREW_EMOJI_PICK = ["🧡", "🌙", "⚡", "🦋", "🔥", "🌸", "🌈", "🪐", "💫", "🎮", "🎧", "🪩", "🖤", "💜", "✨", "🎶"];
  function roleLabel(role) {
    if (role === "owner") return "Owner";
    if (role === "admin") return "Admin";
    return "Member";
  }

  function header(title, right) {
    if (navV2()) {
      const extra = navTopBtns() + (right || "");
      if (title && title !== "Raveheart") {
        return `<div class="header page-header"><div class="left"><h1 class="page-title">${esc(title)}</h1></div><div class="right">${extra}</div></div>`;
      }
      return `<div class="header"><div class="left">${beads(5, "sm")}<span class="wordmark grad" style="font-size:15px">Raveheart</span></div><div class="right">${extra}</div></div>`;
    }
    if (title && title !== "Raveheart") {
      return `<div class="header page-header"><div class="left"><h1 class="page-title">${esc(title)}</h1></div><div class="right">${inviteTopBtn()}${right || ""}</div></div>`;
    }
    return `<div class="header"><div class="left">${beads(5, "sm")}<span class="wordmark grad" style="font-size:15px">Raveheart</span></div><div class="right">${inviteTopBtn()}${right || ""}</div></div>`;
  }
  function tabbar() {
    if (navV2()) {
      const v2 = [
        ["home", kIcon("home"), "Home"],
        ["discover", kIcon("discover"), "Discover"],
        ["likes", kIcon("heart"), "Likes"],
        ["events", kIcon("events"), "Shows"],
        ["kandi", kIcon("bead"), "PLUR Trade"],
        ...(CM && CM.enabled() ? [["map", kIcon("map"), "Map"]] : []),
        ["matches", kIcon("chat"), "Messages"],
        ["you", kIcon("user"), "Profile"],
      ];
      return `<nav class="tabbar tabbar-v2" aria-label="Main">${v2.map((t) => {
        const on = state.tab === t[0];
        let badge = "";
        if (t[0] === "likes" && state.inbound.count) badge = `<span class="badge">${state.inbound.count}</span>`;
        if (t[0] === "matches" && state.unreadMsgs) badge = `<span class="badge" aria-label="${state.unreadMsgs} unread">${state.unreadMsgs > 99 ? "99+" : state.unreadMsgs}</span>`;
        else if (t[0] === "matches" && (state.matches || []).some((m) => !m.lastMessage)) badge = `<span class="badge dot" aria-label="${esc((meetCopy().newChatAria && meetCopy().newChatAria()) || "New chat")}"></span>`;
        return `<button class="tab${on ? " on" : ""}" data-act="tab" data-id="${t[0]}" aria-label="${t[2]}"${on ? ' aria-current="page"' : ""}><span class="ic" aria-hidden="true">${t[1]}</span>${t[2]}${badge}</button>`;
      }).join("")}</nav>`;
    }
    const items = [
      ["home", kIcon("home"), "Home"],
      ["discover", kIcon("discover"), "Discover"],
      ["likes", kIcon("heart"), "Likes"],
      ["events", kIcon("events"), "Events"],
      ["kandi", kIcon("bead"), "PLUR Trade"],
      ...(CM && CM.enabled() ? [["map", kIcon("map"), "Map"]] : []),
      ["matches", kIcon("chat"), "Chats"],
      ["you", kIcon("user"), "You"],
    ];
    return `<nav class="tabbar" aria-label="Main">${items.map((t) => {
      const on = state.tab === t[0];
      let badge = "";
      if (t[0] === "likes" && state.inbound.count) badge = `<span class="badge">${state.inbound.count}</span>`;
      if (t[0] === "matches" && state.unreadMsgs) badge = `<span class="badge" aria-label="${state.unreadMsgs} unread">${state.unreadMsgs > 99 ? "99+" : state.unreadMsgs}</span>`;
      else if (t[0] === "matches" && state.matches.some((m) => !m.lastMessage)) badge = `<span class="badge dot" aria-label="${esc((meetCopy().newChatAria && meetCopy().newChatAria()) || "New chat")}"></span>`;
      return `<button class="tab${on ? " on" : ""}" data-act="tab" data-id="${t[0]}" aria-label="${t[2]}"${on ? ' aria-current="page"' : ""}><span class="ic" aria-hidden="true">${t[1]}</span>${t[2]}${badge}</button>`;
    }).join("")}</nav>`;
  }

  function photoEl(p, i, showWho) {
    const ph = (p.photos || [])[i] || (p.photos || [])[0];
    if (!ph) return "";
    const liked = false;
    const caption = ph.caption || "";
    const viewI = viewerIndexFor(p, ph);
    const open = viewI >= 0 ? ` data-act="photo-view" data-src="discover" data-id="${viewI}" role="button" tabindex="0" aria-label="View photo"` : "";
    if (ph.type === "file" && ph.url) {
      return `<div class="photo file"${open} style="background-image:url('${esc(mediaUrl(ph.url, 1280))}')">${showWho ? `<div class="who"><div class="nm">${personName(p)}</div>${genreRow(p, { compact: true, max: 3 })}${p.sharedEventChip ? `<div class="meet-chip">${esc(p.sharedEventChip)}</div>` : ""}${p.sharedSetChip ? `<div class="meet-chip">${esc(p.sharedSetChip)}</div>` : ""}${p.sharedGenreChip ? `<div class="meet-chip genre-share">${esc(p.sharedGenreChip)}</div>` : ""}${crewBadgesHtml(p.id)}</div>` : ""}
        ${caption ? `<div class="caption">${esc(caption)}</div>` : ""}</div>`;
    }
    return `<div class="photo"${open} style="background:${esc(ph.gradient || "#111111")}"><div class="grain"></div>
      ${showWho ? `<div class="who"><div class="nm">${personName(p)}</div>${genreRow(p, { compact: true, max: 3 })}${p.sharedEventChip ? `<div class="meet-chip">${esc(p.sharedEventChip)}</div>` : ""}${p.sharedSetChip ? `<div class="meet-chip">${esc(p.sharedSetChip)}</div>` : ""}${p.sharedGenreChip ? `<div class="meet-chip genre-share">${esc(p.sharedGenreChip)}</div>` : ""}${crewBadgesHtml(p.id)}</div>` : ""}
      <div class="emoji">${ph.emoji || "💫"}</div>
      ${caption ? `<div class="caption">${esc(caption)}</div>` : ""}</div>`;
  }
  function promptEl(p, pr) {
    return `<div class="prompt"><div class="q">${esc(pr.q)}</div><div class="a">${esc(pr.a)}</div></div>`;
  }

  function viewClaim() {
    const c = state.claim || {};
    return `<div class="screen splash top-pad"><div class="inner auth-card claim-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">Set up your profile</h2>
      <p class="sub">${c.name ? "Welcome, " + esc(c.name) + ". " : ""}Choose a password and enter your age. Raveheart is 18+ only — we didn't guess your age.</p>
      ${c.username ? `<p class="muted" style="margin-top:8px">Username: @${esc(c.username)}</p>` : ""}
      <input data-field="claimPass" type="password" aria-label="New password" placeholder="Password (8+ characters)" value="${esc(state.drafts.claimPass || "")}" style="margin-top:16px" autocomplete="new-password" />
      <input data-field="claimAge" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" aria-label="Your age" placeholder="Your age (18+)" value="${esc(state.drafts.claimAge || "")}" style="margin-top:8px" />
      <label class="card photo-upload" style="display:block;margin-top:12px;text-align:center;padding:18px">
        ${state.drafts.claimPreview
          ? `<div class="photo-slot main" style="margin:0 auto 8px;width:96px;background-image:url('${esc(state.drafts.claimPreview)}')"></div><div class="tiny">Photo ready — we'll add it after you save</div>`
          : `<div>📷 Add a profile photo</div><p class="tiny" style="margin-top:6px">Optional, but people recognize you faster with a photo. You can also add one in the next steps.</p>`}
        <input type="file" accept="image/*" data-act-file="claim-photo" />
      </label>
      <label class="agree-row">
        <input type="checkbox" data-act="toggle-agree-terms" ${state.drafts.agreeTerms ? "checked" : ""} />
        <span>I'm 18 or older and I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a>, <a href="/acceptable-use" target="_blank" rel="noopener">Acceptable Use Policy</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>, and I've read the <a href="/safety" target="_blank" rel="noopener">Online Dating Safety Awareness notice</a>.</span>
      </label>
      ${signupScreeningDisclosureHtml()}
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      <button class="btn primary" data-act="claim-finish" style="margin-top:16px">Save and enter Raveheart</button>
    </div></div>`;
  }

  // No-screening disclosure at registration, next to the Terms checkbox, in bold capitals at 16px (12pt) with a
  // link to /safety (Texas ch. 106, Illinois 815 ILCS 518 second form, New Jersey 56:8-171, New York GBL 394-cc).
  function signupScreeningDisclosureHtml() {
    return `<p class="signup-screening-disclosure" data-testid="signup-screening-disclosure" style="margin-top:10px;font-size:16px;line-height:1.35;color:var(--text)"><strong style="font-weight:800">RAVEHEART DOES NOT CONDUCT CRIMINAL BACKGROUND SCREENING OF ITS MEMBERS.</strong> <a href="/safety" target="_blank" rel="noopener" style="font-size:14px">Read our safety notice</a></p>`;
  }

  function viewShareLanding() {
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      ${state.pendingShare ? shareCardHtml(state.pendingShare, false) : `<p class="sub" style="margin-top:18px">${esc(state.err || "This profile link isn't working anymore.")}</p><button class="btn primary" style="margin-top:16px" data-act="show-login">Go to Raveheart</button>`}
      <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · 18+ only</p>
    </div></div>`;
  }

  function viewShowLanding() {
    const ev = state.pendingShow && state.pendingShow.event;
    if (!ev) {
      return `<div class="screen splash top-pad"><div class="inner auth-card">
        ${beads(8, "lg")}
        <h1 class="wordmark grad">Raveheart</h1>
        <p class="sub" style="margin-top:18px">${esc(state.err || "That show link isn't working anymore.")}</p>
        <button class="btn primary" style="margin-top:16px" data-act="show-login">Go to Raveheart</button>
        <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · 18+ only</p>
      </div></div>`;
    }
    const when = ev.date || ev.startsAt || "";
    const place = [ev.venue, ev.city].filter(Boolean).join(" · ");
    const fallback = `<div class="show-land-fallback">
        <div class="show-land-k">Raveheart</div>
        <div class="show-land-name">${esc(ev.name || "Show")}</div>
        ${when ? `<div class="show-land-meta">${esc(when)}</div>` : ""}
        ${place ? `<div class="show-land-meta">${esc(place)}</div>` : ""}
      </div>`;
    const art = ev.imageUrl
      ? `<div class="show-land-art">
          <img class="show-land-img" src="${esc(ev.imageUrl)}" alt="${esc(ev.name || "Show flyer")}" onerror="this.style.display='none';var f=this.nextElementSibling;if(f)f.hidden=false">
          ${fallback.replace('<div class="show-land-fallback">', '<div class="show-land-fallback" hidden>')}
        </div>`
      : `<div class="show-land-art">${fallback}</div>`;
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      ${art}
      <div class="nm" style="font-size:24px;font-weight:600;margin-top:14px">${esc(ev.name)}</div>
      ${when ? `<div class="muted" style="margin-top:6px">${esc(when)}</div>` : ""}
      ${place ? `<div class="muted">${esc(place)}</div>` : ""}
      <p class="sub" style="margin-top:14px">Someone invited you to this show. Create an account or log in to join them on Raveheart.</p>
      <button class="btn primary" style="margin-top:16px" data-act="share-signup">Create an account</button>
      <button class="btn ghost" style="margin-top:8px" data-act="share-login">I already have an account</button>
      <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · 18+ only</p>
    </div></div>`;
  }

  function viewJoinLanding() {
    const inv = state.pendingReferral;
    if (!inv) {
      return `<div class="screen splash top-pad"><div class="inner auth-card">
        ${beads(8, "lg")}
        <h1 class="wordmark grad">Raveheart</h1>
        <p class="sub" style="margin-top:18px">${esc(state.err || "That invite code isn't valid.")}</p>
        <button class="btn primary" style="margin-top:16px" data-act="show-login">Go to Raveheart</button>
        <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · 18+ only</p>
      </div></div>`;
    }
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      <p class="tagline">Rave friends &amp; dating.</p>
      <p class="sub tag-sub">Make friends, find a date, go to shows together.</p>
      <div class="invite-banner">
        <div class="nm">${esc(inv.name || "A friend")} invited you</div>
        <p class="tiny" style="margin-top:6px">Create an account with their code <strong>${esc(inv.code)}</strong> to join them on Raveheart.${hidePurchases() ? "" : " When you finish your profile, you both get 1 free month of Raveheart Plus."}</p>
      </div>
      ${trustNote()}
      <button class="btn primary" style="margin-top:16px" data-act="share-signup">Create an account</button>
      <button class="btn ghost" style="margin-top:8px" data-act="share-login">I already have an account</button>
      <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · 18+ only</p>
    </div></div>`;
  }

  function viewAgeBlocked() {
    const me = state.me || {};
    const ageProvider = me.ageCheck && me.ageCheck.provider;
    const dobAge = ageFromDobStr(me.dateOfBirth);
    // A birthday under 18 is saved as provider "apple" too, so check the saved date of birth first (after Google Play).
    const ageLine = ageProvider === "google_play"
      ? "Google Play's age check shows this Google account is under 18"
      : (dobAge != null && dobAge < 18)
        ? "Your date of birth shows you are under 18"
        : ageProvider === "apple"
          ? "Apple's age check shows this Apple ID is under 18"
          : "Our age check shows you are under 18";
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">Raveheart is 18+</h2>
      <p class="sub">${ageLine}, so this account can't be used on Raveheart.</p>
      <p class="tiny" style="margin-top:8px">If you think that's a mistake, email <a href="mailto:safety@raveheart.app?subject=Age%20check%20review%20%40${encodeURIComponent(me.username || "")}" style="color:var(--muted)">safety@raveheart.app</a> from the email on this account and our team will review it.</p>
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      ${state.info ? `<div class="notice ok" style="margin-top:10px">${esc(state.info)}</div>` : ""}
      <button class="btn ghost" data-act="logout" style="margin-top:16px">Log out</button>
      <p class="tiny" style="margin-top:16px">@${esc(me.username || "")} · <a href="/support" style="color:var(--muted)">Support</a></p>
    </div></div>`;
  }

  // Signed in, but not approved yet (invite-only). Nothing else loads; only log out and delete account.
  function viewInviteOnly() {
    const del = state.inviteDelete;
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      <p class="sub" style="margin-top:18px" data-testid="invite-only-note">Raveheart is in a private, invite-only beta for Utah members right now. Your account is safe, and we'll let you know when we open up. You can log out, or delete your account and data.</p>
      ${del ? `<p class="muted" style="margin-top:16px">This permanently deletes your profile, photos, likes, matches, and messages. You can't undo it.</p>
        <input data-field="deleteUser" placeholder="Type your username" value="${esc(state.drafts.deleteUser || "")}" style="margin-top:12px" autocapitalize="none" autocorrect="off" spellcheck="false" />
        <input data-field="deleteConfirm" placeholder="Type DELETE in all caps" value="${esc(state.drafts.deleteConfirm || "")}" style="margin-top:8px" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" />
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        <button class="btn danger" style="margin-top:16px;width:100%" data-act="delete-account-confirm">Delete my account</button>
        <button class="btn ghost" style="margin-top:8px" data-act="invite-delete-close">Keep my account</button>` : `
        <button class="btn ghost" data-act="logout" style="margin-top:16px">Log out</button>
        <button class="btn ghost" data-act="invite-delete-open" style="margin-top:8px">Delete my account</button>`}
      <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/support" style="color:var(--muted)">Support</a></p>
    </div></div>`;
  }

  function viewBanned() {
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">Account removed</h2>
      <p class="sub">${esc(state.bannedMessage || "This account was removed for breaking the Raveheart community rules.")}</p>
      <button class="btn ghost" data-act="logout" style="margin-top:16px">Log out</button>
      <p class="tiny" style="margin-top:16px"><a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · <a href="/support" style="color:var(--muted)">Support</a></p>
    </div></div>`;
  }

  const CONTACT_EMAIL = "raveheart.app@gmail.com";
  // Safety reports (Boston approved Dec 10 2026): forwards into the same inbox as CONTACT_EMAIL.
  const SAFETY_EMAIL = "safety@raveheart.app";
  // Utah Online Dating Safety Act (Utah Code 13-67-103/104). Same text as /safety.
  const NO_SCREENING_NOTICE = "Raveheart does not conduct criminal background screening of its members. We don’t routinely run criminal record or sex offender registry checks on members, so a selfie badge or a verified email is not a background check. Raveheart may check public records and sex offender registries at any time, including after a report.";
  const SAFETY_SECTIONS = [
    { h: "Online Dating Safety Awareness", items: [
      NO_SCREENING_NOTICE,
      "Getting to know someone through an online dating or friend-finding app can be risky. Follow safety precautions when you share information or meet in person.",
      "People can put false information in a profile.",
      "Don't put your last name, email address, home address, phone number, place of work, Social Security number, details of your daily routine, or other identifying information in your profile or first messages.",
      "Stop talking to anyone who pressures you for personal or financial information, or tries to trick you into revealing it.",
      "If you meet in person, tell a family member or friend where you're going and when you plan to be back.",
      "Use your own transportation to and from the meetup, and meet in a public place with lots of people around.",
      "Never agree to be picked up at your home.",
      "Block and report any member who is suspicious, offensive, harassing, threatening, or fraudulent, or who asks for money or tries to sell you something.",
    ] },
    { h: "Before you meet", items: [
      "Take your time. A phone or video call first can help you spot red flags. Ask questions. Don’t feel rushed to meet or to move to another app. Keep chatting in Raveheart while you get to know someone, because scammers often push you to text or another app right away.",
      "Meet in public and stay in public. Never go to your date’s home or any private place, and don’t invite them to yours. If someone pressures you to go somewhere private, leave.",
      "Plan your night. Charge your phone. Tell a friend where you’re going and when you’ll be back. Use Safety Buddy or share your location with someone you trust.",
      "Watch for scams. Be wary of anyone who is always “overseas” or unable to meet or talk by video, or who pushes you toward investments, crypto or a website. Never send money or share financial details.",
      "Under 18. If you think someone is under 18, report them in the app right away (reason: Under 18).",
    ] },
    { h: "At the show or the date", items: [
      "Know your limits. Alcohol and drugs change your judgment and your ability to say no. If someone pushes you to use more than you want, say no and leave. Only take drinks you saw poured or served by staff, keep them in sight, and keep an eye on friends’ drinks too. Many drugs used to facilitate assault have no taste, color or smell. If you feel suddenly ill, dizzy or confused, get to security or medical staff and a friend you trust.",
      "If you feel uncomfortable, leave. It’s okay to end a date early. At a venue, ask security, a bartender or medical staff for help. Call 911 in an emergency.",
      "Consent. Every sexual act needs clear, ongoing consent. Anyone can change their mind at any time. Someone who is drunk or high may not be able to consent. If you choose to be sexually active, get tested regularly and talk about protection and testing before you are intimate.",
    ] },
    { h: "Protecting Yourself from Sexual Assault and Dating Violence", items: [
      "Sexual contact without the other person's consent is a crime and can be prosecuted.",
      "If you are the victim or survivor of sexual or intimate partner violence by someone you met on Raveheart, report it to Raveheart and to law enforcement. In an emergency, call 911.",
      "It is not your fault. Free, confidential help 24/7: Utah Rape and Sexual Assault Crisis Line 1-888-421-1100 · Utah Domestic Violence LINKLine 1-800-897-5465 · RAINN 1-800-656-4673 · National Domestic Violence Hotline 1-800-799-7233.",
      "Reporting criminal activity can help stop someone who committed rape, assault, or a financial crime from hurting others, and may be needed for Raveheart to act against them.",
    ] },
    { h: "Protecting Yourself from Financial Crimes", items: [
      "Never send money to someone you met on Raveheart, especially by wire transfer, gift card, crypto, or a payment app, even if they say it's an emergency.",
      "If you are the victim of a financial crime through someone you met here, report it to Raveheart, your bank, reportfraud.ftc.gov, ic3.gov, and local police.",
    ] },
    { h: "Sextortion", items: [
      "Someone is threatening to share your private photos? Don’t pay and don’t send more. Stop replying, screenshot the messages and profile, and report them in the app. You can also report to the FBI at ic3.gov and to your local police. If you’re 17 or under or the image shows someone under 18, report to NCMEC at CyberTipline.org. Report any image already shared without your consent at raveheart.app/report-image.",
    ] },
    { h: "Report misconduct", items: [
      "In the app: tap ⋯ on a profile or chat and choose Report. You can also report a single message, photo, or post.",
      "Can't find them anymore? You → Settings → Report misconduct, or email safety@raveheart.app. We review every report within 24 hours.",
    ] },
  ];
  function safetySectionsHtml() {
    return SAFETY_SECTIONS.map((sec) => `<h3 class="h2" style="font-size:18px;margin-top:16px">${esc(sec.h)}</h3>
      <ul class="safety-list" style="margin:6px 0 0;padding-left:18px">${sec.items.map((t) => `<li class="sub" style="margin:4px 0">${esc(t)}</li>`).join("")}</ul>`).join("");
  }
  function meNotices() { return (state.me && state.me.notices) || {}; }
  function pendingNoticeOverlay() {
    if (!state.me || state.view !== "app") return null;
    const n = state.me.notices;
    if (!n) return null;
    if (n.fraudNotices && n.fraudNotices.length) return { type: "fraudNotice", notice: n.fraudNotices[0] };
    if (n.warning) return { type: "modWarning", warning: n.warning };
    if (!n.safetyNoticeAt && !state.safetyNoticeDeferred) return { type: "safetyNotice" };
    if (n.betaNotice) return { type: "betaNotice", notice: n.betaNotice };
    return null;
  }
  async function ackNotice(body) {
    try {
      const data = await api("/api/me/notices", { method: "POST", body });
      if (data && data.notices && state.me) state.me.notices = data.notices;
    } catch (err) {
      // Don't trap someone behind a notice if the network blips; ask again next launch.
      // Terms still pending: save the acknowledgement once they agree, so the notice isn't asked again.
      if (err && err.data && err.data.code === "terms_required") {
        state.noticeAcksPendingTerms = Object.assign({}, state.noticeAcksPendingTerms, body);
      }
      if (state.me && state.me.notices) {
        if (body.safety) state.safetyNoticeDeferred = true;
        if (body.screening) {
          state.me.notices.screeningNoticeAt = state.me.notices.screeningNoticeAt || "local";
          if (state.me.notices.screeningNotice) state.me.notices.screeningNotice = Object.assign({}, state.me.notices.screeningNotice, { required: false });
        }
        if (body.warning) state.me.notices.warning = null;
        if (body.fraudNoticeId) state.me.notices.fraudNotices = (state.me.notices.fraudNotices || []).filter((x) => Number(x.id) !== Number(body.fraudNoticeId));
        if (body.beta) state.me.notices.betaNotice = null;
      }
    }
  }
  function viewSafetyNotice(o) {
    const ack = !o.fromSettings;
    return `<div class="overlay top-pad"><div class="header"><div class="left">${ack ? "" : `<button class="icon-btn" data-act="close" aria-label="Back">‹</button>`}<span style="font-weight:600">Safety awareness</span></div></div>
      <div class="scroll pad">
        <p class="sub">Please read this before you start meeting people. You can find it any time in Settings → Safety tips, or at <a href="/safety" target="_blank" rel="noopener" data-testid="safety-link">raveheart.app/safety</a>.</p>
        ${safetySectionsHtml()}
        <button type="button" class="btn danger" style="margin-top:16px;width:100%" data-act="open-misconduct">Report misconduct</button>
        ${ack ? `<button type="button" class="btn primary" style="margin-top:10px;width:100%" data-act="ack-safety-notice">I've read this</button>` : `<button type="button" class="btn ghost" style="margin-top:10px;width:100%" data-act="close">Close</button>`}
      </div></div>`;
  }
  function fraudWhen(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    try { return d.toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) + " Mountain Time"; } catch (_) { return d.toISOString(); }
  }
  // Fraud-ban notice wording approved by Boston, Dec 7, 2026, 10:38 PM MT. The server
  // sends the paragraphs (same template as the email); this is the fallback copy.
  function fraudParagraphs(n) {
    if (Array.isArray(n.paragraphs) && n.paragraphs.length) return n.paragraphs;
    const username = n.bannedUsername ? "@" + n.bannedUsername : "member " + (n.bannedId || "");
    const when = n.lastMessageAt ? fraudWhenShort(n.lastMessageAt) : "";
    return [
      "Raveheart has banned the member " + username + " (profile ID " + (n.bannedId || "") + ")." + (when ? " You last exchanged messages with them on " + when + "." : ""),
      "This member may have been using a false identity or trying to defraud members. Never send cash, gift cards, crypto or any other form of money, or personal financial information (bank, card or account details), to anyone you meet on Raveheart, no matter what reason they give.",
      "Learn how to spot and avoid romance scams: raveheart.app/safety.",
      "If you sent this member money or information, or have questions, contact us at " + SAFETY_EMAIL + " and consider reporting it to the FTC at reportfraud.ftc.gov.",
      "\u2014 Raveheart LLC, 227 N 250 E, Salem, UT 84653",
    ];
  }
  function fraudWhenShort(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    try { return d.toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) + " MT"; } catch (_) { return d.toISOString(); }
  }
  function fraudLinkify(text) {
    return esc(text).replace(/(^|[\s(])((?:raveheart\.app\/[a-z]+|reportfraud\.ftc\.gov))(?=[\s.,)]|$)/g, (m, pre, url) => `${pre}<a href="https://${url}" target="_blank" rel="noopener">${url}</a>`)
      .replace(/([\w.+-]+@[\w-]+\.[\w.]+\w)/g, (m) => `<a href="mailto:${m}">${m}</a>`);
  }
  function viewFraudNotice(o) {
    const n = o.notice || {};
    const paras = fraudParagraphs(n).map((p, i) => `<p class="${i >= 3 ? "tiny" : "sub"}" style="margin-top:${i ? 8 : 10}px">${fraudLinkify(p)}</p>`).join("");
    return `<div class="overlay top-pad"><div class="header"><div class="left"><span style="font-weight:600">Safety notice</span></div></div>
      <div class="scroll pad"><div class="invite-card" data-testid="fraud-notice">
        <h2 class="h2" style="font-size:22px">${esc(n.subject || "Safety notice about someone you messaged on Raveheart")}</h2>
        ${paras}
        <button type="button" class="btn primary" style="margin-top:16px;width:100%" data-act="ack-fraud-notice" data-id="${esc(String(n.id || ""))}">Got it</button>
      </div></div></div>`;
  }

  // One-time "Beta testers" notice (Boston approved Dec 8, 2026, 4:07 PM MT). The server decides who sees it
  // (access-approved beta testers while invite-only is on, until they dismiss it) and stores the dismissal.
  const BETA_NOTICE_TEXT = "Beta testers: If you joined Raveheart during the invite-only beta, your account, profile and matches carry over when we launch. You don't need to sign up again.";
  function viewBetaNotice(o) {
    const n = o.notice || {};
    return `<div class="overlay top-pad"><div class="header"><div class="left"><span style="font-weight:600">${esc(n.title || "Beta testers")}</span></div></div>
      <div class="scroll pad"><div class="invite-card" data-testid="beta-notice">
        <h2 class="h2" style="font-size:22px">${esc(n.title || "Beta testers")}</h2>
        <p class="sub" style="margin-top:10px">${esc(n.text || BETA_NOTICE_TEXT)}</p>
        <button type="button" class="btn primary" style="margin-top:16px;width:100%" data-act="ack-beta-notice">Got it</button>
      </div></div></div>`;
  }

  function viewModWarning(o) {
    const w = o.warning || {};
    return `<div class="overlay top-pad"><div class="header"><div class="left"><span style="font-weight:600">Message from Raveheart</span></div></div>
      <div class="scroll pad"><div class="invite-card">
        <h2 class="h2" style="font-size:22px">A report about your account was reviewed</h2>
        <p class="sub" style="margin-top:10px">${esc(w.note || "Please follow the Raveheart community rules.")}</p>
        <p class="tiny" style="margin-top:8px">More reports can lead to a ban. Read the <a href="/terms">Terms</a> and <a href="/safety">Safety tips</a>.</p>
        <button type="button" class="btn primary" style="margin-top:16px;width:100%" data-act="ack-mod-warning">I understand</button>
      </div></div></div>`;
  }
  // Priority 2: one canonical report-reason list for every report surface (mirrors src/report-reasons.js).
  const REPORT_REASONS = ["Human trafficking / exploitation", "Sexual or dating violence", "Nudity or sexual content", "Someone may be in danger or hurting themselves", "Under 18", "Harassment or threats", "Hate speech or discrimination", "Scam or asking for money", "Spam or selling", "Fake or impersonation", "Inappropriate content", "Behavior at or after a meetup", "Feels unsafe", "Something else"];
  const MISCONDUCT_REASONS = REPORT_REASONS;
  // Report reasons added Dec 10 2026. Picking the danger reason shows the 911/988 line before sending.
  const DANGER_REASON = "Someone may be in danger or hurting themselves";
  const MEETUP_REASON = "Behavior at or after a meetup";
  function dangerLineHtml(reason) {
    return reason === DANGER_REASON ? `<p class="notice danger-line" data-testid="danger-line" style="margin-top:10px">If someone is in immediate danger, call <a href="tel:911">911</a>. For suicide or crisis support, call or text <a href="tel:988">988</a> (U.S.). We'll review your report within 24 hours, but this inbox is not monitored around the clock.</p>` : "";
  }
  function viewMisconduct(o) {
    return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
      <h2 class="h2" style="font-size:22px">Report misconduct</h2>
      <p class="sub">Tell us about a member who hurt you or someone else, scammed or asked for money, or broke the rules, even if you can't find their profile anymore. We review every report within 24 hours. In an emergency, call 911.</p>
      <div class="chips" style="margin-top:12px">${MISCONDUCT_REASONS.map((r) => `<button type="button" class="chip${o.reason === r ? " on" : ""}" data-act="misconduct-reason" data-id="${esc(r)}">${esc(r)}</button>`).join("")}</div>
      ${dangerLineHtml(o.reason)}
      <input data-field="misconductUser" aria-label="Their username (optional)" placeholder="Their username (optional)" value="${esc(state.drafts.misconductUser || "")}" style="margin-top:12px" />
      <textarea data-field="misconductDetails" aria-label="What happened" placeholder="What happened? When and where?" rows="4" style="margin-top:8px;width:100%">${esc(state.drafts.misconductDetails || "")}</textarea>
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      <button type="button" class="btn danger" style="margin-top:12px;width:100%" data-act="submit-misconduct">Send report</button>
      <p class="tiny" style="margin-top:8px">Or email <a href="mailto:safety@raveheart.app?subject=Report%20misconduct">safety@raveheart.app</a>.</p>
      <button type="button" class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
  }
  function screeningSheetHtml() {
    return `<div class="sheet-bg over-chat" data-testid="before-you-message"><div class="sheet" data-stop="1" role="alertdialog" aria-label="Before you message"><div class="grab"></div>
      <h2 class="h2" style="font-size:22px">Before you message</h2>
      <p class="sub"><strong>${esc(currentScreeningText())}</strong></p>
      <p class="sub" style="margin-top:8px">Keep personal details private at first, never send money, and meet in public. Block and report anyone who makes you uncomfortable.</p>
      <p class="tiny" style="margin-top:8px"><a href="/safety">Read the full safety tips</a></p>
      <button type="button" class="btn primary" style="margin-top:14px;width:100%" data-act="ack-screening-notice">I understand</button></div></div>`;
  }
  function termsSendBoxHtml() {
    return `<div class="sheet-bg over-chat" data-testid="terms-send-box"><div class="sheet" data-stop="1" role="alertdialog" aria-label="Agree to our updated Terms to send this message"><div class="grab"></div>
      <h2 class="h2" style="font-size:22px">Agree to our updated Terms to send this message</h2>
      <p class="sub">We added a child-safety policy to our Terms of Service. Please read the updates and agree to keep using Raveheart.</p>
      <p class="sub" style="margin-top:14px"><a href="/terms">Terms of Service</a> · <a href="/privacy">Privacy Policy</a> · <a href="/acceptable-use">Acceptable Use Policy</a></p>
      <button type="button" class="btn primary" data-act="accept-terms" style="margin-top:20px;width:100%">I agree</button>
      <p class="tiny" style="margin-top:10px;text-align:center">Your message is saved and will send when you agree.</p></div></div>`;
  }
  // The send-time terms box only applies while a 1:1 chat or crew chat is open in the app.
  function termsSendBoxApplies() {
    const t = state.overlay && state.overlay.type;
    return state.view === "app" && (t === "chat" || t === "group");
  }
  const FIRST_SEND_ACTS = ["send-chat", "chat-attach", "hold-mic", "send-chat-music", "send-crew-chat"];
  function rememberFirstSend(act, id) {
    state.firstSendPending = { act, id: id || null, chatId: state.chatWith ? state.chatWith.id : null };
  }
  // Replay the send (or attach / mic tap) that a first-message notice held back.
  // Returns true when a message actually went out.
  async function resumeFirstSend() {
    const p = state.firstSendPending;
    state.firstSendPending = null;
    if (!p || !termsSendBoxApplies()) return false;
    if (p.act !== "send-crew-chat" && (!state.chatWith || Number(state.chatWith.id) !== Number(p.chatId))) return false;
    const before = p.act === "send-crew-chat" ? (state.groupMessages || []).length : (state.chat || []).length;
    if (p.act === "media") {
      await sendChatMedia(p.opts);
      refreshOpenChat({ scroll: true });
    } else {
      const fakeEl = { getAttribute: (n) => (n === "data-id" && p.id != null ? String(p.id) : null) };
      await handle(p.act, fakeEl);
    }
    if (state.termsSendBox || state.screeningSheet) { state.firstSendPending = p; return false; }
    const after = p.act === "send-crew-chat" ? (state.groupMessages || []).length : (state.chat || []).length;
    return after > before;
  }
  function needsScreeningNotice() {
    const n = meNotices();
    if (!(state.me && state.me.notices)) return false;
    return Boolean(!n.screeningNoticeAt || (n.screeningNotice && n.screeningNotice.required));
  }
  // The server's notice (version + text) is the source of truth; the local constant is a fallback.
  function currentScreeningNotice() {
    return state.screeningNoticeServer || meNotices().screeningNotice || null;
  }
  function currentScreeningText() {
    const n = currentScreeningNotice();
    return (n && n.text) || NO_SCREENING_NOTICE;
  }
  function screeningNoticeRequired() {
    const n = meNotices().screeningNotice;
    return Boolean(n && n.required);
  }
  let screeningWaiters = [];
  function askScreeningNotice(notice) {
    if (notice && notice.text) state.screeningNoticeServer = notice;
    state.screeningSheet = true;
    render();
    return new Promise((resolve) => { screeningWaiters.push(resolve); });
  }
  function settleScreeningWaiters(ok) {
    const list = screeningWaiters;
    screeningWaiters = [];
    for (const r of list) { try { r(ok); } catch (_) {} }
  }
  function screeningClientBuild() {
    return (isNativeIos() ? "ios" : isNativeAndroid() ? "android" : "web") + " sn1";
  }
  // Returns "ok", "stale" (the version moved: the new notice is showing), or "failed".
  async function ackScreeningNotice() {
    const n = currentScreeningNotice();
    const body = { screening: true, clientBuild: screeningClientBuild() };
    if (n && n.version) body.screeningVersion = n.version;
    try {
      const data = await apiCore("/api/me/notices", { method: "POST", body });
      if (data && data.notices && state.me) state.me.notices = data.notices;
      state.screeningNoticeServer = null;
      return "ok";
    } catch (err) {
      if (err && err.status === 409 && err.data && err.data.notice) {
        state.screeningNoticeServer = err.data.notice;
        if (state.me && state.me.notices) state.me.notices.screeningNotice = { version: err.data.notice.version, text: err.data.notice.text, required: true };
        return "stale";
      }
      if (err && err.data && err.data.code === "terms_required") {
        state.noticeAcksPendingTerms = Object.assign({}, state.noticeAcksPendingTerms, body);
      }
      if (state.me && state.me.notices) {
        state.me.notices.screeningNoticeAt = state.me.notices.screeningNoticeAt || "local";
        if (state.me.notices.screeningNotice) state.me.notices.screeningNotice = Object.assign({}, state.me.notices.screeningNotice, { required: false });
      }
      return "failed";
    }
  }

  function viewVerify() {
    const me = state.me || {};
    return `<div class="screen splash top-pad"><div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">Check your email</h2>
      <p class="sub">We sent a confirmation link to <strong>${esc(me.email || "your email")}</strong>. Tap it to activate your account, then come back here.</p>
      <p class="tiny" style="margin-top:6px">Don't see it? Check spam or promotions. The link expires in 24 hours.</p>
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      ${state.info ? `<div class="notice ok" style="margin-top:10px">${esc(state.info)}</div>` : ""}
      <button class="btn primary" data-act="verify-check" style="margin-top:18px">I confirmed it</button>
      <button class="btn ghost" data-act="verify-resend" style="margin-top:8px">Resend email</button>
      <details style="margin-top:16px;text-align:left">
        <summary class="tiny" style="cursor:pointer">Wrong email?</summary>
        <input data-field="verifyEmail" type="email" aria-label="Email" placeholder="Email" value="${esc(state.drafts.verifyEmail || "")}" style="margin-top:8px" autocapitalize="none" autocomplete="email" autocorrect="off" spellcheck="false" inputmode="email" />
        <button class="btn ghost" data-act="verify-change-email" style="margin-top:8px">Send to this email instead</button>
      </details>
      <button class="btn ghost" data-act="logout" style="margin-top:16px">Log out</button>
      <p class="tiny" style="margin-top:16px">@${esc(me.username || "")} · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/support" style="color:var(--muted)">Support</a></p>
    </div></div>`;
  }


  function viewGetVerified(o, opts) {
    const me = state.me || {};
    const gate = Boolean(opts && opts.gate);
    const st = (o && o.status) || me.verificationStatus || "";
    const pose = (o && o.pose) || {};
    const reason = o && o.latest && o.latest.reason;
    const preview = o && o.previewUrl;
    let body;
    if (o && o.loading) {
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Get verified</span></div></div>
        <div class="scroll pad"><p class="muted">Loading…</p></div></div>`;
    }
    if (st === "approved" && !(o && o.retake)) {
      body = `<div class="verify-pose">${kIcon("shield")}</div>
        <h2 class="h2" style="margin-top:10px">You're verified</h2>
        <p class="sub">${esc(verifyStatusCopy("approved"))}</p>
        <p class="tiny" style="margin-top:12px">If you change your main photo, we'll ask you to verify again.</p>`;
    } else if (st === "pending" && !(o && o.retake) && !(preview)) {
      body = `<div class="verify-pose">${kIcon("shield")}</div>
        <h2 class="h2" style="margin-top:10px">Selfie in review</h2>
        <p class="sub">${esc(verifyStatusCopy("pending"))}</p>
        ${pose.label ? `<p class="tiny" style="margin-top:10px">Pose we received: ${esc(pose.label)}</p>` : ""}
        <button type="button" class="btn ghost" style="margin-top:18px" data-act="verify-retake">Send a new selfie</button>`;
    } else {
      body = `${st === "stale" ? `<div class="notice warn" style="margin-bottom:14px">${esc(verifyStatusCopy("stale"))}</div>` : ""}
        ${st === "rejected" && reason ? `<div class="notice warn" style="margin-bottom:14px">${esc(reason)}</div>` : (st === "rejected" ? `<div class="notice warn" style="margin-bottom:14px">${esc(verifyStatusCopy("rejected"))}</div>` : "")}
        <p class="sub">Take a live selfie that matches this pose. Don't use a saved photo if you can help it — we compare this to your profile pictures, and we never show the selfie on your profile.</p>
        <div class="verify-card">
          <div class="verify-pose">${kIcon("shield")}</div>
          <div class="nm" style="font-size:20px">${esc(pose.label || "Follow the pose")}</div>
          <p class="muted" style="margin-top:6px">${esc(pose.hint || "Hold the pose clearly, with your face in frame.")}</p>
        </div>
        ${preview ? `<div class="verify-preview" style="background-image:url('${esc(preview)}')"></div><p class="tiny" style="margin-top:8px;text-align:center">This stays private. Only our review team sees it.</p>` : ""}
        <label class="btn ${preview ? "ghost" : "primary"}" style="margin-top:16px;display:flex;align-items:center;justify-content:center;text-align:center">
          ${preview ? "Retake selfie" : "Open camera"}
          <input class="file-sr" type="file" accept="image/*" capture="user" data-act-file="verify-selfie" aria-label="Take a live selfie" />
        </label>
        <label class="verify-alt">
          Camera not opening? Choose a recent photo instead
          <input class="file-sr" type="file" accept="image/*" data-act-file="verify-selfie" aria-label="Choose a selfie from your photos" />
        </label>
        ${preview ? `<button type="button" class="btn primary" style="margin-top:8px" data-act="verify-submit"${o.uploading ? " disabled" : ""}>${o.uploading ? "Sending…" : "Send for review"}</button>` : ""}
        <p class="tiny" style="margin-top:14px">${esc(verifyStatusCopy(""))}</p>`;
    }
    const note = o && o.gateNote && st !== "pending" ? `<div class="notice warn" style="margin-bottom:14px">${esc(o.gateNote)}</div>` : "";
    return `<div class="${gate ? "screen" : "overlay"} top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Get verified</span></div></div>
      <div class="scroll pad">${note}${body}</div></div>`;
  }

  function setTimeLabel(s) {
    if (!s) return "";
    if (s.startLabel && s.endLabel) return s.startLabel + " – " + s.endLabel;
    return s.startLabel || s.endLabel || "";
  }
  // ---- Show lineup box (cards + show detail) ----
  const LU_TZ = "America/Denver";
  function luNorm(s) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim(); }
  function lineupEntries(e) {
    const sets = e.sets || [];
    const listed = new Set(sets.map((s) => luNorm(s.artist)));
    const extra = (e.lineup && e.lineup.unlisted) || (e.lineup ? [] : (e.artists || []).filter((a) => !listed.has(luNorm(a))));
    return sets.concat(extra.map((a) => ({ id: null, artist: a, stage: "", startLabel: "", endLabel: "", startsAt: "", role: "" })));
  }
  function lineupInfo(e) {
    const entries = lineupEntries(e);
    const timed = entries.filter((s) => s.startsAt);
    const L = e.lineup || {};
    const stages = Array.from(new Set(timed.map((s) => s.stage).filter(Boolean)));
    const names = entries.map((s) => s.artist);
    return {
      entries, names,
      timedCount: timed.length,
      status: timed.length ? "posted" : (names.length ? "tba" : "none"),
      multiStage: stages.length >= 2,
      summary: names.length ? names.slice(0, 3).join(" · ") + (names.length > 3 ? " +" + (names.length - 3) : "") : "",
    };
  }
  function luStatusChip(info) {
    // Times show on each artist row when a real timetable was imported. No TBA / "set times posted" chip.
    return "";
  }
  function luDayKey(iso) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return "";
    // Sets after midnight belong to the night they started on.
    return new Intl.DateTimeFormat("en-CA", { timeZone: LU_TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t - 6 * 3600000));
  }
  function luDayLabel(iso) {
    const t = Date.parse(iso || "") - 6 * 3600000;
    return new Intl.DateTimeFormat("en-US", { timeZone: LU_TZ, weekday: "short", month: "short", day: "numeric" }).format(new Date(t));
  }
  function lineupDays(entries) {
    const days = [];
    const byKey = new Map();
    for (const s of entries) {
      if (!s.startsAt) continue;
      const k = luDayKey(s.startsAt);
      if (!byKey.has(k)) { const d = { key: k, label: luDayLabel(s.startsAt), sets: [] }; byKey.set(k, d); days.push(d); }
      byKey.get(k).sets.push(s);
    }
    days.sort((a, b) => a.key.localeCompare(b.key));
    return days;
  }
  function luRow(e, s, noTimes) {
    const people = s.catchers || [];
    const count = s.catchingCount != null ? s.catchingCount : people.length;
    const star = e.imGoing && s.id
      ? `<button type="button" class="lineup-star${s.imCatching ? " on" : ""}" data-act="toggle-catch" data-id="${s.id}" aria-pressed="${s.imCatching ? "true" : "false"}" aria-label="${s.imCatching ? "Stop catching" : "I'm catching"} ${esc(s.artist)}">★</button>`
      : "";
    const metaBits = [s.role === "headliner" ? "Headliner" : (s.role === "support" ? "Support" : ""), s.stage || ""].filter(Boolean);
    const when = s.startLabel
      ? `<div class="lu-time">${esc(s.startLabel)}${s.endLabel ? `<small>to ${esc(s.endLabel)}</small>` : ""}</div>`
      : "";
    return `<div class="lu-row">${when}<div class="grow"><div class="lu-name">${esc(s.artist)}</div>
      ${metaBits.length ? `<div class="lu-meta">${esc(metaBits.join(" · "))}</div>` : ""}
      ${s.id && count ? `<div class="lu-going">${avatarStack(people, 3)}<span>${count} going to see this</span></div>` : ""}</div>${star}</div>`;
  }
  function luTimeline(e, daySets) {
    const PX = 38;
    const stageNames = [];
    for (const s of daySets) { const n = s.stage || "Main"; if (!stageNames.includes(n)) stageNames.push(n); }
    const starts = daySets.map((s) => Date.parse(s.startsAt));
    const ends = daySets.map((s, i) => { const t = Date.parse(s.endsAt || ""); return Number.isFinite(t) ? t : starts[i] + 3600000; });
    const base = Math.floor(Math.min(...starts) / 3600000) * 3600000;
    const hours = Math.max(2, Math.ceil((Math.max(...ends) - base) / 3600000));
    const fmtH = new Intl.DateTimeFormat("en-US", { timeZone: LU_TZ, hour: "numeric" });
    const hourLabels = Array.from({ length: hours + 1 }, (_, i) => {
      const lab = fmtH.format(new Date(base + i * 3600000)).replace(/\s*(AM|PM)/i, (m, ap) => ap.toLowerCase()[0]);
      return `<div class="lu-tl-h" style="top:${i * PX - 7}px">${esc(lab)}</div>`;
    }).join("");
    const cols = stageNames.map((name) => {
      const blocks = daySets.map((s, i) => ({ s, i })).filter((x) => (x.s.stage || "Main") === name).map(({ s, i }) => {
        const top = (starts[i] - base) / 3600000 * PX;
        const h = Math.max(24, (ends[i] - starts[i]) / 3600000 * PX - 2);
        const inner = `${esc(s.artist)}<small>${esc(s.startLabel || "")}${s.endLabel ? "–" + esc(s.endLabel) : ""}</small>`;
        const cls = `lu-blk${s.imCatching ? " me" : ""}`;
        const style = `top:${top.toFixed(1)}px;height:${h.toFixed(1)}px`;
        return e.imGoing && s.id
          ? `<button type="button" class="${cls}" style="${style}" data-act="toggle-catch" data-id="${s.id}" aria-label="${esc(s.artist)} ${esc(s.startLabel || "")}">${inner}</button>`
          : `<div class="${cls}" style="${style}">${inner}</div>`;
      }).join("");
      return `<div class="lu-tl-col" style="height:${hours * PX}px"><div class="lu-tl-hd">${esc(name)}</div>${blocks}</div>`;
    }).join("");
    return `<div class="lu-tl" style="grid-template-columns:34px repeat(${stageNames.length},minmax(84px,1fr))"><div class="lu-tl-hrs" style="height:${hours * PX}px">${hourLabels}</div>${cols}</div>`;
  }
  // Members can't add or edit artists/sets: only admins update lineups. Members just star sets.
  function luSuggest(e) {
    if (eventIsOver(e) || e.imGoing) return "";
    return `<p class="lu-note tiny">Mark yourself as going to star the sets you're catching.</p>`;
  }
  function luAdminTools(e) {
    return "";
  }
  // The expanded body: day tabs, list/timeline, rows, notify (+ admin tools).
  function lineupBody(e, info) {
    const id = String(e.id);
    let html = "";
    const days = lineupDays(info.entries);
    const dayIdx = Math.min(Number((state.lineupDay || {})[id] || 0), Math.max(0, days.length - 1));
    const view = info.multiStage && (state.lineupView || {})[id] === "timeline" ? "timeline" : "list";
    if (days.length > 1 || info.multiStage) {
      html += `<div class="lu-tabs">${days.length > 1 ? days.map((d, i) => `<button type="button" class="chip${i === dayIdx ? " on" : ""}" data-act="lineup-day" data-id="${esc(id)}" data-n="${i}">${esc(d.label)}</button>`).join("") : ""}
        ${info.multiStage ? `<div class="lu-seg"><button type="button" class="${view === "list" ? "on" : ""}" data-act="lineup-view" data-id="${esc(id)}" data-v="list">By time</button><button type="button" class="${view === "timeline" ? "on" : ""}" data-act="lineup-view" data-id="${esc(id)}" data-v="timeline">Timeline</button></div>` : ""}</div>`;
    }
    if (view === "timeline" && days.length) {
      html += luTimeline(e, days[dayIdx].sets);
      const untimed = info.entries.filter((s) => !s.startsAt);
      if (untimed.length) html += untimed.map((s) => luRow(e, s, true)).join("");
    } else {
      let list = info.entries;
      if (days.length > 1) {
        const keep = new Set(days[dayIdx].sets.map((s) => s.id));
        list = info.entries.filter((s) => !s.startsAt || keep.has(s.id));
      }
      html += list.length ? list.map((s) => luRow(e, s, info.status !== "posted")).join("") : `<div class="lu-note">The lineup hasn't been announced yet. We check the promoter listings every hour.</div>`;
    }
    if (info.entries.some((s) => s.id && (s.catchingCount || 0) > 0)) {
      html += `<div style="padding:0 14px 12px"><button type="button" class="btn sm ghost" style="width:100%" data-act="discover-same-sets" data-id="${esc(id)}">Catching the same sets</button></div>`;
    }
    html += luSuggest(e) + luAdminTools(e);
    return html;
  }
  function lineupBox(e) {
    const info = lineupInfo(e);
    const open = Boolean((state.lineupOpen || {})[String(e.id)]);
    const sub = info.status === "none" ? "Lineup not announced yet" : esc(info.summary);
    return `<div class="lu-box${open ? " open" : ""}">
      <button type="button" class="lu-head" data-act="toggle-lineup" data-id="${esc(e.id)}" aria-expanded="${open ? "true" : "false"}">
        <span class="lu-ico" aria-hidden="true">🎶</span>
        <span class="grow"><span class="lu-title">Artist lineup${info.names.length ? ` <span class="tiny" style="font-weight:600">${info.names.length}</span>` : ""}</span>
          <span class="lu-sub">${sub}</span></span>
        <span class="lu-chev${open ? " up" : ""}" aria-hidden="true">⌄</span>
      </button>
      ${open ? `<div class="lu-body">${lineupBody(e, info)}</div>` : ""}
    </div>`;
  }
  // Show detail keeps its Lineup section; same rows, plus timeline for multi-stage shows.
  function lineupBlock(e) {
    const info = lineupInfo(e);
    return `<div class="label" style="margin-top:18px">Lineup</div><div class="lu-box open lu-detail"><div class="lu-body" style="border-top:0">${lineupBody(e, info)}</div></div>`;
  }
  function viewAdminLineups(sectionBar) {
    const r = state.adminLineups || { loading: true, pending: [], sets: [], eventId: "" };
    const evs = adminEventList();
    const evId = r.eventId || "";
    const ev = evId ? evs.find((e) => String(e.id) === String(evId)) : null;
    const picker = `<div class="label">Look up a show</div>
      <p class="tiny" style="margin:-4px 0 10px">Artists and any published set times come from promoter listings automatically. There is no manual editor.</p>
      <select data-field="adminLineupEvent" data-act-change="admin-lineup-event" style="width:100%;margin:0 0 14px;padding:12px;border-radius:12px;background:#111;color:inherit;border:1px solid var(--line)">
        <option value="">Choose a show</option>
        ${evs.map((e) => `<option value="${esc(e.id)}"${String(e.id) === String(evId) ? " selected" : ""}>${esc(e.name)} — ${esc(e.date || e.startsAt || "")}${eventIsOver(e) ? " (Past)" : ""}</option>`).join("")}
      </select>`;
    let body = "";
    if (r.loading) body = `<p class="muted">Loading…</p>`;
    else if (r.error) body = `<p class="tiny">${esc(r.error)}</p>`;
    if (evId && ev && !r.loading) {
      const sets = (r.sets || []).filter((s) => s.status === "approved" || !s.status);
      body += `<div class="label">Lineup for ${esc(ev.name)}</div>
        <p class="tiny" style="margin:-4px 0 10px">Show starts ${esc(ev.date || ev.startsAt || "")}. Times appear only when a listing publishes a timetable.</p>` + (sets.length
        ? sets.map((s) => `<div class="admin-lineup-card">
            <div style="font-weight:700">${esc(s.artist)}${s.role === "headliner" ? ` <span class="tiny">Headliner</span>` : (s.role === "support" ? ` <span class="tiny">Support</span>` : "")}</div>
            <div class="tiny">${esc([setTimeLabel(s), s.stage].filter(Boolean).join(" · ") || "No published time")}</div>
          </div>`).join("")
        : `<p class="tiny">No artists imported yet.</p>`);
      body += `<button type="button" class="btn sm ghost" style="margin:12px 0" data-act="admin-resync">Re-sync every show's artists from the listings</button>`;
      body += `<div class="suggest-set">
        <div class="tiny" style="margin-bottom:8px">Show end time (America/Denver)</div>
        <p class="tiny">When this time passes, the show comes off every list. Leave blank to use the default (start + 8 hours, or 6 AM the next morning for time-TBA shows).</p>
        <div class="row" style="margin-top:8px;gap:8px"><input type="datetime-local" data-field="adminEndsAt" value="${esc(denverLocalInput(ev.endsAt || ""))}" />
          <button type="button" class="btn sm primary" data-act="admin-save-ends" data-id="${esc(ev.id)}">Save end</button></div>
        ${ev.overAt ? `<p class="tiny" style="margin-top:6px">Comes off lists at ${esc(eventWhen({ startsAt: ev.overAt, date: "", timeTba: false }))}${ev.endsAt ? "" : " (default)"}.</p>` : ""}
        ${eventIsOver(ev) ? `<p class="tiny" style="margin-top:4px">This show is marked Past.</p>` : ""}
      </div>`;
    }
    return `<div class="screen top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="admin-verify-close" aria-label="Back">‹</button><span style="font-weight:600">Show lineups</span></div></div>
      <div class="scroll pad">${sectionBar}${picker}${body}</div></div>`;
  }
  function takedownLeft(ms) {
    if (ms == null) return "";
    if (ms <= 0) { const over = -ms; return "OVERDUE " + Math.floor(over / 3600000) + "h " + Math.floor((over % 3600000) / 60000) + "m"; }
    return Math.floor(ms / 3600000) + "h " + String(Math.floor((ms % 3600000) / 60000)).padStart(2, "0") + "m left";
  }
  function takedownTone(ms) { return ms == null ? "" : (ms <= 0 ? " overdue" : (ms <= 8 * 3600000 ? " urgent" : (ms <= 24 * 3600000 ? " soon" : ""))); }
  let takedownClock = null;
  function startTakedownClock() {
    if (takedownClock) return;
    takedownClock = setInterval(() => {
      const els = document.querySelectorAll("[data-td-deadline]");
      if (!els.length) return;
      els.forEach((el) => {
        const ms = Date.parse(el.getAttribute("data-td-deadline")) - Date.now();
        el.textContent = takedownLeft(ms);
        el.className = "td-clock" + takedownTone(ms);
      });
    }, 20000);
  }
  function takedownQueueHtml(when) {
    const t = state.adminTakedowns;
    if (!t) return "";
    const reqs = t.requests || [];
    const head = `<div class="td-head"><div class="nm">Intimate image takedowns</div><span class="chip on" style="pointer-events:none">${t.open || 0} open</span></div>
      <p class="tiny" style="margin:2px 0 10px">Top priority. TAKE IT DOWN Act: remove valid requests within 48 hours of receipt. Reported images are already hidden from members. If no admin reviews a request within 48 hours, it is removed automatically. Evidence copies are admin-only and kept ${t.retentionDays || 365} days after a request closes (longer with a police hold); nothing is deleted automatically.</p>`;
    if (!reqs.length) return `<section class="td-queue" data-testid="takedown-queue">${head}<p class="tiny muted">No takedown requests here.</p></section>`;
    const cards = reqs.map((r) => {
      const open = r.status === "open";
      const ms = open ? Date.parse(r.deadlineAt) - Date.now() : null;
      const clock = open ? `<span class="td-clock${takedownTone(ms)}" data-td-deadline="${esc(r.deadlineAt)}" data-testid="td-clock">${esc(takedownLeft(ms))}</span>` : `<span class="chip" style="pointer-events:none">${esc(r.status)}</span>`;
      const thumbs = (r.targets || []).map((x) => {
        const label = x.source === "message" ? "text message " + x.messageId : (x.source + (x.matchedBy && x.matchedBy !== "reported" ? " · copy (" + x.matchedBy + ")" : " · reported"));
        const img = x.previewUrl && x.source !== "message" ? `<a href="${esc(x.previewUrl)}" target="_blank" rel="noopener"><img src="${esc(x.previewUrl)}" alt="" class="td-thumb"></a>` : `<div class="td-thumb td-none">${x.removedAt ? "removed" : (x.restoredAt ? "restored" : "—")}</div>`;
        return `<div class="td-target">${img}<div class="tiny">${esc(label)}${x.ownerId ? " · user " + x.ownerId : ""}</div></div>`;
      }).join("");
      const ev = (r.evidence || []).filter((e) => e.url).map((e) => `<a class="tiny" href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.kind === "screenshot" ? "Reporter screenshot" : "Evidence copy #" + e.id)}</a>`).join(" · ");
      const log = (r.events || []).map((e) => `<div class="tiny"><span class="muted">${esc(when(e.at))}</span> ${esc(e.event)}${e.detail ? " · " + esc(e.detail) : ""}</div>`).join("");
      const actions = open ? `<input data-field="tdNote${r.id}" placeholder="Note (sent to the reporter if dismissed)" value="${esc(state.drafts["tdNote" + r.id] || "")}" style="margin-top:10px" />
        <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">
          <button type="button" class="btn sm danger" data-act="admin-takedown" data-id="${r.id}" data-action="remove">Valid: remove ${(r.targets || []).length > 1 ? "all " + r.targets.length : "image"}</button>
          <button type="button" class="btn sm ghost" data-act="admin-takedown" data-id="${r.id}" data-action="dismiss">Not valid: restore</button>
        </div>` : (r.uploader ? `<div class="row" style="margin-top:8px"><button type="button" class="btn sm ghost" data-act="admin-takedown" data-id="${r.id}" data-action="lift">Lift uploader suspension</button></div>` : "");
      const hold = r.policeHold
        ? `<button type="button" class="btn sm ghost" data-act="admin-takedown" data-id="${r.id}" data-action="police-release">Clear police hold</button>`
        : `<button type="button" class="btn sm ghost" data-act="admin-takedown" data-id="${r.id}" data-action="police-hold">Police hold</button>`;
      const keep = open ? "" : `<p class="tiny" style="margin-top:6px" data-testid="td-retention">${r.policeHold ? "Police hold: keep the evidence copy until police no longer need it." : "Keep evidence copy until " + esc(when(r.retainUntil)) + "."}${r.autoRemovedAt ? " Auto-removed at 48 hours." : ""}</p>`;
      const holdRow = actions ? actions.replace(/<\/div>$/, hold + "</div>") : `<div class="row" style="margin-top:8px">${hold}</div>`;
      return `<div class="admin-verify-card td-card${open ? "" : " closed"}" data-testid="takedown-card">
        <div class="row" style="justify-content:space-between;align-items:center;gap:8px"><div class="nm">#${r.id} · Intimate image</div>${clock}</div>
        <p class="tiny" style="margin-top:4px">Received ${esc(when(r.receivedAt))} · remove by ${esc(when(r.deadlineAt))}${r.hiddenAt ? " · hidden " + esc(when(r.hiddenAt)) : " · nothing found to hide yet"}${r.removedAt ? " · removed " + esc(when(r.removedAt)) : ""}</p>
        <p class="tiny">Uploader: ${r.uploader ? "@" + esc(r.uploader.username || "") + " (id " + r.uploader.id + (r.uploader.suspended ? ", suspended pending review)" : ", not suspended)") : "not identified"} · via ${esc(r.source || "web")}</p>
        <p class="tiny">Reference: ${esc(r.reference || "(screenshot only)")}</p>
        <p class="sub" style="margin-top:6px">“${esc(r.statement || "")}”</p>
        <p class="tiny">Signed: ${esc(r.reporter.name || "")} · ${esc(r.reporter.email || "")} · attested ${esc(when(r.reporter.attestedAt))}</p>
        ${thumbs ? `<div class="td-targets">${thumbs}</div>` : `<p class="tiny" style="color:#ff8a1a">No image matched yet. Find it from the reference or screenshot.</p>`}
        ${ev ? `<p style="margin-top:6px">${ev}</p>` : ""}
        <details style="margin-top:6px"><summary class="tiny">Clock log (${(r.events || []).length})</summary>${log}</details>
        ${keep}
        ${holdRow}
      </div>`;
    }).join("");
    return `<section class="td-queue" data-testid="takedown-queue">${head}${cards}</section><div class="label" style="margin:16px 0 8px">Other reports</div>`;
  }
  function viewAdminReports(sectionBar) {
    const o = state.adminReports || { status: "open", reports: [], loading: true };
    const tabs = [["open", "Open"], ["resolved", "Resolved"], ["all", "All"]];
    const tabBar = `<div class="chips" style="margin:4px 0 14px">${tabs.map(([tid, label]) => `<button type="button" class="chip${o.status === tid ? " on" : ""}" data-act="admin-reports-filter" data-id="${tid}">${label}${tid === "open" && o.open ? " (" + o.open + ")" : ""}</button>`).join("")}</div>`;
    const when = (iso) => { if (!iso) return ""; const d = new Date(String(iso).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(String(iso)) ? "" : "Z")); return isNaN(d) ? String(iso) : d.toLocaleString(); };
    let list;
    if (o.loading) list = `<p class="muted">Loading…</p>`;
    else if (o.error) list = `<div class="err">${esc(o.error)}</div>`;
    else if (!(o.reports || []).length) list = `<div class="empty"><p>${o.status === "open" ? "No open reports. 🎉" : "No reports here."}</p></div>`;
    else list = o.reports.map((r) => {
      const ev = r.evidence || {};
      const prof = ev.profile || {};
      const t = r.target || {};
      const photos = (prof.photos || []).filter((ph) => ph.url && ph.type !== "video").slice(0, 6);
      const msgs = (ev.messages || []).slice(-40);
      const msgHtml = msgs.length ? `<details style="margin-top:8px"><summary class="tiny">Chat evidence (${(ev.messages || []).length} messages)</summary><div style="margin-top:6px">${msgs.map((m) => {
        const who = Number(m.fromId) === Number(r.reporter.id) ? "@" + (r.reporter.username || "reporter") : "@" + (t.username || "reported");
        const media = m.mediaUrl ? (m.attachType === "photo" ? ` <a href="${esc(m.mediaUrl)}" target="_blank" rel="noopener">[photo]</a>` : ` <a href="${esc(m.mediaUrl)}" target="_blank" rel="noopener">[${esc(m.attachType || "media")}]</a>`) : "";
        const hit = r.messageId && Number(m.id) === Number(r.messageId) ? ` style="background:rgba(255,92,0,.18);border-radius:6px;padding:2px 4px"` : "";
        return `<div class="tiny"${hit}><strong>${esc(who)}</strong> ${esc(m.text || "")}${media} <span class="muted">${esc(when(m.at))}</span></div>`;
      }).join("")}</div></details>` : `<p class="tiny muted" style="margin-top:6px">No chat between them.</p>`;
      const flagged = ev.message ? `<div class="notice warn" style="margin-top:8px">Flagged message: “${esc(ev.message.text || "[" + (ev.message.attachType || "media") + "]")}”</div>` : "";
      const flaggedPhoto = r.photoUrl ? `<div style="margin-top:8px"><div class="tiny">Flagged photo</div><img src="${esc(mediaUrl(r.photoUrl, 600))}" alt="" style="max-width:160px;border-radius:10px;margin-top:4px"></div>` : "";
      const post = ev.post ? `<div class="card" style="margin-top:8px"><div class="tiny">Reported post</div><div>${esc(ev.post.caption || "")}</div>${(ev.post.photoUrls || []).slice(0, 3).map((u) => `<img src="${esc(mediaUrl(u, 400))}" alt="" style="max-width:96px;border-radius:8px;margin:4px 4px 0 0">`).join("")}</div>` : "";
      const status = (r.priority ? `<span class="chip" style="pointer-events:none;background:#5a1020;color:#ffd0d0">High priority</span> ` : "") + (r.status === "open" ? `<span class="chip on" style="pointer-events:none">Open</span>` : `<span class="chip" style="pointer-events:none">${esc(r.resolution || r.status)}</span>`);
      const gone = t.deletedAt ? ` <span class="tiny muted">(deleted their account)</span>` : (t.bannedAt ? ` <span class="tiny" style="color:#ff5c00">(banned)</span>` : (t.warnedAt ? ` <span class="tiny">(warned)</span>` : ""));
      const actions = r.status === "open" ? `<input data-field="reportNote${r.id}" placeholder="Note to the member (warn) or internal reason" value="${esc(state.drafts["reportNote" + r.id] || "")}" style="margin-top:10px" />
        <div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">
          <button type="button" class="btn sm ghost" data-act="admin-report-action" data-id="${r.id}" data-action="dismiss">Dismiss</button>
          ${t.id && !t.deletedAt ? `<button type="button" class="btn sm ghost" data-act="admin-report-action" data-id="${r.id}" data-action="warn">Warn</button>
          <button type="button" class="btn sm danger" data-act="admin-report-action" data-id="${r.id}" data-action="ban">Ban</button>
          <button type="button" class="btn sm danger" data-act="admin-report-action" data-id="${r.id}" data-action="ban" data-fraud="1">Ban for fraud</button>
          <button type="button" class="btn sm ghost" data-act="admin-open-fraud-case" data-id="${t.id}" data-report="${r.id}">Open fraud case</button>` : ""}
        </div>` : `<p class="tiny" style="margin-top:8px">${esc(r.resolution || "")} ${esc(when(r.resolvedAt))}${r.resolutionNote ? " · " + esc(r.resolutionNote) : ""}</p>
        <button type="button" class="btn sm ghost" data-act="admin-report-action" data-id="${r.id}" data-action="reopen">Reopen</button>`;
      // CSAM quarantine (evidence hold): one click per item; hides it, quietly suspends the account, seals evidence.
      const csam = t.id && !t.deletedAt ? `<div class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px">
          <button type="button" class="btn sm danger" data-act="admin-csam" data-kind="member" data-id="${t.id}">CSAM quarantine: account</button>
          ${r.messageId ? `<button type="button" class="btn sm danger" data-act="admin-csam" data-kind="message" data-id="${r.messageId}">CSAM quarantine: message</button>` : ""}
          ${r.photoUrl ? `<button type="button" class="btn sm danger" data-act="admin-csam" data-kind="photo" data-id="${esc(r.photoUrl)}">CSAM quarantine: photo</button>` : ""}
          ${ev.post && ev.post.id ? `<button type="button" class="btn sm danger" data-act="admin-csam" data-kind="post" data-id="${ev.post.id}">CSAM quarantine: post</button>` : ""}
        </div>` : "";
      return `<div class="admin-verify-card">
        <div class="row" style="justify-content:space-between;align-items:center"><div class="nm">#${r.id} · ${esc(r.reason)}</div>${status}</div>
        <p class="tiny" style="margin-top:4px">${esc(r.kind)} report · ${esc(when(r.createdAt))} · by @${esc(r.reporter.username || String(r.reporter.id))}${r.reporter.deletedAt ? " (deleted)" : ""}${r.alertSentAt ? " · emailed" : ""}</p>
        <div style="margin-top:8px"><strong>${esc(prof.name || t.name || "")}</strong> <span class="muted">@${esc(t.username || "(not given)")}</span>${t.id ? ` <span class="tiny muted">id ${t.id}</span>` : ""}${gone}${t.reportCount > 1 ? ` <span class="tiny" style="color:#ff5c00">${t.reportCount} people reported</span>` : ""}</div>
        ${prof.bio ? `<p class="tiny" style="margin-top:4px">${esc(prof.bio)}</p>` : ""}
        ${photos.length ? `<div style="margin-top:6px">${photos.map((ph) => `<img src="${esc(mediaUrl(ph.url, 200))}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:8px;margin-right:4px">`).join("")}</div>` : ""}
        ${r.details ? `<p class="sub" style="margin-top:8px">“${esc(r.details)}”</p>` : ""}
        ${flagged}${flaggedPhoto}${post}${msgHtml}${actions}${csam}
      </div>`;
    }).join("");
    return `<div class="screen top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="admin-verify-close" aria-label="Back">‹</button><span style="font-weight:600">Reports queue</span></div></div>
      <div class="scroll pad">${sectionBar}${tabBar}${takedownQueueHtml(when)}<p class="tiny" style="margin:0 0 12px">We promise members a review within 24 hours. Ban for fraud also sends the fraud-ban notice (in the app, by email, and by push) to every member who messaged this account or got a message from it, or matched with it. Every ban asks whether it is a fraud ban. <a href="/fraud-cases.html" target="_blank" rel="noopener">Fraud cases</a> · <a href="/evidence-holds.html" target="_blank" rel="noopener">Evidence holds</a></p>${list}</div></div>`;
  }

  function viewAdminAccess(sectionBar) {
    const a = state.adminAccess || { loading: true, invites: [], accounts: [], counts: {} };
    const day = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : ""; };
    const status = a.gateOn === false ? `<div class="notice" style="margin:0 0 12px">The invite-only gate is OFF (INVITE_ONLY=0). Everyone can use Raveheart.</div>`
      : `<div class="notice ok" style="margin:0 0 12px">Invite-only is ON. ${a.counts && a.counts.approved != null ? a.counts.approved + " approved, " + a.counts.blocked + " blocked." : ""}</div>`;
    const create = `<div class="admin-verify-card">
      <div class="nm">Make an invite link</div>
      <input data-field="accessLabel" placeholder="Who is it for? (optional note)" value="${esc(state.drafts.accessLabel || "")}" style="margin-top:8px" maxlength="80" />
      <input data-field="accessUses" inputmode="numeric" placeholder="How many people? (default 1)" value="${esc(state.drafts.accessUses || "")}" style="margin-top:8px" />
      <button type="button" class="btn sm primary" data-act="access-create" style="margin-top:8px">Create invite link</button></div>`;
    const invites = (a.invites || []).map((i) => `<div class="admin-verify-card">
        <div class="nm">${esc(i.label || "Invite")} <span class="muted">${esc(i.state)} · ${i.uses}/${i.maxUses} used${i.expiresAt ? " · expires " + esc(day(i.expiresAt)) : ""}</span></div>
        <p class="tiny" style="margin-top:6px;word-break:break-all">${esc(i.url)}</p>
        <div style="margin-top:8px">${i.state === "open" ? `<button type="button" class="btn sm ghost" data-act="access-copy" data-id="${esc(i.url)}">Copy link</button>
        <button type="button" class="btn sm danger-ghost" data-act="access-revoke-invite" data-id="${i.id}">Revoke</button>` : ""}</div></div>`).join("") || `<p class="muted">No invites yet.</p>`;
    const accounts = (a.accounts || []).map((u) => `<div class="admin-verify-card">
        <div class="nm">${esc(u.name || "")} <span class="muted">@${esc(u.username || "")}</span> <span class="admin-flag">${u.approved ? "Approved" : "Blocked"}</span></div>
        <p class="tiny" style="margin-top:6px">${u.createdAt ? "Joined " + esc(day(u.createdAt)) : ""}${u.banned ? " · banned" : ""}</p>
        <div style="margin-top:8px">${u.approved
          ? (u.isAdmin ? "" : `<button type="button" class="btn sm danger-ghost" data-act="access-user" data-id="${u.id}" data-action="revoke" data-username="${esc(u.username || "")}">Revoke access</button>`)
          : `<button type="button" class="btn sm primary" data-act="access-user" data-id="${u.id}" data-action="approve" data-username="${esc(u.username || "")}">Approve</button>`}</div></div>`).join("") || `<p class="muted">No accounts.</p>`;
    return `<div class="screen top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="admin-verify-close" aria-label="Back">‹</button><span style="font-weight:600">Invite-only access</span></div></div>
      <div class="scroll pad">${sectionBar}${a.loading && !(a.accounts || []).length ? `<p class="muted">Loading…</p>` : ""}${status}${create}
        <div class="label" style="margin-top:18px">Invite links</div>${invites}
        <div class="label" style="margin-top:18px">Accounts (blocked first)</div>${accounts}</div></div>`;
  }

  function viewAdminVerify() {
    const section = state.adminSection || adminSectionFromPath() || "verify";
    const sectionBar = `<div class="mode-toggle" style="margin:0 0 14px"><button type="button" class="${section === "access" ? "on" : ""}" data-act="admin-section" data-id="access">Access</button><button type="button" class="${section === "reports" ? "on" : ""}" data-act="admin-section" data-id="reports">Reports</button><button type="button" class="${section === "verify" ? "on" : ""}" data-act="admin-section" data-id="verify">Verifications</button><button type="button" class="${section === "invites" ? "on" : ""}" data-act="admin-section" data-id="invites">Invites</button><button type="button" class="${section === "lineups" ? "on" : ""}" data-act="admin-section" data-id="lineups">Lineups</button></div>`;
    if (section === "access") return viewAdminAccess(sectionBar);
    if (section === "lineups") return viewAdminLineups(sectionBar);
    if (section === "reports") return viewAdminReports(sectionBar);
    if (section === "invites") {
      const r = state.adminReferrals || { loading: true, referrers: [] };
      let list;
      if (r.loading) list = `<p class="muted">Loading…</p>`;
      else if (!(r.referrers || []).length) list = `<div class="empty"><p>No referrals yet.</p></div>`;
      else list = `<div class="admin-ref-list">${r.referrers.map((row) => {
        const badge = row.ambassador ? `<span class="ambassador-badge">Ambassador</span>` : "";
        return `<div class="admin-verify-card">
          <div class="nm">${esc(row.name || "")} ${badge} <span class="muted">@${esc(row.username || "")}</span></div>
          <p class="tiny" style="margin-top:6px">${row.qualified} qualifying · ${row.earnedMonths || 0} of ${r.goal || 6} free months · ${row.pending} pending · code ${esc(row.code || "—")}${row.plusUntil ? " · Plus through " + esc(formatPlusUntil(row.plusUntil)) : ""}</p>
        </div>`;
      }).join("")}</div>`;
      return `<div class="screen top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="admin-verify-close" aria-label="Back">‹</button><span style="font-weight:600">Invite leaderboard</span></div></div>
        <div class="scroll pad">${sectionBar}${list}</div></div>`;
    }
    const o = state.adminVerify || { status: "pending", requests: [], loading: true };
    const tabs = [["pending", "Pending"], ["unverified", "Unverified"], ["approved", "Approved"], ["rejected", "Rejected"], ["all", "All"]];
    const tabBar = `<div class="chips" style="margin:4px 0 14px">${tabs.map(([id, label]) => `<button type="button" class="chip${o.status === id ? " on" : ""}" data-act="admin-verify-filter" data-id="${id}">${label}</button>`).join("")}</div>`;
    const fmtDay = (iso) => {
      if (!iso) return "";
      let t = String(iso).trim().replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00");
      if (!/[zZ]|[+-]\d\d:?\d\d$/.test(t)) t += "Z";
      const d = new Date(t);
      if (isNaN(d)) return String(iso).slice(0, 10);
      return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
    };
    let list;
    if (o.loading) list = `<p class="muted">Loading…</p>`;
    else if (!(o.requests || []).length) list = `<div class="empty"><p>${o.status === "unverified" ? "Everyone real is verified or in review." : "No " + (o.status === "all" ? "" : o.status + " ") + "requests right now."}</p></div>`;
    else list = (o.requests || []).map((r) => {
      const photos = (r.profilePhotos || []).map((url) => `<div class="admin-ph" style="background-image:url('${esc(mediaUrl(url, 480))}')"></div>`).join("");
      const facts = [r.age ? String(r.age) : "", r.city || "", r.signedUpAt ? "Joined " + fmtDay(r.signedUpAt) : ""].filter(Boolean).map(esc).join(" · ");
      const flags = `${r.required ? `<span class="admin-flag req">Verification required</span>` : ""}${r.gated ? `<span class="admin-flag">New-account gate</span>` : ""}<span class="admin-flag">${esc(r.state || "")}</span>`;
      const decide = r.status === "pending" && r.id
        ? `<button type="button" class="btn sm primary" data-act="admin-verify-decide" data-id="${r.id}" data-decision="approve">Approve</button>
            <button type="button" class="btn sm ghost" data-act="admin-verify-decide" data-id="${r.id}" data-decision="reject">Reject</button>`
        : "";
      const requireBtn = r.state === "verified" && r.status !== "approved"
        ? ""
        : `<button type="button" class="btn sm ghost" data-act="admin-require-verify" data-id="${r.userId}" data-decision="${r.required ? "clear" : "require"}">${r.required ? "Clear requirement" : "Require verification"}</button>`;
      const delBtn = `<button type="button" class="btn sm danger-ghost" data-act="admin-delete-user" data-id="${r.userId}" data-username="${esc(r.username || "")}" data-name="${esc(r.name || "")}">Delete account</button>`;
      const reviewed = r.status !== "pending" && r.status !== "unverified"
        ? `<p class="tiny" style="margin-top:8px">${esc(r.status)}${r.reviewedAt ? " · " + esc(fmtDay(r.reviewedAt)) : ""}${r.reviewer ? " · by @" + esc(r.reviewer) : ""}${r.reason ? " · " + esc(r.reason) : ""}</p>`
        : "";
      const selfieCol = r.selfieUrl
        ? `<div class="admin-ph selfie" style="background-image:url('${esc(r.selfieUrl)}')"></div>`
        : `<div class="admin-ph selfie admin-ph-empty"><span class="tiny">${r.selfieDeleted ? "Selfie deleted after 30 days" : "No selfie yet"}</span></div>`;
      return `<div class="admin-verify-card">
        <div class="nm">${esc(r.name || "")} <span class="muted">@${esc(r.username || "")}</span></div>
        <p class="tiny" style="margin-top:4px">${facts}${r.at && r.status !== "unverified" ? (facts ? " · " : "") + "Selfie " + esc(fmtDay(r.at)) : ""}</p>
        <div class="admin-flags">${flags}</div>
        ${r.poseLabel ? `<p class="sub" style="margin:6px 0 10px">Asked to pose: <strong>${esc(r.poseLabel || r.pose)}</strong>${r.poseHint ? " — " + esc(r.poseHint) : ""}</p>` : ""}
        <div class="admin-compare">
          <div><div class="tiny">Selfie</div>${selfieCol}</div>
          <div><div class="tiny">Profile photos</div><div class="admin-ph-row">${photos || "<span class='muted'>No photos</span>"}</div></div>
        </div>
        ${r.status === "pending" && r.id ? `<input data-field="adminReason-${r.id}" placeholder="Optional note if you reject" value="${esc((state.drafts["adminReason-" + r.id] || ""))}" style="margin-top:10px" />` : ""}
        <div class="admin-actions">${decide}${requireBtn}${delBtn}</div>
        ${reviewed}
      </div>`;
    }).join("");
    const del = state.adminDelete;
    const delSheet = del ? `<div class="admin-modal-bg"><div class="admin-modal" role="dialog" aria-modal="true" aria-label="Delete account">
        <h2 class="h2">Delete ${esc(del.name || "@" + del.username)}'s account?</h2>
        <p class="sub" style="margin-top:8px">This permanently removes @${esc(del.username)} and their photos, posts, matches, and messages. It can't be undone.</p>
        <input data-field="adminDeleteConfirm" placeholder="Type ${esc(del.username)} to confirm" value="${esc(state.drafts.adminDeleteConfirm || "")}" autocapitalize="none" autocorrect="off" spellcheck="false" style="margin-top:12px" />
        <p class="sub" style="margin-top:12px">Is this a fraud ban? (a significant risk they'll try to get money from another member by fraud)</p>
        <div class="row" style="gap:6px;margin-top:6px">
          <button type="button" class="chip${del.fraudRisk === true ? " on" : ""}" data-act="admin-delete-fraud" data-id="yes">Yes, fraud: send notices first</button>
          <button type="button" class="chip${del.fraudRisk === false ? " on" : ""}" data-act="admin-delete-fraud" data-id="no">No, not fraud</button>
        </div>
        <button type="button" class="btn danger" data-act="admin-delete-confirm" style="margin-top:12px">Delete account</button>
        <button type="button" class="btn ghost" data-act="admin-delete-cancel" style="margin-top:8px">Cancel</button>
      </div></div>` : "";
    return `<div class="screen top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="admin-verify-close" aria-label="Back">‹</button><span style="font-weight:600">Review verifications</span></div></div>
      <div class="scroll pad">${sectionBar}${tabBar}${list}</div>${delSheet}</div>`;
  }

  // ---- Home city picker (bundled US Census city list, no paid APIs) ----
  let cityIndexPromise = null;
  let cityIndex = null;
  function loadCityIndex() {
    if (cityIndex) return Promise.resolve(cityIndex);
    if (!window.RaveCities) return Promise.reject(new Error("City search didn't load. Reload Raveheart and try again."));
    if (!cityIndexPromise) {
      cityIndexPromise = fetch("/us-cities.json", { credentials: "same-origin" })
        .then((r) => { if (!r.ok) throw new Error("City list unavailable"); return r.json(); })
        .then((d) => { cityIndex = window.RaveCities.makeIndex(d.cities || []); return cityIndex; })
        .catch((err) => { cityIndexPromise = null; throw err; });
    }
    return cityIndexPromise;
  }
  function cityField(ctx) { return ctx === "edit" ? "editHomeLocation" : "cityQ"; }
  function cityPickerHtml(ctx) {
    const field = cityField(ctx);
    const geo = typeof navigator !== "undefined" && navigator.geolocation;
    return `<div class="city-picker" data-city-ctx="${ctx}">
      <div class="city-input-wrap">
        <svg class="city-pin" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>
        <input data-field="${field}" data-city-input="${ctx}" type="search" aria-label="Search for your city" placeholder="Search your city, e.g. Provo" value="${esc(state.drafts[field] || "")}" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="search" />
      </div>
      ${geo ? `<button type="button" class="city-gps" data-act="city-use-location" data-ctx="${ctx}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm8.94 3A9 9 0 0 0 13 3.06V1h-2v2.06A9 9 0 0 0 3.06 11H1v2h2.06A9 9 0 0 0 11 20.94V23h2v-2.06A9 9 0 0 0 20.94 13H23v-2h-2.06ZM12 19a7 7 0 1 1 0-14 7 7 0 0 1 0 14Z"/></svg>Use my current location</button>` : ""}
      <div class="city-results" data-city-results="${ctx}" role="listbox" aria-label="Matching cities"></div>
      <div class="city-err" data-city-err="${ctx}" role="alert">${esc((state.cityErr && state.cityErr[ctx]) || "")}</div>
    </div>`;
  }
  function setCityErr(ctx, msg) {
    state.cityErr = state.cityErr || {};
    state.cityErr[ctx] = msg || "";
    const el = document.querySelector('[data-city-err="' + ctx + '"]');
    if (el) el.textContent = msg || "";
  }
  function paintCityResults(ctx, opts) {
    const box = document.querySelector('[data-city-results="' + ctx + '"]');
    if (!box) return;
    const q = String(state.drafts[cityField(ctx)] || "");
    // In Edit Profile the list only opens once you start typing.
    if (ctx === "edit" && !(opts && opts.typed)) { box.innerHTML = ""; return; }
    if (!cityIndex) {
      box.innerHTML = `<div class="city-loading"><span class="spin"></span> Loading cities…</div>`;
      loadCityIndex().then(() => paintCityResults(ctx, opts)).catch((err) => { box.innerHTML = ""; setCityErr(ctx, (err && err.message) || "Couldn't load cities."); });
      return;
    }
    const C = window.RaveCities;
    const hits = C.search(cityIndex, q, 8);
    let html = "";
    if (!q.trim()) html += `<div class="city-head">Popular in Utah</div>`;
    html += hits.map((c) => `<button type="button" class="city-opt" role="option" data-act="city-pick" data-ctx="${ctx}" data-label="${esc(C.label(c))}"><span class="nm">${esc(c.name)}</span><span class="st">${esc(C.STATES[c.st] || c.st)}</span></button>`).join("");
    if (q.trim()) {
      const n = C.normalize(cityIndex, q);
      if (n.value && !n.known) {
        html += `<button type="button" class="city-opt custom" role="option" data-act="city-pick" data-ctx="${ctx}" data-label="${esc(n.value)}"><span class="nm">Use “${esc(n.value)}”</span><span class="st">Not listed</span></button>`;
      } else if (!hits.length) {
        html += `<div class="city-empty">No match yet. Add the state, like <b>Kamas, UT</b>.</div>`;
      }
    }
    box.innerHTML = html;
  }
  function hydrateCityPickers() {
    document.querySelectorAll("[data-city-input]").forEach((inp) => {
      const ctx = inp.getAttribute("data-city-input");
      // Re-renders (likes, notifications) rebuild the form; keep an open suggestion list open.
      if (ctx === "onboard" || ctx === "signup") paintCityResults(ctx);
      else if (state.cityTyping && state.cityTyping[ctx]) paintCityResults(ctx, { typed: true });
    });
  }
  // Utah-only (Boston, Dec 7 2026): the same check the server runs. Returns the message when a place is clearly outside Utah.
  function utahOnlyBlock(value) {
    const C = window.RaveCities;
    if (!C || !C.utahCheck) return "";
    return C.utahCheck(cityIndex, value).status === "not_utah" ? C.UTAH_ONLY_MESSAGE : "";
  }
  async function pickHomeCity(ctx, value) {
    setCityErr(ctx, "");
    if (state.cityTyping) state.cityTyping[ctx] = false;
    // Outside Utah: refuse the pick and say why. (An existing member's own saved location is left alone.)
    const keepSaved = ctx === "edit" && state.me && String(state.me.homeLocation || "") === value;
    const blockMsg = keepSaved ? "" : utahOnlyBlock(value);
    if (blockMsg) {
      setCityErr(ctx, blockMsg);
      if (state.cityTyping) state.cityTyping[ctx] = true;
      return;
    }
    if (ctx === "signup") {
      // Create account form: keep the pick in a draft; it's sent as homeLocation with POST /api/signup.
      state.drafts.signupHome = value;
      state.signupCityChanging = false;
      state.drafts.cityQ = "";
      state.err = "";
      render();
      return;
    }
    if (ctx === "edit") {
      state.drafts.editHomeLocation = value;
      const inp = document.querySelector('[data-city-input="edit"]');
      if (inp) { inp.value = value; inp.blur(); }
      const box = document.querySelector('[data-city-results="edit"]');
      if (box) box.innerHTML = "";
      return;
    }
    try {
      const data = await api("/api/me", { method: "PUT", body: { homeLocation: value, homeCityStrict: true } });
      if (data && data.user) state.me = data.user;
      state.drafts.cityQ = "";
      state.cityChanging = false;
      render();
    } catch (err) {
      setCityErr(ctx, (err && err.message) || "Couldn't save your city. Try again.");
    }
  }
  function currentPosition() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) return reject(new Error("Location isn't available on this device."));
      navigator.geolocation.getCurrentPosition(
        (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
        (err) => reject(new Error(err && err.code === 1 ? "Location is off for Raveheart. Search for your city instead." : "Couldn't find your location. Search for your city instead.")),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 10 * 60 * 1000 }
      );
    });
  }
  async function useLocationForCity(ctx) {
    setCityErr(ctx, "");
    try {
      const [idx, pos] = await Promise.all([loadCityIndex(), currentPosition()]);
      const hit = window.RaveCities.nearest(idx, pos.lat, pos.lng, 40);
      if (!hit) { setCityErr(ctx, "We couldn't match your location to a US city. Search for it instead."); return; }
      await pickHomeCity(ctx, hit.label);
    } catch (err) {
      setCityErr(ctx, (err && err.message) || "Couldn't find your location.");
    }
  }

  function maxAdultDob() {
    const d = new Date();
    d.setUTCFullYear(d.getUTCFullYear() - 18);
    return d.toISOString().slice(0, 10);
  }
  function ageFromDobStr(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || "").trim());
    if (!m) return null;
    const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    const now = new Date();
    let age = now.getUTCFullYear() - y;
    const month = now.getUTCMonth() + 1, day = now.getUTCDate();
    if (month < mo || (month === mo && day < da)) age -= 1;
    return age;
  }
  function launchBannerPayload() {
    return (state.authConfig && state.authConfig.launchBanner)
      || state.launchBanner
      || (window.KandiLaunchBanner ? { enabled: false, version: KandiLaunchBanner.VERSION, text: KandiLaunchBanner.TEXT } : { enabled: false, version: "1", text: "" });
  }
  function launchBannerHtml(opts) {
    const LB = window.KandiLaunchBanner;
    if (!LB) return "";
    const payload = launchBannerPayload();
    if (!LB.visible({
      enabled: Boolean(payload.enabled),
      version: payload.version || LB.VERSION,
      hidden: Boolean(state.launchBannerHidden),
    })) return "";
    return LB.html({ text: payload.text || LB.TEXT, esc, site: Boolean(opts && opts.site) });
  }
  function rememberOpenMap() {
    state.pendingMap = true;
    try { sessionStorage.setItem("rh-open-map", "1"); } catch (_) {}
  }
  function mapDeepLinkRequested() {
    if (state.pendingMap) return true;
    try {
      if (sessionStorage.getItem("rh-open-map") === "1") return true;
      if (new URLSearchParams(location.search).get("tab") === "map") return true;
    } catch (_) {}
    return false;
  }
  function clearOpenMap() {
    state.pendingMap = false;
    try { sessionStorage.removeItem("rh-open-map"); } catch (_) {}
  }
  async function openMapTab() {
    if (state.storyViewer) { try { stopStoryPlayback(); } catch (_) {} state.storyViewer = null; }
    if (state.overlay && state.overlay.type === "chat") { try { leaveOpenChat(); } catch (_) {} }
    state.chatSheet = null; state.chatLightbox = null; state.photoViewer = null;
    if (state.tab !== "matches" && state.tab !== "map") state.navReturn = state.tab;
    state.tab = "map"; state.overlay = null; state.badgeSheet = null;
    state.tabLoading = "map"; state.tabLoadingAt = Date.now();
    render();
    const scroller = document.querySelector(".screen > .scroll");
    if (scroller) scroller.scrollTop = 0;
    if (CM) await CM.open();
    if (state.tabLoading === "map") state.tabLoading = null;
    if (state.tab === "map") render();
  }
  async function openPendingMap() {
    if (!mapDeepLinkRequested()) return false;
    if (!state.me || state.view !== "app") return false;
    clearOpenMap();
    try {
      const qs = new URLSearchParams(location.search);
      if (qs.get("tab") === "map") {
        qs.delete("tab");
        const next = qs.toString();
        history.replaceState({}, "", (location.pathname || "/") + (next ? "?" + next : ""));
      }
    } catch (_) {}
    await openMapTab();
    return true;
  }
  function viewAuth() {
    const mode = state.overlay && state.overlay.type === "signup" ? "signup" : (state.overlay && state.overlay.type === "forgot" ? "forgot" : "login");
    const cfg = state.authConfig || {};
    if (mode === "forgot") {
      return `<div class="screen splash top-pad">${launchBannerHtml({ site: true })}<div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">Forgot your password?</h2>
      <p class="sub">Enter the email or username on your account and we'll email you a link to choose a new one.</p>
      <input id="f-forgot" data-field="forgotLogin" type="email" aria-label="Email or username" placeholder="Email or username" value="${esc(state.drafts.forgotLogin || "")}" style="margin-top:20px" autocapitalize="none" autocomplete="email" autocorrect="off" spellcheck="false" />
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      ${state.info ? `<div class="notice ok" style="margin-top:10px">${esc(state.info)}</div>` : ""}
      <button class="btn primary" data-act="forgot-send" style="margin-top:16px">Email me a reset link</button>
      <button class="btn ghost" data-act="show-login" style="margin-top:8px">Back to log in</button>
    </div></div>`;
    }
    const invOnly = cfg.inviteOnly !== false; // invite-only until launch (default on until the server says otherwise)
    return `<div class="screen splash top-pad">${invOnly ? "" : launchBannerHtml({ site: true })}<div class="inner auth-card">
      ${beads(8, "lg")}
      <h1 class="wordmark grad">Raveheart</h1>
      ${invOnly ? `<h2 class="h2" style="margin-top:18px">Raveheart is invite-only right now.</h2>
      <p class="sub" data-testid="invite-only-note">${mode === "signup" ? "Enter your invite code to create an account." : "If you have an account, log in. If someone invited you, tap \"I have an invite\"."}</p>` : `<p class="tagline">Rave friends &amp; dating.</p>
      <p class="sub tag-sub">Make friends, find a date, go to shows together.</p>
      <div class="demo-tag">${isNativeApp() ? "18+ only" : "18+ only · installable web app"}</div>
      ${trustNote()}`}
      ${mode === "signup" ? `
        ${invOnly ? `<input id="f-invite" data-field="inviteCode" aria-label="Invite code" placeholder="Invite code" value="${esc(state.drafts.inviteCode || "")}" style="margin-top:24px" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" />` : ""}
        <input id="f-name" data-field="name" aria-label="Name" autocomplete="given-name" placeholder="Name" value="${esc(state.drafts.name)}" style="margin-top:24px" />
        <label class="label" for="f-dob" style="margin-top:16px">Date of birth</label>
        <input id="f-dob" data-field="dateOfBirth" type="date" aria-label="Date of birth" autocomplete="bday" value="${esc(state.drafts.dateOfBirth || "")}" style="margin-top:8px" max="${esc(maxAdultDob())}" />
        <p class="tiny" style="margin-top:6px">You must be 18 or older. We calculate your age from your birthday.</p>
        <div class="label" style="margin-top:16px">Where do you live?<span class="utah-hint" data-testid="utah-hint">Utah only</span></div>
        ${signupCityHtml()}
        <input id="f-zip" data-field="signupZip" data-testid="signup-zip" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="10" aria-label="Zip code" placeholder="Zip code (Utah only)" value="${esc(state.drafts.signupZip || "")}" style="margin-top:8px" autocomplete="postal-code" />
        <div class="pick-block">${iAmHtml(state.drafts.gender || "", state.drafts.genderMore, "signup")}</div>
        <div class="pick-block">${showMeHtml(state.drafts.showMe || "", "signup")}</div>
        <input id="f-email" data-field="email" type="email" aria-label="Email" placeholder="Email" value="${esc(state.drafts.email || "")}" style="margin-top:8px" autocapitalize="none" autocomplete="email" autocorrect="off" spellcheck="false" inputmode="email" />
        <input id="f-user" data-field="user" aria-label="Username" placeholder="Username" value="${esc(state.drafts.user)}" style="margin-top:8px" autocapitalize="none" autocomplete="username" autocorrect="off" spellcheck="false" inputmode="text" />
        <input id="f-pass" data-field="pass" type="password" aria-label="Password" autocomplete="new-password" placeholder="Password (8+ characters)" value="${esc(state.drafts.pass)}" style="margin-top:8px" />
        <div class="label" style="margin-top:16px">Looking for</div>
        <div class="chips">${MEET_INTENTS.map((v) =>
          `<button type="button" class="chip${state.drafts.meetIntent === v.id ? " on" : ""}" data-act="set-signup-intent" data-id="${v.id}">${esc(v.label)}</button>`
        ).join("")}</div>
        <p class="tiny" style="margin-top:6px">You can change this later in your profile.</p>
        ${invOnly ? "" : `${state.pendingReferral && state.pendingReferral.name ? `<div class="invite-banner"><div class="nm">${esc(state.pendingReferral.name)} invited you</div></div>` : ""}
        <input id="f-ref" data-field="referralCode" aria-label="Invite code (optional)" placeholder="Invite code (optional)" value="${esc(state.drafts.referralCode || (state.pendingReferral && state.pendingReferral.code) || "")}" style="margin-top:12px" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" />`}
        <label class="agree-row">
          <input type="checkbox" data-act="toggle-agree-terms" ${state.drafts.agreeTerms ? "checked" : ""} />
          <span>I'm 18 or older and I agree to the <a href="/terms" target="_blank" rel="noopener">Terms of Service</a>, <a href="/acceptable-use" target="_blank" rel="noopener">Acceptable Use Policy</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>, and I've read the <a href="/safety" target="_blank" rel="noopener">Online Dating Safety Awareness notice</a>.</span>
        </label>
        ${signupScreeningDisclosureHtml()}
        <details class="signup-safety-card" data-testid="signup-safety-card"${state.signupSafetyOpen ? " open" : ""}>
          <summary>Online Dating Safety Awareness<span class="signup-safety-chev" aria-hidden="true">›</span></summary>
          <div class="signup-safety-body">
            ${safetySectionsHtml()}
            <p class="tiny" style="margin-top:12px"><a href="/safety" target="_blank" rel="noopener">Read the full safety tips</a></p>
          </div>
        </details>
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        ${state.info ? `<div class="notice ok" style="margin-top:10px">${esc(state.info)}</div>` : ""}
        ${state.drafts.gender && state.drafts.showMe ? "" : `<p class="tiny" style="margin-top:12px">Pick one under "I am" and one under "Show me" to continue.</p>`}
        <button class="btn primary" data-act="signup" style="margin-top:16px" ${state.drafts.gender && state.drafts.showMe ? "" : "disabled"}>Create account</button>
        <button class="btn ghost" data-act="show-login" style="margin-top:8px">I already have an account</button>
        <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · <a href="/support" style="color:var(--muted)">Support</a> · 18+ only</p>
      ` : `
        <input id="f-user" data-field="user" aria-label="Username" placeholder="Username" value="${esc(state.drafts.user)}" style="margin-top:24px" autocapitalize="none" autocomplete="username" autocorrect="off" spellcheck="false" inputmode="text" />
        <input id="f-pass" data-field="pass" type="password" aria-label="Password" autocomplete="current-password" placeholder="Password" value="${esc(state.drafts.pass)}" style="margin-top:8px" />
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        ${state.info ? `<div class="notice ok" style="margin-top:10px">${esc(state.info)}</div>` : ""}
        <button class="btn primary" data-act="login" style="margin-top:16px">Log in</button>
        ${cfg.passwordReset ? `<button class="btn ghost" data-act="show-forgot" style="margin-top:8px">Forgot password?</button>` : ""}
        <button class="btn ghost" data-act="show-signup" style="margin-top:8px">${invOnly ? "I have an invite" : "Create an account"}</button>
        <p class="tiny" style="margin-top:16px"><a href="/privacy" style="color:var(--muted)">Privacy</a> · <a href="/terms" style="color:var(--muted)">Terms</a> · <a href="/copyright" style="color:var(--muted)">Copyright</a> · <a href="/safety" style="color:var(--muted)">Safety</a> · <a href="/report-image" style="color:var(--muted)">Report an image</a> · <a href="/support" style="color:var(--muted)">Support</a> · 18+ only</p>
        ${invOnly ? "" : iosTip()}
      `}
    </div></div>`;
  }

  function signupCityHtml() {
    const city = state.drafts.signupHome || "";
    if (city && !state.signupCityChanging) {
      return `<div class="city-chosen" data-testid="signup-city"><svg class="city-pin" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>
            <div class="nm">${esc(city)}</div><button type="button" class="city-change" data-act="signup-city-change">Change</button></div>`;
    }
    return cityPickerHtml("signup");
  }

  function viewOnboard() {
    const s = state.onboardStep;
    const me = state.me || { vibes: [], looking: [], events: [], prompts: [], photos: [] };
    const titles = ["Where do you live?", "What's your sound?", "Who are you looking for?", "Where might you be?", "Add a prompt", "Add a photo", "PLUR, always."];
    let body = "";
    if (s === 0) {
      const city = me.homeLocation || "";
      body = city && !state.cityChanging
        ? `<p class="sub" style="margin-bottom:14px">Your city shows on your profile so people nearby can find you. Only your city, never your exact location.</p>
          <div class="city-chosen"><svg class="city-pin" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>
            <div class="nm">${esc(city)}</div><button type="button" class="city-change" data-act="city-change">Change</button></div>`
        : `<p class="sub" style="margin-bottom:14px">Pick the city you live in. It shows on your profile so people nearby can find you. Only your city, never your exact location.</p>${cityPickerHtml("onboard")}`;
    } else if (s === 1) {
      body = `<div class="label">Your genre badges</div><p class="sub" style="margin-bottom:8px">Pick up to ${MAX_GENRES}. These show on your profile and in Discover.</p><div class="chips">${genreCatalog().map((g) =>
        `<button type="button" class="chip genre-pick g-${esc(g.id)}${me.vibes.includes(g.id) ? " on" : ""}" data-act="toggle-vibe" data-id="${esc(g.id)}">${esc(g.name)}</button>`
      ).join("")}</div>`;
    } else if (s === 2) {
      body = `<div class="pick-block first">${iAmHtml(normGenderId(me.gender), state.drafts.genderMore, "onboard")}</div>
        <div class="pick-block">${showMeHtml(showMeOf(me.interestedIn), "onboard")}</div>
        <div class="label">Looking for</div><div class="chips">${MEET_INTENTS.map((v) =>
        `<button type="button" class="chip${(me.meetIntent || state.drafts.meetIntent) === v.id ? " on" : ""}" data-act="set-meet-intent" data-id="${v.id}">${esc(v.label)}</button>`
      ).join("")}</div>
        <p class="sub" style="margin-bottom:14px">Friends, dating, or both — this decides who you see in Discover.</p>
        <div class="label">Open to</div><div class="chips">${LOOKING.map((v) =>
        `<button class="chip${me.looking.includes(v.id) ? " on" : ""}" data-act="toggle-look" data-id="${v.id}">${esc(v.label)}</button>`
      ).join("")}</div><p class="sub">Be honest — consent starts here.</p>`;
    } else if (s === 3) {
      body = `<div class="label">Shows I'm going to</div><p class="sub" style="margin-bottom:8px">Real SLC raves and concerts. Pick the ones you might hit — search or scroll by date.</p>${
        (state.eventsLoaded && !pickableEvents().length) ? `<p class="muted">No upcoming shows are listed right now. Tap Continue — you can pick shows later from the Events tab.</p>` : showPickerField("onboard")}`;
    } else if (s === 4) {
      body = `<p class="sub" style="margin-bottom:12px">People can like a specific prompt, Hinge-style.</p>`;
      (me.prompts || []).forEach((pr, i) => {
        body += `<div class="prompt" style="padding-bottom:20px;margin-bottom:10px"><div class="q">${esc(pr.q)}</div><div class="a" style="font-size:18px">${esc(pr.a)}</div>
          <button class="tiny" style="margin-top:8px;color:var(--orange)" data-act="del-prompt" data-i="${i}">Remove</button></div>`;
      });
      if ((me.prompts || []).length < 3) {
        body += `<div class="chips">${PROMPT_BANK.filter((q) => !(me.prompts || []).some((x) => x.id === q.id)).map((q) =>
          `<button class="chip${state.drafts.promptQ === q.id ? " on" : ""}" data-act="pick-prompt" data-id="${q.id}">${esc(q.q)}</button>`
        ).join("")}</div>`;
        if (state.drafts.promptQ) {
          body += `<textarea data-field="promptA" maxlength="300" placeholder="Your answer..." style="margin-top:12px">${esc(state.drafts.promptA)}</textarea>
            <button class="btn sm primary" style="margin-top:10px" data-act="add-prompt">Add this prompt</button>`;
        }
      }
    } else if (s === 5) {
      const hasPhoto = hasRealPhoto(me.photos);
      body = `<p class="sub">${hasPhoto ? "Looking good. You can add up to 6 photos, set a main, or rearrange them." : "Add a photo so people can recognize you on the floor. Take one or pick from your library. You can skip and add one later, but profiles with photos get more likes."}</p>
        <div style="display:flex;justify-content:center;margin:16px 0 8px">${profileAvatarEditor(me)}</div>
        ${photoEditor(mediaOf(me))}`;
    } else {
      body = `<div class="notice warn"><strong>PLUR, always.</strong> Ask before you touch, wait for a yes, and look out for each other. Dates are fine — pressure is not.</div>
        <p class="sub">You can share a meetup note with a friend at a show, and you can report or block anyone at any time.</p>`;
    }
    const can = (s === 0 && Boolean(me.homeLocation)) || (s === 1 && me.vibes.length) || (s === 2 && me.looking.length && (me.meetIntent || state.drafts.meetIntent) && normGenderId(me.gender) && (me.interestedIn || []).length) || s === 3 || (s === 4 && me.prompts.length >= 1) || s === 5 || s === 6;
    return `<div class="screen top-pad"><div class="scroll pad">${beads(6, "sm")}
      <div class="wordmark grad" style="font-size:12px;margin:10px 0 18px;text-align:center">Raveheart</div>
      <h2 class="h2">${titles[s]}</h2>${body}</div>
      <div style="padding:10px 18px calc(16px + var(--safe-b))">
        <button class="btn primary" data-act="onboard-next" ${can ? "" : "disabled"}>${s === 6 ? "Enter Raveheart" : "Continue"}</button>
        ${s > 0 ? `<button class="btn ghost" data-act="onboard-back" style="margin-top:8px">Back</button>` : ""}
      </div></div>`;
  }

  function liveSharedEvents(person) {
    return liveEvents((person && person.sharedEvents) || []);
  }
  function personMatchesLiveEventFilter(person) {
    const evf = parseEventFilter(state.filters && state.filters.event);
    if (!evf || evf.type === "all") return true;
    if (evf.type === "same") return liveSharedEvents(person).length > 0;
    const ids = new Set((evf.ids || []).map(String));
    return liveEvents(person.upcomingShows || []).some((e) => ids.has(String(e.id)) || ids.has(String(e.eventKey || "")))
      || liveSharedEvents(person).some((e) => ids.has(String(e.id)) || ids.has(String(e.eventKey || "")));
  }

  function isDuoLayout() {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(min-width: 660px), (horizontal-viewport-segments: 2)").matches;
  }
  function isChatOpen() {
    if (state.overlay && state.overlay.type === "chat") return true;
    return Boolean(state.view === "app" && state.tab === "matches" && !state.overlay && isDuoLayout() && state.chatWith);
  }
  function activeEventDetailId() {
    if (state.overlay && state.overlay.type === "event") return state.overlay.id;
    if (state.view === "app" && state.tab === "events" && !state.overlay && isDuoLayout() && state.duoSelectedEventId) return state.duoSelectedEventId;
    return null;
  }
  function loadDuoEventDetails(id) {
    if (!id || state.duoLoadingEventId === String(id)) return;
    state.duoLoadingEventId = String(id);
    Promise.all([
      loadEventPosts(id),
      loadEventSets(id),
      (window.KandiShowFriends && findEvent(id)) ? KandiShowFriends.loadForEvent(findEvent(id)) : null,
    ]).then(() => {
      if (String(state.duoSelectedEventId) === String(id) && state.tab === "events" && !state.overlay) render();
    }).catch(() => {});
  }
  function openDuoDefaultChat(id) {
    if (!id || state.duoAutoChatId === String(id)) return;
    state.duoAutoChatId = String(id);
    const m = state.matches.find((x) => String(x.user.id) === String(id));
    if (!m) return;
    state.chatWith = m.user;
    api("/api/chats/" + id).then((data) => {
      if (!state.chatWith || String(state.chatWith.id) !== String(id)) return;
      state.chat = data.messages || [];
      state.chatShared = data.sharedEvents || m.sharedEvents || [];
      state.chatMeetPlan = data.meetPlan || m.meetPlan || null;
      state.chatMatchId = data.matchId || m.matchId || null;
      state.chatDisappear = Boolean(data.disappear);
      state.chatReadReceipts = data.readReceipts !== false;
      state.typingFrom = null;
      state.chatSheet = null;
      state.chatLightbox = null;
      if (state.tab === "matches" && !state.overlay && isDuoLayout()) {
        render(); scrollChatToEnd(); markChatRead(id);
      }
    }).catch(() => {});
  }
  if (typeof window !== "undefined" && window.matchMedia) {
    try {
      const duoMq = window.matchMedia("(min-width: 660px), (horizontal-viewport-segments: 2)");
      const onDuoChange = () => {
        if (state.view !== "app") return;
        if (duoMq.matches) {
          if (state.tab === "matches" && state.overlay && state.overlay.type === "chat") state.overlay = null;
          if (state.tab === "events" && state.overlay && state.overlay.type === "event") {
            state.duoSelectedEventId = state.overlay.id;
            state.overlay = null;
          }
        }
        render();
      };
      if (duoMq.addEventListener) duoMq.addEventListener("change", onDuoChange);
      else if (duoMq.addListener) duoMq.addListener(onDuoChange);
    } catch (_) {}
  }

  function viewDiscover() {
    const p = (state.feed || []).find((person) => personMatchesLiveEventFilter(person));
    const likePill = hidePurchases()
      ? ""
      : `<span class="pill">${isPlus() ? "Unlimited likes" : ((state.likesLeft == null ? "" : state.likesLeft + " likes left") || "Likes")}</span>`;
    const v2 = navV2();
    const right = v2 ? `<button type="button" class="icon-btn" data-act="filters" title="Filters" aria-label="Filters">✺</button>` : `${p ? `<button type="button" class="icon-btn" data-act="rewind" aria-label="Rewind last pass">↺</button>
      <button type="button" class="icon-btn more-btn" data-act="report" data-id="${p.id}" aria-label="Report or block" title="Report or block">⋯</button>` : ""}
      <button type="button" class="icon-btn" data-act="filters" title="Filters" aria-label="Filters">✺</button>`;
    const evf = parseEventFilter(state.filters && state.filters.event);
    const sameOn = evf.type !== "all";
    const likesLeftTxt = hidePurchases() ? "" : (isPlus() ? "Unlimited likes" : (state.likesLeft == null ? "" : state.likesLeft + " likes left"));
    let sameBar = v2
      ? `<div class="same-show-bar v2"><button type="button" class="chip${sameOn ? " on" : ""}" data-act="same-show">Same show</button>${likesLeftTxt ? `<span class="likes-left">${esc(likesLeftTxt)}</span>` : ""}</div>`
      : `<div class="same-show-bar" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><button type="button" class="chip${sameOn ? " on" : ""}" data-act="same-show">Going to the same show</button>${likePill}</div>`;
    if (sameOn && isPlus()) {
      sameBar += `<div class="same-show-picks" style="padding:0 16px 8px">${showPickerField("filter")}</div>`;
    }
    const genreOn = state.filters.genre && state.filters.genre !== "all";
    const genreBar = genreOn
      ? `<div class="same-show-bar"><button type="button" class="chip on" data-act="set-genre" data-id="all">Genre: ${esc(vibeLabel(state.filters.genre))} · Clear</button></div>`
      : "";
    const mode = discoverMode();
    if (!p) {
      return header("Raveheart", right) + `<div class="scroll pad">${v2 ? oneNudgeHtml() : dobBannerHtml() + emailNudgeHtml() + selfieBannerHtml()}${discoverModeBar()}${showingLineHtml()}${sameBar}${genreBar}<div class="empty"><p>${sameOn ? "No one else is marked going to that show yet. Try another one, or invite a friend." : (mode === "dating"
          ? (allowedDiscoverModes(state.me).includes("friends") ? "No one in Dating mode right now. Try Friends, or check back when more ravers join." : "No one in Dating mode right now. Check back when more ravers join, or rewind a pass.")
          : (allowedDiscoverModes(state.me).includes("dating") ? "No one in Friends mode right now. Try Dating, or check back when more ravers join." : "No one in Friends mode right now. Check back when more ravers join, or rewind a pass."))}</p>
        ${trustNote()}
        <button class="btn sm primary" style="margin-top:16px" data-act="rewind">Rewind last pass</button></div></div>`;
    }
    const parts = [];
    const photos = p.photos || [];
    if (photos.length) parts.push(photoEl(p, 0, true));
    else parts.push(`<div class="photo" style="background:linear-gradient(160deg,#111,#ff5c00);height:260px"><div class="who"><div class="nm">${personName(p)}</div>${genreRow(p, { compact: true, max: 3 })}${p.sharedEventChip ? `<div class="meet-chip">${esc(p.sharedEventChip)}</div>` : ""}${p.sharedSetChip ? `<div class="meet-chip">${esc(p.sharedSetChip)}</div>` : ""}${p.sharedGenreChip ? `<div class="meet-chip genre-share">${esc(p.sharedGenreChip)}</div>` : ""}</div>
      <div class="emoji">${esc(initialOf(p))}</div></div>`);
    const prompts = p.prompts || [];
    if (prompts[0]) parts.push(promptEl(p, prompts[0]));
    if (mySongs(p).length) parts.push(`<div class="disco-song">${discoverSongs(p)}</div>`);
    if (myArtists(p).length) parts.push(discoverArtists(p));
    const dv = videosOf(p);
    dv.forEach((v, i) => parts.push(videoTileHtml(v, "d" + p.id + "-v" + i, { big: i === 0 })));
    photos.slice(1).forEach((_, i) => parts.push(photoEl(p, i + 1, false)));
    prompts.slice(1).forEach((pr) => parts.push(promptEl(p, pr)));
    const discoChips = [];
    if (p.age) discoChips.push(`<span class="chip soft">${esc(p.age)}</span>`);
    if (p.homeLocation) discoChips.push(`<span class="chip soft city-chip">${esc(p.homeLocation)}</span>`);
    if (meetIntentChip(p)) discoChips.push(meetIntentChip(p));
    if (lookingLabels(p.looking).length) {
      discoChips.push(`<span class="chip soft">Looking for ${lookingLabels(p.looking).join(", ")}</span>`);
    }
    if (p.gender) discoChips.push(`<span class="chip soft">${esc(genderLabel(p.gender))}</span>`);
    const discoHeight = formatHeight(p.heightIn);
    if (discoHeight) discoChips.push(`<span class="chip soft">${esc(discoHeight)}</span>`);
    (p.hobbies || []).slice(0, 4).forEach((h) => discoChips.push(`<span class="chip soft">${esc(h)}</span>`));
    const showsHidden = Boolean(p.upcomingHidden) || p.showUpcoming === false;
    const shows = showsHidden ? [] : liveEvents(p.upcomingShows || []);
    parts.push(`<div class="meta-card">${genreRow(p)}<div class="chips" style="margin:8px 0">${discoChips.join("")}</div>
      ${socialLinksHtml(p, { compact: true })}
      ${p.favoriteFestival ? `<div class="tiny" style="margin-top:6px">Favorite show: ${esc(p.favoriteFestival)}</div>` : ""}
      ${crewBadgesHtml(p.id)}
      ${upcomingBlock(shows, { hidden: showsHidden })}
      ${v2 && !p.isDemo ? "" : `<div class="tiny" style="margin-top:10px">${p.isDemo ? "Example / demo profile" : "Member on Raveheart"}</div>`}
      <div class="row" style="margin-top:10px"><button type="button" class="btn sm ghost" data-act="open-profile" data-id="${p.id}">View posts &amp; profile</button></div></div>`);
    if (isDuoLayout()) {
      if (state.duoPhotoForId !== p.id) { state.duoPhotoForId = p.id; state.duoPhotoIdx = 0; }
      const pCount = photos.length;
      const pIdx = pCount ? ((state.duoPhotoIdx || 0) % pCount + pCount) % pCount : 0;
      const activePh = pCount ? photos[pIdx] : null;
      const viewI = activePh ? viewerIndexFor(p, activePh) : -1;
      const dotsHtml = pCount > 1
        ? `<div class="duo-photo-dots">${photos.map((_, idx) => `<span class="duo-photo-dot${idx === pIdx ? " on" : ""}"></span>`).join("")}</div>`
        : "";
      const verifiedBadge = (p.verified || p.selfieVerified) ? `<div class="duo-photo-badge">✓ Verified</div>` : "";
      const stageMedia = activePh && activePh.type === "file" && activePh.url
        ? `<div class="duo-photo-img" style="background-image:url('${esc(mediaUrl(activePh.url, 1280))}')"></div>`
        : (activePh
          ? `<div class="duo-photo-img" style="background:${esc(activePh.gradient || "#111111")};display:flex;align-items:center;justify-content:center"><div class="emoji" style="font-size:108px">${activePh.emoji || "💫"}</div></div>`
          : `<div class="duo-photo-img" style="background:linear-gradient(160deg,#111,#ff5c00);display:flex;align-items:center;justify-content:center"><div class="emoji" style="font-size:108px">${esc(initialOf(p))}</div></div>`);
      const captionHtml = activePh && activePh.caption ? `<div class="duo-photo-caption">${esc(activePh.caption)}</div>` : "";
      const navBtns = pCount > 1
        ? `<button type="button" class="duo-photo-tap prev" data-act="duo-photo-prev" aria-label="Previous photo"><span>‹</span></button>
           <button type="button" class="duo-photo-tap next" data-act="duo-photo-next" aria-label="Next photo"><span>›</span></button>`
        : "";
      const zoomBtn = viewI >= 0
        ? `<button type="button" class="duo-photo-zoom" data-act="photo-view" data-src="discover" data-id="${viewI}">${pCount > 1 ? `${pIdx + 1}/${pCount} · Fullscreen` : "Fullscreen"}</button>`
        : "";
      const rightParts = [];
      prompts.forEach((pr) => rightParts.push(promptEl(p, pr)));
      if (myArtists(p).length) rightParts.push(discoverArtists(p));
      dv.forEach((v, i) => rightParts.push(videoTileHtml(v, "d" + p.id + "-v" + i, { big: false })));
      rightParts.push(`<div class="meta-card"><div class="chips" style="margin:0 0 8px">${discoChips.join("")}</div>
        ${socialLinksHtml(p, { compact: true })}
        ${p.favoriteFestival ? `<div class="tiny" style="margin-top:6px">Favorite show: ${esc(p.favoriteFestival)}</div>` : ""}
        ${crewBadgesHtml(p.id)}
        ${upcomingBlock(shows, { hidden: showsHidden })}
        ${v2 && !p.isDemo ? "" : `<div class="tiny" style="margin-top:10px">${p.isDemo ? "Example / demo profile" : "Member on Raveheart"}</div>`}
        <div class="row" style="margin-top:10px"><button type="button" class="btn sm ghost" data-act="open-profile" data-id="${p.id}">View posts &amp; profile</button></div></div>`);
      return header("Raveheart", right) + `<div class="duo-split duo-discover">
        <div class="duo-pane duo-pane-left duo-discover-media">
          <div class="duo-photo-stage">${dotsHtml}${verifiedBadge}${stageMedia}${navBtns}${captionHtml}${zoomBtn}</div>
        </div>
        <div class="duo-pane duo-pane-right duo-discover-info">
          <div class="duo-discover-controls">${v2 ? oneNudgeHtml() : dobBannerHtml() + emailNudgeHtml() + selfieBannerHtml()}${discoverModeBar()}${showingLineHtml()}${sameBar}${genreBar}</div>
          <div class="duo-pane-scroll">
            <div class="duo-discover-head">
              <div class="nm">${personName(p)}</div>
              ${genreRow(p, { compact: true, max: 4 })}
              ${p.sharedEventChip ? `<div class="meet-chip" style="margin-top:6px">${esc(p.sharedEventChip)}</div>` : ""}
              ${p.sharedSetChip ? `<div class="meet-chip" style="margin-top:6px">${esc(p.sharedSetChip)}</div>` : ""}
              ${p.sharedGenreChip ? `<div class="meet-chip genre-share" style="margin-top:6px">${esc(p.sharedGenreChip)}</div>` : ""}
            </div>
            <div class="stack" style="padding:0 0 12px">${rightParts.join("")}</div>
          </div>
          <div class="duo-disco-actions">
            ${v2 ? `<button type="button" class="round mini" data-act="rewind" aria-label="Rewind last pass">↺</button>` : ""}
            <button type="button" class="round pass" data-act="pass" data-id="${p.id}" aria-label="Pass on ${esc(p.name)}">✕</button>
            <button type="button" class="round like" data-act="want-like" data-id="${p.id}" aria-label="${esc((meetCopy().likeButtonLabel && meetCopy().likeButtonLabel(mode, p.name)) || (mode === "friends" ? "Add friend" : ("Like " + p.name)))}">${mode === "friends" ? "✓" : "♥"}</button>
            ${v2 ? `<button type="button" class="round mini more-btn" data-act="report" data-id="${p.id}" aria-label="Report or block">⋯</button>` : ""}
          </div>
        </div>
      </div>`;
    }
        return header("Raveheart", right) + `<div class="scroll">${v2 ? oneNudgeHtml() : dobBannerHtml() + emailNudgeHtml() + selfieBannerHtml()}${discoverModeBar()}${showingLineHtml()}${sameBar}${genreBar}<div class="stack" style="padding-top:4px">${parts.join("")}</div></div>
      <div class="float-actions disco-actions">
        ${v2 ? `<button type="button" class="round mini" data-act="rewind" aria-label="Rewind last pass">↺</button>` : ""}
        <button type="button" class="round pass" data-act="pass" data-id="${p.id}" aria-label="Pass on ${esc(p.name)}">✕</button>
        <button type="button" class="round like" data-act="want-like" data-id="${p.id}" aria-label="${esc((meetCopy().likeButtonLabel && meetCopy().likeButtonLabel(mode, p.name)) || (mode === "friends" ? "Add friend" : ("Like " + p.name)))}">${mode === "friends" ? "✓" : "♥"}</button>
        ${v2 ? `<button type="button" class="round mini more-btn" data-act="report" data-id="${p.id}" aria-label="Report or block">⋯</button>` : ""}
      </div>`;
  }

  function viewKandi() {
    const inner = (window.KandiTrades && KandiTrades.tabHtml)
      ? KandiTrades.tabHtml(state)
      : `<div class="empty"><p>Designs and trades will show up here.</p></div>`;
    return header("PLUR Trade") + `<div class="scroll pad kandi-tab">${inner}</div>`;
  }

  function viewLikes() {
    const v2 = navV2();
    const head = v2 ? header("Likes", "") : header("Likes You", `<span class="pill">${state.inbound.count || 0}</span>`);
    if (state.inbound.locked) {
      const preview = state.inbound.people || [];
      return head + `<div class="scroll pad">${v2 ? `<h2 class="np-lead">${preview.length ? preview.length + (preview.length === 1 ? " person likes you." : " people like you.") : "Likes land here."}</h2>` : `<p class="sub" style="margin-bottom:14px">People who liked you. ${hidePurchases() ? "" : (!paymentsEnabled() ? "Seeing who likes you will be part of Raveheart+ when it launches." : "Unlock Raveheart+ to see who they are.")}</p>`}
        <div class="lock-grid">${preview.map((p, i) => `<div style="position:relative;overflow:hidden;border-radius:16px;height:180px;background:#111111">
          <div class="lock-card blurred" style="height:100%"></div>
          <div style="position:absolute;inset:0;display:grid;place-items:center;font-size:28px">🔒</div></div>`).join("")}</div>
        ${hidePurchases()
          ? `<button class="btn primary" style="margin-top:18px" data-act="tab" data-id="discover">Find them in Discover</button>
        <p class="tiny" style="text-align:center;margin-top:10px">${esc((meetCopy().likesYouLockedHint && meetCopy().likesYouLockedHint()) || "Keep adding and liking people in Discover. If one of them connected with you too, you can start chatting.")}</p></div>`
          : `<button class="btn primary" style="margin-top:18px" data-act="paywall" data-reason="likesYou">${!paymentsEnabled() ? "Raveheart+ coming soon" : "See who likes you"}</button>
        <p class="tiny" style="text-align:center;margin-top:10px">${paymentsEnabled() ? "Raveheart+ unlocks who likes you, unlimited likes, and filters." : "Raveheart+ isn't available to purchase yet."}</p></div>`}`;
    }
    if (!state.inbound.people.length) {
      return head + `<div class="scroll pad"><div class="empty"><p>No new likes right now. When someone likes you, they'll land here.</p></div></div>`;
    }
    return head + `<div class="scroll pad">${state.inbound.people.map((p) => {
      const info = p.liked || {};
      return `<div class="card" style="margin-bottom:10px"><div class="row">
        <button class="av-btn" data-act="open-profile" data-id="${p.id}" aria-label="View ${esc(p.name)}'s profile">${personAvatar(p, "av md")}</button>
        <div class="grow"><div class="like-nm" style="font-weight:600">${personName(p)}</div>${v2 ? "" : genreRow(p, { compact: true, max: 2 })}
          ${v2 ? "" : `<div class="muted">Liked you</div>`}
          ${info.comment ? `<div class="muted like-quote" style="margin-top:4px">“${esc(info.comment)}”</div>` : ""}</div>
        ${v2 ? `<button type="button" class="icon-btn more-btn" data-act="report" data-id="${p.id}" aria-label="Report or block">⋯</button>` : ""}</div>
        ${(() => {
          const err = state.likeBackError && Number(state.likeBackError.id) === Number(p.id) ? state.likeBackError : null;
          if (!err) return "";
          const cur = discoverMode();
          const other = err.suggestedMode || (cur === "dating" ? "friends" : "dating");
          const canSwitch = allowedDiscoverModes(state.me).includes(other) && other !== cur;
          return `<div class="notice warn" style="margin-top:12px">They're not in ${cur === "dating" ? "Dating" : "Friends"} mode, or you're looking for different things.${canSwitch ? ` Switch to ${other === "dating" ? "Dating" : "Friends"} to like them back.` : ""}</div>
            ${canSwitch ? `<button type="button" class="btn sm primary" style="margin-top:8px" data-act="like-back-switch" data-id="${p.id}" data-mode="${other}">${esc((meetCopy().likeBackSwitchLabel && meetCopy().likeBackSwitchLabel(other)) || ("Switch to " + (other === "dating" ? "Dating" : "Friends") + " and " + (other === "friends" ? "add back" : "like back")))}</button>` : ""}`;
        })()}
        <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
          <button class="btn sm primary" data-act="like-back" data-id="${p.id}">${esc((meetCopy().likeBackLabel && meetCopy().likeBackLabel(discoverMode())) || (discoverMode() === "friends" ? "Add back" : "Like back"))}</button>
          <button class="btn sm ghost" data-act="pass" data-id="${p.id}">Pass</button>
          ${v2 ? "" : `<button class="btn sm ghost" data-act="report" data-id="${p.id}">Report / block</button>`}
        </div></div>`;
    }).join("")}</div>`;
  }

  function showsCrewCardHtml() {
    const today = SC && (state.showCrewToday || []).filter((c) => !c.left);
    const c = today && today[0];
    if (c) {
      return `<div class="crew-cta">
        <span class="crew-cta-ico" aria-hidden="true">${kIcon("map")}</span>
        <button type="button" class="crew-cta-hit" data-act="screw-open" data-id="${esc(c.event.id)}"><span class="crew-cta-ttl">Find My Crew</span><span class="crew-cta-meta">${esc(c.event.name)} · tonight</span></button>
        ${CM && CM.enabled() ? `<button type="button" class="btn sm primary" data-act="tab" data-id="map">Open map</button>` : `<button type="button" class="btn sm primary" data-act="screw-open" data-id="${esc(c.event.id)}">Open</button>`}
      </div>`;
    }
    if (CM && CM.enabled()) {
      return `<div class="crew-cta">
        <span class="crew-cta-ico" aria-hidden="true">${kIcon("map")}</span>
        <div class="crew-cta-hit"><span class="crew-cta-ttl">Find My Crew</span><span class="crew-cta-meta">See friends at shows</span></div>
        <button type="button" class="btn sm primary" data-act="tab" data-id="map">Open map</button>
      </div>`;
    }
    return "";
  }
  function showsSafetyRowHtml() {
    if (state.safetyCheck) return safetyEventsCard();
    return `<button type="button" class="shows-safety-row" data-act="open-safety" aria-label="Start Safety Buddy">${kIcon("shield")}<span class="grow">Safety Buddy</span><span class="shows-safety-go">Start</span></button>`;
  }
  function viewShowsV2(list, cat, liveBtn) {
    const mapBtn = CM && CM.enabled() ? `<button type="button" class="icon-btn" data-act="tab" data-id="map" aria-label="Find My Crew map">${kIcon("map")}</button>` : "";
    const live = state.live && state.live.on ? liveBtn : "";
    let html = header("Shows", mapBtn + live) + `<div class="scroll pad shows-v2">`;
    const tonight = KP ? KP.tonightHtml("shows") : "";
    html += tonight;
    if (tonight.indexOf("np-night") < 0) html += showsCrewCardHtml();
    html += `<div class="seg event-cats">
        <button class="${cat === "all" ? "on" : ""}" data-act="event-cat" data-id="all">All</button>
        <button class="${cat === "rave" ? "on" : ""}" data-act="event-cat" data-id="rave">Raves</button>
        <button class="${cat === "concert" ? "on" : ""}" data-act="event-cat" data-id="concert">Concerts</button>
      </div>`;
    html += showPickerField("events");
    html += showsSafetyRowHtml();
    if (!list.length) {
      html += `<div class="empty"><p>No ${cat === "rave" ? "raves" : cat === "concert" ? "concerts" : "shows"} yet. Check back soon.</p></div>`;
    }
    // Consecutive shows on the same displayed day get one orange outline together.
    const dayOf = (e) => String(eventWhen(e)).split(" · ")[0].trim();
    list.forEach((e, i) => {
      const goingN = e.goingCount != null ? e.goingCount : (e.going || []).length;
      const d = dayOf(e);
      const samePrev = i > 0 && dayOf(list[i - 1]) === d;
      const sameNext = i < list.length - 1 && dayOf(list[i + 1]) === d;
      if (!samePrev && sameNext) html += `<div class="show-day-group">`;
      html += `<div class="event event-v2">
        <button type="button" class="event-main" data-act="event" data-id="${esc(e.id)}">
          <div class="thumb" style="background:${esc(e.color || "#1a0a00")}">${eventThumb(e)}</div>
          <div class="grow"><div class="event-nm">${esc(e.name)}</div>
          <div class="muted">${esc(eventWhen(e))}${e.venue ? " · " + esc(e.venue) : ""}</div>
          <div class="event-sub">${goingN ? avatarStack(e.going, 3) + `<span>${goingN} going</span>` : ""}${e.imOpenToMeet ? `<span class="chip soft">Open to meet</span>` : ""}</div></div>
        </button>
        ${eventIsOver(e) && !e.imGoing ? "" : `<button type="button" class="go-btn${e.imGoing ? " on" : ""}" data-act="toggle-going" data-id="${esc(e.id)}" aria-pressed="${e.imGoing ? "true" : "false"}" aria-label="I'm going">${e.imGoing ? "Going" : "Go"}</button>`}
      </div>`;
      if (samePrev && !sameNext) html += `</div>`;
    });
    return html + "</div>";
  }
  // Nav v2 show page: cinematic hero (public/nav-polish.js) over the same blocks as the classic page.
  function eventPageV2(e) {
    const meetNote = e.imOpenToMeet ? `<div class="meet-note-box"><div class="tiny" style="margin-bottom:8px">Your meetup note</div>
          <div class="chips">${["down to rail", "looking for a crew", "date"].map((n) =>
            `<button type="button" class="chip${(e.meetNote || "") === n ? " on" : ""}" data-act="meet-note" data-id="${esc(e.id)}" data-t="${esc(n)}">${esc(n)}</button>`).join("")}</div>
          <div class="row" style="margin-top:8px;gap:8px"><input data-field="meetNote" aria-label="Meetup note" placeholder="Or write your own" value="${esc(state.drafts.meetNote != null && state.drafts.meetNote !== "" ? state.drafts.meetNote : (e.meetNote || ""))}" />
          <button type="button" class="btn sm primary" data-act="save-meet-note" data-id="${esc(e.id)}">Save</button></div></div>` : "";
    const ep = state.eventPosts && state.eventPosts.id === e.id ? state.eventPosts : null;
    const photos = `<div class="np-sec-head"><h3>Photos</h3><button type="button" class="btn sm np-ghost" data-act="open-composer" data-event="${esc(e.id)}">Add</button></div>` + (ep
      ? ((ep.posts || []).length
        ? `<div class="post-grid">${ep.posts.map((post) => post.photoUrl
            ? `<button ${lazyBg(post.photoUrl, 320)} data-act="open-post" data-id="${post.id}" aria-label="Photo by ${esc(post.author.name)}">${(post.photoUrls || []).length > 1 ? `<span class="multi">▣ ${post.photoUrls.length}</span>` : ""}</button>`
            : `<button data-act="open-post" data-id="${post.id}"><span class="txt">${esc((post.caption || "").slice(0, 80))}</span></button>`).join("")}</div>`
        : `<p class="muted">No photos yet.</p>`)
      : `<div class="post-grid np-sk-grid" aria-busy="true"><i class="np-sk"></i><i class="np-sk"></i><i class="np-sk"></i></div>`);
    const goingN = e.goingCount != null ? e.goingCount : (e.going || []).length;
    const goers = goingSectionHtml(e, true);
    const admin = state.me && state.me.isAdmin ? `<div class="suggest-set np-sec"><div class="label" style="margin:0 0 6px">Show end time</div>
          <div class="row" style="gap:8px"><input type="datetime-local" data-field="adminEndsAt" value="${esc(denverLocalInput(e.endsAt || ""))}" />
            <button type="button" class="btn sm primary" data-act="admin-save-ends" data-id="${esc(e.id)}">Save</button></div></div>` : "";
    return KP.showPageHtml(e, {
      when: eventWhen(e),
      overNote: eventIsOver(e) ? `<div class="notice" style="margin:0 0 12px">This show has ended.</div>` : "",
      rsvp: rsvpToggles(e),
      crew: SC ? SC.eventEntryHtml(e) : "",
      actions: eventActions(e),
      meetNote,
      lineup: lineupBlock(e),
      address: eventAddressLine(e),
      tickets: eventTicketLine(e),
      admin,
      goers,
      photos,
      upsell: hidePurchases() || isVip() ? "" : `<button class="btn link-btn" style="margin-top:4px" data-act="paywall" data-reason="priority">Priority at shows with VIP</button>`,
    });
  }
  function renderEventDetailBody(e) {
    return `<div class="photo" style="background:${esc(e.color)};height:180px">${e.imageUrl ? `<img src="${esc(e.imageUrl)}" alt="" style="width:100%;height:100%;object-fit:cover" loading="lazy" decoding="async">` : `<div class="emoji">${e.emoji}</div>`}</div>
      <p class="event-updated" style="margin:12px 0 6px">${e.category === "rave" ? "Rave / EDM" : "Concert"}${e.ageLimit ? " · " + esc(e.ageLimit) : ""}</p>
      ${eventIsOver(e) ? `<div class="notice" style="margin:10px 0">This show has ended. It no longer appears in Events, Discover, or show pickers.</div>` : ""}
      <div class="event-detail-row"><div class="label" style="margin:0">Date &amp; time</div><div class="muted">${esc(eventWhen(e))}</div></div>
      ${state.me && state.me.isAdmin ? `<div class="suggest-set" style="margin:12px 0"><div class="label" style="margin:0 0 6px">Show end time</div>
        <p class="tiny">When this time passes, the show comes off every list. Leave blank for the default (start + 8 hours, or 6 AM the next morning for time-TBA shows).</p>
        <div class="row" style="margin-top:8px;gap:8px"><input type="datetime-local" data-field="adminEndsAt" value="${esc(denverLocalInput(e.endsAt || ""))}" />
          <button type="button" class="btn sm primary" data-act="admin-save-ends" data-id="${esc(e.id)}">Save</button></div>
        ${e.overAt ? `<p class="tiny" style="margin-top:6px">Comes off lists at ${esc(eventWhen({ startsAt: e.overAt, date: "", timeTba: false }))}${e.endsAt ? "" : " (default)"}.</p>` : ""}
      </div>` : ""}
      <div class="event-detail-row"><div class="label" style="margin:0">Venue</div><div class="muted">${esc(e.venue || "Venue TBA")}${e.city ? " · " + esc(e.city) : ""}</div></div>
      <div class="event-detail-row"><div class="label" style="margin:0">Address</div><div>${eventAddressLine(e)}</div></div>
      <div class="event-detail-row"><div class="label" style="margin:0">Tickets</div><div>${eventTicketLine(e)}</div></div>
      ${(e.artists || []).length ? `<div class="tiny" style="margin-top:6px">${e.artists.map(esc).join(" · ")}</div>` : ""}
      ${lineupBox(e)}
      ${eventActions(e)}
      ${rsvpToggles(e)}
      ${SC ? SC.eventEntryHtml(e) : ""}
      ${e.imOpenToMeet ? `<div class="meet-note-box"><div class="tiny" style="margin-bottom:8px">Your meetup note</div>
        <div class="chips">${["down to rail", "looking for a crew", "date"].map((n) =>
          `<button type="button" class="chip${(e.meetNote || "") === n ? " on" : ""}" data-act="meet-note" data-id="${esc(e.id)}" data-t="${esc(n)}">${esc(n)}</button>`).join("")}</div>
        <div class="row" style="margin-top:8px;gap:8px"><input data-field="meetNote" aria-label="Meetup note" placeholder="Or write your own (e.g. down to rail)" value="${esc(state.drafts.meetNote != null && state.drafts.meetNote !== "" ? state.drafts.meetNote : (e.meetNote || ""))}" />
        <button type="button" class="btn sm primary" data-act="save-meet-note" data-id="${esc(e.id)}">Save</button></div></div>` : ""}
      ${hidePurchases() ? "" : (!isVip() ? `<button class="btn ghost" style="margin-bottom:12px" data-act="paywall" data-reason="priority">Get priority at events with Raveheart VIP</button>` : `<div class="notice ok" style="margin-bottom:12px">Raveheart VIP priority is on.</div>`)}
      <div class="row" style="margin:6px 0 8px"><div class="label grow" style="margin:0">Photos from this show</div>
        <button class="btn sm primary" data-act="open-composer" data-event="${esc(e.id)}">📷 Add photos</button></div>
      ${(state.eventPosts && state.eventPosts.id === e.id)
        ? ((state.eventPosts.posts || []).length
          ? `<div class="post-grid" style="margin-bottom:16px">${state.eventPosts.posts.map((post) => post.photoUrl
              ? `<button ${lazyBg(post.photoUrl, 320)} data-act="open-post" data-id="${post.id}" aria-label="Photo by ${esc(post.author.name)}">${(post.photoUrls || []).length > 1 ? `<span class="multi">▣ ${post.photoUrls.length}</span>` : ""}</button>`
              : `<button data-act="open-post" data-id="${post.id}"><span class="txt">${esc((post.caption || "").slice(0, 80))}</span></button>`).join("")}</div>`
          : `<p class="tiny" style="margin-bottom:16px">No photos yet. Going? Be the first to share the vibe.</p>`)
        : `<p class="tiny" style="margin-bottom:16px"><span class="spin"></span> Loading photos…</p>`}
      ${goingSectionHtml(e, false)}
      <button type="button" class="btn ghost" style="margin-top:8px" data-act="open-safety" data-id="${esc(e.id)}">${state.safetyCheck ? "Open Safety Buddy" : "Start Safety Buddy"}</button>
      <button type="button" class="btn primary" style="margin-top:8px" data-act="open-live" data-id="${e.id}">Open at-the-show live mode</button>`;
  }
  function viewEvents() {
    const liveBtn = `<button class="btn sm ${state.live.on ? "primary" : "ghost"}" data-act="open-live">${state.live.on ? "Live · on" : "At the show"}</button>`;
    const cat = state.eventCategory || "all";
    const list = liveEvents(state.events).filter((e) => cat === "all" || e.category === cat);
    const updated = formatUpdatedAgo(state.eventsUpdatedAt);
    if (navV2()) return viewShowsV2(list, cat, liveBtn);
    const duo = isDuoLayout();
    const selected = duo ? (list.find((e) => String(e.id) === String(state.duoSelectedEventId)) || list[0] || null) : null;
    if (duo && selected) {
      if (String(state.duoSelectedEventId) !== String(selected.id)) {
        state.duoSelectedEventId = selected.id;
        loadDuoEventDetails(selected.id);
      } else if (!state.eventPosts || String(state.eventPosts.id) !== String(selected.id)) {
        loadDuoEventDetails(selected.id);
      }
    }
    let listHtml = "";
    if (updated) listHtml += `<p class="event-updated">${esc(updated)}</p>`;
    listHtml += `<div class="seg event-cats" style="margin-bottom:12px">
        <button class="${cat === "all" ? "on" : ""}" data-act="event-cat" data-id="all">All</button>
        <button class="${cat === "rave" ? "on" : ""}" data-act="event-cat" data-id="rave">Raves &amp; EDM</button>
        <button class="${cat === "concert" ? "on" : ""}" data-act="event-cat" data-id="concert">Concerts</button>
      </div>
      <p class="sub" style="margin:0 0 10px">Upcoming Salt Lake City raves and concerts. Mark where you're going so people can find you on the floor.</p>
      ${safetyEventsCard()}
      <div class="label">Shows I'm going to</div>${showPickerField("events")}<div style="height:14px"></div>`;
    if (!list.length) {
      listHtml += `<div class="empty"><p>No upcoming ${cat === "rave" ? "raves" : cat === "concert" ? "concerts" : "shows"} in this list yet. Check back soon — we refresh every hour.</p></div>`;
    }
    list.forEach((e) => {
      const goingN = e.goingCount != null ? e.goingCount : (e.going || []).length;
      const openN = e.openCount != null ? e.openCount : (e.openToMeet || []).length;
      const bits = [`${goingN} going`];
      if (openN) bits.push(`${openN} open to meet`);
      if (e.ageLimit) bits.push(esc(e.ageLimit));
      if ((e.genres || []).length) bits.push(e.genres.map(esc).join(", "));
      else if (e.category) bits.push(e.category === "rave" ? "Rave / EDM" : "Concert");
      const isActive = duo && selected && String(selected.id) === String(e.id);
      listHtml += `<div class="event${isActive ? " duo-active" : ""}" style="margin-bottom:10px">
        <button type="button" class="event-main" data-act="event" data-id="${esc(e.id)}">
          <div class="thumb" style="background:${esc(e.color || "#1a0a00")}">${eventThumb(e)}</div>
          <div class="grow"><div style="font-weight:600">${esc(e.name)} ${e.imGoing ? `<span class="chip soft">You're going</span>` : ""}${e.imOpenToMeet ? `<span class="chip soft">Open to meet</span>` : ""}</div>
          <div class="muted">${esc(eventWhen(e))}</div>
          <div class="muted">${esc(e.venue || "Venue TBA")}${e.city ? " · " + esc(e.city) : ""}</div>
          <div class="tiny going-line" style="margin-top:6px">${avatarStack(e.going)}<span>${bits.join(" · ")}</span></div>
          ${(e.sets || []).some((s) => s.imCatching) ? `<div class="tiny" style="margin-top:4px">You're catching some sets</div>` : ""}</div>
        </button>
        ${duo ? "" : `${lineupBox(e)}${rsvpToggles(e)}<div class="event-facts">${eventAddressLine(e)}${eventTicketLine(e)}</div>${eventActions(e)}`}
      </div>`;
    });
    if (duo) {
      const rightHtml = selected
        ? `<div class="duo-show-hero-title">${esc(selected.name)}</div>${renderEventDetailBody(selected)}`
        : `<div class="duo-empty-pane"><div style="font-size:36px">🎶</div><h3>Select a show</h3><p class="tiny">Tap any upcoming show on the left to see who's going, lineup times, RSVP, and Find My Crew.</p></div>`;
      return header("Events", liveBtn) + `<div class="duo-split duo-shows">
        <div class="duo-pane duo-pane-left duo-shows-list"><div class="duo-pane-scroll">${listHtml}</div></div>
        <div class="duo-pane duo-pane-right duo-shows-detail"><div class="duo-pane-scroll">${rightHtml}</div></div>
      </div>`;
    }
    return header("Events", liveBtn) + `<div class="scroll pad">${listHtml}</div>`;
  }

  function renderChatThreadHtml(opts) {
    const inline = Boolean(opts && opts.inline);
    const p = state.chatWith;
    if (!p) return "";
    const rec = voiceRec.status === "recording";
    const attach = state.chatSheet === "attach";
    const ghostOn = Boolean(state.chatDisappear);
    let bar;
    if (rec) {
      bar = `<div class="chat-bar recording${voiceRec.cancel ? " cancel" : ""}">
        <span class="rec-dot"></span>
        <span class="rec-time">${esc(formatDur(Math.min(60, Math.floor((Date.now() - voiceRec.startedAt) / 1000))))}</span>
        <span class="voice-wave"></span>
        <span class="rec-hint">${voiceRec.mode === "tap" ? "Tap the mic to send" : "Slide up to cancel"}</span>
        <button type="button" class="icon-btn mic-btn hot" data-act="hold-mic" aria-label="Stop recording">●</button>
      </div>`;
    } else {
      bar = `<div class="chat-composer-wrap">
        ${messagingSelfieHintHtml()}
        ${attach ? `<div class="attach-menu">
          <button type="button" data-act="pick-chat-photo">Photo library</button>
          <button type="button" data-act="pick-chat-camera">Take a photo</button>
          <button type="button" data-act="pick-chat-video">Video</button>
          <button type="button" data-act="open-chat-music">Music link</button>
        </div>` : ""}
        ${typingHtml()}
        <div class="chat-bar">
          <button type="button" class="icon-btn" data-act="chat-attach" aria-label="Attach" aria-expanded="${attach}">＋</button>
          <input data-field="chat" aria-label="Message" enterkeyhint="send" autocomplete="off" placeholder="Say something..." value="${esc(state.drafts.chat)}" />
          <button type="button" class="icon-btn mic-btn" data-act="hold-mic" aria-label="Voice message">🎙</button>
          <button class="btn sm primary" data-act="send-chat">Send</button>
        </div>
        <input class="chat-file" type="file" accept="image/*" data-act-file="chat-photo" />
        <input class="chat-file" type="file" accept="image/*" capture="environment" data-act-file="chat-camera" />
        <input class="chat-file" type="file" accept="video/*,video/mp4,video/quicktime" data-act-file="chat-video" />
      </div>`;
    }
    const musicSheet = state.chatSheet === "music" ? `<div class="sheet-bg" data-act="close-chat-sheet"><div class="sheet" data-stop="1"><div class="grab"></div>
      <h2 class="h2" style="font-size:22px">Share music</h2>
      <p class="sub">Paste a Spotify, SoundCloud, or Apple Music link.</p>
      <input data-field="musicUrl" placeholder="https://open.spotify.com/track/..." value="${esc(state.drafts.musicUrl || "")}" style="margin-top:12px" />
      <button class="btn primary" style="margin-top:12px" data-act="send-chat-music">Send</button>
    </div></div>` : "";
    const disappearSheet = state.chatSheet === "disappear" ? `<div class="sheet-bg" data-act="close-chat-sheet"><div class="sheet" data-stop="1"><div class="grab"></div>
      <h2 class="h2" style="font-size:22px">Disappearing messages</h2>
      <p class="sub">When this is on, messages disappear for both of you after they're opened — about 10 seconds later, or as soon as they leave the chat. Screenshots are still possible.</p>
      <div class="row" style="margin-top:16px;align-items:center"><div class="grow"><strong>Disappear after opening</strong></div>
      <button type="button" class="toggle${ghostOn ? " on" : ""}" data-act="toggle-disappear" aria-pressed="${ghostOn}" aria-label="Disappearing messages"><i></i></button></div>
    </div></div>` : "";
    const lite = state.chatLightbox ? `<div class="media-lite"><div class="header"><div class="left"><button class="icon-btn" data-act="close-lightbox" aria-label="Close">✕</button></div></div>
      ${state.chatLightbox.type === "video"
        ? `<video src="${esc(state.chatLightbox.url)}" ${state.chatLightbox.poster ? `poster="${esc(state.chatLightbox.poster)}"` : ""} playsinline webkit-playsinline controls autoplay></video>`
        : `<img src="${esc(state.chatLightbox.url)}" alt="">`}
    </div>` : "";
    return `<div class="${inline ? "duo-chat-inline" : "overlay chat-overlay"}">
      <div class="header"><div class="left">${inline ? "" : `<button class="icon-btn" data-act="close" aria-label="Back">‹</button>`}
      <div class="chat-head"><button type="button" class="chat-head-btn" data-act="open-profile" data-id="${p.id}" aria-label="View ${esc(p.name)}'s profile">${personAvatar(p, "av chat")}<div style="text-align:left"><div class="nm">${esc(p.name)}</div>${(matchForUser(p.id) && matchKindLabel(matchForUser(p.id).matchKind)) ? `<div class="tiny">${esc(matchKindLabel(matchForUser(p.id).matchKind))}${state.chatShared && state.chatShared[0] ? " · Both going to " + esc(state.chatShared[0].name) : ""}</div>` : (state.chatShared && state.chatShared[0] ? `<div class="tiny">Both going to ${esc(state.chatShared[0].name)}</div>` : `<div class="tiny">View profile</div>`)}</div></button>${genreRow(p, { compact: true, max: 2 })}</div></div>
      <div class="right">
        <button type="button" class="icon-btn ghost-btn${ghostOn ? " on" : ""}" data-act="open-disappear" aria-label="Disappearing messages" aria-pressed="${ghostOn}" title="Disappearing messages">👻</button>
        <button class="icon-btn" data-act="chat-menu" data-id="${p.id}" aria-label="More options">⋯</button>
      </div></div>
      ${bothGoingLine(state.chatShared, state.chatMeetPlan)}
      <div class="chat-quick" style="padding:0 16px 8px;display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm ghost" data-act="invite-person-show" data-id="${p.id}">Invite to a show</button>${state.chatShared && state.chatShared.length ? `<button type="button" class="btn sm ghost" data-act="pick-meet" data-id="${p.id}">${state.chatMeetPlan && (state.chatMeetPlan.spot || state.chatMeetPlan.time) ? "Edit meet spot" : "Pick a meet spot"}</button>` : ""}</div>
      ${ghostOn ? `<div class="tiny" style="text-align:center;padding:0 16px 8px;color:var(--muted)">Disappearing messages are on. Screenshots are still possible.</div>` : ""}
      <div class="notice warn" style="margin:0 16px 8px">Consent reminder: be direct, accept a no, and don't pressure anyone to meet.</div>
      <div class="scroll chat-log">${state.chat.map(chatBubble).join("") || chatEmptyHint()}</div>
      ${bar}${musicSheet}${disappearSheet}${lite}</div>`;
  }
  function viewMatches() {
    const duo = isDuoLayout();
    let listHtml = `<button type="button" class="btn sm ghost chats-add" style="margin:0 0 12px;width:100%" data-act="open-invite" data-focus="friends">${kIcon("users")} Add a friend or invite someone to a show</button>`;
    if (!state.matches.length) {
      const emptyLeft = listHtml + `<div class="empty"><div style="font-size:40px;margin-bottom:8px">✉</div><h2 class="h2" style="font-size:22px">${esc((meetCopy().chatsEmptyTitle && meetCopy().chatsEmptyTitle()) || "No chats yet")}</h2><p class="sub">${esc((meetCopy().chatsEmptyBody && meetCopy().chatsEmptyBody()) || "When you and another raver connect, you can chat here. Friends and dates show up in this list.")}</p>
        <button class="btn primary" style="margin-top:16px" data-act="tab" data-id="discover">Find people in Discover</button>
        <button class="btn ghost" style="margin-top:8px" data-act="tab" data-id="likes">See who liked you</button></div>`;
      if (duo) {
        return header("Chats", bellBtn()) + `<div class="duo-split duo-messages">
          <div class="duo-pane duo-pane-left duo-messages-list"><div class="duo-pane-scroll">${emptyLeft}</div></div>
          <div class="duo-pane duo-pane-right duo-messages-thread"><div class="duo-empty-pane"><div style="font-size:36px">✉</div><h3>Your active chat</h3><p class="tiny">Once you match or add a friend, your conversation opens right here side-by-side.</p></div></div>
        </div>`;
      }
      return header("Chats", bellBtn()) + `<div class="scroll pad">${emptyLeft}</div>`;
    }
    if (duo && (!state.chatWith || !state.matches.some((m) => Number(m.user.id) === Number(state.chatWith.id)))) {
      openDuoDefaultChat(state.matches[0].user.id);
    }
    const fresh = state.matches.filter((m) => !m.lastMessage);
    if (fresh.length) {
      listHtml += `<div class="label">${esc((meetCopy().newChatsLabel && meetCopy().newChatsLabel()) || "New chats")}</div><div class="stories" style="padding:0 0 12px">${fresh.map((m) =>
        `<button class="story" data-act="chat" data-id="${m.user.id}" aria-label="Chat with ${esc(m.user.name)}">${personAvatar(m.user, "av")}<div class="nm">${esc(m.user.name)}</div>${m.matchKind ? `<div class="tiny">${esc(matchKindLabel(m.matchKind))}</div>` : ""}</button>`).join("")}</div>
        <div class="label">Messages</div>`;
    }
    state.matches.forEach((m) => {
      const p = m.user;
      const last = m.lastMessage;
      const isActive = duo && state.chatWith && Number(state.chatWith.id) === Number(p.id);
      listHtml += `<button class="nearby card row${isActive ? " duo-active" : ""}" style="margin-bottom:8px;width:100%;text-align:left" data-act="chat" data-id="${p.id}">
        ${personAvatar(p, "av sm")}
        <div class="grow"><div style="font-weight:600">${esc(p.name)}${matchKindChip(m)}${state.unreadByUser[p.id] ? ` <span class="unread-pill">${state.unreadByUser[p.id]} new</span>` : ""}</div>${genreRow(p, { compact: true, max: 2, tappable: false })}
        <div class="muted${state.unreadByUser[p.id] ? " unread-text" : ""}">${esc(last ? (Number(last.fromId) === Number(state.me.id) ? "You: " : "") + lastPreview(last) : ((meetCopy().listPreview && meetCopy().listPreview(m.matchKind)) || (isFriendKind(m.matchKind) ? "You're friends now. Say hi." : (m.matchKind === "date" ? "Date match. Say hi." : "You matched. Say hi."))))}</div>
        ${m.sharedEvents && m.sharedEvents[0] ? `<div class="tiny meet-mini">Both going to ${esc(m.sharedEvents[0].name)}</div>` : ""}
        ${m.sharedSetChip ? `<div class="tiny meet-mini">${esc(m.sharedSetChip)}</div>` : ""}
        ${m.meetPlan && (m.meetPlan.spot || m.meetPlan.time) ? `<div class="tiny meet-mini">Meet: ${esc(m.meetPlan.spot || "")}${m.meetPlan.time ? " at " + esc(m.meetPlan.time) : ""}</div>` : ""}</div></button>`;
    });
    if (duo) {
      const hasActive = state.chatWith && state.matches.some((m) => Number(m.user.id) === Number(state.chatWith.id));
      const threadHtml = hasActive
        ? renderChatThreadHtml({ inline: true })
        : `<div class="duo-empty-pane"><div style="font-size:36px">✉</div><h3>Select a conversation</h3><p class="tiny">Tap any chat on the left to message side-by-side.</p></div>`;
      return header("Chats", bellBtn()) + `<div class="duo-split duo-messages">
        <div class="duo-pane duo-pane-left duo-messages-list"><div class="duo-pane-scroll">${listHtml}</div></div>
        <div class="duo-pane duo-pane-right duo-messages-thread">${threadHtml}</div>
      </div>`;
    }
    return header("Chats", bellBtn()) + `<div class="scroll pad">${listHtml}</div>`;
  }



  function userHasStory(userId) {
    const id = Number(userId);
    return (state.storyRings || []).some((r) => Number(r.user && r.user.id) === id && (r.storyCount || (r.stories || []).length));
  }
  function storyRingFor(userId) {
    return (state.storyRings || []).find((r) => Number(r.user && r.user.id) === Number(userId));
  }
  function storyAvatar(p, cls, userId) {
    const inner = personAvatar(p, cls);
    if (!userHasStory(userId)) return inner;
    const ring = storyRingFor(userId);
    const unseen = ring ? ring.unseen !== false && !ring.user.isMe : true;
    return `<button type="button" class="av-story-ring${unseen ? "" : " seen"}" data-act="open-story" data-id="${userId}" aria-label="View story">${inner}</button>`;
  }
  function clearStoryDraft() {
    if (state.storyDraft) {
      cancelVideoPrep(state.storyDraft.prep);
      if (state.storyDraft.videoUrl) { try { URL.revokeObjectURL(state.storyDraft.videoUrl); } catch (_) {} }
    }
    if (state.storyDraft && state.storyDraft.preview && String(state.storyDraft.preview).startsWith("blob:")) {
      try { URL.revokeObjectURL(state.storyDraft.preview); } catch (_) {}
    }
    state.storyDraft = null;
    state.drafts.storyText = "";
    state.drafts.storyEvent = "";
  }
  function storyBarHtml() {
    const rings = state.storyRings || [];
    const me = state.me || {};
    const mine = rings.find((r) => r.user && r.user.isMe) || {
      user: { id: me.id, name: "You", username: me.username, avatar: (me.photos && me.photos[0]) || me.avatar, isMe: true, isDemo: me.isDemo },
      stories: [], unseen: false, storyCount: 0,
    };
    const others = rings.filter((r) => r.user && !r.user.isMe && (r.stories || []).length);
    function ringBtn(r, isMe) {
      const u = r.user;
      const count = r.storyCount || (r.stories || []).length;
      const unseen = !isMe && r.unseen;
      const name = isMe ? "Your story" : (u.name || u.username || "Raver");
      const label = isMe
        ? (count ? "View your story" : "Add to your story")
        : ("View " + name + "'s story");
      const act = isMe && !count ? "open-story-composer" : "open-story";
      const plus = isMe ? `<button type="button" class="plus" data-act="open-story-composer" aria-label="Add to your story">＋</button>` : "";
      const demo = u.isDemo && !isMe ? `<div class="demo-tag">Demo</div>` : "";
      return `<div class="story-ring-wrap">
        <button type="button" class="story-ring${unseen || (isMe && count) ? " unseen" : ""}" data-act="${act}" data-id="${u.id}" aria-label="${esc(label)}">
          <div class="ring">${avatarEl(u.avatar, "av", (u.name || "?")[0])}</div>
          <div class="nm">${esc(name)}</div>${demo}
        </button>
        ${plus}
      </div>`;
    }
    return `<div class="story-bar" aria-label="Stories">${ringBtn(mine, true)}${others.map((r) => ringBtn(r, false)).join("")}</div>`;
  }
  function currentStory() {
    const v = state.storyViewer;
    if (!v || !v.rings) return null;
    const ring = v.rings[v.ringIndex];
    if (!ring) return null;
    const stories = ring.stories || [];
    const story = stories[v.storyIndex];
    return story ? { ring, story, stories } : null;
  }
  function storyDurationMs(story, videoEl) {
    if (story && story.kind === "video") {
      const d = videoEl && Number.isFinite(videoEl.duration) && videoEl.duration > 0 ? videoEl.duration * 1000 : 8000;
      return Math.min(MAX_STORY_VIDEO_SECONDS * 1000, Math.max(1500, d));
    }
    return 5000;
  }
  let storyAnimTimer = null;
  function stopStoryPlayback() {
    if (storyAnimTimer) { clearTimeout(storyAnimTimer); storyAnimTimer = null; }
    const vid = document.querySelector(".story-viewer video");
    if (vid) { try { vid.pause(); } catch (_) {} }
  }
  function goStory(delta) {
    const v = state.storyViewer;
    if (!v) return;
    const ring = v.rings[v.ringIndex];
    if (!ring) { closeStoryViewer(); return; }
    const next = v.storyIndex + delta;
    if (next >= 0 && next < (ring.stories || []).length) {
      v.storyIndex = next;
      v.showViewers = false;
      v.viewers = null;
      render();
      return;
    }
    const nextRing = v.ringIndex + (delta > 0 ? 1 : -1);
    if (nextRing >= 0 && nextRing < v.rings.length) {
      v.ringIndex = nextRing;
      const stories = v.rings[nextRing].stories || [];
      v.storyIndex = delta > 0 ? 0 : Math.max(0, stories.length - 1);
      v.showViewers = false;
      v.viewers = null;
      render();
      return;
    }
    if (delta > 0) closeStoryViewer();
  }
  function closeStoryViewer() {
    stopStoryPlayback();
    state.storyViewer = null;
    if (state.overlay && (state.overlay.type === "story" || state.overlay.type === "storyComposer")) {
      if (state.overlay.type === "storyComposer") clearStoryDraft();
      state.overlay = null;
    }
    render();
  }
  async function markStoryViewed(story) {
    if (!story || !story.id) return;
    try {
      await api("/api/stories/" + story.id + "/view", { method: "POST", body: {} });
      (state.storyRings || []).forEach((r) => {
        (r.stories || []).forEach((s) => { if (Number(s.id) === Number(story.id)) s.viewed = true; });
        if (r.stories && r.stories.length && r.stories.every((s) => s.viewed)) r.unseen = false;
      });
    } catch (_) {}
  }
  function startStoryPlayback() {
    const viewer = document.querySelector(".story-viewer");
    if (!viewer) { stopStoryPlayback(); return; }
    const cur = currentStory();
    if (!cur) return;
    markStoryViewed(cur.story);
    const video = viewer.querySelector("video");
    const bar = viewer.querySelector(".story-prog.now i");
    const run = (ms) => {
      if (storyAnimTimer) clearTimeout(storyAnimTimer);
      if (bar) bar.style.animationDuration = (ms / 1000) + "s";
      storyAnimTimer = setTimeout(() => {
        if (state.storyViewer && !viewer.classList.contains("paused")) goStory(1);
      }, ms);
    };
    if (video) {
      video.muted = true;
      video.playsInline = true;
      video.setAttribute("playsinline", "");
      video.setAttribute("webkit-playsinline", "true");
      const kick = () => {
        const ms = storyDurationMs(cur.story, video);
        if (bar) bar.style.animationDuration = (ms / 1000) + "s";
        video.play().catch(() => {});
        run(ms);
      };
      if (video.readyState >= 1) kick();
      else video.addEventListener("loadedmetadata", kick, { once: true });
      video.addEventListener("ended", () => goStory(1), { once: true });
    } else {
      run(storyDurationMs(cur.story));
    }
  }
  function setStoryPaused(on) {
    const viewer = document.querySelector(".story-viewer");
    if (!viewer) return;
    viewer.classList.toggle("paused", on);
    const video = viewer.querySelector("video");
    if (video) {
      try { if (on) video.pause(); else video.play().catch(() => {}); } catch (_) {}
    }
  }
  function storyViewerHtml() {
    const cur = currentStory();
    if (!cur) return "";
    const { ring, story, stories } = cur;
    const u = ring.user;
    const idx = state.storyViewer.storyIndex;
    const mine = u && u.isMe;
    const media = story.kind === "video"
      ? `<video src="${esc(mediaUrl(story.mediaUrl))}"${story.posterUrl ? ` poster="${esc(thumbUrl(story.posterUrl))}"` : ""} autoplay muted playsinline webkit-playsinline loop="false"></video>`
      : `<img src="${esc(mediaUrl(story.mediaUrl, 1280))}" alt="" decoding="async">`;
    const progs = stories.map((_, i) => `<div class="story-prog${i < idx ? " done" : ""}${i === idx ? " now" : ""}"><i></i></div>`).join("");
    const demo = u.isDemo && !mine ? `<span class="meta"> · Demo</span>` : "";
    const viewersSheet = (state.storyViewer.showViewers)
      ? `<div class="story-viewers" data-stop="1"><div class="grab"></div>
          <div class="row"><h2 class="h2" style="flex:1">Viewers</h2><button type="button" class="icon-btn" data-act="story-hide-viewers" aria-label="Close viewers">✕</button></div>
          ${(state.storyViewer.viewers || []).length
            ? state.storyViewer.viewers.map((p) => `<div class="row" style="margin:10px 0">${personAvatar(p, "av")}<div class="grow"><div style="font-weight:700">${esc(p.name)}</div><div class="tiny">${esc(timeAgo(p.viewedAt))}</div></div></div>`).join("")
            : `<p class="muted" style="margin-top:12px">No views yet.</p>`}
        </div>`
      : "";
    const foot = mine
      ? `<div class="story-foot">
          <button type="button" class="btn sm ghost" data-act="story-viewers">${story.viewCount == null ? "Viewers" : (story.viewCount + " view" + (story.viewCount === 1 ? "" : "s"))}</button>
          <button type="button" class="btn sm danger" data-act="delete-story" data-id="${story.id}">Delete</button>
        </div>`
      : `<div class="story-foot">
          <input data-field="storyReply" aria-label="Reply to story" enterkeyhint="send" autocomplete="off" placeholder="Reply..." value="${esc(state.drafts.storyReply || "")}" />
          <button type="button" class="btn sm primary" data-act="story-reply">Send</button>
        </div>`;
    return `<div class="story-viewer" data-story-nav="1">
      <div class="story-progs">${progs}</div>
      <div class="story-chrome">
        <button type="button" class="who" data-act="open-profile" data-id="${u.id}">${avatarEl(u.avatar, "av", (u.name || "?")[0])}
          <span><div class="nm">${esc(u.name)}</div><div class="meta">${esc(timeAgo(story.createdAt))}${demo}</div></span>
        </button>
        <button type="button" class="icon-btn" data-act="story-close" aria-label="Close">✕</button>
      </div>
      <div class="story-stage">
        ${media}
        ${story.event ? `<div class="story-event">${esc((story.event.emoji || "") + " " + story.event.name)}</div>` : ""}
        ${story.textOverlay ? `<div class="story-text">${esc(story.textOverlay)}</div>` : ""}
        <button type="button" class="story-hit left" aria-label="Previous story"></button>
        <button type="button" class="story-hit right" aria-label="Next story"></button>
      </div>
      ${foot}${viewersSheet}
    </div>`;
  }
  function storyComposerHtml() {
    const d = state.storyDraft || {};
    const preview = d.preview
      ? `<div class="story-preview">${d.kind === "video" && d.videoUrl
          ? `<video src="${esc(d.videoUrl)}" muted playsinline webkit-playsinline autoplay loop></video>`
          : `<img src="${esc(d.preview)}" alt="">`}
          ${state.drafts.storyText ? `<div class="story-text">${esc(state.drafts.storyText)}</div>` : ""}</div>
          ${d.prep ? `<div class="video-prep tiny${d.prep.phase === "error" ? " err" : ""}" role="status" aria-live="polite">${esc(videoPrepText(d.prep))}</div>` : ""}`
      : `<label class="card photo-upload big-pick"><div style="font-size:30px">◎</div>
          <div style="font-weight:700;margin-top:6px">Add to your story</div>
          <div class="tiny" style="margin-top:4px">Photo or a video up to 60 seconds. Any size works.</div>
          <input type="file" accept="image/*,video/*,video/mp4,video/quicktime" data-act-file="story-media" aria-label="Add a photo or short video to your story" /></label>`;
    return `<div class="sheet-bg" data-act="story-composer-close"><div class="sheet" data-stop="1"><div class="grab"></div>
      <h2 class="h2">New story</h2>
      <p class="muted" style="margin-top:6px">It stays up for 24 hours, then it disappears.</p>
      ${preview}
      ${d.preview ? `<div class="label" style="margin-top:12px">Text overlay (optional)</div>
        <input data-field="storyText" maxlength="140" placeholder="Add a line..." value="${esc(state.drafts.storyText || "")}" />
        <div class="label" style="margin-top:12px">Tag an event (optional)</div>
        ${showPickerField("story")}` : ""}
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      ${uploadBusy()}
      ${d.preview ? `<button type="button" class="btn primary" style="margin-top:16px" data-act="submit-story">Share story</button>
        <button type="button" class="btn ghost" style="margin-top:8px" data-act="story-composer-close">Cancel</button>` : `<button type="button" class="btn ghost" style="margin-top:8px" data-act="story-composer-close">Cancel</button>`}
    </div></div>`;
  }

  // v2 Home: show the single most important nudge instead of stacking three.
  function oneNudgeHtml() {
    const order = [dobBannerHtml, selfieBannerHtml, emailNudgeHtml];
    for (const fn of order) { const h = fn(); if (h) return h; }
    if (state.me && !state.me.isDemo && !hasRealPhoto(state.me.photos) && !localStorage.getItem("kandi-hide-photo-nudge")) {
      return `<div class="nudge"><div class="grow"><strong>Add a profile photo</strong><p>People recognize you faster.</p></div>
        <button class="btn sm primary" data-act="edit-profile">Add</button>
        <button class="icon-btn" data-act="dismiss-photo-nudge" aria-label="Dismiss">✕</button></div>`;
    }
    return "";
  }
  function homeInviteCardHtml() {
    if (!state.me) return "";
    const r = state.referral || {};
    const goal = Number(r.maxMonths) || 6;
    const q = Math.max(0, Math.min(goal, Number(r.earnedMonths) || 0));
    const pct = Math.max(0, Math.min(100, Math.round((q / goal) * 100)));
    const meta = r.ambassador ? "You're an Ambassador" : (hidePurchases() ? `${q} of ${goal} invite rewards` : `${q} of ${goal} free months of Plus`);
    const shareAct = r.code ? "share-invite" : "open-invite";
    return `<div class="invite-home">
      <button type="button" class="invite-home-hit" data-act="open-invite" aria-label="Invite friends, ${esc(meta)}">
        <span class="invite-home-ttl">Invite friends</span>
        <span class="invite-home-meta">${esc(meta)}</span>
        ${r.ambassador ? "" : `<span class="invite-home-bar" aria-hidden="true"><b style="width:${pct}%"></b></span>`}
      </button>
      <button type="button" class="btn sm primary" data-act="${shareAct}">Share</button>
    </div>`;
  }
  // ---- Raveheart "how it works" explainer post (pinned Home feed card, proposal) ----
  // Caption is the Facebook Page explainer caption word for word, minus the "Join at raveheart.app · 18+" line,
  // with "Open Shows" changed to "Open Shows (Events on the website)" (Boston approved, 9:03 PM MT Dec 7).
  const EXPLAINER_POST_CAPTION = "Raveheart is for the ravers 🖤🧡\n\nMake friends, find a date, and go to shows together. 18+ only, real people, and PLUR always: ask before you touch, wait for a yes, and look out for each other.\n\nHow it works ⚡\n1️⃣ Set up your profile with your sound and photos, then take a quick selfie to get verified.\n2️⃣ Choose Friends, Dating or both, and find your people in Discover.\n3️⃣ Open Shows (Events on the website), mark the Salt Lake City raves and concerts you're going to, and see who's catching the same night.\n4️⃣ At the show, regroup with Find My Crew and trade kandi in the PLUR Trade tab.\n\n💘 Founding members: the first 3,000 get 3 months of Plus free, then $4.99/mo.";
  function explainerPostHtml() {
    return `<article class="post explainer-post" aria-label="Raveheart: how it works">
      <div class="post-hd">
        <span class="av explainer-av" aria-hidden="true"></span>
        <div class="who-block"><div class="who"><div class="nm">Raveheart</div></div></div>
      </div>
      <img class="explainer-img" src="/announce/how-it-works.jpg" width="1080" height="1350" alt="Raveheart explainer image" decoding="async" />
      <div class="post-body explainer-body"><div class="cap">${esc(EXPLAINER_POST_CAPTION)}</div></div>
    </article>`;
  }

  function viewHome() {
    const following = state.feedTab !== "popular";
    const v2 = navV2();
    let html = header("Raveheart", v2 ? bellBtn() : `<button class="icon-btn" data-act="open-composer" title="New post" aria-label="New post">＋</button>${bellBtn()}`);
    html += `<div class="feed-tabs">
      <button class="${following ? "on" : ""}" data-act="feed-tab" data-id="following">Following</button>
      <button class="${!following ? "on" : ""}" data-act="feed-tab" data-id="popular">Popular</button>
    </div>`;
    html += `<div class="scroll">`;
    html += launchBannerHtml();
    const tonight = v2 && KP ? KP.tonightHtml("home") : "";
    if (tonight) html += tonight;
    html += storyBarHtml();
    html += explainerPostHtml();
    if (v2) {
      html += oneNudgeHtml();
      html += homeInviteCardHtml();
      if (SC && tonight.indexOf("np-night") < 0) html += SC.homeBannerHtml();
    } else {
      html += dobBannerHtml() + emailNudgeHtml() + selfieBannerHtml();
      if (SC) html += SC.homeBannerHtml();
    }
    if (!v2 && state.me && !state.me.isDemo && !hasRealPhoto(state.me.photos) && !localStorage.getItem("kandi-hide-photo-nudge")) {
      html += `<div class="nudge"><div class="grow"><strong>Add a profile photo</strong><p>Ravers recognize you faster in the feed, in Discover, and in chat.</p></div>
        <button class="btn sm primary" data-act="edit-profile">Add photo</button>
        <button class="icon-btn" data-act="dismiss-photo-nudge" aria-label="Dismiss">✕</button></div>`;
    }
    if (!following && (state.topRavers || []).length) {
      html += `<div class="label" style="padding:0 14px 8px">Top ravers</div><div class="stories">`;
      html += state.topRavers.map((p) =>
        `<button class="story" data-act="open-profile" data-id="${p.id}">${avatarEl(p.avatar, "av", (p.name||"?")[0])}<div class="nm">${esc(p.name)}</div>${genreRow(p, { compact: true, max: 1, tappable: false })}</button>`
      ).join("");
      html += `</div>`;
    }
    const posts = state.homePosts || [];
    if (!posts.length && !state.loaded.home) {
      html += skeletonPosts(3);
    } else if (!posts.length) {
      if (following) {
        html += `<div class="empty"><div style="font-size:40px;margin-bottom:8px">⌁</div><h2 class="h2" style="font-size:22px">Your floor is quiet</h2><p class="sub">Follow ravers and their posts show up here. Check Popular, or find people in Discover.</p>
          <button class="btn primary" style="margin-top:16px" data-act="feed-tab" data-id="popular">See what's popular</button></div>`;
      } else {
        html += `<div class="empty"><div style="font-size:40px;margin-bottom:8px">✦</div><h2 class="h2" style="font-size:22px">No posts yet</h2><p class="sub">Be the first to share a moment from the floor.</p>
          <button class="btn primary" style="margin-top:16px" data-act="open-composer">New post</button></div>`;
      }
    } else {
      html += posts.map(postCard).join("");
    }
    html += `<div style="height:72px"></div></div><button class="fab-post" data-act="open-composer" aria-label="New post">＋</button>`;
    return html;
  }

  function postMedia(p) {
    const burst = state.heartBurst === p.id ? `<div class="burst">♥</div>` : "";
    if (p.videoUrl) {
      const poster = p.posterUrl || p.photoUrl;
      return `<div class="post-video-wrap">
        <video src="${esc(mediaUrl(p.videoUrl))}"${poster ? ` poster="${esc(thumbUrl(poster))}"` : ""} playsinline webkit-playsinline controls preload="metadata"></video>
        ${burst}
      </div>`;
    }
    const urls = (p.photoUrls && p.photoUrls.length) ? p.photoUrls : (p.photoUrl ? [p.photoUrl] : []);
    if (urls.length) return postGallery(p, burst);
    if (p.caption) {
      return `<div class="post-photo post-text" data-act="post-like-tap" data-id="${p.id}"><div class="post-text-inner">${esc(p.caption)}</div>${burst}</div>`;
    }
    return "";
  }

  function postCard(p) {
    const hasVisual = Boolean(p.videoUrl || p.photoUrl || (p.photoUrls && p.photoUrls.length));
    const cap = p.caption ? `<div class="cap"><strong>${esc(p.author.name)}</strong> ${esc(p.caption)}</div>` : "";
    const ev = p.event
      ? `<button type="button" class="chip soft event-tag" data-act="event" data-id="${esc(p.event.id)}">${esc(p.event.emoji || "")} ${esc(p.event.name)}</button>`
      : "";
    const isMine = p.author.id === (state.me && state.me.id);
    const followBtn = isMine ? "" : (p.author.following
      ? `<button class="btn sm ghost" data-act="unfollow" data-id="${p.author.id}">Following</button>`
      : (p.author.canFollow ? `<button class="btn sm ghost" data-act="follow" data-id="${p.author.id}">Follow</button>` : ""));
    const more = p.author.id === (state.me && state.me.id)
      ? `<button class="icon-btn" data-act="delete-post" data-id="${p.id}" title="Delete" aria-label="Delete">✕</button>`
      : `<button class="icon-btn" data-act="report-post" data-id="${p.id}" title="Report" aria-label="Report">⋯</button>`;
    return `<article class="post">
      <div class="post-hd">
        <button type="button" data-act="open-profile" data-id="${p.author.id}">${avatarEl(p.author.avatar, "av", (p.author.name||"?")[0])}</button>
        <div class="who-block"><button type="button" class="who" data-act="open-profile" data-id="${p.author.id}"><div class="nm">${esc(p.author.name)}</div><div class="un">@${esc(p.author.username)} · ${esc(timeAgo(p.createdAt))}</div></button>${genreRow(p.author, { compact: true, max: 2 })}</div>
        ${followBtn}${more}
      </div>
      ${postMedia(p)}
      <div class="post-actions">
        <button type="button" class="${p.liked ? "loved" : ""}" data-act="toggle-post-like" data-id="${p.id}" aria-label="Like">♥</button>
        <button type="button" data-act="open-comments" data-id="${p.id}" aria-label="Comments">💬</button>
        <button type="button" data-act="share-post" data-id="${p.id}" aria-label="Share post">↗</button>
        <span class="spacer"></span>
      </div>
      <div class="post-body">
        <div class="likes">${p.likeCount} like${p.likeCount === 1 ? "" : "s"} · ${p.commentCount} comment${p.commentCount === 1 ? "" : "s"}</div>
        ${hasVisual || !p.caption ? cap : ""}
        ${ev}
      </div>
    </article>`;
  }

  function viewYou() {
    const p = state.me;
    const soc = state.profile && state.profile.user && state.profile.user.id === p.id ? state.profile : null;
    const posts = (soc && soc.posts) || [];
    const counts = soc && soc.user ? { followerCount: soc.user.followerCount, followingCount: soc.user.followingCount } : {};
    let html = navV2()
      ? header("Profile", `<button type="button" class="icon-btn" data-act="open-settings" aria-label="Settings">⚙︎</button>`)
      : header("You", `<button type="button" class="icon-btn" data-act="share-profile" data-id="${p.id}" aria-label="Share my profile">↗</button>${bellBtn()}<button type="button" class="icon-btn" data-act="open-settings" aria-label="Settings">⚙︎</button>`);
    html += `<div class="scroll pad pf-scroll">`;
    // An active safety check stays pinned to the top; otherwise it lives under Safety & account.
    if (state.safetyCheck) html += safetyEventsCard();
    html += profileCompletenessHtml("you");
    html += profilePreview(p, posts, { isMe: true, counts });
    html += `</div>`;
    return html;
  }

  function inviteSettingsSub(p) {
    if (p && p.ambassador) return "Ambassador";
    const r = state.referral;
    if (r && typeof r.earnedMonths === "number") return hidePurchases() ? r.earnedMonths + " of " + (r.maxMonths || 6) + " invite rewards" : r.earnedMonths + " of " + (r.maxMonths || 6) + " free months";
    return "Share your invite link or code";
  }
  // ---- Friends on Raveheart (Invite screen) ----
  function setFriendState(userId, st) {
    const id = Number(userId);
    ((state.friendSearch && state.friendSearch.people) || []).forEach((p) => { if (Number(p.id) === id) p.state = st; });
    if (state.profileFriend && Number(state.profileFriend.id) === id) state.profileFriend.state = st;
  }
  function friendActionBtn(p) {
    if (p.state === "matched") return `<button type="button" class="btn sm primary" data-act="invite-person-show" data-id="${p.id}">Invite to a show</button>`;
    if (p.state === "pending_in") return `<button type="button" class="btn sm primary" data-act="friend-accept" data-id="${p.id}">Accept</button>`;
    if (p.state === "pending_out") return `<span class="tiny friend-sent">Requested</span>`;
    return `<button type="button" class="btn sm primary" data-act="friend-add" data-id="${p.id}">Add friend</button>`;
  }
  function friendRow(p, actionHtml, sub, wrap) {
    return `<div class="friend-row${wrap ? " wrap" : ""}" data-friend="${p.id}">
      <button type="button" class="friend-main" data-act="open-profile" data-id="${p.id}" aria-label="View ${esc(p.name)}'s profile">${personAvatar(p, "av sm")}
        <span class="grow"><span class="friend-name">${esc(p.name)}${p.age ? ", " + esc(p.age) : ""}</span><span class="tiny friend-sub">${sub != null ? sub : "@" + esc(p.username || "")}</span></span></button>
      <span class="friend-act">${actionHtml}</span></div>`;
  }
  function friendsSectionHtml() {
    const fr = state.friendReqs || { incoming: [], outgoing: [] };
    const fs = state.friendSearch || { q: "", people: [], done: false };
    let html = `<div class="friends-sec" id="friends-on-raveheart"><h2 class="h2 friends-title">Friends on Raveheart</h2>`;
    if ((fr.incoming || []).length) {
      html += `<div class="label">Friend requests</div>` + fr.incoming.map((r) => friendRow(r.from,
        `<button type="button" class="btn sm primary" data-act="friend-accept" data-id="${r.from.id}">Accept</button><button type="button" class="btn sm ghost" data-act="friend-decline" data-id="${r.from.id}">Not now</button>`, undefined, true)).join("");
    }
    html += `<div class="label">Add a friend</div>
      ${window.KandiShowFriends ? KandiShowFriends.friendsButtonsHtml() : ""}
      <div class="row friend-search"><input type="search" data-field="friendSearch" enterkeyhint="search" aria-label="Find a friend" placeholder="Name or exact @username" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" value="${esc(state.drafts.friendSearch || "")}" />
        <button type="button" class="btn sm primary" data-act="friend-search">Search</button></div>`;
    if (state.friendErr) html += `<div class="err">${esc(state.friendErr)}</div>`;
    if (fs.done) {
      html += (fs.people || []).length
        ? `<div class="friend-results">${fs.people.map((p) => friendRow(p, friendActionBtn(p))).join("")}</div>`
        : `<p class="muted friend-none">No one found. Friends have to be added by their exact @username, or from a profile link they share.</p>`;
    } else {
      html += `<p class="tiny friend-hint">Type someone's exact @username to add them. They have to accept before you're friends.</p>`;
    }
    const people = (state.matches || []).filter((m) => m && m.user);
    if (people.length) {
      html += `<div class="label">Your people</div><div class="friend-list">${people.map((m) => friendRow(m.user,
        `<button type="button" class="btn sm primary" data-act="invite-person-show" data-id="${m.user.id}">Invite to a show</button>`,
        esc(matchKindLabel(m.matchKind) || "Match") + " · @" + esc(m.user.username || ""))).join("")}</div>`;
    } else {
      html += `<p class="tiny friend-hint" style="margin-top:12px">${esc((meetCopy().inviteEmpty && meetCopy().inviteEmpty()) || "When you connect with someone, you can invite them to a show here.")}</p>`;
    }
    if ((fr.outgoing || []).length) {
      html += `<div class="label">Requests you sent</div>` + fr.outgoing.map((r) => friendRow(r.to,
        `<button type="button" class="btn sm ghost" data-act="friend-cancel" data-id="${r.to.id}">Cancel</button>`)).join("");
    }
    return html + `</div><div class="label friends-ext">Invite someone who isn't on Raveheart yet</div>`;
  }
  function invitePersonSheetHtml(o) {
    const person = (state.matches || []).map((m) => m.user).find((u) => u && Number(u.id) === Number(o.userId)) || o.person || { name: "them" };
    const shows = pickableEvents();
    const goingFirst = shows.slice().sort((a, b) => Number(Boolean(b.imGoing)) - Number(Boolean(a.imGoing)));
    const sent = o.sent || {};
    const list = goingFirst.slice(0, 40).map((e) => {
      const meta = [showDayLabel(e), e.venue].filter(Boolean).join(" · ");
      const done = sent[String(e.id)];
      return `<button type="button" class="show-opt${done ? " on" : ""}" data-act="invite-person-send" data-id="${esc(e.id)}" ${done ? "disabled" : ""}>
        <span class="show-opt-text"><span class="show-opt-name">${e.emoji ? esc(e.emoji) + " " : ""}${esc(e.name)}${e.imGoing ? ` <span class="tiny">you're going</span>` : ""}</span><span class="show-opt-meta">${esc(meta)}</span></span>
        <span class="tiny">${done ? "Invited" : "Invite"}</span></button>`;
    }).join("");
    return `<div class="sheet-bg"><div class="sheet show-pick" data-stop="1" role="dialog" aria-modal="true" aria-label="Invite ${esc(person.name)} to a show"><div class="grab"></div>
      <div class="show-pick-head"><h2 class="h2">Invite ${esc(person.name)} to a show</h2><button type="button" class="icon-btn" data-act="invite-person-close" aria-label="Close">✕</button></div>
      <p class="muted" style="margin:0 0 8px">Pick a show. They get an invite in your chat and can say they're in.</p>
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      <div class="show-pick-list">${list || `<p class="muted">No upcoming shows are listed right now.</p>`}</div>
      <div class="show-pick-foot"><button type="button" class="btn ghost" data-act="invite-person-close">Done</button></div>
    </div></div>`;
  }
  function viewInvite() {
    const r = state.referral || {};
    const cap = Number(r.maxMonths) || 6;
    const earned = Math.max(0, Math.min(cap, Number(r.earnedMonths) || 0));
    const pct = Math.max(0, Math.min(100, Math.round((earned / cap) * 100)));
    const ios = hidePurchases();
    const code = r.code || "";
    const path = r.path || (code ? "/join/" + code : "");
    const url = path ? (location.origin + path) : "";
    let reward;
    if (ios) {
      reward = "Invite a friend. When they're 18+ and finish their profile with a photo, you each get a free reward. You can earn up to " + cap + ".";
    } else {
      reward = "Invite a friend. When they're 18+ and finish their profile with a photo, you each get 1 free month of Raveheart Plus. You can earn up to " + cap + " free months." + (r.plusUntil && Date.parse(r.plusUntil) > Date.now() ? " Your free Plus runs through " + formatPlusUntil(r.plusUntil) + "." : "");
    }
    const progressLabel = ios ? (earned + " of " + cap + " invite rewards earned") : (earned + " of " + cap + " free months earned");
    if (navV2()) {
      const headline = r.ambassador ? "You're an Ambassador." : (ios ? "Invite friends, you both get a reward." : "Invite friends, you both get a free month.");
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Invite friends</span></div></div>
      <div class="scroll pad">
        ${friendsSectionHtml()}
        <div class="invite-card v2">
          ${r.ambassador ? `<div class="ambassador-badge lg">Ambassador</div>` : ""}
          <h2 class="invite-headline">${esc(headline)}</h2>
          ${r.ambassador ? "" : `<p class="sub">${esc(reward)}</p>`}
          <div class="invite-progress" role="img" aria-label="${esc(progressLabel)}">
            <div class="invite-progress-bar"><span style="width:${pct}%"></span></div>
            <div class="nm" style="margin-top:10px">${esc(progressLabel)}</div>
          </div>
          ${r.error ? `<div class="err">${esc(r.error)}</div>` : ""}
          ${code ? `<div class="invite-code-wrap"><div class="invite-code" aria-label="Your invite code">${esc(code)}</div></div>` : `<p class="muted">Loading your invite…</p>`}
          <button type="button" class="btn primary" style="margin-top:18px" data-act="share-invite" ${code ? "" : "disabled"}>Share invite</button>
          <button type="button" class="btn link-btn" style="margin-top:6px" data-act="copy-invite-code" ${code ? "" : "disabled"}>Copy code</button>
        </div>
      </div></div>`;
    }
    return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Invite friends</span></div></div>
      <div class="scroll pad">
        ${friendsSectionHtml()}
        <div class="invite-card">
          ${r.ambassador ? `<div class="ambassador-badge lg">Ambassador</div>` : ""}
          <p class="sub">${esc(reward)}</p>
          <div class="invite-progress" role="img" aria-label="${esc(progressLabel)}">
            <div class="invite-progress-bar"><span style="width:${pct}%"></span></div>
            <div class="nm" style="margin-top:10px">${esc(progressLabel)}</div>
          </div>
          ${r.error ? `<div class="err">${esc(r.error)}</div>` : ""}
          ${code ? `<div class="invite-code-wrap">
            <div class="label">Your invite code</div>
            <div class="invite-code">${esc(code)}</div>
            <div class="tiny" style="margin-top:8px;word-break:break-all">${esc(url)}</div>
          </div>` : `<p class="muted">Loading your invite…</p>`}
          <button type="button" class="btn primary" style="margin-top:18px" data-act="share-invite" ${code ? "" : "disabled"}>Share invite</button>
          <button type="button" class="btn ghost" style="margin-top:8px" data-act="copy-invite-code" ${code ? "" : "disabled"}>Copy code</button>
        </div>
      </div></div>`;
  }
  function viewAmbassadorNotice() {
    const ios = hidePurchases();
    const until = state.me && state.me.plusUntil;
    const body = ios
      ? "You reached 10 qualifying sign-ups and unlocked the Ambassador reward. The Ambassador badge is on your profile."
      : ("You reached 10 qualifying sign-ups. You now have 12 months of Raveheart Plus" + (until ? " through " + formatPlusUntil(until) : "") + ", and an Ambassador badge on your profile.");
    return `<div class="overlay top-pad"><div class="header"><div class="left"><span style="font-weight:600">You're an Ambassador</span></div></div>
      <div class="scroll pad">
        <div class="invite-card">
          <div class="ambassador-badge lg">Ambassador</div>
          <p class="sub" style="margin-top:12px">${esc(body)}</p>
          <button type="button" class="btn primary" style="margin-top:18px" data-act="dismiss-ambassador-notice">Got it</button>
        </div>
      </div></div>`;
  }
  function settingsBody() {
    const p = state.me || {};
    const plan = p.subscription ? (p.subscription === "vip" ? "Raveheart VIP" : "Raveheart+") : "Free";
    // Static helper lines are hidden in nav v2 (CSS .set-hint); live status lines stay.
    const STATIC_SUBS = new Set(["Name, bio, photos and prompts", "See what other ravers see", "Send your link — it's how people follow you without matching first",
      "Old links you've sent stop working", "Form a crew or join one", "Swap a digital bracelet when you meet", "Report violence, a scam, or anyone who broke the rules",
      "Online dating safety, hotlines, and how we handle reports", "Pick someone to look out for you at a show", "View plans", "Review reports: dismiss, warn, or ban",
      "Approve or reject selfie checks", "Top referrers", "Add, edit, or approve set times", "Used for account recovery and password resets", "Take a live selfie so people know you're real",
      "Share your invite link or code", "View your plan", "View plans or manage your membership", "View your founding status", "Likes, friends, dates, comments and follows"]);
    const row = (act, label, sub, extra) => `<button type="button" class="set-row" data-act="${act}" ${extra || ""}><div class="grow"><div>${label}</div>${sub ? `<div class="tiny${STATIC_SUBS.has(sub) || (meetCopy().activitySub && sub === meetCopy().activitySub()) ? " set-hint" : ""}">${sub}</div>` : ""}</div><span aria-hidden="true">›</span></button>`;
    const billingFlags = p.billing || {};
    const cap = (state.founding && state.founding.cap) || 3000;
    let plusRow;
    if (hidePurchases()) {
      plusRow = "";
    } else if (p.isFounder) {
      plusRow = row("upgrade", foundingStatusLine(p, cap), (p.plusUntil && Date.parse(p.plusUntil) > Date.now()) ? "On through " + formatPlusUntil(p.plusUntil) : "View your founding status", 'data-reason="upgrade"');
    } else if (isPlus() && billingFlags.managed) {
      plusRow = row("upgrade", plan + " is on", "View plans or manage your membership", 'data-reason="upgrade"');
    } else if (isPlus()) {
      plusRow = row("upgrade", plan + " is on", "View your plan", 'data-reason="upgrade"');
    } else {
      plusRow = row("upgrade", "Upgrade to Raveheart Plus", "View plans", 'data-reason="upgrade"');
    }
    const LEGAL_LINKS = `<a class="set-row" href="/privacy"><div class="grow">Privacy policy</div><span aria-hidden="true">›</span></a>
        <a class="set-row" href="/terms"><div class="grow">Terms of service</div><span aria-hidden="true">›</span></a>
        <a class="set-row" href="/acceptable-use"><div class="grow">Acceptable use</div><span aria-hidden="true">›</span></a>
        ${hidePurchases() ? "" : `<a class="set-row" href="/pricing"><div class="grow">Pricing</div><span aria-hidden="true">›</span></a>`}
        <a class="set-row" href="/refund-policy"><div class="grow">Refund policy</div><span aria-hidden="true">›</span></a>
        <a class="set-row" href="/law-enforcement"><div class="grow">Law enforcement protocols</div><span aria-hidden="true">›</span></a>
        <a class="set-row" href="/contact"><div class="grow">Contact</div><span aria-hidden="true">›</span></a>
        <a class="set-row" href="/support"><div class="grow">Support</div><span aria-hidden="true">›</span></a>`;
    let html = `<div class="label">Account</div><div class="set-group">
        ${row("edit-profile", "Edit profile", "Name, bio, photos and prompts")}
        ${row("preview-profile", "Preview my profile", "See what other ravers see")}
        ${row("share-profile", "Share my profile", "Send your link — it's how people follow you without matching first", `data-id="${p.id}"`)}
        <div class="set-row static"><div class="grow"><div>Allow follows from my share link</div><div class="tiny set-hint">Off: your link stops letting new people follow you. Matches can still follow.</div></div>
          <button type="button" class="toggle${p.allowLinkFollows !== false ? " on" : ""}" data-act="toggle-share-follow" aria-pressed="${p.allowLinkFollows !== false ? "true" : "false"}" aria-label="Allow follows from my share link"><i></i></button></div>
        ${row("share-reset", "Reset my share link", "Old links you've sent stop working")}
        <div class="set-row static"><div class="grow"><div>Username</div><div class="tiny">@${esc(p.username || "")}</div></div></div>
        ${row("open-email", p.email ? "Email" : "Add your email", p.email ? esc(p.email) + (p.emailVerified ? " · Verified" : (p.emailVerificationOn ? " · Not verified yet" : "")) : "Used for account recovery and password resets")}
      </div>
      ${plusRow ? `<div class="label">Subscription</div><div class="set-group">
        ${plusRow}
        ${!hidePurchases() && (billingFlags.cancelable || billingFlags.cancelAtPeriodEnd) ? row("open-membership", "Membership", billingFlags.cancelAtPeriodEnd ? "Canceled · access ends " + esc(formatPlusUntil(billingFlags.periodEnd)) : "Renewal, cancel anytime", 'data-testid="membership-row"') : ""}
      </div>` : ""}
      <div class="label">Community</div><div class="set-group">
        ${row("open-invite", "Invite friends", inviteSettingsSub(p))}
        ${row("open-groups", "Rave Groups", "Form a crew or join one")}
        ${row("trade-open", "PLUR Trade", "Swap a digital bracelet when you meet")}
      </div>
      <div class="label">Notifications</div><div class="set-group">
        ${row("open-notifs", "Activity", (meetCopy().activitySub && meetCopy().activitySub()) || "Likes, friends, dates, comments and follows")}
        ${!pushApi() && isIosBrowserTab() ? `<div class="set-row static" data-testid="a2hs-hint"><div class="grow"><div>Get notifications</div><div class="tiny set-hint">Add Raveheart to your Home Screen (Share, then Add to Home Screen) and open it from there.</div></div></div>` : ""}
        ${pushApi() ? `<div class="set-row static"><div class="grow"><div>Push notifications</div><div class="tiny set-hint">New messages, matches and likes on this ${pushPlugin() ? "phone" : "device"}</div></div>
          <button type="button" class="toggle${p.pushEnabled !== false ? " on" : ""}" data-act="toggle-push" aria-pressed="${p.pushEnabled !== false ? "true" : "false"}" aria-label="Push notifications"><i></i></button></div>` : ""}
      </div>
      <div class="label">Safety &amp; privacy</div><div class="set-group">
        ${row("open-misconduct", "Report misconduct", "Report violence, a scam, or anyone who broke the rules")}
        ${row("open-safety-tips", "Safety tips", "Online dating safety, hotlines, and how we handle reports")}
        <a class="set-row" href="/report-image" data-testid="nc-image-settings"><div class="grow"><div>Report an image shared without consent</div><div class="tiny set-hint">Shared without consent? We remove it within 48 hours.</div></div><span aria-hidden="true">›</span></a>
        ${row("open-safety", state.safetyCheck ? "Safety Buddy is on" : "Safety Buddy", state.safetyCheck ? "Tap I'm good, or tell them you made it home" : "Pick someone to look out for you at a show")}
        ${row("open-get-verified", p.verified ? "You're verified" : "Get verified", p.verified ? "Selfie-verified badge is on your profile" : (p.verificationStatus === "pending" ? "Selfie submitted — we're reviewing it" : (p.verificationStatus === "stale" ? "Your main photo changed — verify again" : "Take a live selfie so people know you're real")))}
        ${p.isAdmin ? row("open-admin-reports", "Reports queue", "Review reports: dismiss, warn, or ban") : ""}
        ${p.isAdmin ? row("open-admin-access", "Invite-only access", "Invite links, approve or revoke people") : ""}
        ${p.isAdmin ? row("open-admin-verify", "Review verifications", "Approve or reject selfie checks") : ""}
        ${p.isAdmin ? row("open-admin-invites", "Invite leaderboard", "Top referrers") : ""}
        ${p.isAdmin ? row("open-admin-lineups", "Show lineups", "Re-sync artists from listings") : ""}
        <div class="set-row static"><div class="grow"><div>Show upcoming shows on my profile</div><div class="tiny set-hint">Turn off to keep your RSVPs private.</div></div>
          <button type="button" class="toggle${p.showUpcoming !== false ? " on" : ""}" data-act="toggle-show-upcoming" aria-pressed="${p.showUpcoming !== false ? "true" : "false"}" aria-label="Show upcoming shows on my profile"><i></i></button></div>
        <div class="set-row static"><div class="grow"><div>Hide the sets I'm catching</div><div class="tiny set-hint">Turn on to keep your starred sets private. You can still star them for yourself.</div></div>
          <button type="button" class="toggle${p.hideSets ? " on" : ""}" data-act="toggle-hide-sets" aria-pressed="${p.hideSets ? "true" : "false"}" aria-label="Hide the sets I'm catching"><i></i></button></div>
        ${(state.blocked || []).length ? state.blocked.map((b) => `<div class="set-row static"><div class="grow">Blocked: ${esc(b.name)}</div><button type="button" class="btn sm ghost" data-act="unblock" data-id="${b.id}">Unblock</button></div>`).join("") : `<div class="set-row static"><div class="grow"><div>Blocked people</div><div class="tiny">No one blocked</div></div></div>`}
        ${(state.blocked || []).length ? `<div class="tiny set-hint" style="margin:-4px 0 8px 4px">Blocked people can't see your profile or message you. Tap Unblock to undo.</div>` : ""}
        <div class="blocked-contacts" data-testid="blocked-contacts">
          <div class="label" style="margin:12px 0 6px 4px">Block contacts</div>
          <p class="tiny set-hint" style="margin:0 0 8px 4px">Block someone you know by their phone number or email, even if they don't have an account yet. We only save a scrambled code and a masked label, never the number or email itself. If they join or are already here with that email, you won't see each other in Discover, Likes, or search.</p>
          <div class="row" style="gap:8px"><input data-field="blockedContactInput" aria-label="Phone number or email to block" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Phone number or email" value="${esc(state.drafts.blockedContactInput || "")}" />
            <button type="button" class="btn sm primary" data-act="blocked-contact-add">Block</button></div>
          ${state.blockedContactErr ? `<div class="err" style="margin-top:6px">${esc(state.blockedContactErr)}</div>` : ""}
          ${(state.blockedContacts || []).length ? (state.blockedContacts || []).map((c) => `<div class="set-row static"><div class="grow">Blocked ${c.kind === "phone" ? "phone" : "email"}: ${esc(c.label)}</div><button type="button" class="btn sm ghost" data-act="blocked-contact-remove" data-id="${c.id}">Remove</button></div>`).join("") : `<p class="tiny set-hint" style="margin:8px 0 0 4px">No blocked contacts</p>`}
        </div>
        <div class="set-row static"><div class="grow"><div>Read receipts</div><div class="tiny set-hint">When you and the other person both have this on, you each see "Read" under your latest message once it's been opened. Turning it off also hides theirs from you.</div></div>
          <button type="button" class="toggle${readReceiptsOn() ? " on" : ""}" data-act="toggle-read-receipts" aria-pressed="${readReceiptsOn() ? "true" : "false"}" aria-label="Read receipts" data-testid="read-receipts-toggle"><i></i></button></div>
        ${navV2() ? `<details class="set-legal"><summary class="set-row"><div class="grow">Legal &amp; support</div><span aria-hidden="true">›</span></summary>${LEGAL_LINKS}</details>` : LEGAL_LINKS}
      </div>
      <div class="notice warn" style="margin-bottom:18px"><strong>Consent first.</strong> Ask, wait for a yes, and look out for each other. You never owe anyone a dance or a meetup.</div>`;
    html += iosTip();
    html += `<div class="set-group" style="margin-top:18px">
        ${row("ask-logout", "Log out", "")}
        <button type="button" class="set-row danger-row" data-act="delete-account"><div class="grow">Delete account</div><span aria-hidden="true">›</span></button>
      </div>
      <p class="tiny" style="text-align:center;margin-top:16px">${appVersionLabel()}</p>`;

    return html;
  }

  function clearPostFiles() {
    (state.drafts.postFiles || []).forEach((f) => { try { URL.revokeObjectURL(f.url); } catch (_) {} });
    state.drafts.postFiles = [];
  }
  function postGallery(p, burst) {
    const urls = (p.photoUrls && p.photoUrls.length) ? p.photoUrls : (p.photoUrl ? [p.photoUrl] : []);
    if (!urls.length) return "";
    if (urls.length <= 1) {
      return `<div class="post-photo" ${lazyBg(urls[0], 1280)} data-act="post-like-tap" data-id="${p.id}" role="img" aria-label="Photo by ${esc(p.author.name)}. Double-tap to like.">${burst || ""}</div>`;
    }
    return `<div class="post-carousel-wrap"><div class="post-carousel" data-act="post-like-tap" data-id="${p.id}">
      ${urls.map((u, i) => `<div class="post-photo slide" ${lazyBg(u, 1280)} role="img" aria-label="Photo ${i + 1} of ${urls.length} by ${esc(p.author.name)}"></div>`).join("")}
      </div>${burst || ""}<span class="carousel-count">1/${urls.length}</span></div>`;
  }


  function editChipRow(label, items, selected, act, single) {
    const sel = selected == null ? "" : selected;
    const isOn = (id) => single ? String(sel) === String(id) : (Array.isArray(sel) && sel.includes(id));
    const chips = items.map((it) => {
      const id = typeof it === "string" ? it : it.id;
      const lab = typeof it === "string" ? it : it.label;
      return `<button type="button" class="chip${isOn(id) ? " on" : ""}" data-act="${act}" data-id="${esc(id)}">${esc(lab)}</button>`;
    }).join("");
    return `<div class="label" style="margin-top:14px">${esc(label)}</div><div class="chips">${chips}</div>`;
  }

  // ---- Profile completeness meter (Priority 2) ----
  function profileCompleteness(me) {
    me = me || {};
    const media = mediaOf(me).filter((m) => m && (m.url || m.poster || typeof m === "string"));
    const shows = (Array.isArray(me.upcomingShows) && me.upcomingShows.length) || (Array.isArray(me.events) && me.events.length);
    const items = [
      { key: "photo", done: media.length >= 1, nudge: "Add a profile photo", act: "ie-open", id: "photos", weight: 20 },
      { key: "photo2", done: media.length >= 2, nudge: "Add a 2nd photo", act: "ie-open", id: "photos", weight: 10 },
      { key: "bio", done: Boolean(String(me.bio || "").trim()), nudge: "Write a short bio", act: "ie-open", id: "bio", weight: 15 },
      { key: "prompts", done: (me.prompts || []).some((pr) => pr && pr.a), nudge: "Answer a prompt", act: "ie-open", id: "prompts", weight: 15 },
      { key: "genres", done: (me.vibes || me.genres || []).length > 0, nudge: "Add your favorite genres", act: "ie-open", id: "genres", weight: 15 },
      { key: "shows", done: Boolean(shows), nudge: "Add a show you're going to", act: "ie-open", id: "shows", weight: 10 },
      { key: "verified", done: Boolean(me.verified), nudge: "Get verified with a selfie", act: "open-get-verified", id: "", weight: 15 },
    ];
    const total = items.reduce((n, i) => n + i.weight, 0);
    const got = items.reduce((n, i) => n + (i.done ? i.weight : 0), 0);
    return { percent: Math.round((got / total) * 100), items, missing: items.filter((i) => !i.done) };
  }
  function profileCompletenessHtml(where) {
    if (!state.me) return "";
    const c = profileCompleteness(state.me);
    if (c.percent >= 100) return "";
    const nudges = c.missing.slice(0, 3).map((i) => `<button type="button" class="chip pc-nudge" data-act="pc-nudge" data-id="${esc(i.key)}" data-where="${esc(where || "")}">${esc(i.nudge)}</button>`).join("");
    return `<section class="pc-meter" data-testid="profile-completeness" aria-label="Profile ${c.percent}% complete">
      <div class="pc-head"><span class="pc-title">Profile strength</span><span class="pc-pct">${c.percent}%</span></div>
      <div class="pc-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${c.percent}"><div class="pc-fill" style="width:${c.percent}%"></div></div>
      <div class="chips pc-nudges">${nudges}</div>
    </section>`;
  }

  function editProfileForm() {
    const me = state.me || { photos: [] };
    const d = state.editDraft || { gender: "", pronouns: "", sex: "", interestedIn: [], vibes: [], looking: [], hobbies: [], kandiTrades: "" };
    const ft = state.drafts.editHeightFt || "";
    const inn = state.drafts.editHeightIn || "";
    const ftOpts = ["", "4", "5", "6", "7"].map((v) => `<option value="${v}"${ft === v ? " selected" : ""}>${v ? v + " ft" : "—"}</option>`).join("");
    const inOpts = [""].concat(["0","1","2","3","4","5","6","7","8","9","10","11"]).map((v) => `<option value="${v}"${inn === v ? " selected" : ""}>${v === "" ? "—" : v + " in"}</option>`).join("");
    const hobbySet = Array.from(new Set(HOBBIES.concat(d.hobbies || [])));
    const customHobbies = (d.hobbies || []).filter((h) => !HOBBIES.includes(h));
    let tunes = "";
    for (let i = 0; i < MAX_TUNES; i++) {
      tunes += `<input data-field="editTune${i}" type="url" inputmode="url" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="Paste a Spotify, SoundCloud, or Apple Music link" value="${esc(state.drafts["editTune" + i] || "")}" style="margin-top:8px" />`;
    }
    const sec = (title, hint, body) => `<section class="ef-sec"><h3 class="ef-title">${title}</h3>${hint ? `<p class="tiny ef-hint">${hint}</p>` : ""}${body}</section>`;
    const photosSec = sec("Photos &amp; video", "", `<div style="display:flex;justify-content:center;margin:4px 0 16px">${profileAvatarEditor(me)}</div>${photoEditor(mediaOf(me))}`);
    const basicsSec = sec("Basics", "", `
      <div class="label">Name</div>
      <input data-field="editName" placeholder="Name" value="${esc(state.drafts.editName || "")}" />
      <div class="label" style="margin-top:12px">Age (18+)</div>
      <input data-field="editAge" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="2" placeholder="Age" value="${esc(state.drafts.editAge || "")}" />
      <div class="label" style="margin-top:12px">Birthday</div>
      <input data-field="editDob" type="date" value="${esc(state.drafts.editDob || "")}" />
      <p class="tiny">Used to confirm you're 18+.</p>
      <div class="label" style="margin-top:12px">Home city<span class="utah-hint" data-testid="utah-hint">Utah only</span></div>
      ${cityPickerHtml("edit")}
      <div class="label" style="margin-top:12px">Bio</div>
      <textarea data-field="editBio" placeholder="A little about you...">${esc(state.drafts.editBio || "")}</textarea>`);
    const aboutSec = sec("About you", "", `
      ${editChipRow("Gender", GENDERS, d.gender, "edit-set-gender", true)}
      ${editChipRow("Pronouns", PRONOUNS.map((x) => ({ id: x, label: x })), d.pronouns, "edit-set-pronouns", true)}
      <div class="label" style="margin-top:14px">Height</div>
      <div class="row height-row"><select data-field="editHeightFt" aria-label="Height in feet">${ftOpts}</select>
        <select data-field="editHeightIn" aria-label="Height in inches">${inOpts}</select></div>
      <div class="label" style="margin-top:14px">Genre badges <span class="tiny">(${(d.vibes || []).length}/${MAX_GENRES})</span></div>
      <p class="tiny" style="margin-bottom:8px">Pick up to ${MAX_GENRES}. These show on your profile, in Discover, and next to your name on posts.</p>
      <div class="chips">${genreCatalog().map((g) =>
        `<button type="button" class="chip genre-pick g-${esc(g.id)}${(d.vibes || []).includes(g.id) ? " on" : ""}" data-act="edit-toggle-vibe" data-id="${esc(g.id)}">${esc(g.name)}</button>`
      ).join("")}</div>
      <div class="label" style="margin-top:14px">Hobbies</div>
      <div class="chips">${hobbySet.map((h) => `<button type="button" class="chip${(d.hobbies || []).includes(h) ? " on" : ""}" data-act="edit-toggle-hobby" data-id="${esc(h)}">${esc(h)}</button>`).join("")}</div>
      <div class="row" style="margin-top:8px"><input data-field="editCustomHobby" placeholder="Add your own hobby" value="${esc(state.drafts.editCustomHobby || "")}" />
        <button type="button" class="btn sm ghost" data-act="edit-add-hobby">Add</button></div>
      ${customHobbies.length ? `<p class="tiny" style="margin-top:6px">Custom: ${customHobbies.map(esc).join(", ")}</p>` : ""}`);
    const lookingSec = sec("Who you want to meet", "", `
      <div class="label">Looking for</div>
      <div class="chips">${MEET_INTENTS.map((v) =>
        `<button type="button" class="chip${(d.meetIntent || "both") === v.id ? " on" : ""}" data-act="edit-set-meet-intent" data-id="${v.id}">${esc(v.label)}</button>`
      ).join("")}</div>
      <p class="tiny" style="margin:4px 0 10px">Friends mode ignores gender preferences. Dating mode still uses them.</p>
      ${editChipRow("Interested in", INTERESTED_IN, d.interestedIn, "edit-toggle-interested", false)}
      ${editChipRow("Open to", LOOKING, d.looking, "edit-toggle-look", false)}`);
    const musicSec = sec("Music", "", `
      <div class="label">Favorite artists / DJs</div>
      <input data-field="editFavoriteArtists" placeholder="Who do you play on repeat?" value="${esc(state.drafts.editFavoriteArtists || "")}" />
      ${editSongPicker()}
      ${editArtistPicker()}
      <div class="label" style="margin-top:18px">My Tunes</div>
      <p class="tiny">Paste up to 5 links from Spotify, SoundCloud, or Apple Music — tracks, playlists, or albums. We'll show a player on your profile.</p>
      ${tunes}`);
    const showsSec = sec("Shows", "", `
      <div class="label">Shows I'm going to</div>
      <p class="tiny" style="margin-bottom:6px">Saves right away. These show as Upcoming shows on your profile.</p>
      ${showPickerField("edit")}
      <div class="label" style="margin-top:12px">Favorite festival or show</div>
      <input data-field="editFavoriteFestival" placeholder="e.g. Das Energi, CRSSD" value="${esc(state.drafts.editFavoriteFestival || "")}" />
      <div class="label" style="margin-top:12px">Favorite venue</div>
      <input data-field="editFavoriteVenue" placeholder="e.g. The Great Saltair, Soundwell" value="${esc(state.drafts.editFavoriteVenue || "")}" />
      <div class="label" style="margin-top:12px">Favorite hangout</div>
      <input data-field="editFavoriteHangout" placeholder="Where do you post up?" value="${esc(state.drafts.editFavoriteHangout || "")}" />`);
    const raveSec = sec("Rave life", "", `
      ${editChipRow("Kandi trades", KANDI_TRADES, d.kandiTrades, "edit-set-trades", true)}
      <div class="label" style="margin-top:12px">Rave totem</div>
      <input data-field="editRaveTotem" placeholder="How do people find you in the crowd?" value="${esc(state.drafts.editRaveTotem || "")}" />
      <div class="label" style="margin-top:12px">Years raving</div>
      <input data-field="editYearsRaving" placeholder="e.g. 6" value="${esc(state.drafts.editYearsRaving || "")}" />`);
    const socialsSec = sec("Socials (optional)", "Show Instagram and Spotify buttons on your profile and Discover card. Facebook is optional too. We don't import Instagram photos or connect to Spotify.", `
      <input data-field="editInstagram" aria-label="Instagram handle" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="120" placeholder="Instagram @handle or link" value="${esc(state.drafts.editInstagram || "")}" />
      <input data-field="editSpotify" aria-label="Spotify profile" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" placeholder="Spotify profile URL or spotify:user:…" value="${esc(state.drafts.editSpotify || "")}" style="margin-top:8px" />
      <input data-field="editFacebook" aria-label="Facebook profile" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="200" placeholder="Facebook username or profile link" value="${esc(state.drafts.editFacebook || "")}" style="margin-top:8px" />`);
    return `<div class="ef-page">${profileCompletenessHtml("edit")}${photosSec}${basicsSec}${aboutSec}${lookingSec}${musicSec}${showsSec}${raveSec}${socialsSec}
      ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
      <div class="edit-preview-actions">
        <button type="button" class="btn ghost" data-act="preview-profile">Preview</button>
        <button type="button" class="btn primary" data-act="save-profile">Save</button>
      </div>
      <div style="height:24px"></div></div>`;
  }

  function composerMediaPreview() {
    const media = state.composerMedia || { photos: [], video: null, previews: [] };
    if (media.video) {
      const src = (media.previews && media.previews[0]) || "";
      const videoUrl = media.videoUrl || "";
      return `<div class="composer-preview-wrap">
        <video class="composer-video" ${videoUrl ? `src="${esc(videoUrl)}"` : ""} ${src ? `poster="${esc(src)}"` : ""} playsinline webkit-playsinline controls preload="metadata"></video>
        ${media.prep ? `<div class="video-prep tiny${media.prep.phase === "error" ? " err" : ""}" role="status" aria-live="polite">${esc(videoPrepText(media.prep))}</div>` : ""}
        <button type="button" class="btn sm ghost" data-act="clear-composer-media">Remove video</button>
      </div>`;
    }
    if (media.photos && media.photos.length) {
      return `<div class="composer-preview-wrap"><div class="composer-thumbs">` + media.photos.map((file, i) => {
        const src = (media.previews && media.previews[i]) || "";
        return `<div class="composer-thumb" style="background-image:url('${esc(src)}')"><button type="button" class="slot-x" data-act="remove-composer-photo" data-i="${i}" aria-label="Remove photo">×</button></div>`;
      }).join("") + `</div>
        <button type="button" class="btn sm ghost" data-act="clear-composer-media">Remove photos</button></div>`;
    }
    return `<p class="muted" style="margin-top:8px">Add photos or one video (up to 60 seconds, any size). Caption and a rave tag are optional — same as a regular feed post.</p>`;
  }

  function composerView() {
    const photo = hiddenFileInput("post-photos", "Add photos", { accept: "image/*", multiple: true });
    const video = hiddenFileInput("post-video", "Add a short video", { accept: "video/*,video/mp4,video/quicktime,.mov,.mp4,.m4v" });
    return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Cancel">✕</button><span style="font-weight:600">New post</span></div>
      <div class="right"><button type="button" class="btn sm primary" data-act="submit-post">Post</button></div></div>
      <div class="scroll pad">
        <textarea data-field="caption" placeholder="Write a caption..." style="margin-top:8px;min-height:96px">${esc(state.drafts.caption || "")}</textarea>
        ${composerMediaPreview()}
        <div class="composer-add">
          ${photo.input}<label class="btn sm ghost" for="${photo.id}">Add photos</label>
          ${video.input}<label class="btn sm ghost" for="${video.id}">Add video</label>
        </div>
        <div class="label" style="margin-top:16px">Tag a rave or concert (optional)</div>
        ${showPickerField("post")}
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        <div style="height:28px"></div>
      </div></div>`;
  }

  function parseMusicLink(raw) {
    const input = String(raw || "").trim();
    const uri = input.match(/^spotify:(track|album|playlist|episode|show):([A-Za-z0-9]+)$/i);
    const parsed = parseTuneUrl(uri ? ("https://open.spotify.com/" + uri[1].toLowerCase() + "/" + uri[2]) : input);
    if (!parsed) return null;
    return { provider: parsed.source, source: parsed.source, kind: parsed.kind, url: parsed.url, embedUrl: parsed.embedUrl };
  }
  function formatDur(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  }
  function isChatStack(type) {
    return type === "chat" || type === "meetSpot" || type === "chatMusic" || type === "chatDisappear";
  }
  function showInviteCard(m, mine) {
    const inv = m.showInvite || {};
    const place = [inv.venue, inv.city].filter(Boolean).join(" · ");
    const status = inv.status || "pending";
    const canRespond = !mine && status === "pending";
    let actions = "";
    if (canRespond) {
      actions = `<div class="invite-actions">
        <button type="button" class="btn sm primary" data-act="show-invite-respond" data-id="${m.id}" data-answer="in">I'm in</button>
        <button type="button" class="btn sm ghost" data-act="show-invite-respond" data-id="${m.id}" data-answer="out">Maybe not</button>
      </div>`;
    } else if (status === "in") {
      actions = `<div class="tiny invite-status">${mine ? "They're in" : "You're going"}</div>`;
    } else if (status === "out") {
      actions = `<div class="tiny invite-status">${mine ? "They passed" : "Maybe not"}</div>`;
    } else if (mine) {
      actions = `<div class="tiny invite-status">Waiting for a reply</div>`;
    }
    return `<button type="button" class="invite-card-hit" data-act="event" data-id="${esc(inv.eventId || "")}">
        <div class="invite-card-name">${inv.emoji ? esc(inv.emoji) + " " : ""}${esc(inv.name || "Show")}</div>
        ${inv.date ? `<div class="tiny">${esc(inv.date)}</div>` : ""}
        ${place ? `<div class="tiny">${esc(place)}</div>` : ""}
      </button>${actions}`;
  }
  function lastPreview(m) {
    if (!m) return (meetCopy().listPreview && meetCopy().listPreview("")) || "Say hi.";
    if (m.preview) return m.preview;
    const typ = m.attachType;
    if (typ === "voice") return "🎤 Voice message";
    if (typ === "photo") return "📷 Photo";
    if (typ === "video") return "🎬 Video";
    if (typ === "music") return "🎵 Music";
    if (typ === "show_invite") return (m.preview || (m.showInvite && ("📩 " + m.showInvite.name)) || "📩 Show invite");
    return m.text || "";
  }
  function waveHtml(peaks, duration) {
    const bars = (peaks && peaks.length) ? peaks : Array.from({ length: 24 }, (_, i) => 20 + Math.round(40 * Math.abs(Math.sin(i * 0.7 + (duration || 1)))));
    return `<span class="voice-wave" aria-hidden="true">${bars.map((h) => `<i style="height:${Math.max(4, Math.min(100, Number(h) || 8))}%"></i>`).join("")}</span>`;
  }
  function chatBubbleSig(m) {
    const inv = m.showInvite || {};
    return String(m.id) + "|" + (m.readAt || "") + "|" + (m.attachType || "") + "|" + (inv.status || "") + "|" + (m.text || "") + "|" + (m.mediaUrl || "") + "|" + (m.posterUrl || "") + "|" + ((m.music && (m.music.embedUrl || m.music.url)) || "");
  }
  function chatEmptyHint() {
    const p = state.chatWith;
    const m = p && matchForUser(p.id);
    const kind = m && m.matchKind;
    const text = (meetCopy().chatEmpty && meetCopy().chatEmpty(kind)) || (isFriendKind(kind) ? "You're friends now. Say hi." : (kind === "date" ? "You matched for dating. Say hi." : "You matched on Raveheart. Say hi."));
    return `<div class="tiny chat-empty" style="text-align:center">${esc(text)}</div>`;
  }
  function syncChatLog(opts) {
    const log = document.querySelector(".chat-log");
    if (!log || !isChatOpen()) return false;
    const want = state.chat || [];
    const have = new Map();
    Array.from(log.children).forEach((n) => {
      const id = n.getAttribute("data-msg");
      if (id) have.set(String(id), n);
      else n.remove();
    });
    const keep = new Set(want.map((m) => String(m.id)));
    have.forEach((n, id) => { if (!keep.has(id)) { n.remove(); have.delete(id); } });
    let next = log.firstElementChild;
    for (let i = 0; i < want.length; i++) {
      const m = want[i];
      const id = String(m.id);
      const sig = chatBubbleSig(m);
      let node = have.get(id);
      if (!node || node.getAttribute("data-sig") !== sig) {
        const wrap = document.createElement("div");
        wrap.innerHTML = chatBubble(m);
        const fresh = wrap.firstElementChild;
        if (!fresh) continue;
        if (node) {
          if (next === node) next = node.nextElementSibling;
          node.replaceWith(fresh);
        }
        node = fresh;
        have.set(id, node);
      }
      if (node.parentNode !== log || node !== next) log.insertBefore(node, next || null);
      next = node.nextElementSibling;
    }
    if (!want.length && !log.querySelector(".chat-empty")) log.innerHTML = chatEmptyHint();
    if (opts && opts.scroll) scrollChatToEnd();
    return true;
  }
  function latestMineMessageId() {
    const meId = Number(state.me && state.me.id);
    let latest = 0;
    for (const m of state.chat || []) {
      if (Number(m.fromId) === meId && m.attachType !== "system" && Number(m.id) > latest) latest = Number(m.id);
    }
    return latest;
  }

  function refreshOpenChat(opts) {
    if (isChatOpen() && document.querySelector(".chat-log") && syncChatLog(opts)) return true;
    // Never replace the composer node while the person is typing.
    if (chatComposerFocused()) return false;
    render();
    if (opts && opts.scroll) scrollChatToEnd();
    return false;
  }
  function clearChatDraft() {
    state.drafts.chat = "";
    const input = document.querySelector('[data-field="chat"]');
    if (input) input.value = "";
  }
  function crewMsgHtml(m) {
    return `<div class="crew-msg${Number(m.fromId) === Number(state.me.id) ? " me" : ""}" data-crew-msg="${m.id}">
            <div class="tiny">${esc((m.from && m.from.name) || (Number(m.fromId) === Number(state.me.id) ? "You" : "Member"))} · ${esc(timeAgo(m.at))}${Number(m.fromId) !== Number(state.me.id) && m.fromId ? ` · <button type="button" class="tiny crew-report" data-act="report" data-id="${Number(m.fromId)}" aria-label="Report this message">Report</button>` : ""}</div>
            <div>${esc(m.text)}</div>
            ${m.flagged && Number(m.fromId) !== Number(state.me.id) && m.fromId ? abusePromptHtml("crew", m.id, m.fromId) : ""}
            ${m.nudge && Number(m.fromId) !== Number(state.me.id) && m.fromId ? nudgePromptHtml("crew", m.id, m.fromId, m.nudge) : ""}
          </div>`;
  }
  function appendCrewMessage(row) {
    const log = document.querySelector(".crew-chat");
    if (!log) return false;
    const empty = log.querySelector(".muted");
    if (empty && !log.querySelector(".crew-msg")) empty.remove();
    if (row && row.id && log.querySelector('[data-crew-msg="' + row.id + '"]')) return true;
    const wrap = document.createElement("div");
    wrap.innerHTML = crewMsgHtml(row);
    if (wrap.firstElementChild) log.appendChild(wrap.firstElementChild);
    log.scrollTop = log.scrollHeight;
    return true;
  }
  function chatBubble(m) {
    const mine = Number(m.fromId) === Number(state.me.id);
    const typ = m.attachType || "";
    const sig = esc(chatBubbleSig(m));
    if (typ === "system") return `<div class="bubble sys" data-msg="${m.id}" data-sig="${sig}">${esc(m.text)}</div>`;
    const side = mine ? "me" : "them";
    let inner = "";
    if (typ === "voice") {
      inner = `<div class="voice-row">
        <button type="button" class="voice-play" data-act="play-voice" data-id="${m.id}" aria-label="Play voice message">▶</button>
        ${waveHtml(m.waveform, m.duration)}
        <span class="voice-dur">${esc(formatDur(m.duration))}</span>
      </div>
      <audio data-voice-id="${m.id}" src="${esc(m.mediaUrl || "")}" preload="none" playsinline webkit-playsinline></audio>`;
    } else if (typ === "photo") {
      inner = `<button type="button" class="chat-media-btn" data-act="open-chat-media" data-id="${m.id}" aria-label="View photo">
        <img class="chat-photo" src="${esc(thumbUrl(m.mediaUrl || ""))}" alt="" width="240" height="320" loading="lazy" decoding="async">
      </button>${m.text ? `<div class="bubble-cap">${esc(m.text)}</div>` : ""}`;
    } else if (typ === "video") {
      inner = `<video class="chat-video" src="${esc(mediaUrl(m.mediaUrl || ""))}" width="240" height="320" ${m.posterUrl ? `poster="${esc(thumbUrl(m.posterUrl))}"` : ""} playsinline webkit-playsinline controls preload="metadata"></video>${m.text ? `<div class="bubble-cap">${esc(m.text)}</div>` : ""}`;
    } else if (typ === "music" && m.music && m.music.embedUrl) {
      const prov = m.music.source || m.music.provider || "spotify";
      const hgt = (typeof tuneFrameHeight === "function") ? tuneFrameHeight(m.music) : 152;
      inner = `<div class="chat-music ${esc(prov)}"><iframe src="${esc(m.music.embedUrl)}" width="280" height="${hgt}" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy" title="Music" style="height:${hgt}px"></iframe></div>${m.text ? `<div class="bubble-cap">${esc(m.text)}</div>` : ""}`;
    } else if (typ === "show_invite" && m.showInvite) {
      inner = showInviteCard(m, mine);
    } else {
      inner = esc(m.text);
    }
    const opened = mine && m.disappear && m.readAt ? `<div class="bubble-meta">Opened</div>` : (mine && m.disappear && !m.readAt ? `<div class="bubble-meta">Sent</div>` : "");
    const readLabel = mine && !m.disappear && m.readAt && m.id && state.chatReadReceipts !== false && readReceiptsOn() && Number(m.id) === latestMineMessageId() ? `<div class="bubble-meta read-receipt" data-testid="read-receipt">Read</div>` : "";
    const flag = !mine && m.id && typ !== "show_invite" ? `<button type="button" class="bubble-flag" data-act="report-msg" data-id="${m.id}" aria-label="Report this message">Report</button>` : "";
    const bother = !mine && m.id && m.flagged ? abusePromptHtml("chat", m.id, m.fromId) : "";
    const safety = !mine && m.id && m.nudge ? nudgePromptHtml("chat", m.id, m.fromId, m.nudge) : "";
    return `<div class="bubble ${side} ${typ}" data-msg="${m.id}" data-sig="${sig}">${inner}${opened}${readLabel}${flag}${bother}${safety}</div>`;
  }
  async function sendChatMedia(opts) {
    if (!state.chatWith) return null;
    const fd = new FormData();
    if (opts.text) fd.append("text", opts.text);
    if (opts.type) fd.append("type", opts.type);
    if (opts.file) fd.append("media", opts.file, opts.file.name || "media");
    if (opts.poster) fd.append("poster", opts.poster, "poster.jpg");
    if (opts.duration) fd.append("duration", String(Math.round(opts.duration)));
    if (opts.waveform && opts.waveform.length) fd.append("waveform", JSON.stringify(opts.waveform));
    if (opts.linkUrl) fd.append("linkUrl", opts.linkUrl);
    let data;
    try {
      data = await api("/api/chats/" + state.chatWith.id, { method: "POST", body: fd, timeout: 120000 });
    } catch (err) {
      // Terms needed mid-send: keep this attachment and send it once they agree.
      if (err && err.data && err.data.code === "terms_required" && state.termsSendBox && !state.firstSendPending) {
        state.firstSendPending = { act: "media", opts, chatId: state.chatWith.id };
      }
      throw err;
    }
    if (data.message && !state.chat.some((m) => m.id === data.message.id)) state.chat.push(data.message);
    return data.message;
  }
  async function leaveOpenChat() {
    const other = state.chatWith;
    if (!other) return;
    try { await api("/api/chats/" + other.id + "/leave", { method: "POST", body: {} }); } catch (_) {}
  }
  let readTimer = null;
  function scheduleMarkRead() {
    if (!state.me || !state.chatWith || !isChatOpen()) return;
    if (typeof document !== "undefined" && document.hidden) return;
    clearTimeout(readTimer);
    readTimer = setTimeout(() => {
      if (!state.me || !state.chatWith || !isChatOpen()) return;
      if (typeof markChatRead === "function") markChatRead(state.chatWith.id);
    }, 250);
  }
  function videoMeta(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.preload = "auto";
      v.muted = true;
      v.playsInline = true;
      v.setAttribute("playsinline", "");
      v.setAttribute("webkit-playsinline", "");
      let settled = false;
      const done = (err, meta) => {
        if (settled) return;
        settled = true;
        try { URL.revokeObjectURL(url); } catch (_) {}
        try { v.removeAttribute("src"); v.load(); } catch (_) {}
        if (err) reject(err);
        else resolve(meta);
      };
      v.onerror = () => done(new Error("Couldn't read that video. Try another clip from your camera roll."));
      const capture = () => {
        const duration = Number(v.duration);
        if (!Number.isFinite(duration) || duration <= 0) return done(null, { duration: 0, poster: null });
        if (duration > 60.5) return done(new Error("Videos can be up to 60 seconds. Try a shorter clip."));
        try {
          const canvas = document.createElement("canvas");
          const w = v.videoWidth || 640, h = v.videoHeight || 360;
          const scale = Math.min(1, 720 / Math.max(w, h, 1));
          canvas.width = Math.max(1, Math.round(w * scale));
          canvas.height = Math.max(1, Math.round(h * scale));
          canvas.getContext("2d").drawImage(v, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => done(null, { duration, poster: blob }), "image/jpeg", 0.82);
        } catch (_) {
          done(null, { duration, poster: null });
        }
      };
      v.onloadeddata = () => {
        const go = () => setTimeout(capture, 40);
        try {
          v.currentTime = Math.min(0.2, (Number(v.duration) || 1) / 4);
          v.onseeked = go;
          setTimeout(go, 800);
        } catch (_) { go(); }
      };
      setTimeout(() => { if (!settled) capture(); }, 2500);
      v.src = url;
    });
  }

  const voiceRec = { status: "idle", mode: "hold", cancel: false, startY: 0, startedAt: 0, recorder: null, stream: null, chunks: [], peaks: [], mime: "", analyser: null, audioCtx: null, raf: 0, timer: 0, maxTimer: 0 };
  function preferVoiceMime() {
    const types = ["audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/aac", "audio/webm;codecs=opus", "audio/webm"];
    if (typeof MediaRecorder === "undefined") return "";
    if (typeof MediaRecorder.isTypeSupported !== "function") return types[0];
    return types.find((t) => MediaRecorder.isTypeSupported(t)) || "";
  }
  function stopVoiceHardware() {
    if (voiceRec.raf) cancelAnimationFrame(voiceRec.raf);
    voiceRec.raf = 0;
    if (voiceRec.timer) clearInterval(voiceRec.timer);
    voiceRec.timer = 0;
    if (voiceRec.maxTimer) clearTimeout(voiceRec.maxTimer);
    voiceRec.maxTimer = 0;
    if (voiceRec.stream) voiceRec.stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
    voiceRec.stream = null;
    voiceRec.analyser = null;
    if (voiceRec.audioCtx) { try { voiceRec.audioCtx.close(); } catch (_) {} voiceRec.audioCtx = null; }
  }
  function paintRecordingBar() {
    const bar = document.querySelector(".chat-bar");
    if (!bar || voiceRec.status !== "recording") return;
    const elapsed = Math.min(60, Math.floor((Date.now() - voiceRec.startedAt) / 1000));
    const timeEl = bar.querySelector(".rec-time");
    if (timeEl) timeEl.textContent = formatDur(elapsed);
    bar.classList.toggle("cancel", voiceRec.cancel);
    const hint = bar.querySelector(".rec-hint");
    if (hint) hint.textContent = voiceRec.cancel ? "Release to cancel" : (voiceRec.mode === "tap" ? "Tap the mic to send" : "Slide up to cancel");
    const wave = bar.querySelector(".voice-wave");
    if (wave && voiceRec.peaks.length) {
      wave.innerHTML = voiceRec.peaks.slice(-28).map((h) => `<i style="height:${Math.max(4, h)}%"></i>`).join("");
    }
  }
  async function beginVoiceRecord(mode, startY) {
    if (voiceRec.status === "recording" || voiceRec.status === "uploading") return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      toast("Voice messages aren't supported in this browser.", "err");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      toast("Voice messages aren't supported in this browser.", "err");
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: false });
    } catch (err) {
      const name = (err && err.name) || "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        toast("Microphone access is off. Enable it for Raveheart in Settings, then try again.", "err");
      } else if (name === "NotFoundError") {
        toast("No microphone was found.", "err");
      } else {
        toast("Couldn't start the microphone. Try again.", "err");
      }
      return;
    }
    const mime = preferVoiceMime();
    let recorder;
    try {
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
    } catch (_) {
      try { recorder = new MediaRecorder(stream); } catch (err) {
        stream.getTracks().forEach((t) => t.stop());
        toast("Couldn't start a recording on this device.", "err");
        return;
      }
    }
    voiceRec.status = "recording";
    voiceRec.mode = mode || "hold";
    voiceRec.cancel = false;
    voiceRec.startY = startY || 0;
    voiceRec.startedAt = Date.now();
    voiceRec.recorder = recorder;
    voiceRec.stream = stream;
    voiceRec.chunks = [];
    voiceRec.peaks = [];
    voiceRec.mime = recorder.mimeType || mime || "audio/mp4";
    recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size) voiceRec.chunks.push(ev.data); };
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        voiceRec.audioCtx = ctx;
        voiceRec.analyser = analyser;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (voiceRec.status !== "recording") return;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / Math.max(1, data.length);
          voiceRec.peaks.push(Math.max(8, Math.min(100, Math.round((avg / 180) * 100))));
          if (voiceRec.peaks.length > 48) voiceRec.peaks = voiceRec.peaks.slice(-48);
          paintRecordingBar();
          voiceRec.raf = requestAnimationFrame(tick);
        };
        voiceRec.raf = requestAnimationFrame(tick);
      }
    } catch (_) { /* waveform is optional */ }
    recorder.start(100);
    render();
    scrollChatToEnd();
    voiceRec.timer = setInterval(paintRecordingBar, 250);
    voiceRec.maxTimer = setTimeout(() => { finishVoiceRecord(false); }, 60000);
  }
  async function finishVoiceRecord(cancelled) {
    if (voiceRec.status !== "recording") return;
    voiceRec.status = "uploading";
    const cancel = cancelled || voiceRec.cancel;
    const startedAt = voiceRec.startedAt;
    const peaks = voiceRec.peaks.slice();
    const mime = voiceRec.mime;
    const recorder = voiceRec.recorder;
    const blob = await new Promise((resolve) => {
      if (!recorder || recorder.state === "inactive") {
        resolve(new Blob(voiceRec.chunks, { type: mime || "audio/mp4" }));
        return;
      }
      recorder.onstop = () => resolve(new Blob(voiceRec.chunks, { type: mime || "audio/mp4" }));
      try { recorder.stop(); } catch (_) { resolve(new Blob(voiceRec.chunks, { type: mime || "audio/mp4" })); }
    });
    stopVoiceHardware();
    voiceRec.recorder = null;
    const duration = Math.max(0, Math.round((Date.now() - startedAt) / 1000));
    if (cancel || duration < 1 || !blob.size) {
      voiceRec.status = "idle";
      render();
      if (!cancel && duration < 1) toast("Hold a little longer to record.", "warn");
      return;
    }
    try {
      const ext = /mp4|aac|m4a/i.test(mime) ? "m4a" : /ogg/i.test(mime) ? "ogg" : /webm/i.test(mime) ? "webm" : "m4a";
      const file = new File([blob], "voice." + ext, { type: mime || "audio/mp4" });
      await sendChatMedia({ type: "voice", file, duration, waveform: peaks });
      state.drafts.chat = "";
    } catch (err) {
      if (!(err && err.data && err.data.code === "terms_required" && state.termsSendBox)) toast((err && err.message) || "Couldn't send that voice message.", "err");
    }
    voiceRec.status = "idle";
    render();
    scrollChatToEnd();
  }
  function bindVoiceControls() {
    const btn = document.querySelector("[data-act=hold-mic]");
    if (!btn || btn.getAttribute("data-bound-mic") === "1") return;
    btn.setAttribute("data-bound-mic", "1");
    const down = async (e) => {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      if (voiceRec.status === "recording" && voiceRec.mode === "tap") {
        finishVoiceRecord(false);
        return;
      }
      const y = e.clientY;
      const start = Date.now();
      btn.classList.add("hot");
      const move = (ev) => {
        if (voiceRec.status !== "recording") return;
        if (voiceRec.startY && (voiceRec.startY - ev.clientY) > 56) voiceRec.cancel = true;
        else if (voiceRec.startY && (voiceRec.startY - ev.clientY) < 36) voiceRec.cancel = false;
        paintRecordingBar();
      };
      const up = (ev) => {
        btn.classList.remove("hot");
        window.removeEventListener("pointermove", move, true);
        window.removeEventListener("pointerup", up, true);
        window.removeEventListener("pointercancel", up, true);
        const held = Date.now() - start;
        if (voiceRec.status !== "recording") {
          // still starting
          return;
        }
        if (held < 350 && !voiceRec.cancel) {
          voiceRec.mode = "tap";
          paintRecordingBar();
          toast("Tap the mic again to send.");
          return;
        }
        finishVoiceRecord(false);
      };
      window.addEventListener("pointermove", move, true);
      window.addEventListener("pointerup", up, true);
      window.addEventListener("pointercancel", up, true);
      await beginVoiceRecord("hold", y);
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }
  // Any-size video up to 60s: shrink it here first (public/video-prep.js), then upload with progress.
  async function sendChatVideo(file) {
    if (!state.chatWith) return;
    const chatWith = state.chatWith;
    let bar = document.getElementById("chat-video-status");
    if (!bar) {
      bar = document.createElement("div");
      bar.id = "chat-video-status";
      bar.className = "video-prep chat-video-status";
      bar.setAttribute("role", "status");
      document.body.appendChild(bar);
    }
    const job = { phase: "prep", pct: 0, uploadPct: 0 };
    const paint = () => { bar.textContent = videoPrepText(job); };
    paint();
    try {
      let prepared;
      if (window.KandiVideo) {
        const meta = await window.KandiVideo.probe(file).catch(() => ({ duration: 0 }));
        if (meta.duration > MAX_VIDEO_SECONDS + 0.5) toast("Videos can be up to 60 seconds, so we'll send the first 60.", "warn");
        prepared = await window.KandiVideo.prepare(file, { meta, maxSeconds: MAX_VIDEO_SECONDS, maxBytes: MAX_VIDEO_BYTES, onProgress: (pct) => { job.pct = pct; paint(); } });
      } else {
        const meta = await videoMeta(file);
        prepared = { file, poster: meta.poster, duration: meta.duration };
      }
      if (state.chatWith !== chatWith) return;
      job.phase = "uploading"; paint();
      const fd = new FormData();
      fd.append("type", "video");
      const text = (state.drafts.chat || "").trim();
      if (text) fd.append("text", text);
      fd.append("media", prepared.file, prepared.file.name || "clip.mp4");
      if (prepared.poster) fd.append("poster", prepared.poster, "poster.jpg");
      if (prepared.duration) fd.append("duration", String(Math.min(MAX_VIDEO_SECONDS, Math.round(prepared.duration))));
      const data = window.KandiVideo
        ? await window.KandiVideo.upload("/api/chats/" + chatWith.id, fd, (pct) => { job.uploadPct = pct; paint(); })
        : await api("/api/chats/" + chatWith.id, { method: "POST", body: fd, timeout: 300000 });
      if (data.message && state.chatWith === chatWith && !state.chat.some((m) => m.id === data.message.id)) state.chat.push(data.message);
      clearChatDraft();
      refreshOpenChat({ scroll: true });
    } finally {
      bar.remove();
    }
  }
  async function sendChatPhoto(file) {
    let ready = null;
    try { ready = await compressImage(file); } catch (_) { ready = null; }
    await sendChatMedia({ type: "photo", file: ready || file, text: state.drafts.chat.trim() });
    clearChatDraft();
    refreshOpenChat({ scroll: true });
  }

  function overlays() {
    if (state.storyViewer) return storyViewerHtml();
    const o = state.overlay;
    if (!o) return "";
    if (o.type === "dobPrompt") return viewDobPrompt();
    if (o.type === "prefsCard") return viewPrefsCard();
    if (o.type === "showCrew") return SC ? SC.overlayHtml(o) : "";
    if (o.type === "venueMap") return SC ? SC.venueMapOverlayHtml(o) : "";
    if (window.KandiShowFriends) {
      const sfHtml = KandiShowFriends.overlayHtml(state);
      if (sfHtml) return sfHtml;
    }
    if (window.KandiTrades && KandiTrades.overlayHtml) {
      const tradeHtml = KandiTrades.overlayHtml(state);
      if (tradeHtml) return tradeHtml;
    }
    if (o.type === "storyComposer") return storyComposerHtml();
    if (o.type === "composer") {
      return composerView();
    }

    if (o.type === "comments") {
      const comments = state.comments || [];
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">Comments</h2>
        <div style="margin-top:12px">${comments.length ? comments.map((c) => `<div class="row" style="margin-bottom:12px;align-items:flex-start">
          <button class="av-btn" data-act="open-profile" data-id="${c.author && c.author.id}" aria-label="View ${esc(c.author && c.author.name)}'s profile">${avatarEl(c.author && c.author.avatar, "av", ((c.author && c.author.name) || "?")[0])}</button>
          <div class="grow"><div><button class="name-btn" data-act="open-profile" data-id="${c.author && c.author.id}"><strong>${esc(c.author.name)}</strong></button>${personGenres(c.author, { compact: true, max: 1 })} <span class="tiny">${esc(timeAgo(c.createdAt))}</span></div>
          <div class="wrap-text">${esc(c.text)}</div></div>
          ${c.mine ? `<button class="tiny" data-act="delete-comment" data-id="${c.id}">Delete</button>` : (c.author && c.author.id && state.me && Number(c.author.id) !== Number(state.me.id) ? `<button class="tiny" data-act="report" data-id="${c.author.id}" aria-label="Report ${esc(c.author.name || "this comment")}">Report</button>` : "")}
        </div>`).join("") : `<div class="muted">No comments yet. Be the first.</div>`}</div>
        <div class="row" style="margin-top:12px"><input data-field="commentText" aria-label="Add a comment" enterkeyhint="send" autocomplete="off" placeholder="Add a comment..." value="${esc(state.drafts.commentText || "")}" />
          <button class="btn sm primary" data-act="send-comment">Send</button></div></div></div>`;
    }
    if (o.type === "reportPost") {
      const reasons = REPORT_REASONS;
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">Report post</h2>
        ${ncImageLink("post:" + o.postId)}
        <p class="muted" style="margin-top:8px">This also blocks the person who posted it. You won't see their posts anymore.</p>
        <div class="chips" style="margin-top:14px">${reasons.map((r) => `<button class="chip${state.drafts.reportReason === r ? " on" : ""}" data-act="report-reason" data-id="${esc(r)}">${esc(r)}</button>`).join("")}</div>
        <button class="btn danger" style="margin-top:16px;width:100%" data-act="submit-report-post">Report and block</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }
    if (o.type === "editProfile") {
      if (o.preview) {
        const built = draftPreviewUser();
        const me = state.me || {};
        const soc = state.profile && state.profile.user && Number(state.profile.user.id) === Number(me.id) ? state.profile : null;
        const posts = (soc && soc.posts) || [];
        const counts = soc && soc.user ? { followerCount: soc.user.followerCount, followingCount: soc.user.followingCount } : {};
        const view = built.user || Object.assign({}, me);
        return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="btn sm ghost" data-act="edit-back">Back to editing</button></div>
          <div class="right"><button type="button" class="btn sm primary" data-act="save-profile">Save</button></div></div>
          <div class="scroll pad">
            <p class="tiny edit-preview-note">This is how other people see your profile. Unsaved edits are included.</p>
            ${built.error ? `<div class="err">${esc(built.error)}</div>` : profilePreview(view, posts, { isMe: false, asOthers: true, counts })}
          </div></div>`;
      }
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Cancel">✕</button><span style="font-weight:600">Edit Profile</span></div>
        <div class="right"><button type="button" class="btn sm ghost" data-act="preview-profile">Preview</button><button type="button" class="btn sm primary" data-act="save-profile">Save</button></div></div>
        <div class="scroll pad">${editProfileForm()}</div></div>`;
    }
    if (o.type === "settings") {
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Settings</span></div></div>
        <div class="scroll pad">${settingsBody()}</div></div>`;
    }
    if (o.type === "getVerified") {
      return viewGetVerified(o);
    }
    if (o.type === "invite") {
      return viewInvite();
    }
    if (o.type === "invitePersonShow") return invitePersonSheetHtml(o);
    if (o.type === "ambassadorNotice") {
      return viewAmbassadorNotice();
    }
    if (o.type === "safetyNotice") return viewSafetyNotice(o);
    if (o.type === "fraudNotice") return viewFraudNotice(o);
    if (o.type === "modWarning") return viewModWarning(o);
    if (o.type === "betaNotice") return viewBetaNotice(o);
    if (o.type === "misconduct") return viewMisconduct(o);
    if (o.type === "afterDateCheckin") return viewAfterDateCheckin(o);
    if (o.type === "post") {
      const p = state.openPost || findPost(o.id);
      if (!p) return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Close">✕</button></div></div><div class="empty">Couldn't load this post.</div></div>`;
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Close">✕</button><span style="font-weight:600">Post</span></div></div>
        <div class="scroll">${postCard(p)}</div></div>`;
    }

    if (o.type === "profile") {
      const data = state.profile;
      if (!data || !data.user) return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Close">✕</button></div></div><div class="empty">Couldn't load this profile.</div></div>`;
      const u = data.user;
      const followBtn = u.isMe ? "" : (u.following
        ? `<button type="button" class="btn sm ghost" data-act="unfollow" data-id="${u.id}">Following</button>`
        : (u.canFollow ? `<button type="button" class="btn sm primary" data-act="follow" data-id="${u.id}">Follow</button>` : ""));
      const extra = u.isMe
        ? ""
        : `<button type="button" class="btn ghost" data-act="report" data-id="${u.id}">Report / block</button><button type="button" class="btn ghost block-only-btn" style="margin-left:8px" data-act="block-only" data-id="${u.id}" data-name="${esc(u.name || "")}" data-testid="profile-block">Block</button>`;
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Close">✕</button><span style="font-weight:600">${esc(u.name)}</span></div><div class="right">${followBtn}</div></div>
        <div class="scroll pad">
          ${profilePreview(u, data.posts || [], { isMe: Boolean(u.isMe), overlay: true, counts: { followerCount: u.followerCount, followingCount: u.followingCount }, actionsHtml: u.isMe ? "" : profileActions(u) })}
          ${extra ? `<div class="pf-foot">${extra}</div>` : ""}
        </div></div>`;
    }

    if (o.type === "inviteShow") {
      const ev = findEvent(o.id) || o.event;
      const matches = (state.matches || []).filter((m) => m && m.user);
      const name = ev ? ev.name : "this show";
      let list;
      if (!matches.length) {
        list = `<p class="muted" style="margin-top:12px">${esc((meetCopy().inviteEmpty && meetCopy().inviteEmpty()) || "When you connect with someone, you can invite them here. Until then, share the link.")}</p>`;
      } else {
        list = `<div class="label" style="margin-top:14px">${esc((meetCopy().inviteListLabel && meetCopy().inviteListLabel()) || "Your people")}</div>` + matches.map((m) => {
          const p = m.user;
          return `<button type="button" class="nearby card row" style="margin-bottom:8px;width:100%;text-align:left" data-act="show-invite-send" data-id="${p.id}">
            ${personAvatar(p, "av sm")}
            <div class="grow"><div style="font-weight:600">${esc(p.name)}${p.age ? ", " + p.age : ""}</div>
            <div class="tiny">Send a chat invite</div></div></button>`;
        }).join("");
      }
      return `<div class="sheet-bg invite-show-bg" data-act="show-invite-close"><div class="sheet" data-stop="1" role="dialog" aria-modal="true" aria-label="Invite to ${esc(name)}"><div class="grab"></div>
        <h2 class="h2">Invite to ${esc(name)}</h2>
        <p class="muted" style="margin-top:6px">${esc((meetCopy().inviteLead && meetCopy().inviteLead()) || "Send a chat invite to a friend or date, or share a link for people who aren't on Raveheart yet.")}</p>
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        <button type="button" class="btn primary" style="margin-top:14px;width:100%" data-act="show-invite-share" data-id="${esc(o.id || "")}">Share link</button>
        ${list}
        <button type="button" class="btn ghost" style="margin-top:10px" data-act="open-invite" data-focus="friends">Add a friend on Raveheart</button>
        <button type="button" class="btn ghost" style="margin-top:10px" data-act="show-invite-close">Close</button>
      </div></div>`;
    }
    if (o.type === "shareCard" && state.pendingShare) {
      return `<div class="sheet-bg" data-act="share-close"><div class="sheet" data-stop="1"><div class="grab"></div>${shareCardHtml(state.pendingShare, true)}</div></div>`;
    }
    if (o.type === "shareShow") {
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">Share my profile</h2>
        <p class="muted" style="margin-top:6px">Anyone with this link can see a small preview of you and follow you. ${o.copied ? "It's copied — paste it anywhere." : "Press and hold to copy it."}</p>
        <div class="share-url" style="margin-top:12px;user-select:all;-webkit-user-select:all">${esc(o.url || "")}</div>
        <button class="btn primary" style="margin-top:14px;width:100%" data-act="share-copy">Copy link</button>
        <button class="btn ghost" style="margin-top:8px" data-act="share-reset">Reset link (old links stop working)</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Done</button></div></div>`;
    }
    if (o.type === "email") {
      const me = state.me || {};
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">${me.email ? "Your email" : "Add your email"}</h2>
        <p class="muted" style="margin-top:8px">We use it to confirm it's you and to reset your password. It's never shown on your profile.</p>
        ${me.email ? `<p class="tiny" style="margin-top:8px">Current: ${esc(me.email)}${me.emailVerified ? " · Verified" : (me.emailVerificationOn ? " · Not verified yet" : "")}</p>` : ""}
        <input data-field="setEmail" type="email" placeholder="you@example.com" value="${esc(state.drafts.setEmail || "")}" style="margin-top:16px" autocapitalize="none" autocomplete="email" autocorrect="off" spellcheck="false" inputmode="email" />
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        ${state.info ? `<div class="notice ok" style="margin-top:10px">${esc(state.info)}</div>` : ""}
        <button class="btn primary" style="margin-top:16px;width:100%" data-act="save-email">${me.email && !me.emailVerified && me.emailVerificationOn && (state.drafts.setEmail || "").trim().toLowerCase() === String(me.email).toLowerCase() ? "Resend confirmation" : "Save email"}</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Done</button></div></div>`;
    }
    if (o.type === "deleteAccount") {
      if (state.deletionBlocked) {
        return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">Delete your account?</h2>
        <p class="muted" data-testid="delete-blocked-note" style="margin-top:8px">This account can't be deleted in the app right now. Email <a href="mailto:raveheart.app@gmail.com?subject=Delete%20my%20account" style="color:var(--muted)">raveheart.app@gmail.com</a> to request deletion.</p>
        <button class="btn ghost" style="margin-top:16px" data-act="close">Close</button></div></div>`;
      }
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">Delete your account?</h2>
        <p class="muted" style="margin-top:8px">This permanently deletes your profile, photos, likes, matches, and messages. You can't undo it. Demo profiles can't be deleted.</p>
        <p class="tiny" data-testid="delete-apple-note" style="margin-top:8px">Deleting your account doesn't cancel an App Store subscription. Cancel it in Settings, Apple ID, Subscriptions.</p>
        <input data-field="deleteUser" placeholder="Type your username" value="${esc(state.drafts.deleteUser || "")}" style="margin-top:16px" autocapitalize="none" autocorrect="off" spellcheck="false" />
        <input data-field="deleteConfirm" placeholder="Type DELETE in all caps" value="${esc(state.drafts.deleteConfirm || "")}" style="margin-top:8px" autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck="false" />
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        <button class="btn danger" style="margin-top:16px;width:100%" data-act="delete-account-confirm">Delete my account</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Keep my account</button></div></div>`;
    }
    if (o.type === "likeLimit") {
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">That's today's likes</h2>
        <p class="sub">You've used today's free likes. Come back tomorrow to like more people — Discover, events, and chat stay open.</p>
        <button class="btn primary" style="margin-top:18px" data-act="close">OK</button></div></div>`;
    }
    if (o.type === "paywall" || o.type === "upgrade") {
      return viewUpgrade();
    }
    if (o.type === "membership") return viewMembership(o);
        if (o.type === "purchased") {
      return `<div class="overlay"><div class="match-wrap">${beads(8, "lg")}<h2>You're in.</h2>
        <p class="sub">Raveheart+ is on. Unlimited likes, see who likes you, filters and rewinds are ready.</p>
        <button class="btn primary" style="margin-top:24px;max-width:280px" data-act="close">Start using it</button></div></div>`;
    }
    if (o.type === "match") {
      const p = o.person;
      const rawKind = o.matchKind || (state.matches.find((m) => m.user && m.user.id === p.id) || {}).matchKind || "";
      const C = meetCopy();
      const title = (C.celebrationTitle && C.celebrationTitle(rawKind)) || (isFriendKind(rawKind) ? "You're friends now!" : "It's a match");
      const sub = (C.celebrationSub && C.celebrationSub(rawKind, p.name, state.me && state.me.name)) || (isFriendKind(rawKind) ? ("Welcome " + (p.name || "them") + " to your crew") : ((state.me && state.me.name || "You") + " and " + (p.name || "they") + " liked each other."));
      const kind = isFriendKind(rawKind) ? "" : (matchKindLabel(rawKind) || "");
      return `<div class="overlay"><div class="match-wrap">
        <div class="avatars">${personAvatar(state.me, "av")}${beads(5, "sm")}
        ${personAvatar(p, "av")}</div>
        <h2>${esc(title)}</h2>
        ${kind ? `<p class="sub" style="font-weight:700;margin-top:0">${esc(kind)}</p>` : ""}
        <p class="sub">${esc(sub)}</p>
        ${bothGoingLine(o.sharedEvents || (state.matches.find((m) => m.user && m.user.id === p.id) || {}).sharedEvents, o.meetPlan || (state.matches.find((m) => m.user && m.user.id === p.id) || {}).meetPlan)}
        <button class="btn primary" style="margin-top:16px;max-width:280px" data-act="chat" data-id="${p.id}">Send a message</button>
        <button class="btn ghost" style="margin-top:8px;max-width:280px" data-act="close">Keep browsing</button></div></div>`;
    }
    if (o.type === "liked") {
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">${discoverMode() === "friends" ? "Add sent" : "Like sent"}</h2>
        <p class="sub">${esc((meetCopy().likedSheetSub && meetCopy().likedSheetSub(discoverMode())) || (discoverMode() === "friends" ? "If they add you back, you'll be friends and can start chatting." : "If they like you back, you'll match and can start chatting."))}</p>
        <button class="btn primary" style="margin-top:18px" data-act="close">Nice</button></div></div>`;
    }
    if (o.type === "likeSheet") {
      const p = state.feed.find((x) => x.id === o.id) || (state.inbound.people || []).find((x) => x.id === o.id)
        || (state.events || []).flatMap((e) => e.going || []).find((x) => Number(x.id) === Number(o.id))
        || (state.profile && state.profile.user && Number(state.profile.user.id) === Number(o.id) ? state.profile.user : null)
        || o.person || { name: "" };
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">${esc((meetCopy().likeSheetTitle && meetCopy().likeSheetTitle(discoverMode(), o.typeTarget)) || ((discoverMode() === "friends" ? "Add this " : "Like this ") + (o.typeTarget || "photo")))}</h2>
        <p class="sub">${esc((meetCopy().likeSheetSub && meetCopy().likeSheetSub(discoverMode(), p.name)) || ((discoverMode() === "friends" ? "Send a friend add to " : "Send a like to ") + p.name + ", or add a short comment."))}</p>
        <textarea data-field="comment" placeholder="Add a comment (optional)" style="margin-top:12px">${esc(state.drafts.comment)}</textarea>
        <div class="chips" style="margin-top:8px">${["Great prompt", "I'd dance to that", "Come say hi at the totem", "Saving you a rail spot"].map((c) =>
          `<button class="chip" data-act="like-chip" data-t="${esc(c)}">${esc(c)}</button>`).join("")}</div>
        <button class="btn primary" style="margin-top:16px" data-act="send-like">${esc((meetCopy().sendLikeLabel && meetCopy().sendLikeLabel(discoverMode(), state.likesLeft, isPlus())) || ((discoverMode() === "friends" ? "Add friend" : "Send like") + (isPlus() ? "" : " · " + state.likesLeft + " left")))}</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }
    if (o.type === "filters") {
      const f = state.filters || {};
      const ageMin = f.ageMin != null ? f.ageMin : 18;
      const ageMax = f.ageMax != null ? f.ageMax : 99;
      const evf = parseEventFilter(f.event);
      const eventBlock = isPlus()
        ? `<div class="label">Shows</div>
        <div class="chips" style="margin-bottom:8px">
          <button type="button" class="chip${evf.type === "all" ? " on" : ""}" data-act="set-event-filter" data-id="all">All events</button>
          <button type="button" class="chip${evf.type === "same" ? " on" : ""}" data-act="set-event-filter" data-id="same">Shows I'm going to</button>
        </div>
        ${showPickerField("filter")}`
        : `<div class="label">Shows</div><p class="tiny">${hidePurchases() ? "Event filters aren't in this version." : `Event filters are a Raveheart+ feature. <button type="button" class="tiny" data-act="paywall" data-reason="filters" style="color:var(--orange2);font-weight:700">See Raveheart+</button>`}</p>`;
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">Filters</h2>
        ${eventBlock}
        <div class="label" style="margin-top:14px">Set times</div>
        <div class="chips">
          <button type="button" class="chip${(f.sets || "all") === "all" ? " on" : ""}" data-act="set-sets-filter" data-id="all">Any sets</button>
          <button type="button" class="chip${(f.sets || "all") !== "all" ? " on" : ""}" data-act="set-sets-filter" data-id="same">Catching the same sets</button>
        </div>
        <p class="tiny" style="margin-top:6px">Free for everyone — find people starring the same sets at a show you're both going to.</p>
        <div class="label" style="margin-top:14px">Age range</div>
        <div class="row height-row"><input data-field="filterAgeMin" type="number" min="18" max="99" inputmode="numeric" aria-label="Minimum age" value="${esc(String(ageMin))}" />
          <span class="muted">to</span>
          <input data-field="filterAgeMax" type="number" min="18" max="99" inputmode="numeric" aria-label="Maximum age" value="${esc(String(ageMax))}" /></div>
        <div class="label" style="margin-top:14px">Gender</div><div class="chips"><button type="button" class="chip${(f.gender || "all") === "all" ? " on" : ""}" data-act="set-gender-filter" data-id="all">Everyone</button>
        ${GENDERS.map((g) => `<button type="button" class="chip${f.gender === g.id ? " on" : ""}" data-act="set-gender-filter" data-id="${g.id}">${esc(g.label)}</button>`).join("")}</div>
        <div class="label" style="margin-top:14px">Music genre</div><div class="chips"><button type="button" class="chip${(f.genre || "all") === "all" ? " on" : ""}" data-act="set-genre" data-id="all">All genres</button>
        ${genreCatalog().map((g) => `<button type="button" class="chip genre-pick g-${esc(g.id)}${f.genre === g.id ? " on" : ""}" data-act="set-genre" data-id="${esc(g.id)}">${esc(g.name)}</button>`).join("")}</div>
        <button type="button" class="btn primary" style="margin-top:16px" data-act="apply-filters">Done</button></div></div>`;
    }
    if (o.type === "event") {
      const e = findEvent(o.id);
      if (!e) return `<div class="overlay top-pad"><div class="header"><div class="left"><button type="button" class="icon-btn" data-act="close" aria-label="Close">✕</button></div></div><div class="empty">Couldn't load this event.</div></div>`;
      if (navV2() && KP) return eventPageV2(e);
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Close">✕</button><span style="font-weight:600">${esc(e.name)}</span></div></div>
        <div class="scroll pad">${renderEventDetailBody(e)}</div></div>`;
    }
    if (o.type === "live") {
      const options = state.events.filter((e) => e.imGoing).length ? state.events.filter((e) => e.imGoing) : state.events;
      const eid = state.live.eventId || (options[0] && options[0].id);
      if (eid && state.live && !state.live.eventId) state.live.eventId = eid;
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Close">✕</button><span class="wordmark grad" style="font-size:15px">At the show</span></div>
        <div class="right"><button class="toggle${state.live.on ? " on" : ""}" data-act="toggle-live" data-id="${eid || ""}" aria-label="Live mode"><i></i></button></div></div>
        <div class="scroll pad"><p class="sub">Turn live mode on to see people at the same event and pick a meet-up spot. No GPS is used unless you later add it.</p>
        <div class="label" style="margin-top:16px">You're at</div>
        ${showPickerField("live")}
        ${!state.live.on ? `<div class="empty"><p>Live mode is off. Toggle it on when you arrive.</p></div>` : `
          <div class="label" style="margin-top:16px">Meet-up spot</div>
          <div class="row" style="gap:8px"><input data-field="liveMeetupSpot" maxlength="40" aria-label="Meet-up spot name" placeholder="Name a meet-up spot" value="${esc(state.drafts.liveMeetupSpot || state.live.meetupSpot || "")}" />
            <button type="button" class="btn sm primary" data-act="spot-save">Save</button></div>
          ${state.live.meetupSpot ? `<div class="notice" style="margin-top:12px">You're meeting at <strong>${esc(state.live.meetupSpot)}</strong>.</div>` : ""}
          <div class="notice warn" style="margin-top:12px">Stay safe: text a friend where you'll be, agree on a meet-up spot, and keep your phone charged.</div>
          <button type="button" class="btn ${state.safetyCheck ? "ghost" : "primary"}" style="margin-top:12px" data-act="open-safety" data-id="${esc(eid || "")}">${state.safetyCheck ? "Open Safety Buddy" : "Start Safety Buddy"}</button>
          <div class="label" style="margin-top:16px">Nearby at this event</div>
          ${state.nearby.map((p) => {
            const matched = (state.matches || []).some((m) => m.user && Number(m.user.id) === Number(p.id));
            const already = p.likedByMe || hasLiked(p.id);
            const act = matched ? "chat" : (already ? "open-profile" : "want-like");
            const note = matched ? "Matched · message" : (already ? (discoverMode() === "friends" ? "Added" : "Liked") : (p.meetupSpot || "At this event"));
            return `<button class="nearby card row" style="margin-bottom:8px" data-act="${act}" data-id="${p.id}" data-type="photo" data-target="0">
            ${personAvatar(p, "av sm")}
            <div class="grow"><div style="font-weight:700">${esc(p.name)}, ${p.age}</div>${genreRow(p, { compact: true, max: 2, tappable: false })}
            <div class="tiny">${esc(note)}</div></div></button>`;
          }).join("")}
        `}</div></div>`;
    }
    if (o.type === "chat") {
      return renderChatThreadHtml({ inline: false });
    }
    if (o.type === "notifs") {
      const list = state.notifs || [];
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Notifications</span></div></div>
        <div class="scroll pad">${list.length ? list.map((n) => `<button class="notif row${n.unread ? " unread" : ""}" ${notifAct(n)}>
            ${n.user ? personAvatar(n.user, "av sm") : `<span class="av sm" style="background:linear-gradient(160deg,#111,#ff5c00)">${n.kind === "lineup_times" ? "🎶" : "♡"}</span>`}
            <div class="grow"><div>${notifText(n)}</div><div class="tiny">${esc(timeAgo(n.at))}</div></div>${n.unread ? `<span class="dot-new" aria-label="New"></span>` : ""}</button>`).join("")
          : `<div class="empty"><div style="font-size:40px;margin-bottom:8px">🔔</div><h2 class="h2" style="font-size:22px">Nothing yet</h2><p class="sub">${esc((meetCopy().notifsEmptyBody && meetCopy().notifsEmptyBody()) || "Likes, friends, dates, comments, follows, and safety alerts show up here.")}</p>
            <button class="btn primary" style="margin-top:16px" data-act="open-composer">Share your first post</button></div>`}</div></div>`;
    }
    if (o.type === "chatMenu") {
      const p = state.chatWith || { name: "" };
      const met = o.weMet;
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">${esc(p.name)}</h2>
        <button class="btn ghost" style="margin-top:14px" data-act="open-profile" data-id="${p.id}">View profile</button>
        <button class="btn ghost" style="margin-top:10px" data-act="invite-person-show" data-id="${p.id}">Invite to a show</button>
        <div class="card" style="margin-top:10px"><div style="font-weight:700">Did you two meet up?</div>
          <p class="tiny" style="margin:4px 0 10px">Private — only helps Raveheart get better at connecting people. They won't see your answer.</p>
          <div class="row"><button class="btn sm ${met === "yes" ? "primary" : "ghost"}" data-act="we-met" data-id="${p.id}" data-t="yes">We met 🎉</button>
          <button class="btn sm ${met === "no" ? "primary" : "ghost"}" data-act="we-met" data-id="${p.id}" data-t="no">Not yet</button></div></div>
        <button class="btn ghost" style="margin-top:10px" data-act="ask-unmatch" data-id="${p.id}">${esc((meetCopy().unmatchButton && meetCopy().unmatchButton((matchForUser(p.id) || {}).matchKind)) || (isFriendKind((matchForUser(p.id) || {}).matchKind) ? "Remove friend" : "Unmatch"))}</button>
        <button class="btn danger" style="margin-top:8px;width:100%" data-act="report" data-id="${p.id}">Report or block</button>
        <button class="btn ghost block-only-btn" style="margin-top:8px;width:100%" data-act="block-only" data-id="${p.id}" data-name="${esc(p.name || "")}" data-testid="chat-block">Block</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }
    if (o.type === "pushAsk") {
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1" role="alertdialog" aria-label="Get notified?" data-testid="push-ask"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">Get notified?</h2>
        <p class="sub">Turn on notifications to hear about new messages, matches and likes. You can change this anytime in Settings.</p>
        <button class="btn primary" style="margin-top:16px;width:100%" data-act="push-ask-allow">Turn on notifications</button>
        <button class="btn ghost" style="margin-top:8px" data-act="push-ask-cancel">Not now</button></div></div>`;
    }
    if (o.type === "confirm") {
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1" role="alertdialog" aria-label="${esc(o.title)}"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">${esc(o.title)}</h2>
        <p class="sub">${esc(o.body || "")}</p>
        <button class="btn ${o.danger ? "danger" : "primary"}" style="margin-top:16px;width:100%" data-act="confirm-ok" data-id="${esc(o.okId || "")}">${esc(o.okLabel || "OK")}</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }

    if (o.type === "safetySetup") {
      const going = (state.events || []).filter((e) => e.imGoing);
      const eventId = state.drafts.safetyEvent || o.eventId || "";
      const ev = eventId ? (state.events || []).find((e) => String(e.id) === String(eventId)) : null;
      const kind = state.drafts.safetyKind || "interval";
      const interval = String(state.drafts.safetyInterval || "120");
      const pickedId = String((state.drafts.safetyBuddies || [])[0] || "");
      const linkOnly = Boolean(state.drafts.safetyLinkOnly);
      const people = state.safetyBuddies || [];
      const intervalLabs = [["30","30 min"],["60","1 hour"],["120","2 hours"],["180","3 hours"]];
      const canStart = linkOnly || Boolean(pickedId);
      const evWhen = ev ? [ev.dateLabel || ev.date_label || ev.when || "", ev.venue || ""].filter(Boolean).join(" · ") : "";
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Safety Buddy</span></div></div>
        <div class="scroll pad">
          <p class="sub" style="margin-top:0">Pick one person to look out for you tonight. If you miss a check-in, they get an alert with your last location.</p>
          ${safetyDisclaimer()}
          <div class="label" style="margin-top:16px">Show</div>
          <div class="chips">${`<button type="button" class="chip${!eventId ? " on" : ""}" data-act="safety-event" data-id="">No specific show</button>` + going.map((e) => `<button type="button" class="chip${eventId === e.id ? " on" : ""}" data-act="safety-event" data-id="${esc(e.id)}">${esc(e.name)}</button>`).join("")}</div>
          ${ev ? `<p class="tiny" style="margin-top:6px">${esc(evWhen)}${ev.address ? " · " + esc(ev.address) : ""}</p>` : ""}
          <div class="label" style="margin-top:16px">Your buddy</div>
          ${people.map((u) => `<button type="button" class="safety-buddy${!linkOnly && pickedId === String(u.id) ? " on" : ""}" data-act="safety-toggle-buddy" data-id="${u.id}" aria-pressed="${!linkOnly && pickedId === String(u.id) ? "true" : "false"}">
            ${personAvatar(u, "av sm")}<div class="grow"><div style="font-weight:600">${esc(u.name)}</div><div class="src">${esc(safetySourceLabel(u.source))}</div></div>
            <span class="safety-check">${!linkOnly && pickedId === String(u.id) ? "✓" : ""}</span>
          </button>`).join("") || `<p class="tiny">Match, follow, or join a crew with someone and they'll show up here.</p>`}
          <button type="button" class="safety-buddy safety-outside${linkOnly ? " on" : ""}" data-act="safety-link-only" aria-pressed="${linkOnly ? "true" : "false"}">
            <span class="safety-ico" aria-hidden="true">↗</span>
            <div class="grow"><div style="font-weight:600">Someone who isn't on Raveheart</div><div class="src">You'll share a one-night link by text. They don't need the app.</div></div>
            <span class="safety-check">${linkOnly ? "✓" : ""}</span>
          </button>
          <div class="label" style="margin-top:16px">Check in every</div>
          <div class="seg" style="margin-top:8px">
            <button type="button" class="${kind === "interval" ? "on" : ""}" data-act="safety-kind" data-id="interval">On a schedule</button>
            <button type="button" class="${kind === "at" ? "on" : ""}" data-act="safety-kind" data-id="at">At a time</button>
          </div>
          ${kind === "interval" ? `<div class="chips" style="margin-top:10px">${intervalLabs.map(([id, lab]) => `<button type="button" class="chip${interval === id ? " on" : ""}" data-act="safety-interval" data-id="${id}">${esc(lab)}</button>`).join("")}</div>`
            : `<input type="time" data-field="safetyTime" aria-label="Check on me at" value="${esc(state.drafts.safetyTime || "")}" style="margin-top:10px" />`}
          <p class="tiny" style="margin-top:6px">We send a “You good?” reminder, then you have about 15 minutes to tap I'm good.</p>
          <div class="label" style="margin-top:16px">Location note</div>
          <input data-field="safetyNote" maxlength="140" aria-label="Location note" placeholder="e.g. rail, left side" value="${esc(state.drafts.safetyNote || "")}" />
          <div class="set-row static" style="margin-top:12px"><div class="grow"><div>Share my last location if I miss a check-in</div><div class="tiny">Only on a missed check-in or I need help. Not live tracking. Turns off at 8:00 AM and is deleted.</div></div>
            <button type="button" class="toggle${state.drafts.safetyShareGps ? " on" : ""}" data-act="safety-toggle-gps" aria-pressed="${state.drafts.safetyShareGps ? "true" : "false"}" aria-label="Share last location"><i></i></button></div>
          ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
          <div class="label" style="margin-top:16px">Share My Date</div>
          ${state.drafts.safetyDate && state.drafts.safetyDate.userId ? `<div class="share-date-card" data-testid="setup-date-card"><div style="font-weight:600">Date with ${esc(state.drafts.safetyDate.name || "your match")}</div><div class="tiny">${esc([state.drafts.safetyDate.time, state.drafts.safetyDate.spot].filter(Boolean).join(" · ") || "No time or meet spot added")}</div><button type="button" class="linkish tiny" data-act="share-date-clear">Remove</button></div>` : `<p class="tiny">Meeting a match? Add who, when, and where so your buddy knows.</p>`}
          <button type="button" class="btn sm ghost" style="margin-top:6px;width:100%" data-act="share-date" data-testid="setup-share-date">${state.drafts.safetyDate && state.drafts.safetyDate.userId ? "Change date" : "Share My Date"}</button>
          <button type="button" class="btn primary" style="margin-top:16px" data-act="safety-start" ${canStart ? "" : "disabled"}>Start Safety Buddy</button>
        </div></div>`;
    }
    if (o.type === "safetyActive") {
      const c = state.safetyCheck;
      if (!c) return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Safety Buddy</span></div></div>
        <div class="scroll pad"><p class="sub">Safety Buddy is off.</p><button type="button" class="btn primary" style="margin-top:16px" data-act="open-safety-new">Start Safety Buddy</button></div></div>`;
      const overdue = c.phase === "missed" || c.phase === "grace";
      const buddy = safetyBuddyFirst(c);
      const links = c.shareLinks || { count: 0 };
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Safety Buddy</span></div></div>
        <div class="scroll pad">
          ${overdue ? `<div class="notice warn" style="margin-bottom:12px">${c.phase === "missed" ? "You missed a check-in. Tap I'm good so your buddy knows you're okay." : "You good? Tap I'm good."}</div>` : ""}
          <div class="safety-phase">${overdue ? "Check in" : "On"}</div>
          <div class="tiny" style="margin-top:6px">${overdue ? "Check-in due" : "Next check-in"}</div>
          <div class="safety-when">${esc(formatSafetyClock(c.dueAt, c.timezone))}</div>
          ${c.eventLabel ? `<p class="muted" style="margin-top:4px">${esc(c.eventLabel)}</p>` : ""}
          <p class="tiny" style="margin-top:4px">Ends ${esc(formatSafetyWhen(c.endsAt, c.timezone))}, then your location is deleted. ${c.shareGps ? esc(buddy || "Your buddy") + " only sees your last location if you miss a check-in or tap I need help." : "Location sharing is off."}</p>
          <button type="button" class="btn primary" style="margin-top:16px" data-act="safety-checkin" data-id="${c.id}">I'm good</button>
          <button type="button" class="btn danger safety-help" data-act="safety-help-confirm" data-id="${c.id}">I need help</button>
          <button type="button" class="btn ghost" style="margin-top:8px" data-act="safety-home" data-id="${c.id}">Made it home</button>
          <div class="label" style="margin-top:18px">Your buddy</div>
          ${(c.buddies || []).map((u) => `<div class="row" style="margin-bottom:8px">${personAvatar(u, "av sm")}<div class="grow"><div style="font-weight:600">${esc(u.name)}</div><div class="tiny">${esc(safetySourceLabel(u.source))} · gets alerts tonight</div></div></div>`).join("") || `<p class="tiny">No one on Raveheart yet. Share a link below.</p>`}
          <button type="button" class="btn sm ghost" style="margin-top:6px;width:100%" data-act="safety-share-link" data-id="${c.id}">${links.count ? "Share another link" : "Share a link with someone not on Raveheart"}</button>
          ${links.count ? `<p class="tiny" style="margin-top:6px">${links.count} link${links.count === 1 ? "" : "s"} shared · ${links.lastViewedAt ? "last opened " + esc(timeAgo(links.lastViewedAt)) + " ago" : "not opened yet"}. They don't get texts or alerts from us, so tell them to check the page. <button type="button" class="linkish" data-act="safety-links-revoke" data-id="${c.id}">Stop sharing</button></p>` : `<p class="tiny" style="margin-top:6px">Sends a one-night link from your own Messages. It stops working when your night ends.</p>`}
          <div class="label" style="margin-top:14px">Share My Date</div>
          ${c.dateShare ? `<div class="share-date-card" data-testid="active-date-card"><div class="row">${c.dateShare.photo ? `<span class="av sm" style="background-image:url('${esc(c.dateShare.photo)}')"></span>` : ""}<div class="grow"><div style="font-weight:600">Date with ${esc(c.dateShare.name)}</div><div class="tiny">${esc([c.dateShare.time, c.dateShare.spot].filter(Boolean).join(" · ") || "No time or meet spot added")}</div></div></div><button type="button" class="linkish tiny" data-act="share-date-clear">Remove</button></div>` : `<p class="tiny">Not tied to a date yet.</p>`}
          <button type="button" class="btn sm ghost" style="margin-top:6px;width:100%" data-act="share-date" data-testid="active-share-date">${c.dateShare ? "Change date" : "Share My Date"}</button>
          ${safetyVenueCard(c.venue)}
          <div class="label" style="margin-top:14px">Location note</div>
          <div class="row" style="gap:8px"><input data-field="safetyNote" maxlength="140" aria-label="Location note" placeholder="e.g. rail, left side" value="${esc(state.drafts.safetyNote != null && state.drafts.safetyNote !== "" ? state.drafts.safetyNote : (c.locationNote || ""))}" />
          <button type="button" class="btn sm ghost" data-act="safety-save-note" data-id="${c.id}">Save</button></div>
          ${c.shareGps && c.lat != null ? `<p class="tiny" style="margin-top:8px">Last location saved${c.mapsUrl ? ` · <a href="${esc(c.mapsUrl)}" target="_blank" rel="noopener">Open map</a>` : ""}.</p>` : ""}
          ${safetyDisclaimer()}
          ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
          <button type="button" class="btn ghost" style="margin-top:18px" data-act="safety-end" data-id="${c.id}">Cancel Safety Buddy</button>
        </div></div>`;
    }
    if (o.type === "safetyHelpConfirm") {
      const c = state.safetyCheck || {};
      const buddy = safetyBuddyFirst(c);
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1" role="alertdialog" aria-label="I need help"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">${buddy ? "Alert " + esc(buddy) + "?" : "Alert your buddy?"}</h2>
        <p class="sub">If you're in danger, call 911 first. Sending this alerts ${buddy ? esc(buddy) : "your buddy"} right now${c.eventLabel ? " for " + esc(c.eventLabel) : ""}, with your location note${c.shareGps ? " and last GPS" : ""}.${(c.shareLinks && c.shareLinks.count) ? " People you shared a link with see it the next time they open the page." : ""}</p>
        ${safetyDisclaimer()}
        <a class="btn call911" style="margin-top:16px;width:100%" href="tel:911">Call 911</a>
        <button type="button" class="btn danger" style="margin-top:8px;width:100%" data-act="safety-help" data-id="${c.id}">Send I need help</button>
        <button type="button" class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button>
      </div></div>`;
    }
    if (o.type === "safetyLinkCopy") {
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">Send this link</h2>
        <p class="sub">${o.copied ? "It's copied. Paste it into a text." : "Press and hold to copy it, then paste it into a text."} It stops working when your night ends.</p>
        <div class="share-url" style="margin-top:12px;user-select:all;-webkit-user-select:all">${esc(o.url || "")}</div>
        <button class="btn primary" style="margin-top:14px;width:100%" data-act="safety-link-copy">Copy link</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Done</button></div></div>`;
    }
    if (o.type === "safetyIncoming") {
      const a = o.alert || state.safetyAlert || {};
      const who = (a.from && a.from.name) || "A friend";
      const urgent = a.kind === "safety_help" || a.kind === "safety_missed";
      const title = a.kind === "safety_help" ? who + " needs help" : (a.kind === "safety_missed" ? who + " missed a check-in" : (a.kind === "safety_ended" && a.reason === "home" ? who + " made it home" : who));
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Back">‹</button><span style="font-weight:600">Safety Buddy alert</span></div></div>
        <div class="scroll pad">
          ${a.from ? personAvatar(a.from, "av") : ""}
          ${urgent ? `<div class="safety-phase" style="color:var(--danger);margin-top:10px">${a.kind === "safety_help" ? "I need help" : "Missed check-in"}</div>` : ""}
          <h2 class="h2" style="font-size:22px;margin-top:${urgent ? "4" : "10"}px">${esc(title)}</h2>
          <p class="sub">${esc(a.text || a.body || "")}</p>
          ${a.locationNote || a.mapsUrl ? `<div class="notice safety-loc" style="margin-top:12px"><strong>Last location</strong><div class="tiny">${a.locationNote ? esc(a.locationNote) : "GPS location shared"}</div></div>` : ""}
          ${safetyVenueCard(a.venue)}
          ${a.mapsUrl ? `<a class="btn primary" style="margin-top:14px" href="${esc(a.mapsUrl)}" target="_blank" rel="noopener">Open last GPS</a>` : ""}
          ${a.from && a.from.id ? `<button type="button" class="btn ghost" style="margin-top:8px" data-act="chat" data-id="${a.from.id}">Message ${esc(String(who).split(/\s+/)[0])}</button>` : ""}
          ${urgent ? `<a class="btn call911" style="margin-top:8px;width:100%" href="tel:911">Call 911</a>` : ""}
          <p class="safety-disclaimer">This alert is from Raveheart Safety Buddy. It is not an emergency service and does not contact police. If someone is in danger, <a href="tel:911">call 911</a>.</p>
        </div></div>`;
    }
    if (o.type === "share" || o.type === "shareDate") {
      // Share My Date (Priority 2): replaces the old demo share sheet. Ties Safety Buddy to one of your matches.
      const list = state.dateMatches || [];
      const picked = list.find((m) => String(m.userId) === String(o.dateUserId || "")) || null;
      const active = state.safetyCheck;
      const photo = (m) => m.photo ? `<span class="av sm" style="background-image:url('${esc(m.photo)}')"></span>` : `<span class="av sm">${esc((m.name || "?")[0])}</span>`;
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1" data-testid="share-my-date"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">Share My Date</h2>
        <p class="sub">Pick the match you're meeting. Your Safety Buddy sees who you're with, when, and where, and gets an alert if you miss a check-in.</p>
        ${state.dateMatches == null ? `<p class="tiny" style="margin-top:12px">Loading your matches…</p>` : (list.length ? `<div class="label" style="margin-top:12px">Your matches</div>${list.map((m) => `<button type="button" class="safety-buddy${picked && picked.userId === m.userId ? " on" : ""}" data-act="share-date-pick" data-id="${m.userId}" aria-pressed="${picked && picked.userId === m.userId ? "true" : "false"}">
            ${photo(m)}<div class="grow"><div style="font-weight:600">${esc(m.name)}</div><div class="src">${esc([m.time, m.spot].filter(Boolean).join(" · ") || "No meet plan yet")}</div></div>
            <span class="safety-check">${picked && picked.userId === m.userId ? "✓" : ""}</span>
          </button>`).join("")}` : `<p class="tiny" style="margin-top:12px">Match with someone first, then you can share your date.</p>`)}
        ${picked ? `<div class="share-date-card" data-testid="share-date-card" style="margin-top:14px">
          <div class="row">${photo(picked)}<div class="grow"><div style="font-weight:600">Date with ${esc(picked.name)}</div></div></div>
          <div class="label" style="margin-top:10px">Date / time</div>
          <input data-field="shareDateTime" maxlength="80" aria-label="Date and time" placeholder="e.g. Sat 10:30 PM" value="${esc(state.drafts.shareDateTime != null ? state.drafts.shareDateTime : (picked.time || ""))}" />
          <div class="label" style="margin-top:10px">Meet spot / venue</div>
          <input data-field="shareDateSpot" maxlength="80" aria-label="Meet spot or venue" placeholder="e.g. By the merch booth, Sky SLC" value="${esc(state.drafts.shareDateSpot != null ? state.drafts.shareDateSpot : (picked.spot || ""))}" />
        </div>` : ""}
        ${safetyDisclaimer()}
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        <button class="btn primary" style="margin-top:16px;width:100%" data-act="share-date-confirm" ${picked ? "" : "disabled"}>${active ? "Share with my Safety Buddy" : "Set up Safety Buddy for this date"}</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }
    if (o.type === "report") {
      const reasons = REPORT_REASONS;
      const title = o.context === "message" ? "Report this message" : (o.context === "photo" ? "Report this photo" : "Report misconduct or block");
      const ncRef = o.context === "message" && o.messageId ? "message:" + o.messageId : (o.context === "photo" && o.photoUrl ? o.photoUrl : "profile:" + o.id);
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">${esc(title)}</h2>
        ${ncImageLink(ncRef)}
        <p class="sub">Reporting also blocks them. They'll disappear from Discover, Likes, Events, and chat. We keep a copy of ${o.context === "photo" ? "the photo and " : ""}your chat for our safety team, who review every report within 24 hours.</p>
        <div class="chips" style="margin-top:12px">${reasons.map((r) => `<button class="chip${o.reason === r ? " on" : ""}" data-act="report-reason" data-id="${esc(r)}">${esc(r)}</button>`).join("")}</div>
        ${o.context === "photo" ? "" : dangerLineHtml(o.reason)}
        <textarea data-field="reportDetails" aria-label="Anything else we should know (optional)" placeholder="Anything else we should know? (optional)" rows="3" style="margin-top:10px;width:100%">${esc(state.drafts.reportDetails || "")}</textarea>
        <p class="tiny" style="margin-top:6px">In an emergency, call 911. <a href="/safety">Safety tips and hotlines</a></p>
        <button class="btn danger" style="margin-top:12px" data-act="confirm-block">Block and report</button>
        ${o.context === "photo" || o.context === "message" ? "" : `<button class="btn ghost block-only-btn" style="margin-top:8px" data-act="block-only" data-id="${o.id}" data-testid="report-sheet-block">Block without reporting</button>`}
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }
    if (o.type === "blockOnly") {
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1" data-testid="block-only-sheet"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">Block ${esc(o.name || "this member")}?</h2>
        <p class="sub">They won't be able to see your profile or message you, and you won't see them. No report is sent. You can unblock them anytime in Settings under Blocked people.</p>
        <button class="btn danger" style="margin-top:12px" data-act="confirm-block-only" data-id="${o.id}">Block</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }
    if (o.type === "meetSpot") {
      const shared = o.sharedEvents || state.chatShared || [];
      const plan = o.meetPlan || state.chatMeetPlan || {};
      const evKey = state.drafts.meetEvent || plan.eventKey || (shared[0] && (shared[0].eventKey || shared[0].id)) || "";
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2" style="font-size:22px">Pick a meet spot</h2>
        <p class="sub">Saved for both of you — e.g. “By the merch booth at 10:30”.</p>
        ${shared.length > 1 ? `<div class="label" style="margin-top:12px">Show</div><div class="chips">${shared.map((e) =>
          `<button type="button" class="chip${(e.eventKey || e.id) === evKey ? " on" : ""}" data-act="meet-event" data-id="${esc(e.eventKey || e.id)}">${esc(eventChipLabel(e))}</button>`).join("")}</div>` : (shared[0] ? `<p class="muted" style="margin-top:12px">${esc(shared[0].name)}</p>` : "")}
        <input data-field="meetSpot" aria-label="Meet spot" placeholder="By the merch booth" value="${esc(state.drafts.meetSpot || plan.spot || "")}" style="margin-top:12px" />
        <input data-field="meetTime" aria-label="Meet time" placeholder="10:30" value="${esc(state.drafts.meetTime || plan.time || "")}" style="margin-top:8px" />
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        <button type="button" class="btn primary" style="margin-top:16px" data-act="save-meet" data-id="${o.id}">Save meet plan</button>
        <button type="button" class="btn ghost" style="margin-top:8px" data-act="close-meet">Cancel</button></div></div>`;
    }

    if (o.type === "groups") {
      const mine = (state.crews && state.crews.mine) || [];
      const discover = (state.crews && state.crews.discover) || [];
      const inbox = state.crewInbox || { invites: [], requests: [] };
      let body = "";
      if ((inbox.invites || []).length) {
        body += `<div class="label">Invites</div>` + inbox.invites.map((inv) => `<div class="card" style="margin-bottom:10px">
          <div class="row">${crewChip(inv.group)}<div class="grow"><div style="font-weight:600">${esc(inv.group.name)}</div>
            <div class="tiny">${inv.invitedBy ? esc(inv.invitedBy.name) + " tagged you" : "You were tagged"} · ${inv.group.memberCount || 0} members</div></div></div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <button class="btn sm primary" data-act="accept-crew-request" data-id="${inv.group.id}" data-rid="${inv.id}">Accept</button>
            <button class="btn sm ghost" data-act="deny-crew-request" data-id="${inv.group.id}" data-rid="${inv.id}">Not now</button>
          </div></div>`).join("");
      }
      if ((inbox.requests || []).length) {
        body += `<div class="label" style="margin-top:8px">Join requests</div>` + inbox.requests.map((r) => `<div class="card" style="margin-bottom:10px">
          <div class="row">${personAvatar(r.user, "av")}<div class="grow"><div style="font-weight:600">${esc(r.user.name)}</div>
            <div class="tiny">wants to join ${esc(r.group.emoji || "")} ${esc(r.group.name)}</div></div></div>
          <div style="display:flex;gap:8px;margin-top:10px">
            <button class="btn sm primary" data-act="accept-crew-request" data-id="${r.group.id}" data-rid="${r.id}">Approve</button>
            <button class="btn sm ghost" data-act="deny-crew-request" data-id="${r.group.id}" data-rid="${r.id}">Deny</button>
          </div></div>`).join("");
      }
      body += `<div class="label">Your crews</div>`;
      body += mine.length
        ? `<div class="crew-list">${mine.map((c) => `<button type="button" class="crew-list-item" data-act="open-group" data-id="${c.id}">
            ${c.photoUrl ? `<span class="crew-av lg" style="background-image:url('${esc(thumbUrl(c.photoUrl))}')"></span>` : `<span class="crew-av lg emoji">${esc(c.emoji || "🧡")}</span>`}
            <span class="grow"><span class="nm">${esc(c.name)}</span>
            <span class="tiny">${esc(roleLabel(c.myRole))} · ${c.memberCount || 0} members${c.homeScene ? " · " + esc(c.homeScene) : ""}</span></span>
          </button>`).join("")}</div>`
        : `<div class="muted" style="margin-bottom:12px">You're not in a crew yet. Start one or join a public rave group below.</div>`;
      body += `<button class="btn primary" style="margin:8px 0 18px" data-act="create-group">Start a crew</button>`;
      body += `<div class="label">Join a rave group</div>`;
      body += discover.length
        ? discover.map((c) => `<div class="card" style="margin-bottom:10px"><div class="row">
            <button type="button" class="crew-chip bare" data-act="open-group" data-id="${c.id}">${c.photoUrl ? `<span class="crew-av" ${lazyBg(c.photoUrl, 320)}></span>` : `<span class="crew-av emoji">${esc(c.emoji || "🧡")}</span>`}</button>
            <button type="button" class="grow left-btn stack" data-act="open-group" data-id="${c.id}"><div style="font-weight:600">${esc(c.name)}</div>
              <div class="tiny">${c.memberCount || 0} members${c.homeScene ? " · " + esc(c.homeScene) : ""} · ${c.joinMode === "public" ? "Open to join" : "Request to join"}</div>
              ${c.bio ? `<div class="muted" style="margin-top:4px">${esc(c.bio)}</div>` : ""}</button>
            <button class="btn sm ${c.joinMode === "public" ? "primary" : "ghost"}" data-act="join-group" data-id="${c.id}">${c.joinMode === "public" ? "Join group" : "Request"}</button>
          </div></div>`).join("")
        : `<div class="muted">No other crews to join yet.</div>`;
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Close">✕</button><span style="font-weight:600">Rave Groups</span></div>
        <div class="right"><button class="btn sm primary" data-act="create-group">New</button></div></div>
        <div class="scroll pad">${body}</div></div>`;
    }
    if (o.type === "createGroup" || o.type === "editGroup") {
      const editing = o.type === "editGroup";
      const emoji = state.drafts.crewEmoji || "🧡";
      const mode = state.drafts.crewJoinMode === "request" ? "request" : "public";
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">${editing ? "Edit crew" : "Start a crew"}</h2>
        <p class="muted" style="margin-top:6px">Give it a name, pick a vibe, and choose whether people can join instantly or ask first.</p>
        <div class="label" style="margin-top:12px">Emoji</div>
        <div class="chips">${CREW_EMOJI_PICK.map((em) => `<button type="button" class="chip${emoji === em ? " on" : ""}" data-act="pick-crew-emoji" data-id="${esc(em)}">${em}</button>`).join("")}</div>
        <div class="label" style="margin-top:12px">Name</div>
        <input data-field="crewName" maxlength="40" placeholder="Rail Fam" value="${esc(state.drafts.crewName || "")}" />
        <div class="label" style="margin-top:12px">Bio</div>
        <textarea data-field="crewBio" maxlength="280" placeholder="Who you are on the floor...">${esc(state.drafts.crewBio || "")}</textarea>
        <div class="label" style="margin-top:12px">Home scene</div>
        <input data-field="crewScene" maxlength="80" placeholder="SLC house & techno" value="${esc(state.drafts.crewScene || "")}" />
        <div class="label" style="margin-top:12px">Who can join</div>
        <div class="seg" style="margin-top:8px">
          <button type="button" class="${mode === "public" ? "on" : ""}" data-act="crew-join-mode" data-id="public">Anyone can join</button>
          <button type="button" class="${mode === "request" ? "on" : ""}" data-act="crew-join-mode" data-id="request">Request to join</button>
        </div>
        ${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}
        <button class="btn primary" style="margin-top:16px" data-act="${editing ? "save-group" : "submit-group"}">${editing ? "Save" : "Create crew"}</button>
        <button class="btn ghost" style="margin-top:8px" data-act="close">Cancel</button></div></div>`;
    }
    if (o.type === "inviteFriends") {
      const people = state.crewPeople || [];
      const q = state.drafts.crewSearch || "";
      return `<div class="sheet-bg" data-act="close"><div class="sheet" data-stop="1"><div class="grab"></div>
        <h2 class="h2">Tag friends</h2>
        <p class="muted" style="margin-top:6px">They'll get a request and won't be added until they accept.</p>
        <div class="row" style="margin-top:12px"><input data-field="crewSearch" aria-label="Search people" autocapitalize="off" autocorrect="off" placeholder="Search by name or username" value="${esc(q)}" />
          <button class="btn sm primary" data-act="search-people">Search</button></div>
        <div style="margin-top:14px">${people.length ? people.map((u) => `<div class="row" style="margin-bottom:10px">
          ${personAvatar(u, "av")}<div class="grow"><div style="font-weight:600">${esc(u.name)}</div><div class="tiny">@${esc(u.username)}</div></div>
          ${u.inCrew ? `<span class="tiny">Already in</span>` : u.pending === "invite" ? `<span class="tiny">Invited</span>` : u.pending === "join" ? `<button class="btn sm primary" data-act="invite-friend" data-id="${u.id}">Approve</button>` : `<button class="btn sm primary" data-act="invite-friend" data-id="${u.id}">Tag</button>`}
        </div>`).join("") : (q ? `<div class="muted">No one matched “${esc(q)}”.</div>` : `<div class="muted">Search for someone to tag.</div>`)}</div>
        <button class="btn ghost" style="margin-top:8px" data-act="close-invite">Done</button></div></div>`;
    }
    if (o.type === "group") {
      const data = state.group;
      if (!data || !data.group) return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Close">✕</button></div></div><div class="empty">Couldn't load this crew.</div></div>`;
      const g = data.group;
      const members = data.members || [];
      const upcoming = data.upcoming;
      const isMember = data.membership === "member";
      const isAdmin = data.myRole === "owner" || data.myRole === "admin";
      let action = "";
      if (isMember) {
        action = `<button class="btn sm ghost" data-act="leave-group" data-id="${g.id}">Leave</button>`;
      } else if (data.membership === "invited") {
        const inv = (state.crewInbox.invites || []).find((x) => Number(x.group.id) === Number(g.id));
        action = inv
          ? `<button class="btn sm primary" data-act="accept-crew-request" data-id="${g.id}" data-rid="${inv.id}">Accept invite</button>
             <button class="btn sm ghost" data-act="deny-crew-request" data-id="${g.id}" data-rid="${inv.id}">Decline</button>`
          : `<button class="btn sm primary" data-act="join-group" data-id="${g.id}">Accept invite</button>`;
      } else if (data.membership === "requested") {
        action = `<button class="btn sm ghost" disabled>Requested</button>`;
      } else {
        action = `<button class="btn sm primary" data-act="join-group" data-id="${g.id}">${g.joinMode === "public" ? "Join group" : "Request to join"}</button>`;
      }
      const av = g.photoUrl
        ? `<div class="crew-hero-av" style="background-image:url('${esc(mediaUrl(g.photoUrl, 1280))}')"></div>`
        : `<div class="crew-hero-av emoji">${esc(g.emoji || "🧡")}</div>`;
      let body = `<div class="crew-hero">${av}<div class="grow">
          <div class="nm">${esc(g.name)}</div>
          <div class="tiny">${data.memberCount || members.length} members · ${g.joinMode === "public" ? "Open to join" : "Request to join"}${g.homeScene ? " · " + esc(g.homeScene) : ""}</div>
        </div></div>`;
      if (g.bio) body += `<p class="sub">${esc(g.bio)}</p>`;
      body += `<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0">${action}
        ${isMember ? `<button class="btn sm primary" data-act="invite-open" data-id="${g.id}">Tag friends</button>` : ""}
        ${isAdmin ? `<button class="btn sm ghost" data-act="edit-group" data-id="${g.id}">Edit</button>` : ""}
        ${data.myRole === "owner" ? `<button class="btn sm ghost" data-act="delete-group" data-id="${g.id}">Delete crew</button>` : ""}
      </div>`;
      if (isAdmin && (data.pendingJoins || []).length) {
        body += `<div class="label">Join requests</div>` + data.pendingJoins.map((r) => `<div class="row" style="margin-bottom:10px">
          ${personAvatar(r.user, "av")}<div class="grow"><div style="font-weight:600">${esc(r.user.name)}</div><div class="tiny">@${esc(r.user.username)}</div></div>
          <button class="btn sm primary" data-act="accept-crew-request" data-id="${g.id}" data-rid="${r.id}">Approve</button>
          <button class="btn sm ghost" data-act="deny-crew-request" data-id="${g.id}" data-rid="${r.id}">Deny</button>
        </div>`).join("");
      }
      body += `<div class="label">Members</div>` + members.map((m) => `<div class="row" style="margin-bottom:10px">
        <button type="button" class="row grow left-btn" data-act="open-profile" data-id="${m.id}" style="padding:0;gap:12px">
          ${personAvatar(m, "av")}<span class="grow" style="text-align:left"><span style="font-weight:600;display:block">${esc(m.name)}${m.isMe ? " (you)" : ""}</span>
          <span class="tiny">${esc(roleLabel(m.role))}${m.username ? " · @" + esc(m.username) : ""}</span></span>
        </button>
        ${isAdmin && !m.isMe && m.role !== "owner" ? `<button class="btn sm ghost" data-act="remove-member" data-id="${g.id}" data-uid="${m.id}">Remove</button>` : ""}
        ${data.myRole === "owner" && !m.isMe && m.role !== "owner" ? `<button class="btn sm ghost" data-act="toggle-admin" data-id="${g.id}" data-uid="${m.id}" data-role="${m.role === "admin" ? "member" : "admin"}">${m.role === "admin" ? "Remove admin" : "Make admin"}</button>` : ""}
      </div>`).join("");
      if (upcoming && upcoming.length) {
        body += `<div class="label" style="margin-top:8px">Shows they're going to</div>` + upcoming.map((e) => `<button type="button" class="event" style="margin-bottom:10px" data-act="event-from-group" data-id="${esc(e.id)}">
          <div class="event-main">
            <div class="thumb" style="background:${esc(e.color || "#1a0a00")}">${esc(e.emoji || "✺")}</div>
            <div class="grow"><div style="font-weight:600">${esc(e.name)}</div>
              <div class="muted">${esc(e.date || eventWhen(e))}${e.venue ? " · " + esc(e.venue) : ""}</div>
              <div class="tiny">${(e.going || []).map((u) => esc(u.name)).join(", ")}</div></div>
          </div>
        </button>`).join("");
      }
      if (isMember) {
        const msgs = state.groupMessages || [];
        body += `<div class="label" style="margin-top:8px">Crew chat</div>
          <div class="crew-chat">${msgs.length ? msgs.map(crewMsgHtml).join("") : `<div class="muted">Say hi to the crew.</div>`}</div>
          ${messagingSelfieHintHtml()}
          <div class="row" style="margin-top:10px"><input data-field="crewChat" aria-label="Message the crew" enterkeyhint="send" autocomplete="off" placeholder="Message the crew..." value="${esc(state.drafts.crewChat || "")}" />
            <button class="btn sm primary" data-act="send-crew-chat" data-id="${g.id}">Send</button></div>`;
      }
      return `<div class="overlay top-pad"><div class="header"><div class="left"><button class="icon-btn" data-act="close" aria-label="Close">✕</button><span style="font-weight:600">${esc(g.name)}</span></div></div>
        <div class="scroll pad">${body}${state.err ? `<div class="err">${esc(state.err)}</div>` : ""}</div></div>`;
    }
    return "";
  }

  function viewGenreSheet() {
    const o = state.overlay;
    if (!o || o.type !== "genre") return "";
    const g = genreOf(o.id);
    const name = (g && g.name) || "Genre";
    const people = state.genrePeople || [];
    const events = state.genreEvents || [];
    const loading = Boolean(o.loading);
    let body = "";
    if (loading) body += `<p class="muted"><span class="spin"></span> Finding people and shows…</p>`;
    if (people.length) {
      body += `<div class="label">People into ${esc(name)}</div>`;
      body += people.map((p) => `<button type="button" class="nearby card row" style="margin-bottom:8px;width:100%;text-align:left" data-act="open-profile" data-id="${p.id}">
        ${personAvatar(p, "av sm")}
        <div class="grow"><div style="font-weight:600">${esc(p.name)}${p.age ? ", " + p.age : ""}</div>
          ${genreRow(p, { compact: true, max: 3, tappable: false })}
          ${p.sharedGenreChip ? `<div class="tiny meet-mini">${esc(p.sharedGenreChip)}</div>` : ""}
        </div></button>`).join("");
    } else if (!loading) {
      body += `<p class="muted">No one has this badge yet. Be one of the first — add it in Edit Profile.</p>`;
    }
    if (events.length) {
      body += `<div class="label" style="margin-top:16px">Upcoming shows</div>`;
      body += events.map((e) => `<button type="button" class="event" style="margin-bottom:8px;width:100%;text-align:left" data-act="event" data-id="${esc(e.id)}">
        <div class="event-main"><div class="thumb" style="background:${esc(e.color || "#1a0a00")}">${esc(e.emoji || "✺")}</div>
          <div class="grow"><div style="font-weight:600">${esc(e.name)}</div>
            <div class="muted">${esc(e.date || "")}${e.venue ? " · " + esc(e.venue) : ""}</div></div></div>
      </button>`).join("");
    }
    return `<div class="sheet-bg" data-act="close-genre"><div class="sheet badge-sheet" data-stop="1"><div class="grab"></div>
      <h2 class="h2" style="font-size:22px">${esc(name)}</h2>
      <p class="sub">Ravers and upcoming shows tagged with this sound.</p>
      ${g ? `<div style="margin-bottom:12px">${personGenres({ vibes: [g.id] })}</div>` : ""}
      ${body}
      <button type="button" class="btn primary" style="margin-top:16px" data-act="discover-genre" data-id="${esc((g && g.id) || o.id || "")}">Show in Discover</button>
      <button type="button" class="btn ghost" style="margin-top:8px" data-act="close-genre">Close</button>
    </div></div>`;
  }

  let appParts = null;
  let renderFailures = 0;
  // Never leave the screen stuck: if drawing fails, drop whatever sheet or overlay was open and draw again.
  function render() {
    if (chatComposerFocused() && state.view === "app" && isChatOpen()) {
      refreshOpenChat();
      return;
    }
    if (state.view === "app" && !state.overlay) { const pn = pendingNoticeOverlay(); if (pn) state.overlay = pn; }
    if (state.view === "app" && state.pendingShare && !state.pendingShare.shown && !state.overlay) { state.pendingShare.shown = true; state.overlay = { type: "shareCard" }; }
    if (state.view === "app" && !state.overlay && pushState.wantAsk) { const pa = pushAskOverlay(); if (pa) state.overlay = pa; }
    try { document.body.classList.toggle("nav-v2", navV2()); } catch (_) {}
    try {
      renderScreen();
      renderFailures = 0;
      if (KP) { try { KP.afterRender(); } catch (_) {} }
      if (songAudio.key && !document.querySelector('[data-song-key="' + songAudio.key.replace(/"/g, "") + '"]')) stopSong();
      else if (songAudio.key) songPaint();
      syncVideo();
    } catch (err) {
      appParts = null;
      renderFailures++;
      try { console.error("Raveheart render failed", err); } catch (_) {}
      if (renderFailures > 2) { showRecoveryScreen(err); return; }
      state.overlay = null; state.overlayBack = null; state.badgeSheet = null; state.storyViewer = null; state.photoViewer = null; state.openPost = null;
      try { stopStoryPlayback(); } catch (_) {}
      render();
      toast("Something glitched, so we reset the screen.", "err");
    }
  }
  function showRecoveryScreen(err) {
    const root = document.getElementById("app");
    root.innerHTML = `<div class="screen splash top-pad"><div class="inner"><h1 class="wordmark grad">Raveheart</h1>
      <p style="margin-top:12px">Raveheart hit a snag loading this screen.</p>
      <p class="tiny" style="margin-top:6px;opacity:.6">${esc((err && err.message) || "")}</p>
      <button class="btn primary" style="margin-top:20px;max-width:280px" data-act="hard-reload">Reload Raveheart</button></div></div>`;
  }
  function renderScreen() {
    const root = document.getElementById("app");
    let html = "";
    if (state.view === "boot") html = `<div class="screen splash top-pad"><div class="inner">${beads(8, "lg")}<h1 class="wordmark grad">Raveheart</h1><p class="sub" style="margin-top:12px"><span class="spin"></span> ${state.bootSlow ? "Waking up Raveheart…" : "Loading…"}</p>${state.bootSlow ? `<p class="tiny" style="margin-top:8px;opacity:.7">The server naps when nobody's on. This can take up to 30 seconds.</p>${state.bootSlow > 1 ? `<button class="btn primary" style="margin-top:18px;max-width:280px" data-act="hard-reload">Try again</button>` : ""}` : ""}</div></div>`;
    else if (state.view === "offline") html = `<div class="screen splash top-pad"><div class="inner">${beads(8, "lg")}<h1 class="wordmark grad">Raveheart</h1>
      <h2 class="h2" style="margin-top:18px">Can't reach Raveheart</h2>
      <p class="sub" style="margin-top:8px">${esc(state.err && state.err !== "Can't reach Raveheart right now." ? state.err : "Check your connection, then try again.")}</p>
      <button class="btn primary" style="margin-top:20px;max-width:280px" data-act="retry-boot">Try again</button></div></div>`;
    else if (state.view === "claim") html = viewClaim();
    else if (state.view === "auth") html = viewAuth();
    else if (state.view === "ageBlocked") html = viewAgeBlocked();
    else if (state.view === "banned") html = viewBanned();
    else if (state.view === "inviteOnly") html = viewInviteOnly();
    else if (state.view === "verify") html = viewVerify();
    else if (state.view === "termsAccept") html = viewTermsAccept();
    else if (state.view === "shareLanding") html = viewShareLanding();
    else if (state.view === "showLanding") html = viewShowLanding();
    else if (state.view === "joinLanding") html = viewJoinLanding();
    else if (state.view === "adminVerify") html = viewAdminVerify();
    else if (state.view === "onboard") { html = viewOnboard(); if (state.showPicker) html = html.replace(/<\/div>\s*$/, viewShowPicker() + "</div>"); }
    else if (state.me && state.me.selfie && state.me.selfie.blocked) html = viewSelfieGate();
    else {
      let body = "";
      const skel = navV2() && KP && state.tabLoading === state.tab && Date.now() - (state.tabLoadingAt || 0) < 8000 && (
        (state.tab === "discover" && !(state.feed || []).length) ||
        (state.tab === "events" && !(state.events || []).length) ||
        (state.tab === "matches" && !(state.matches || []).length));
      if (skel) body = header(state.tab === "events" ? "Shows" : state.tab === "matches" ? "Chats" : "Raveheart", "") + `<div class="scroll">${KP.skeletonHtml(state.tab)}</div>`;
      else if (state.tab === "home") body = viewHome();
      else if (state.tab === "discover") body = viewDiscover();
      else if (state.tab === "likes") body = viewLikes();
      else if (state.tab === "events") body = viewEvents();
      else if (state.tab === "kandi") body = viewKandi();
      else if (state.tab === "matches") body = viewMatches();
      else if (state.tab === "map" && CM && CM.enabled()) body = CM.viewHtml();
      else body = viewYou();
      const storyOpen = Boolean(state.storyViewer);
      html = `<div class="screen has-tabs${storyOpen ? " story-open" : ""}"></div>`;
      // Parse each part on its own so stray or nested tags in one screen stay contained inside .screen.
      appParts = [body, safetyDock(), SC && SC.pillHtml ? SC.pillHtml() : "", tabbar(), overlays(), viewGenreSheet(), viewShowPicker(), photoViewerHtml(), state.screeningSheet ? screeningSheetHtml() : "", state.termsSendBox && termsSendBoxApplies() ? termsSendBoxHtml() : "", termsBannerHtml()];
    }
    // Keep scroll position and the focused field across re-renders (likes, follows, typing feedback).
    const v = state.storyViewer;
    const pv = state.photoViewer;
    const key = state.view + "|" + state.tab + "|" + state.feedTab + "|" + ((state.overlay && state.overlay.type) || "") + "|" + ((state.overlay && state.overlay.type === "genre" && state.overlay.id) || "") + "|" + (v ? (v.ringIndex + ":" + v.storyIndex + ":" + (v.showViewers ? "v" : "")) : "") + "|" + (pv ? ("pv" + pv.index) : "");
    const scrollers = Array.from(root.querySelectorAll(".scroll, .overlay, .sheet"));
    const saved = lastRenderKey === key ? scrollers.map((n) => n.scrollTop) : null;
    const active = document.activeElement;
    const focusField = active && root.contains(active) && active.getAttribute ? active.getAttribute("data-field") : null;
    let selStart = null, selEnd = null;
    if (focusField) { try { selStart = active.selectionStart; selEnd = active.selectionEnd; } catch (_) {} }
    root.innerHTML = html;
    if (appParts) {
      const screen = root.firstElementChild;
      screen.innerHTML = appParts[0];
      for (let i = 1; i < appParts.length; i++) if (appParts[i]) screen.insertAdjacentHTML("beforeend", appParts[i]);
      appParts = null;
    }
    if (saved) {
      Array.from(root.querySelectorAll(".scroll, .overlay, .sheet")).forEach((n, i) => { if (saved[i]) n.scrollTop = saved[i]; });
    }
    lastRenderKey = key;
    if (focusField) {
      const again = root.querySelector('[data-field="' + focusField + '"]');
      if (again) {
        try { again.focus({ preventScroll: true }); } catch (_) { again.focus(); }
        if (selStart != null) { try { again.setSelectionRange(selStart, selEnd); } catch (_) {} }
      }
    }
    root.querySelectorAll("[data-act]").forEach((n) => {
      const k = n.getAttribute("data-act") + ":" + (n.getAttribute("data-id") || "");
      if (busyActs.has(k)) { n.classList.add("busy"); n.setAttribute("aria-busy", "true"); }
    });
    hydrateLazy(root);
    try { hydrateCityPickers(); } catch (_) {}
    if (window.KandiShowFriends) {
      try { KandiShowFriends.afterRender(); } catch (_) {}
    }
    if (window.KandiTrades && KandiTrades.afterRender) {
      try { KandiTrades.afterRender(); } catch (_) {}
    }
    if (state.storyViewer) startStoryPlayback();
    else stopStoryPlayback();
    bindVoiceControls();
    scheduleMarkRead();
    if (SC) { try { SC.afterRender(); } catch (_) {} }
    if (CM) { try { CM.afterRender(); } catch (_) {} }
    document.body.classList.toggle("chat-open", !!(state.view === "app" && state.overlay && state.overlay.type === "chat"));
    document.body.classList.toggle("sheet-open", !!document.querySelector(".sheet-bg"));
    document.body.classList.toggle("safety-dock-on", !!(state.view === "app" && state.safetyCheck && document.querySelector(".safety-dock")));
    document.body.classList.toggle("sc-pill-on", !!(state.view === "app" && document.querySelector(".sc-pill")));
    document.body.classList.toggle("photo-viewer-open", !!state.photoViewer);
    bindPhotoViewer();
  }
  let lastRenderKey = "";
  const busyActs = new Set();
  // Find My Crew (public/show-crew.js). Optional: the app works without it.
  const SC = window.KandiShowCrew || null;
  if (SC) SC.init({ state, api, render: () => render(), toast, esc, personAvatar, loadReferral });
  // Find My Crew map tab (public/crew-map.js). Only shown when the server reports v2.
  const CM = window.KandiCrewMap || null;
  if (CM) CM.init({ state, api, render: () => render(), esc, personAvatar, header: (t, r) => header(t, r), safetyCard: () => safetyEventsCard() });
  // Nav v2 polish (public/nav-polish.js): show-night card, ticker, show hero, motion, haptics. v2 only.
  const KP = window.KandiPolish || null;
  if (KP) KP.init({ state, esc, personAvatar, navV2: () => navV2(), eventIsOver: (e) => eventIsOver(e), crewEnabled: () => Boolean(CM && CM.enabled()), SC });

  async function handle(act, el, extra) {
    const id = el && el.getAttribute("data-id");
    // Utah 13-67-103: show the no-background-screening notice before the first message.
    if (FIRST_SEND_ACTS.includes(act) && needsScreeningNotice()) {
      rememberFirstSend(act, id);
      state.screeningSheet = true; render(); return;
    }
    if (act === "ack-screening-notice") {
      state.screeningSheet = false; render();
      const acked = await ackScreeningNotice();
      if (acked === "stale") { state.screeningSheet = true; render(); return; }
      const hadWaiters = screeningWaiters.length > 0;
      settleScreeningWaiters(acked === "ok");
      const sent = await resumeFirstSend();
      if (sent) toast("Sent. Thanks for reading.");
      else if (!hadWaiters && !state.termsSendBox && !state.screeningSheet) toast("Thanks. You can message now.");
      render(); return;
    }
    if (act === "ack-safety-notice") {
      state.overlay = null; render();
      await ackNotice({ safety: true });
      maybeShowPrefsCard();
      render(); return;
    }
    if (act === "ack-fraud-notice") {
      state.overlay = null;
      await ackNotice({ fraudNoticeId: Number(id) });
      maybeShowPrefsCard();
      render(); return;
    }
    if (act === "ack-beta-notice") {
      state.overlay = null;
      await ackNotice({ beta: true });
      render(); return;
    }
    if (act === "ack-mod-warning") {
      state.overlay = null;
      await ackNotice({ warning: true });
      maybeShowPrefsCard();
      render(); return;
    }
    if (act === "open-safety-tips") { state.overlay = { type: "safetyNotice", fromSettings: true, returnTo: state.overlay }; render(); return; }
    if (act === "open-misconduct") {
      state.err = "";
      if (!state.me || !state.me.notices || !state.me.notices.safetyNoticeAt) state.safetyNoticeDeferred = true;
      state.overlay = { type: "misconduct", reason: "", returnTo: state.overlay && state.overlay.type === "settings" ? state.overlay : null };
      render(); return;
    }
    if (act === "misconduct-reason") { if (state.overlay) state.overlay.reason = id; render(); return; }
    if (act === "submit-misconduct") {
      const details = String(state.drafts.misconductDetails || "").trim();
      if (details.length < 5) { state.err = "Tell us what happened (a sentence is fine)."; render(); return; }
      state.err = "";
      try {
        await api("/api/report/misconduct", { method: "POST", body: { username: state.drafts.misconductUser || "", details, reason: (state.overlay && state.overlay.reason) || "Misconduct" } });
      } catch (err) { state.err = (err && err.message) || "Couldn't send that. Try again or email safety@raveheart.app."; render(); return; }
      state.drafts.misconductUser = ""; state.drafts.misconductDetails = "";
      state.overlay = null; render();
      toast("Report sent. Our team reviews every report within 24 hours. In an emergency, call 911.");
      return;
    }
    if (act === "abuse-report-msg") {
      // "Does this bother you?" -> Report: the existing message report sheet, Harassment preselected.
      const other = state.chatWith;
      if (!other) return;
      state.overlay = { type: "report", id: Number(other.id), reason: "Harassment or threats", messageId: Number(id), context: "message" };
      setTimeout(() => { if (state.overlay && state.overlay.type === "report") render(); }, 0);
      return;
    }
    if (act === "abuse-report-user") {
      state.overlay = { type: "report", id: Number(id), reason: "Harassment or threats" };
      setTimeout(() => { if (state.overlay && state.overlay.type === "report") render(); }, 0);
      return;
    }
    if (act === "nudge-report-msg") {
      // Safety nudge -> Report: the existing message report sheet, "Scam or asking for money" preselected.
      const other = state.chatWith;
      if (!other) return;
      state.overlay = { type: "report", id: Number(other.id), reason: "Scam or asking for money", messageId: Number(id), context: "message" };
      setTimeout(() => { if (state.overlay && state.overlay.type === "report") render(); }, 0);
      return;
    }
    if (act === "nudge-report-user") {
      state.overlay = { type: "report", id: Number(id), reason: "Scam or asking for money" };
      setTimeout(() => { if (state.overlay && state.overlay.type === "report") render(); }, 0);
      return;
    }
    if (act === "nudge-fine") {
      abuseMarkFine(String(id || ""));
      document.querySelectorAll(".nudge-prompt").forEach((n) => { if (n.getAttribute("data-nudge-key") === String(id || "")) n.remove(); });
      return;
    }
    if (act === "abuse-fine") {
      abuseMarkFine(String(id || ""));
      document.querySelectorAll(".abuse-prompt").forEach((n) => { if (n.getAttribute("data-abuse-key") === String(id || "")) n.remove(); });
      return;
    }
    if (act === "report-msg") {
      const other = state.chatWith;
      if (!other) return;
      state.overlay = { type: "report", id: Number(other.id), reason: "", messageId: Number(id), context: "message" };
      setTimeout(() => { if (state.overlay && state.overlay.type === "report") render(); }, 0);
      return;
    }
    if (act === "report-photo") {
      const pv = state.photoViewer;
      if (!pv || !pv.userId) return;
      const item = pv.items[pv.index || 0] || {};
      state.photoViewer = null;
      state.overlay = { type: "report", id: Number(pv.userId), reason: "", photoUrl: item.url || "", context: "photo", returnTo: state.overlay };
      setTimeout(() => { if (state.overlay && state.overlay.type === "report") render(); }, 0);
      render();
      return;
    }
    if (window.KandiShowFriends && act && act.indexOf("sf-") === 0) {
      try { if (await KandiShowFriends.handle(act, el)) return; } catch (err) { toast((err && err.message) || "Something went wrong.", "err"); return; }
    }
    if (window.KandiTrades && KandiTrades.handle) {
      const used = await KandiTrades.handle(act, el, extra, id);
      if (used) return;
    }
    if (act === "song-play") { closeSpDock(); toggleSong(el); return; }
    if (act === "song-spotify") { openSpDock(el); return; }
    if (SC && act && act.indexOf("screw-") === 0) {
      try { await SC.handle(act, el); } catch (err) { toast((err && err.message) || "Something went wrong.", "err"); }
      return;
    }
    if (act === "show-pick-open") {
      if (!state.eventsLoaded && !pickableEvents().length) { try { await loadEvents(); } catch (_) {} }
      const mode = (id === "post" || id === "story" || id === "filter" || id === "live") ? id : "going";
      if (mode === "filter" && !isPlus()) {
        if (hidePurchases()) return;
        state.overlay = Object.assign({}, state.overlay || {}, { type: "paywall", reason: "filters" });
        render(); return;
      }
      let sel;
      if (mode === "going") sel = goingIds();
      else if (mode === "filter") sel = filterShowIds();
      else if (mode === "live") sel = (state.live && state.live.eventId) ? [String(state.live.eventId)] : [];
      else sel = taggedShowId(mode) ? [taggedShowId(mode)] : [];
      state.showPicker = { mode, sel, q: "", cat: "all" };
      render();
      return;
    }
    if (act === "show-pick-cancel" || (act === "close" && state.showPicker)) { state.showPicker = null; render(); return; }
    if (act === "show-pick-cat") { if (state.showPicker) { state.showPicker.cat = id || "all"; filterShowPicker(); } return; }
    if (act === "show-pick-toggle") {
      const sp = state.showPicker;
      if (!sp) return;
      const sid = String(id);
      if (sp.mode === "post" || sp.mode === "story" || sp.mode === "live") {
        sp.sel = sp.sel.includes(sid) ? [] : [sid];
        const sheet = el.closest(".show-pick") || document.querySelector(".show-pick");
        if (sheet) {
          sheet.querySelectorAll(".show-opt").forEach((o) => {
            const on = sp.sel.includes(String(o.getAttribute("data-id")));
            o.classList.toggle("on", on);
            o.setAttribute("aria-selected", String(on));
          });
        }
        paintShowPickCount();
        return;
      }
      const on = !sp.sel.includes(sid);
      sp.sel = on ? sp.sel.concat(sid) : sp.sel.filter((x) => x !== sid);
      el.classList.toggle("on", on);
      el.setAttribute("aria-selected", String(on));
      paintShowPickCount();
      return;
    }
    if (act === "show-pick-done") {
      const sp = state.showPicker;
      if (!sp) return;
      if (sp.mode === "post" || sp.mode === "story") {
        const picked = sp.sel[0] || "";
        if (sp.mode === "post") state.drafts.postEvent = picked;
        else state.drafts.storyEvent = picked;
        state.showPicker = null;
        render();
        return;
      }
      if (sp.mode === "filter") {
        state.filters.event = eventFilterValue(sp.sel);
        state.showPicker = null;
        render();
        if (!(state.overlay && state.overlay.type === "filters")) await loadFeed();
        render();
        return;
      }
      if (sp.mode === "live") {
        const picked = sp.sel[0] || "";
        state.showPicker = null;
        if (picked) {
          state.live.eventId = picked;
          if (state.live.on) await api("/api/live", { method: "POST", body: { on: true, eventId: picked, meetupSpot: state.live.meetupSpot } });
          try {
            const near = await api("/api/live?eventId=" + encodeURIComponent(picked));
            state.nearby = near.nearby || [];
          } catch (_) {}
        }
        render();
        return;
      }
      el.textContent = "Saving…";
      const r = await saveGoing(sp.sel);
      state.showPicker = null;
      render();
      if (r.failed) toast("Couldn't save " + r.failed + (r.failed === 1 ? " show" : " shows") + ". Try again.", "err");
      else if (r.changed) toast("Your shows are saved");
      try { await loadEvents(); } catch (_) {}
      if (state.live && !state.live.eventId) { const g = (state.events || []).find((e) => e.imGoing); if (g) state.live.eventId = g.id; }
      render();
      return;
    }
    if (act === "show-unpick") {
      const mode = (el && el.getAttribute("data-mode")) || "going";
      if (mode === "post") { state.drafts.postEvent = ""; render(); return; }
      if (mode === "story") { state.drafts.storyEvent = ""; render(); return; }
      if (mode === "filter") {
        state.filters.event = eventFilterValue(filterShowIds().filter((x) => x !== String(id)));
        render();
        if (!(state.overlay && state.overlay.type === "filters")) await loadFeed();
        render();
        return;
      }
      if (mode === "live") { state.live.eventId = ""; render(); return; }
      const r = await saveGoing(goingIds().filter((x) => x !== String(id)));
      render();
      if (r.failed) toast("Couldn't remove that show. Try again.", "err");
      try { await loadEvents(); } catch (_) {}
      render();
      return;
    }
    if (act === "venue-map-open") {
      if (SC && SC.openVenueMap) await SC.openVenueMap(id);
      return;
    }
    if (act === "show-invite-open") {
      const ev = findEvent(id);
      if (!ev) { toast("Couldn't load that show.", "err"); return; }
      const prev = state.overlay;
      state.err = "";
      state.overlay = { type: "inviteShow", id: ev.id, event: ev, returnTo: prev && prev.type === "event" ? prev : (prev && prev.type === "inviteShow" ? prev.returnTo : null) };
      render();
      if (!(state.matches || []).length) {
        try { await loadMatches(); } catch (_) {}
        render();
      }
      return;
    }
    if (act === "show-invite-close") {
      state.err = "";
      state.overlay = (state.overlay && state.overlay.returnTo) || null;
      render();
      return;
    }
    if (act === "show-invite-share") {
      const ev = (state.overlay && state.overlay.event) || findEvent(id);
      if (!ev) { toast("Couldn't load that show.", "err"); return; }
      const url = location.origin + "/s/" + encodeURIComponent(ev.id);
      const text = "Come to " + ev.name + (ev.venue ? " at " + ev.venue : "") + " — join me on Raveheart.";
      try {
        if (navigator.share) { await navigator.share({ title: ev.name, text, url }); return; }
      } catch (e) { if (e && e.name === "AbortError") return; }
      try { await navigator.clipboard.writeText(url); toast("Link copied"); }
      catch (_) { toast(url); }
      return;
    }
    try {
      state.err = "";
      if (act === "show-invite-send") {
        const evId = state.overlay && state.overlay.id;
        if (!evId) return;
        const data = await api("/api/events/" + encodeURIComponent(evId) + "/invite", { method: "POST", body: { userId: Number(id) } });
        const name = (data.to && data.to.name) || "your match";
        toast("Invite sent to " + name);
        render();
        return;
      }
      if (act === "show-invite-respond") {
        const answer = (el && el.getAttribute("data-answer")) || "";
        const data = await api("/api/events/invites/" + encodeURIComponent(id) + "/respond", { method: "POST", body: { response: answer } });
        if (data.message) {
          const i = (state.chat || []).findIndex((m) => Number(m.id) === Number(data.message.id));
          if (i >= 0) state.chat[i] = data.message;
        }
        const eventId = (data.message && data.message.showInvite && (data.message.showInvite.eventId || data.message.showInvite.id)) || "";
        applyRsvpResult(eventId, answer === "in", data);
        if (answer === "in") toast("You're going");
        else toast("Got it");
        try { await loadEvents(); } catch (_) {}
        render();
        return;
      }
      if (act === "song-search") {
        const q = String(state.drafts.songQuery || "").trim();
        const ss = state.songSearch = state.songSearch || { results: [], open: true };
        if (q.length < 2) { ss.error = "Type at least 2 letters."; render(); return; }
        ss.loading = true; ss.error = ""; ss.q = q; render();
        try {
          const data = await api("/api/music/search?q=" + encodeURIComponent(q));
          if (state.songSearch !== ss || ss.q !== q) return;
          ss.results = data.results || [];
          ss.source = data.source || ""; ss.hasMore = Boolean(data.hasMore); ss.nextOffset = Number(data.nextOffset) || 0; ss.loadingMore = false;
        } catch (e) {
          ss.results = []; ss.hasMore = false; ss.error = e.message || "Search failed. Try again.";
        }
        ss.loading = false; render(); return;
      }
      if (act === "song-more" || act === "artist-more") {
        const ss = act === "song-more" ? state.songSearch : state.artistSearch;
        if (!ss || !ss.hasMore || ss.loadingMore || !ss.q) return;
        ss.loadingMore = true; ss.error = ""; render();
        try {
          const data = await api("/api/music/search?" + (act === "artist-more" ? "type=artist&" : "") + "q=" + encodeURIComponent(ss.q) + "&offset=" + encodeURIComponent(ss.nextOffset || 0));
          if ((act === "song-more" ? state.songSearch : state.artistSearch) !== ss) return;
          const same = act === "song-more" ? sameSong : sameArtist;
          for (const r of (data.results || [])) if (!ss.results.some((x) => same(x, r))) ss.results.push(r);
          ss.hasMore = Boolean(data.hasMore); ss.nextOffset = Number(data.nextOffset) || 0;
        } catch (e) {
          ss.error = e.message || "Couldn't load more. Try again.";
        }
        ss.loadingMore = false; render(); return;
      }
      if (act === "song-pick") {
        const ss = state.songSearch || { results: [] };
        const song = (ss.results || [])[Number(id)];
        const d = state.editDraft;
        if (song && d) {
          d.songs = d.songs || [];
          if (d.songs.length >= MAX_SONGS) toast("You can add up to " + MAX_SONGS + " songs.", "warn");
          else if (!d.songs.some((x) => sameSong(x, song))) { stopSong(); d.songs.push(song); toast("Added “" + song.title + "”"); }
          if (d.songs.length >= MAX_SONGS) ss.open = false;
        }
        render(); return;
      }
      if (act === "song-change") { if (state.songSearch) state.songSearch.open = true; else state.songSearch = { results: [], open: true }; render(); return; }
      if (act === "song-cancel-change") { if (state.songSearch) state.songSearch.open = false; render(); return; }
      if (act === "song-remove") {
        stopSong();
        const d = state.editDraft;
        if (d && d.songs) d.songs.splice(Number(id) || 0, 1);
        render(); return;
      }
      if (act === "artist-search") {
        const q = String(state.drafts.artistQuery || "").trim();
        const ss = state.artistSearch = state.artistSearch || { results: [] };
        if (q.length < 2) { ss.error = "Type at least 2 letters."; render(); return; }
        ss.loading = true; ss.error = ""; ss.q = q; render();
        try {
          const data = await api("/api/music/search?type=artist&q=" + encodeURIComponent(q));
          if (state.artistSearch !== ss || ss.q !== q) return;
          ss.results = data.results || [];
          ss.source = data.source || ""; ss.hasMore = Boolean(data.hasMore); ss.nextOffset = Number(data.nextOffset) || 0; ss.loadingMore = false;
        } catch (e) {
          ss.results = []; ss.hasMore = false; ss.error = e.message || "Search failed. Try again.";
        }
        ss.loading = false; render(); return;
      }
      if (act === "artist-pick") {
        const ss = state.artistSearch || { results: [] };
        const artist = (ss.results || [])[Number(id)];
        const d = state.editDraft;
        if (artist && d) {
          d.artists = d.artists || [];
          if (d.artists.length >= MAX_ARTISTS) toast("You can add up to " + MAX_ARTISTS + " top artists.", "warn");
          else if (!d.artists.some((x) => sameArtist(x, artist))) { d.artists.push(artist); toast("Added “" + artist.name + "”"); }
        }
        render(); return;
      }
      if (act === "artist-remove") {
        const d = state.editDraft;
        if (d && d.artists) d.artists.splice(Number(id) || 0, 1);
        render(); return;
      }
      if (act === "video-tap") { videoTap(el.getAttribute("data-key") || ""); return; }
      if (act === "video-sound") { videoSound(el.getAttribute("data-key") || ""); return; }
      if (act === "song-up" || act === "song-down") {
        const d = state.editDraft; const i = Number(id) || 0; const j = act === "song-up" ? i - 1 : i + 1;
        if (d && d.songs && j >= 0 && j < d.songs.length) { const t = d.songs[i]; d.songs[i] = d.songs[j]; d.songs[j] = t; }
        render(); return;
      }
      if (act === "open-notifs") {
        const prev = state.overlay;
        state.overlay = { type: "notifs", returnTo: prev && prev.type === "settings" ? prev : null };
        render();
        await loadNotifs();
        render();
        if (state.notifUnread) {
          await api("/api/notifications/seen", { method: "POST", body: {} });
          state.notifUnread = 0;
          setTimeout(() => { (state.notifs || []).forEach((n) => { n.unread = false; }); if (state.overlay && state.overlay.type === "notifs") render(); }, 2500);
          render();
        }
        return;
      }
      if (act === "open-settings") { state.overlay = { type: "settings" }; render(); quiet(Promise.all([loadBlocks(), loadBlockedContacts(), loadReferral()]).then(() => render())); return; }
      if (act === "chat-menu") {
        state.overlay = { type: "chatMenu", weMet: null, returnTo: state.overlay };
        render();
        try { const r = await api("/api/matches/" + id + "/we-met"); if (state.overlay && state.overlay.type === "chatMenu") { state.overlay.weMet = r.answer; render(); } } catch (_) {}
        return;
      }
      if (act === "we-met") {
        const answer = el.getAttribute("data-t");
        await api("/api/matches/" + id + "/we-met", { method: "POST", body: { answer } });
        if (state.overlay && state.overlay.type === "chatMenu") state.overlay.weMet = answer;
        toast(answer === "yes" ? "Love that for you two 🎉" : "Got it. Thanks!");
        render(); return;
      }
      if (act === "ask-unmatch") {
        const p = state.chatWith || {};
        const kind = (matchForUser(p.id || id) || {}).matchKind;
        const conf = (meetCopy().unmatchConfirm && meetCopy().unmatchConfirm(kind, p.name || "this person")) || { title: (isFriendKind(kind) ? "Remove " : "Unmatch ") + (p.name || "this person") + (isFriendKind(kind) ? " as a friend?" : "?"), body: "Your chat will be deleted and you won't see each other again. They won't be told why.", okLabel: isFriendKind(kind) ? "Remove friend" : "Unmatch" };
        state.overlay = { type: "confirm", title: conf.title, body: conf.body, okLabel: conf.okLabel, danger: true, okAct: "unmatch", okId: String(id), matchKind: kind };
        render(); return;
      }
      if (act === "ask-logout") {
        state.overlay = { type: "confirm", title: "Log out of Raveheart?", body: "You can log back in anytime with your username and password.", okLabel: "Log out", okAct: "logout", returnTo: state.overlay };
        render(); return;
      }
      if (act === "push-ask-cancel") {
        try { localStorage.setItem("rh_push_asked_v2", String(Date.now())); } catch (_) {}
        pushState.wantAsk = false;
        state.overlay = null; render(); return;
      }
      if (act === "push-ask-allow") {
        pushState.wantAsk = false;
        state.overlay = null; render();
        const ok = await pushAllow();
        if (!ok) toast(pushPlugin() ? "Notifications are off. You can turn them on for Raveheart in your phone's Settings." : "Notifications are blocked. Allow them for Raveheart in your browser or phone settings.");
        return;
      }
      if (act === "confirm-ok") {
        const o = state.overlay || {};
        state.overlay = null;
        if (o.okAct === "unmatch") {
          await api("/api/matches/" + o.okId + "/unmatch", { method: "POST", body: {} });
          state.chatWith = null; state.tab = "matches";
          await Promise.all([loadMatches(), loadUnread()]);
          toast((meetCopy().unmatchDoneToast && meetCopy().unmatchDoneToast(o.matchKind)) || (isFriendKind(o.matchKind) ? "Removed" : "Unmatched"));
          render(); return;
        }
        if (o.okAct === "push-allow") {
          state.overlay = o.returnTo || null;
          render();
          const ok = await pushAllow();
          if (!ok) toast("Notifications are off. You can turn them on for Raveheart in your phone's Settings.");
          return;
        }
        if (o.okAct === "delete-post") {
          await api("/api/posts/" + o.okId, { method: "DELETE", body: {} });
          state.homePosts = (state.homePosts || []).filter((p) => String(p.id) !== String(o.okId));
          if (state.profile && state.profile.posts) state.profile.posts = state.profile.posts.filter((p) => String(p.id) !== String(o.okId));
          toast("Post deleted");
          render(); return;
        }
        if (o.okAct) return handle(o.okAct, el);
        render(); return;
      }
      if (act === "share-post") { await shareLink("/?post=" + id, "A post on Raveheart"); return; }
      if (act === "share-profile") {
        if (state.me && String(id || state.me.id) === String(state.me.id)) {
          const data = await api("/api/me/share-link");
          await shareProfileUrl(data.url);
          return;
        }
        await shareLink("/?u=" + id, "A raver on Raveheart"); return;
      }
      if (act === "share-reset") {
        state.overlay = { type: "confirm", title: "Reset your share link?", body: "Links you've already sent stop working. People who already follow you stay.", okLabel: "Reset link", okAct: "share-reset-ok", returnTo: state.overlay };
        render(); return;
      }
      if (act === "share-reset-ok") {
        const data = await api("/api/me/share-link/reset", { method: "POST", body: {} });
        toast("New link ready. Old links no longer work.");
        if (state.overlay && state.overlay.type === "shareShow") state.overlay.url = data.url;
        render(); return;
      }
      if (act === "toggle-share-follow") {
        const on = !(state.me && state.me.allowLinkFollows !== false);
        const data = await api("/api/me/share-settings", { method: "PUT", body: { allowLinkFollows: on } });
        if (state.me) state.me.allowLinkFollows = data.allowLinkFollows;
        render(); return;
      }
      if (act === "toggle-push") {
        const wasOn = !!(state.me && state.me.pushEnabled !== false);
        // Shows On but the phone/browser hasn't allowed notifications: ask now instead of turning it Off.
        let needsAsk = false;
        if (wasOn) {
          try {
            const pa = pushApi();
            // Browsers only show their prompt straight from a tap, so no await before asking on the web.
            if (pa && pa.web) needsAsk = webPerm() !== "granted" && webPushKey !== "";
            else if (pa) { const r = (await pa.checkPermissions()).receive; needsAsk = r !== "granted" && r !== "unavailable"; }
          } catch (_) { needsAsk = false; }
        }
        const on = needsAsk ? true : !wasOn;
        if (on) {
          const ok = await pushAllow();
          if (!ok) toast(pushPlugin() ? "Turn on notifications for Raveheart in your phone's Settings first." : "Notifications are blocked. Allow them for Raveheart in your browser or phone settings.");
        }
        if (needsAsk) { render(); return; }
        const data = await api("/api/me/push-settings", { method: "PUT", body: { enabled: on } });
        if (state.me) state.me.pushEnabled = data.pushEnabled;
        render(); return;
      }
      if (act === "share-copy") {
        const url = (state.overlay && state.overlay.url) || "";
        try { await navigator.clipboard.writeText(url); toast("Link copied"); } catch (_) { toast("Press and hold the link to copy it."); }
        return;
      }
      if (act === "share-follow") {
        const sc = state.pendingShare;
        if (!sc || !sc.profile) { state.overlay = null; render(); return; }
        const data = await api("/api/users/" + sc.profile.id + "/follow", { method: "POST", body: { k: sc.token } });
        sc.following = Boolean(data.following);
        toast("You're following " + (sc.profile.name || "them") + ".");
        render(); return;
      }
      if (act === "share-close") { state.pendingShare = null; state.overlay = null; render(); return; }
      if (act === "share-view-profile") {
        const pid = state.pendingShare && state.pendingShare.profile && state.pendingShare.profile.id;
        state.pendingShare = null; state.overlay = null;
        if (pid) { await handle("open-profile", { getAttribute: (k) => (k === "data-id" ? String(pid) : null) }); return; }
        render(); return;
      }
      if (act === "share-login" || act === "share-signup") {
        state.view = "auth"; state.err = "";
        if (state.pendingReferral && state.pendingReferral.code) {
          state.info = (state.pendingReferral.name || "A friend") + " invited you to Raveheart.";
          state.drafts.referralCode = state.drafts.referralCode || state.pendingReferral.code;
        } else if (state.pendingShow && state.pendingShow.event) {
          state.info = "Log in or create an account to join " + (state.pendingShow.event.name || "this show") + " on Raveheart.";
        } else {
          state.info = "Log in or create an account to follow " + ((state.pendingShare && state.pendingShare.profile && state.pendingShare.profile.name) || "them") + ".";
        }
        state.overlay = act === "share-signup" ? { type: "signup" } : null;
        render(); return;
      }
      if (act === "hard-reload") { hardReload(); return; }
      if (act === "retry-boot") { state.view = "boot"; state.err = ""; render(); await boot(); return; }
      if (act === "dismiss-ios-tip") { localStorage.setItem("kandi-hide-ios-tip", "1"); render(); return; }
      if (act === "claim-finish") {
        const password = (state.drafts.claimPass || "").trim();
        const age = Number(state.drafts.claimAge);
        if (!state.drafts.agreeTerms) {
          state.err = "Please agree to the Terms of Service and Privacy Policy to continue.";
          render(); return;
        }
        const data = await api("/api/claim", { method: "POST", body: { token: state.claimToken, password, age, acceptedTerms: true } });
        applyMe(data);
        connectWs();
        history.replaceState({}, "", "/");
        if (state.drafts.claimFile) {
          await uploadProfilePhoto(state.drafts.claimFile, true);
          if (state.drafts.claimPreview && String(state.drafts.claimPreview).startsWith("blob:")) {
            try { URL.revokeObjectURL(state.drafts.claimPreview); } catch (_) {}
          }
          state.drafts.claimFile = null;
          state.drafts.claimPreview = "";
        }
        state.view = needsOnboard(state.me) ? "onboard" : "app";
        if (state.view === "onboard") state.onboardStep = onboardResumeStep(state.me);
        state.overlay = null;
        if (state.view === "app") await refreshAll();
        await openPendingShow();
        await openPendingMap();
        render(); return;
      }
      if (act === "dismiss-photo-nudge") { localStorage.setItem("kandi-hide-photo-nudge", "1"); render(); return; }
      if (act === "dismiss-launch-banner") {
        const LB = window.KandiLaunchBanner;
        const payload = launchBannerPayload();
        if (LB) LB.dismiss(null, payload.version || LB.VERSION);
        state.launchBannerHidden = true;
        render(); return;
      }
      if (act === "launch-banner-open") {
        rememberOpenMap();
        if (state.me && state.view === "app") await openPendingMap();
        return;
      }
      if (act === "open-genre") {
        const gid = id || "all";
        if (!gid || gid === "all") return;
        state.err = "";
        state.overlay = { type: "genre", id: gid, loading: true, returnTo: (state.overlay && state.overlay.type && state.overlay.type !== "genre") ? state.overlay : null };
        state.genrePeople = [];
        state.genreEvents = [];
        render();
        try {
          const data = await api("/api/genres/" + encodeURIComponent(gid));
          if (state.overlay && state.overlay.type === "genre" && state.overlay.id === gid) {
            state.genrePeople = data.people || [];
            state.genreEvents = data.events || [];
            state.overlay.loading = false;
            if (data.genre) {
              const list = genreCatalog().slice();
              if (!list.some((x) => x.id === data.genre.id)) list.push(data.genre);
              state.genreCatalog = list;
            }
          }
        } catch (e) {
          if (state.overlay && state.overlay.type === "genre") state.overlay.loading = false;
          state.err = e.message || "Couldn't load that genre.";
        }
        render(); return;
      }
      if (act === "close-genre") {
        const prev = state.overlay && state.overlay.returnTo;
        state.overlay = prev || null;
        state.err = "";
        render(); return;
      }
      if (act === "discover-genre") {
        state.filters.genre = id || "all";
        state.overlay = null;
        state.tab = "discover";
        render();
        try { await loadFeed(); } catch (_) {}
        render(); return;
      }

      if (act === "ie-open" || act === "ie-save" || act === "ie-cancel" || act === "ie-prompt-pick" || act === "ie-prompt-add" || act === "ie-prompt-remove") {
        if (!ieOwnPageShown()) return;
        if (act === "ie-open") { ieOpen(id); return; }
        if (act === "ie-cancel") { ieClose(); return; }
        if (act === "ie-save") { await ieSave(id); return; }
        const ie = ieActive();
        if (!ie || ie.field !== "prompts") return;
        ieSyncDom();
        ie.err = "";
        if (act === "ie-prompt-pick") { ie.promptQ = ie.promptQ === id ? "" : id; state.drafts.iePromptA = ""; render(); return; }
        if (act === "ie-prompt-remove") {
          const list = iePromptDraftList();
          list.splice(Number(el.getAttribute("data-i")), 1);
          ie.prompts = list;
          list.forEach((pr, i) => { state.drafts["iePromptAns" + i] = pr.a || ""; });
          render(); return;
        }
        if (act === "ie-prompt-add") {
          const q = PROMPT_BANK.find((x) => x.id === ie.promptQ);
          const a = String(state.drafts.iePromptA || "").trim();
          if (!q || !a) { ie.err = "Pick a prompt and write your answer."; render(); return; }
          const list = iePromptDraftList();
          if (list.length < 3 && !list.some((x) => x.id === q.id)) list.push({ id: q.id, q: q.q, a });
          ie.prompts = list;
          list.forEach((pr, i) => { state.drafts["iePromptAns" + i] = pr.a || ""; });
          ie.promptQ = ""; state.drafts.iePromptA = "";
          render(); return;
        }
        return;
      }
      if (act === "edit-profile") {
        state.err = "";
        startEditDraft();
        state.inlineEdit = null;
        state.overlay = { type: "editProfile", returnTo: state.overlay && state.overlay.type === "settings" ? state.overlay : null };
        render(); return;
      }
      if (act === "settings") { state.overlay = { type: "settings" }; render(); quiet(Promise.all([loadBlocks(), loadBlockedContacts(), loadReferral()]).then(() => render())); return; }
      if (act === "photo-view") {
        const src = (el && el.getAttribute("data-src")) || "";
        const uid = (el && el.getAttribute("data-user")) || "";
        const person = photoViewerPerson(src, uid);
        if (person) openPhotoViewer(person, id);
        return;
      }
      if (act === "photo-view-close") { closePhotoViewer(); return; }
      if (act === "photo-view-prev" || act === "photo-view-next") {
        const pv = state.photoViewer;
        if (!pv || !pv.items.length) return;
        const dir = act === "photo-view-next" ? 1 : -1;
        pv.index = (pv.index + dir + pv.items.length) % pv.items.length;
        render();
        return;
      }
      if (act === "pf-expand") {
        state.profileExpand = state.profileExpand || { shows: false, kandi: false };
        if (id === "shows" || id === "kandi") state.profileExpand[id] = !state.profileExpand[id];
        render();
        return;
      }
      if (act === "profile-tab") { state.profileTab = id === "about" ? "about" : "posts"; render(); return; }
      if (act === "post-view") { state.profilePostView = id === "list" ? "list" : "grid"; render(); return; }
      if (act === "edit-set-gender") { state.editDraft = state.editDraft || {}; state.editDraft.gender = state.editDraft.gender === id ? "" : id; render(); return; }
      if (act === "edit-set-pronouns") { state.editDraft = state.editDraft || {}; state.editDraft.pronouns = state.editDraft.pronouns === id ? "" : id; render(); return; }
      if (act === "edit-set-sex") { state.editDraft = state.editDraft || {}; state.editDraft.sex = state.editDraft.sex === id ? "" : id; render(); return; }
      if (act === "edit-set-trades") { state.editDraft = state.editDraft || {}; state.editDraft.kandiTrades = state.editDraft.kandiTrades === id ? "" : id; render(); return; }
      if (act === "edit-toggle-vibe") {
        state.editDraft = state.editDraft || { vibes: [] };
        const cur = state.editDraft.vibes || [];
        if (cur.includes(id)) state.editDraft.vibes = cur.filter((x) => x !== id);
        else if (cur.length >= MAX_GENRES) { toast("You can pick up to " + MAX_GENRES + " genre badges.", "err"); return; }
        else state.editDraft.vibes = cur.concat(id);
        render(); return;
      }
      if (act === "edit-toggle-look") {
        state.editDraft = state.editDraft || { looking: [] };
        const cur = state.editDraft.looking || [];
        state.editDraft.looking = cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat(id);
        render(); return;
      }
      if (act === "edit-set-meet-intent") {
        state.editDraft = state.editDraft || {};
        state.editDraft.meetIntent = id || "both";
        render(); return;
      }
      if (act === "set-signup-intent") {
        state.drafts.meetIntent = id;
        state.err = "";
        render(); return;
      }
      if (act === "pick-iam" || act === "pick-showme") {
        const ctx = el.getAttribute("data-ctx") || "";
        const isGender = act === "pick-iam";
        if (ctx === "signup") {
          state.drafts[isGender ? "gender" : "showMe"] = id;
          state.err = "";
          render(); return;
        }
        if (ctx === "onboard" && state.me) {
          const before = isGender ? state.me.gender : state.me.interestedIn;
          if (isGender) state.me.gender = id; else state.me.interestedIn = [id];
          render();
          try {
            const data = await api("/api/me", { method: "PUT", body: isGender ? { gender: id } : { interestedIn: [id] } });
            if (data && data.user) state.me = Object.assign({}, state.me, data.user);
          } catch (e) {
            if (isGender) state.me.gender = before; else state.me.interestedIn = before;
            render();
            throw e;
          }
          render(); return;
        }
        if (ctx === "card" && state.prefsCard) {
          if (isGender) state.prefsCard.gender = id; else state.prefsCard.showMe = id;
          state.err = "";
          if (state.prefsCard.mode === "showme" && !isGender) { await savePrefsCard(); return; }
          render(); return;
        }
        return;
      }
      if (act === "iam-more") {
        const ctx = el.getAttribute("data-ctx") || "";
        if (ctx === "card" && state.prefsCard) state.prefsCard.more = true; else state.drafts.genderMore = true;
        render(); return;
      }
      if (act === "open-showme") {
        const me = state.me || {};
        state.prefsCard = { mode: "showme", gender: normGenderId(me.gender), showMe: showMeOf(me.interestedIn), more: false };
        state.overlay = { type: "prefsCard" };
        state.err = "";
        render(); return;
      }
      if (act === "save-prefs") { await savePrefsCard(); return; }
      if (act === "set-meet-intent") {
        state.drafts.meetIntent = id;
        if (state.me) {
          state.me.meetIntent = id;
          await api("/api/me", { method: "PUT", body: { meetIntent: id } });
          setDiscoverMode(state.discoverMode || id, true);
        }
        render(); return;
      }
      if (act === "set-discover-mode") {
        if (discoverMode() === id) return;
        setDiscoverMode(id, true);
        render();
        await loadFeed();
        render();
        return;
      }
      if (act === "edit-toggle-interested") {
        state.editDraft = state.editDraft || { interestedIn: [] };
        const cur = state.editDraft.interestedIn || [];
        state.editDraft.interestedIn = cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat(id);
        render(); return;
      }
      if (act === "edit-toggle-hobby") {
        state.editDraft = state.editDraft || { hobbies: [] };
        const cur = state.editDraft.hobbies || [];
        state.editDraft.hobbies = cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat(id);
        render(); return;
      }
      if (act === "edit-add-hobby") {
        const raw = String(state.drafts.editCustomHobby || "").trim();
        if (!raw) return;
        state.editDraft = state.editDraft || { hobbies: [] };
        const cur = state.editDraft.hobbies || [];
        if (!cur.includes(raw) && cur.length < 20) state.editDraft.hobbies = cur.concat(raw);
        state.drafts.editCustomHobby = "";
        render(); return;
      }
      if (act === "preview-profile") {
        const built = draftPreviewUser();
        if (built.error) { state.err = built.error; render(); return; }
        state.err = "";
        state.profileTab = state.profileTab || "posts";
        state.overlay = { type: "editProfile", preview: true, returnTo: state.overlay && state.overlay.returnTo };
        render(); return;
      }
      if (act === "edit-back") {
        state.err = "";
        state.overlay = { type: "editProfile", returnTo: state.overlay && state.overlay.returnTo };
        render(); return;
      }
      if (act === "save-profile") {
        const collected = collectEditFields();
        if (collected.error) {
          state.err = collected.error;
          if (state.overlay && state.overlay.type === "editProfile" && state.overlay.preview) {
            state.overlay = { type: "editProfile" };
          }
          render(); return;
        }
        const body = collected.body;
        const data = await api("/api/me", { method: "PUT", body });
        state.me = data.user;
        state.overlay = (state.overlay && state.overlay.returnTo) || null;
        state.err = "";
        toast("Profile saved");
        if (state.me) await loadProfile(state.me.id);
        render(); return;
      }
      if (act === "del-photo") {
        const i = Number(el.getAttribute("data-i"));
        stopVideo();
        const data = await api("/api/me/photo/" + i, { method: "DELETE", body: {} });
        state.me = data.user;
        render(); return;
      }
      if (act === "photo-main") {
        const i = Number(el.getAttribute("data-i"));
        const data = await api("/api/me/photo/main", { method: "POST", body: { index: i } });
        state.me = data.user;
        render(); return;
      }
      if (act === "photo-left" || act === "photo-right") {
        const i = Number(el.getAttribute("data-i"));
        const photos = mediaOf(state.me);
        const j = act === "photo-left" ? i - 1 : i + 1;
        if (j < 0 || j >= photos.length) return;
        const order = photos.map((_, n) => n);
        const tmp = order[i]; order[i] = order[j]; order[j] = tmp;
        const data = await api("/api/me/photos", { method: "PUT", body: { order } });
        state.me = data.user;
        render(); return;
      }
      if (act === "invite-delete-open") { state.inviteDelete = true; state.err = ""; state.drafts.deleteUser = ""; state.drafts.deleteConfirm = ""; render(); return; }
      if (act === "invite-delete-close") { state.inviteDelete = false; state.err = ""; render(); return; }
      if (act === "show-signup") { state.overlay = { type: "signup" }; state.info = ""; render(); return; }
      if (act === "show-forgot") { state.overlay = { type: "forgot" }; state.info = ""; state.err = ""; state.drafts.forgotLogin = state.drafts.forgotLogin || state.drafts.user || ""; render(); return; }
      if (act === "forgot-send") {
        const login = (state.drafts.forgotLogin || "").trim();
        if (!login) { state.err = "Enter your email or username."; render(); return; }
        const data = await api("/api/password/forgot", { method: "POST", body: { login } });
        state.err = ""; state.info = data.message || "If that matches an account, a reset link is on its way.";
        render(); return;
      }
      if (act === "verify-check") {
        const quietCheck = extra && extra.quiet;
        let me;
        try { me = await api("/api/me", { timeout: 20000 }); } catch (e) { if (quietCheck) return; throw e; }
        applyMe(me);
        if (state.me && state.me.emailLocked) {
          if (!quietCheck) { state.info = ""; state.err = "Not confirmed yet. Tap the link in the email we sent, then try again."; render(); }
          return;
        }
        state.err = ""; state.info = "";
        state.view = needsOnboard(state.me) ? "onboard" : "app";
        if (state.view === "onboard") state.onboardStep = onboardResumeStep(state.me);
        state.tab = "home";
        connectWs();
        render();
        if (state.view === "onboard") await loadEvents(); else await refreshAll();
        await openPendingShow();
        await openPendingMap();
        render(); return;
      }
      if (act === "verify-resend" || act === "verify-change-email") {
        const body = act === "verify-change-email" ? { email: (state.drafts.verifyEmail || "").trim() } : {};
        const data = await api("/api/email/resend", { method: "POST", body });
        if (data.user) state.me = data.user;
        if (data.alreadyVerified) { await handle("verify-check", null); return; }
        state.err = ""; state.info = "Sent! Check " + (data.sentTo || (state.me && state.me.email) || "your inbox") + ".";
        render(); return;
      }
      if (act === "open-email") {
        state.err = ""; state.info = "";
        state.drafts.setEmail = (state.me && state.me.email) || "";
        state.overlay = { type: "email", returnTo: state.overlay && state.overlay.type === "settings" ? state.overlay : null };
        render(); return;
      }
      if (act === "save-email") {
        const email = (state.drafts.setEmail || "").trim();
        if (!email) { state.err = "Enter your email address."; render(); return; }
        const data = await api("/api/me/email", { method: "POST", body: { email } });
        if (data.user) state.me = Object.assign({}, state.me, data.user);
        state.err = "";
        state.info = data.sent ? "Saved. We sent a confirmation link to " + email + "." : "Email saved.";
        render(); return;
      }
      if (act === "show-login") { state.overlay = null; state.info = ""; if (state.view === "shareLanding" || state.view === "showLanding" || state.view === "joinLanding") state.view = "auth"; render(); return; }
      if (act === "toggle-agree-terms") {
        state.drafts.agreeTerms = !state.drafts.agreeTerms;
        state.err = "";
        render(); return;
      }
      if (act === "open-terms-accept") { state.termsRetry = null; enterTermsAccept(); return; }
      if (act === "accept-terms") {
        const data = await api("/api/terms/accept", { method: "POST", body: {} });
        if (data.user) state.me = Object.assign({}, state.me || {}, data.user);
        else if (state.me) state.me.needsTerms = false;
        state.err = ""; state.info = "";
        if (state.termsSendBox) {
          state.termsRetry = null;
          if (needsTermsAccept(state.me)) { render(); return; }
          state.termsSendBox = false;
          render();
          connectWs();
          const pendingAcks = state.noticeAcksPendingTerms;
          state.noticeAcksPendingTerms = null;
          if (pendingAcks) await ackNotice(pendingAcks);
          await resumeFirstSend();
          render(); return;
        }
        if (isAgeBlocked(state.me)) { enterAgeBlocked(); return; }
        if (state.me && state.me.emailLocked) { enterVerify(); return; }
        state.view = needsOnboard(state.me) ? "onboard" : "app";
        if (state.view === "onboard") state.onboardStep = onboardResumeStep(state.me);
        const ret = state.termsReturn; state.termsReturn = null;
        const retry = state.termsRetry; state.termsRetry = null;
        state.overlay = null; state.tab = "home";
        if (ret && state.view === "app") { state.overlay = ret.overlay || null; state.tab = ret.tab || "home"; }
        connectWs();
        render();
        if (state.view === "onboard") await loadEvents(); else await refreshAll();
        if (!ret) { await openPendingShow(); await openPendingMap(); }
        await syncAppleAgeCheck();
        if (isAgeBlocked(state.me)) return;
        if (retry && state.view === "app") {
          // The blocked action never ran (403), so running it again can't double-send.
          try {
            await api(retry.path, retry.opts);
            toast("Thanks. That went through.");
          } catch (e) { toast((e && e.message) || "Couldn't finish that. Try again.", "err"); }
          await refreshAll();
          render();
        }
        if (await maybeOpenAdmin()) return;
        maybeShowAmbassadorNotice() || maybeShowPrefsCard() || maybeShowAfterDateCheckin();
        render(); return;
      }
      if (act === "signup") {
        if (!state.drafts.agreeTerms) {
          state.err = "Please agree to the Terms of Service and Privacy Policy to create an account.";
          render(); return;
        }
        if (!(state.drafts.email || "").trim()) { state.err = "Enter your email address."; render(); return; }
        if (!(state.drafts.dateOfBirth || "").trim()) { state.err = "Enter your date of birth."; render(); return; }
        const dobAge = ageFromDobStr(state.drafts.dateOfBirth);
        if (dobAge == null || dobAge < 18) { state.err = "Raveheart is 18+. Check the birthday you entered."; render(); return; }
        // This device already told us at launch that the person is under 18: don't create the account.
        const launchAge = storedLaunchAge();
        if (launchSignalUnder18(launchAge)) { state.err = "Raveheart is 18+. " + ((launchAge.provider === "google_play") ? "Google Play's age check shows this Google account is under 18" : "Apple's age check shows this Apple ID is under 18") + ", so you can't create an account."; render(); return; }
        if (!state.drafts.meetIntent) { state.err = "Choose whether you're here for friends, dating, or both."; render(); return; }
        if (!state.drafts.gender || !state.drafts.showMe) { state.err = "Pick one under \"I am\" and one under \"Show me\"."; render(); return; }
        if (!state.drafts.signupHome) { state.err = "Pick the city you live in."; render(); return; }
        // Utah-only zip gate (Dec 10 2026): the server runs the same check.
        if (window.RaveCities && window.RaveCities.utahZipCheck) {
          const z = window.RaveCities.utahZipCheck(state.drafts.signupZip);
          if (z.status === "invalid") { state.err = window.RaveCities.ZIP_FORMAT_MESSAGE; render(); return; }
          if (z.status === "not_utah") { state.err = window.RaveCities.UTAH_ZIP_MESSAGE; render(); return; }
        }
        const data = await api("/api/signup", { method: "POST", body: { username: state.drafts.user, password: state.drafts.pass, name: state.drafts.name, age: dobAge, dateOfBirth: String(state.drafts.dateOfBirth || "").trim(), email: (state.drafts.email || "").trim(), acceptedTerms: true, homeLocation: state.drafts.signupHome, zip: String(state.drafts.signupZip || "").trim(), meetIntent: state.drafts.meetIntent, gender: state.drafts.gender || "", interestedIn: [state.drafts.showMe], referralCode: (state.authConfig && state.authConfig.inviteOnly === false ? (state.drafts.referralCode || (state.pendingReferral && state.pendingReferral.code) || "") : "").trim(), inviteCode: (state.drafts.inviteCode || "").trim() } });
        applyMe({ user: data.user, likesLeft: DAILY });
        state.drafts.pass = "";
        resetPickDrafts();
        await syncAppleAgeCheck();
        if (isAgeBlocked(state.me)) return;
        if (state.me && state.me.emailLocked) {
          enterVerify();
          if (data.emailSent === false) { state.err = "We couldn't send the email just now. Tap Resend email."; render(); }
          return;
        }
        // City was picked on the Create account form, so onboarding resumes past "Where do you live?".
        state.view = "onboard"; state.onboardStep = onboardResumeStep(state.me); state.overlay = null;
        connectWs();
        await loadEvents();
        render(); return;
      }
      if (act === "login") {
        const data = await api("/api/login", { method: "POST", body: { username: state.drafts.user, password: state.drafts.pass } });
        applyMe(data);
        state.drafts.pass = "";
        resetPickDrafts();
        if (isAgeBlocked(state.me)) { enterAgeBlocked(); return; }
        await syncAppleAgeCheck();
        if (isAgeBlocked(state.me)) return;
        if (state.me && state.me.emailLocked) { enterVerify(); return; }
        state.view = needsOnboard(state.me) ? "onboard" : "app";
        if (state.view === "onboard") state.onboardStep = onboardResumeStep(state.me);
        state.overlay = null; state.tab = "home";
        connectWs();
        render();
        if (state.view === "onboard") await loadEvents(); else await refreshAll();
        await openPendingShow();
        await openPendingMap();
        if (await maybeOpenAdmin()) return;
        maybeShowAmbassadorNotice() || maybeShowPrefsCard() || maybeShowAfterDateCheckin();
        render(); return;
      }
      if (act === "age-check-retry") {
        if (!state.me || state.ageCheckBusy) return;
        state.ageCheckBusy = true; state.err = ""; render();
        try {
          await syncAppleAgeCheck({ force: true });
          if (isAgeBlocked(state.me)) state.info = (state.me.ageCheck && state.me.ageCheck.provider === "google_play") ? "Google Play still shows this Google account as under 18." : "Apple still shows this Apple ID as under 18.";
        } catch (err) {
          state.err = (err && err.message) || "Couldn't check your age just now.";
        }
        state.ageCheckBusy = false;
        if (!isAgeBlocked(state.me)) {
          if (state.me && state.me.emailLocked) { enterVerify(); return; }
            state.view = needsOnboard(state.me) ? "onboard" : "app";
          if (state.view === "onboard") state.onboardStep = onboardResumeStep(state.me);
          state.overlay = null;
          connectWs();
          render();
          if (state.view === "onboard") await loadEvents(); else await refreshAll();
          await openPendingShow();
          await openPendingMap();
          return;
        }
        render(); return;
      }
      if (act === "logout") {
        closeSpDock();
        if (pushApi()) { try { await pushForgetToken(); } catch (_) {} }
        try { await api("/api/logout", { method: "POST", body: {} }); } catch (_) { /* still sign out locally */ }
        state.me = null; state.view = "auth"; state.overlay = null; state.tab = "home"; state.drafts.pass = ""; resetPickDrafts(); state.err = ""; state.inviteDelete = false;
        state.adminVerify = null; state.pendingAdmin = false;
        if (isAdminPath()) history.replaceState({}, "", "/");
        if (ws) { try { ws.close(); } catch (_) {} ws = null; }
        render(); return;
      }
      if (act === "open-get-verified") {
        await openGetVerified({});
        return;
      }
      if (act === "dismiss-selfie-banner") {
        try { localStorage.setItem("rh-hide-selfie-banner", String(Date.now())); } catch (_) {}
        render(); return;
      }
      if (act === "dismiss-dob-banner") {
        try { localStorage.setItem("rh-hide-dob-banner", String(Date.now())); } catch (_) {}
        render(); return;
      }
      if (act === "dismiss-email-nudge") {
        try { localStorage.setItem("rh-hide-email-nudge", String(Date.now())); } catch (_) {}
        render(); return;
      }
      if (act === "open-dob-prompt") {
        state.overlay = { type: "dobPrompt" };
        state.drafts.promptDob = (state.me && state.me.dateOfBirth) || "";
        state.err = "";
        render(); return;
      }
      if (act === "close-dob-prompt") {
        state.overlay = null;
        state.err = "";
        try { localStorage.setItem("rh-hide-dob-banner", String(Date.now())); } catch (_) {}
        render(); return;
      }
      if (act === "save-dob-prompt") {
        const dob = String(state.drafts.promptDob || "").trim();
        if (!dob) { state.err = "Enter your date of birth."; render(); return; }
        const age = ageFromDobStr(dob);
        if (age == null) { state.err = "Enter your birthday as a valid date."; render(); return; }
        const data = await api("/api/me", { method: "PUT", body: { dateOfBirth: dob, age } });
        if (data && data.user) state.me = Object.assign({}, state.me, data.user);
        if (data && data.code === "age_blocked") { /* auth/api may throw; handled below if needed */ }
        state.overlay = null;
        state.err = "";
        state.info = "Birthday saved.";
        render(); return;
      }
      if (act === "verify-retake") {
        if (state.overlay && state.overlay.type === "getVerified") {
          if (state.overlay.previewUrl) try { URL.revokeObjectURL(state.overlay.previewUrl); } catch (_) {}
          state.overlay.retake = true;
          state.overlay.file = null;
          state.overlay.previewUrl = "";
          render();
        }
        return;
      }
      if (act === "verify-submit") {
        const o = state.overlay;
        if (!o || o.type !== "getVerified" || !o.file) { toast("Take a live selfie first.", "err"); return; }
        if (o.uploading) return;
        o.uploading = true; render();
        try {
          const fd = new FormData();
          fd.append("selfie", o.file, "selfie.jpg");
          if (o.pose && o.pose.id) fd.append("pose", o.pose.id);
          const data = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("POST", "/api/verification");
            xhr.withCredentials = true;
            xhr.onload = () => {
              let body = {};
              try { body = JSON.parse(xhr.responseText || "{}"); } catch (_) {}
              if (xhr.status >= 200 && xhr.status < 300) resolve(body);
              else reject(new Error(body.error || "Couldn't send that selfie."));
            };
            xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
            xhr.send(fd);
          });
          if (state.me) {
            state.me.verificationStatus = data.status || "pending";
            state.me.verified = false;
            if (data.selfie) state.me.selfie = data.selfie;
          }
          if (o.previewUrl) try { URL.revokeObjectURL(o.previewUrl); } catch (_) {}
          state.overlay = { type: "getVerified", returnTo: o.returnTo, status: "pending", pose: data.pose || o.pose, latest: { status: "pending" }, retake: false };
          toast(data.message || "Selfie sent for review.");
        } catch (err) {
          if (state.overlay) state.overlay.uploading = false;
          toast(err.message || "Couldn't send that selfie.", "err");
        }
        render(); return;
      }
      if (act === "open-admin-verify") {
        if (!state.me || !state.me.isAdmin) { toast("Not found.", "err"); return; }
        state.overlay = null;
        await openAdminSection("verify");
        return;
      }
      if (act === "open-admin-invites") {
        if (!state.me || !state.me.isAdmin) { toast("Not found.", "err"); return; }
        state.overlay = null;
        await openAdminSection("invites");
        return;
      }
      if (act === "open-admin-access") {
        if (!state.me || !state.me.isAdmin) { toast("Not found.", "err"); return; }
        state.overlay = null;
        await openAdminSection("access");
        return;
      }
      if (act === "access-create") {
        try {
          const r = await api("/api/admin/access/invites", { method: "POST", body: { label: state.drafts.accessLabel || "", maxUses: Number(state.drafts.accessUses) || 1 } });
          state.drafts.accessLabel = ""; state.drafts.accessUses = "";
          try { await navigator.clipboard.writeText(r.invite.url); toast("Invite link created and copied"); } catch (_) { toast("Invite link created"); }
        } catch (err) { toast((err && err.message) || "Couldn't create that invite.", "err"); return; }
        await loadAdminAccess();
        return;
      }
      if (act === "access-copy") {
        try { await navigator.clipboard.writeText(id); toast("Link copied"); } catch (_) { toast(id); }
        return;
      }
      if (act === "access-revoke-invite") {
        if (!window.confirm("Revoke this invite? The link stops working.")) return;
        try { await api("/api/admin/access/invites/" + encodeURIComponent(id) + "/revoke", { method: "POST", body: {} }); } catch (err) { toast((err && err.message) || "Couldn't revoke that invite.", "err"); return; }
        await loadAdminAccess();
        return;
      }
      if (act === "access-user") {
        const action = el.getAttribute("data-action") === "revoke" ? "revoke" : "approve";
        const who = el.getAttribute("data-username") || "this account";
        if (!window.confirm(action === "revoke" ? "Revoke access for @" + who + "? They'll be locked out." : "Approve @" + who + "? They'll be able to use Raveheart.")) return;
        try { await api("/api/admin/access/users/" + encodeURIComponent(id) + "/" + action, { method: "POST", body: {} }); toast(action === "revoke" ? "Access revoked." : "Approved."); } catch (err) { toast((err && err.message) || "Couldn't update that account.", "err"); return; }
        await loadAdminAccess();
        return;
      }
      if (act === "admin-section") {
        if (!state.me || !state.me.isAdmin) { toast("Not found.", "err"); return; }
        await openAdminSection(id);
        return;
      }
      if (act === "open-admin-reports") {
        if (!state.me || !state.me.isAdmin) { toast("Not found.", "err"); return; }
        state.overlay = null;
        await openAdminSection("reports");
        return;
      }
      if (act === "admin-reports-filter") { await loadAdminReports(id); return; }
      if (act === "admin-takedown") {
        const action = el.getAttribute("data-action");
        const note = String(state.drafts["tdNote" + id] || "").trim();
        const ask = action === "remove" ? "Remove every hidden image in this request? A private evidence copy is kept for admins."
          : (action === "dismiss" ? "Restore the hidden images and lift the uploader's suspension?" : (action === "police-hold" ? "Put a police hold on this request's evidence? It is kept past the 1-year date until the hold is cleared." : (action === "police-release" ? "Clear the police hold?" : "Lift the uploader's suspension?")));
        if (!window.confirm(ask)) return;
        try {
          await api("/api/admin/takedowns/" + id, { method: "POST", body: { action, note } });
          toast(action === "remove" ? "Removed. The reporter gets an email." : (action === "dismiss" ? "Restored. The reporter gets an email." : (action === "police-hold" ? "Police hold set." : (action === "police-release" ? "Police hold cleared." : "Suspension lifted."))));
        } catch (err) { toast((err && err.message) || "Couldn't update that request.", "err"); return; }
        await loadAdminReports();
        return;
      }
      if (act === "admin-report-action") {
        const action = el.getAttribute("data-action");
        let fraud = el.getAttribute("data-fraud") === "1";
        const note = String(state.drafts["reportNote" + id] || "").trim();
        if (action === "ban" && !fraud) {
          // S-U6: a plain Ban must answer the fraud question. OK = yes (fraud ban), Cancel = no.
          fraud = window.confirm("Is this a fraud ban? Is there a significant risk this member will try to get money from another member by fraud?\n\nOK = Yes, fraud ban (fraud notices go out).\nCancel = No, not fraud.");
        }
        if (action === "ban" && !window.confirm(fraud ? "Ban this account for fraud? Everyone who messaged it, got a message from it, or matched with it will get a fraud notice." : "Ban this account as NOT fraud? They will be signed out and hidden from everyone.")) return;
        try {
          const body = { action, note };
          if (action === "ban") body.fraudRisk = Boolean(fraud);
          const r = await api("/api/admin/reports/" + id, { method: "POST", body });
          toast(action === "dismiss" ? "Report dismissed." : (action === "warn" ? "Warning sent." : (action === "ban" ? "Account banned" + (fraud ? " · fraud notices sent: " + (r.fraudNotices || 0) : "") + "." : "Report reopened.")));
        } catch (err) { toast((err && err.message) || "Couldn't update that report.", "err"); return; }
        await loadAdminReports();
        return;
      }
      if (act === "admin-csam") {
        const kind = el.getAttribute("data-kind");
        if (!window.confirm("CSAM quarantine this " + (kind === "member" ? "account" : kind) + "?\n\nIt is hidden from everyone at once, the account is quietly suspended (no notice, email or push), and the evidence is sealed for the NCMEC report.")) return;
        try {
          const r = await api("/api/admin/evidence/quarantine", { method: "POST", body: { kind, id } });
          toast((r.existing ? "Already quarantined" : "Quarantined") + ": evidence case #" + r.case.id + ". Open Evidence holds to file the report.");
        } catch (err) { toast((err && err.message) || "Couldn't quarantine that.", "err"); return; }
        await loadAdminReports();
        return;
      }
      if (act === "admin-open-fraud-case") {
        if (!window.confirm("Open a fraud case on this account? This starts the alert ladder. It does not ban anyone.")) return;
        try {
          const r = await api("/api/admin/fraud-cases", { method: "POST", body: { targetId: Number(id), reportId: Number(el.getAttribute("data-report")) || null, source: "manual" } });
          toast(r.existing ? "A fraud case is already open (#" + r.case.id + ")." : "Fraud case #" + r.case.id + " opened.");
        } catch (err) { toast((err && err.message) || "Couldn't open a fraud case.", "err"); }
        return;
      }
      if (act === "open-admin-lineups") {
        if (!state.me || !state.me.isAdmin) { toast("Not found.", "err"); return; }
        if (id) state.adminLineups = Object.assign({}, state.adminLineups || {}, { eventId: String(id) });
        await openAdminSection("lineups");
        return;
      }
      if (act === "open-invite") {
        const prev = state.overlay;
        const returnTo = prev && ["invitePersonShow", "inviteShow"].includes(prev.type) ? (prev.returnTo || null)
          : (prev && !["invite", "paywall", "safetyNotice"].includes(prev.type) ? prev : null);
        state.friendErr = "";
        state.friendSearch = { q: "", people: [], done: false, busy: false };
        state.drafts.friendSearch = "";
        state.overlay = { type: "invite", returnTo, loading: true };
        render();
        await Promise.all([loadReferral(), loadFriendReqs(), (state.matches || []).length ? null : loadMatches().catch(() => {})]);
        if (state.overlay && state.overlay.type === "invite") state.overlay.loading = false;
        render();
        if (el && el.getAttribute && el.getAttribute("data-focus") === "friends") {
          const sec = document.getElementById("friends-on-raveheart");
          if (sec && sec.scrollIntoView) sec.scrollIntoView({ block: "start" });
        }
        return;
      }
      if (act === "friend-search") {
        const q = (state.drafts.friendSearch || "").trim();
        state.friendErr = "";
        if (q.replace(/^@/, "").length < 2) {
          state.friendSearch = { q, people: [], done: false, busy: false };
          state.friendErr = "Type at least 2 letters.";
          render(); return;
        }
        try {
          const data = await api("/api/friends/search?q=" + encodeURIComponent(q));
          state.friendSearch = { q, people: data.people || [], done: true, busy: false };
        } catch (e) { state.friendErr = (e && e.message) || "Couldn't search right now."; }
        render(); return;
      }
      if (act === "friend-add" || act === "friend-accept") {
        state.friendErr = "";
        try {
          let data;
          if (act === "friend-add") data = await api("/api/friends/request", { method: "POST", body: { userId: Number(id) } });
          else data = await api("/api/friends/requests/" + encodeURIComponent(id) + "/respond", { method: "POST", body: { accept: true } });
          setFriendState(id, data.state);
          if (data.state === "matched") toast("You're friends now");
          else toast("Friend request sent. They have to accept before you're friends.");
          await Promise.all([loadFriendReqs(), data.state === "matched" ? loadMatches() : null]);
        } catch (e) { state.friendErr = (e && e.message) || "Couldn't do that."; toast(state.friendErr, "err"); }
        render(); return;
      }
      if (act === "friend-decline") {
        try { await api("/api/friends/requests/" + encodeURIComponent(id) + "/respond", { method: "POST", body: { accept: false } }); } catch (_) {}
        await loadFriendReqs();
        render(); return;
      }
      if (act === "friend-cancel") {
        try { await api("/api/friends/request/" + encodeURIComponent(id), { method: "DELETE", body: {} }); } catch (_) {}
        setFriendState(id, "can_add");
        await loadFriendReqs();
        render(); return;
      }
      if (act === "invite-person-show") {
        const prev = state.overlay;
        const returnTo = prev && prev.type !== "invitePersonShow" ? prev : null;
        const person = (state.matches || []).map((m) => m.user).find((u) => u && Number(u.id) === Number(id)) || null;
        state.err = "";
        state.overlay = { type: "invitePersonShow", userId: Number(id), person, returnTo, sent: {} };
        render();
        if (!state.eventsLoaded) { try { await loadEvents(); } catch (_) {} render(); }
        return;
      }
      if (act === "invite-person-send") {
        const o = state.overlay;
        if (!o || o.type !== "invitePersonShow") return;
        state.err = "";
        try {
          const data = await api("/api/events/" + encodeURIComponent(id) + "/invite", { method: "POST", body: { userId: Number(o.userId) } });
          o.sent[String(id)] = true;
          toast("Invite sent to " + ((data.to && data.to.name) || "your friend"));
        } catch (e) {
          if (e && e.status === 409) o.sent[String(id)] = true;
          state.err = (e && e.message) || "Couldn't send that invite.";
        }
        render(); return;
      }
      if (act === "invite-person-close") {
        state.err = "";
        state.overlay = (state.overlay && state.overlay.returnTo) || null;
        render(); return;
      }
      if (act === "share-invite") {
        const r = state.referral || {};
        const path = r.path || (r.code ? "/join/" + r.code : "");
        if (!path) return;
        const url = location.origin + path;
        const text = r.code ? "Join me on Raveheart — rave friends & dating. Use my code " + r.code + " or this link:" : "Join me on Raveheart — rave friends & dating.";
        try {
          if (navigator.share) { await navigator.share({ title: "Join me on Raveheart", text, url }); return; }
        } catch (e) { if (e && e.name === "AbortError") return; }
        try { await navigator.clipboard.writeText(url + (r.code ? "  (" + r.code + ")" : "")); toast("Invite link copied"); }
        catch (_) { toast(url); }
        return;
      }
      if (act === "copy-invite-code") {
        const code = state.referral && state.referral.code;
        if (!code) return;
        try { await navigator.clipboard.writeText(code); toast("Code copied"); }
        catch (_) { toast(code); }
        return;
      }
      if (act === "after-date-dismiss") {
        state.overlay = null;
        render();
        await answerAfterDateCheckin("dismiss");
        return;
      }
      if (act === "after-date-report") {
        const c = await answerAfterDateCheckin("report");
        state.overlay = null;
        if (c && c.otherUsername) state.drafts.misconductUser = c.otherUsername;
        await handle("open-misconduct", { getAttribute: () => null });
        return;
      }
      if (act === "dismiss-ambassador-notice") {
        try { await api("/api/referral/notice-seen", { method: "POST", body: {} }); } catch (_) {}
        if (state.me) state.me.ambassadorNotice = false;
        state.overlay = (state.overlay && state.overlay.returnTo) || null;
        render();
        return;
      }
      if (act === "admin-verify-close") {
        state.view = "app";
        history.replaceState({}, "", "/");
        render(); return;
      }
      if (act === "admin-verify-filter") {
        await loadAdminVerifications(id || "pending");
        return;
      }
      if (act === "admin-verify-decide") {
        const decision = el && el.getAttribute("data-decision");
        const reason = (state.drafts["adminReason-" + id] || "").trim();
        try {
          await api("/api/admin/verifications/" + id, { method: "POST", body: { action: decision, reason } });
          toast(decision === "approve" ? "Approved. Badge is on their profile." : "Rejected.");
          await loadAdminVerifications((state.adminVerify && state.adminVerify.status) || "pending");
        } catch (err) {
          toast(err.message || "Couldn't save that review.", "err");
        }
        return;
      }
      if (act === "admin-require-verify") {
        const decision = (el && el.getAttribute("data-decision")) === "clear" ? "clear" : "require";
        try {
          await api("/api/admin/users/" + id + "/verification", { method: "POST", body: { action: decision } });
          toast(decision === "require" ? "They'll have to send a selfie next time they open Raveheart." : "Requirement cleared.");
          await loadAdminVerifications((state.adminVerify && state.adminVerify.status) || "pending");
        } catch (err) {
          toast(err.message || "Couldn't update that account.", "err");
        }
        return;
      }
      if (act === "admin-delete-user") {
        state.adminDelete = { userId: id, username: (el && el.getAttribute("data-username")) || "", name: (el && el.getAttribute("data-name")) || "" };
        state.drafts.adminDeleteConfirm = "";
        render(); return;
      }
      if (act === "admin-delete-cancel") { state.adminDelete = null; render(); return; }
      if (act === "admin-delete-fraud") { if (state.adminDelete) state.adminDelete.fraudRisk = id === "yes"; render(); return; }
      if (act === "admin-delete-confirm") {
        const d = state.adminDelete;
        if (!d) return;
        const typed = String(state.drafts.adminDeleteConfirm || "").trim().toLowerCase();
        if (typed !== String(d.username || "").toLowerCase()) { toast("Type their username exactly to confirm.", "err"); return; }
        if (d.fraudRisk !== true && d.fraudRisk !== false) { toast("Answer whether this is a fraud ban.", "err"); return; }
        try {
          await api("/api/admin/users/" + d.userId, { method: "DELETE", body: { confirm: typed, fraudRisk: d.fraudRisk } });
          state.adminDelete = null;
          state.drafts.adminDeleteConfirm = "";
          toast("@" + d.username + "'s account was deleted.");
          await loadAdminVerifications((state.adminVerify && state.adminVerify.status) || "pending");
        } catch (err) {
          toast(err.message || "Couldn't delete that account.", "err");
        }
        return;
      }
      if (act === "delete-account") { state.err = ""; state.drafts.deleteUser = ""; state.drafts.deleteConfirm = ""; state.overlay = { type: "deleteAccount", returnTo: state.overlay && state.overlay.type === "settings" ? state.overlay : null }; render(); return; }
      if (act === "delete-account-confirm") {
        await api("/api/account", { method: "DELETE", body: { username: state.drafts.deleteUser, confirm: state.drafts.deleteConfirm } });
        state.me = null; state.view = "auth"; state.overlay = null; resetPickDrafts(); state.err = ""; state.info = "Your account and data were deleted.";
        if (ws) { try { ws.close(); } catch (_) {} ws = null; }
        render(); return;
      }
      if (act === "toggle-vibe") {
        const cur = state.me.vibes || [];
        let v;
        if (cur.includes(id)) v = cur.filter((x) => x !== id);
        else if (cur.length >= MAX_GENRES) { toast("You can pick up to " + MAX_GENRES + " genre badges.", "err"); return; }
        else v = cur.concat(id);
        state.me.vibes = v; await api("/api/me", { method: "PUT", body: { vibes: v } }); render(); return;
      }
      if (act === "toggle-look") {
        const v = state.me.looking.includes(id) ? state.me.looking.filter((x) => x !== id) : state.me.looking.concat(id);
        state.me.looking = v; await api("/api/me", { method: "PUT", body: { looking: v } }); render(); return;
      }
      if (act === "toggle-event") {
        const going = !(state.me.events || []).map(String).includes(String(id));
        const data = await api("/api/events/" + encodeURIComponent(id) + "/going", { method: "POST", body: { going } });
        applyRsvpResult(id, going, data);
        await loadEvents(); render(); return;
      }
      if (act === "pick-prompt") { state.drafts.promptQ = id; state.drafts.promptA = ""; render(); return; }
      if (act === "add-prompt") {
        const q = PROMPT_BANK.find((x) => x.id === state.drafts.promptQ);
        const a = state.drafts.promptA.trim();
        if (!q || !a) return;
        const prompts = (state.me.prompts || []).concat({ id: q.id, q: q.q, a });
        const data = await api("/api/me", { method: "PUT", body: { prompts } });
        state.me = data.user; state.drafts.promptQ = ""; state.drafts.promptA = ""; render(); return;
      }
      if (act === "del-prompt") {
        const prompts = state.me.prompts.filter((_, i) => i !== Number(el.getAttribute("data-i")));
        const data = await api("/api/me", { method: "PUT", body: { prompts } });
        state.me = data.user; render(); return;
      }
      if (act === "onboard-next") {
        state.cityChanging = false;
        if (state.onboardStep < 6) { state.onboardStep += 1; if (state.onboardStep === 3 && !state.events.length) await loadEvents(); render(); return; }
        state.view = "app"; state.tab = "home"; render(); await refreshAll(); await openPendingShow(); await openPendingMap(); maybeShowAmbassadorNotice() || maybeShowPrefsCard() || maybeShowAfterDateCheckin(); render(); return;
      }
      if (act === "city-pick") { await pickHomeCity(el.getAttribute("data-ctx") || "onboard", el.getAttribute("data-label") || ""); return; }
      if (act === "city-use-location") { await useLocationForCity(el.getAttribute("data-ctx") || "onboard"); return; }
      if (act === "signup-city-change") { state.signupCityChanging = true; state.drafts.cityQ = ""; render(); const inp = document.querySelector('[data-city-input="signup"]'); if (inp) inp.focus(); return; }
      if (act === "city-change") { state.cityChanging = true; state.drafts.cityQ = ""; render(); const inp = document.querySelector('[data-city-input="onboard"]'); if (inp) inp.focus(); return; }
      if (act === "onboard-back") { state.onboardStep = Math.max(0, state.onboardStep - 1); render(); return; }
      if (act === "tab") {
        if (state.storyViewer) { stopStoryPlayback(); state.storyViewer = null; }
        if (state.overlay && state.overlay.type === "chat") leaveOpenChat();
        state.chatSheet = null; state.chatLightbox = null; state.photoViewer = null;
        if ((id === "matches" || id === "map") && state.tab !== "matches" && state.tab !== "map") state.navReturn = state.tab;
        if (id === "map" && CM && CM.showCityMap) CM.showCityMap();
        state.tab = id; state.overlay = null; state.badgeSheet = null;
        state.tabLoading = id; state.tabLoadingAt = Date.now();
        render();
        const scroller = document.querySelector(".screen > .scroll");
        if (scroller) scroller.scrollTop = 0;
        if (id === "home") await loadHome();
        if (id === "discover") await loadFeed();
        if (id === "likes") await loadInbound();
        if (id === "matches") await loadMatches();
        if (id === "events") await loadEvents();
        if (id === "kandi" && window.KandiTrades && KandiTrades.loadTab) await KandiTrades.loadTab();
        if (id === "map" && CM) await CM.open();
        if (state.tabLoading === id) state.tabLoading = null;
        if (id === "you" && state.me) {
          try { applyMe(await api("/api/me")); } catch (_) {}
          try { await loadEvents(); } catch (_) {}
          await loadProfile(state.me.id);
        }
        if (state.tab === id) render();
        return;
      }
      if (act === "close") {
        if (state.photoViewer) { closePhotoViewer(); return; }
        if (state.overlay && state.overlay.type === "pushAsk") { pushState.dismissed = true; state.overlay = null; render(); return; }
        if (state.overlay && state.overlay.type === "ambassadorNotice") {
          try { api("/api/referral/notice-seen", { method: "POST", body: {} }); } catch (_) {}
          if (state.me) state.me.ambassadorNotice = false;
        }
        if (state.chatLightbox) { state.chatLightbox = null; render(); return; }
        if (state.chatSheet) { state.chatSheet = null; render(); return; }
        if (state.badgeSheet) { state.badgeSheet = null; render(); return; }
        if (state.storyViewer) { closeStoryViewer(); return; }
        if (state.overlay && state.overlay.type === "storyComposer") { clearStoryDraft(); state.overlay = null; render(); return; }
        if (state.overlay && state.overlay.type === "editProfile" && state.overlay.preview) {
          state.overlay = { type: "editProfile" };
          state.err = "";
          render(); return;
        }
        const leavingChat = state.overlay && state.overlay.type === "chat";
        const back = (state.overlay && state.overlay.returnTo) || state.overlayBack;
        if (state.overlay && state.overlay.type === "composer") {
          clearComposerMedia();
          clearPostFiles();
        }
        state.overlayBack = null;
        if (back && back !== state.overlay) {
          if (leavingChat && !(back.type === "chat" || back === "chat" || back.type === "chatMenu")) leaveOpenChat();
          state.overlay = back;
          render(); return;
        }
        if (leavingChat) leaveOpenChat();
        state.overlay = null;
        state.openPost = null;
        state.chatSheet = null;
        state.chatLightbox = null;
        render(); return;
      }

      if (act === "feed-tab") {
        state.feedTab = id || "following";
        state.tab = "home";
        state.overlay = null;
        await loadHome();
        render(); return;
      }
      if (act === "open-composer") {
        const fromEvent = el && el.getAttribute("data-event");
        if (!state.events.length) await loadEvents();
        state.err = "";
        state.drafts.caption = "";
        state.drafts.postEvent = fromEvent || "";
        clearComposerMedia();
        clearPostFiles();
        state.composerReturn = fromEvent ? "event" : ((id === "you" || state.tab === "you" || (state.overlay && state.overlay.type === "profile")) ? "you" : "home");
        state.overlay = { type: "composer", returnTo: fromEvent ? { type: "event", id: fromEvent } : null };
        render(); return;
      }
      if (act === "remove-post-photo") {
        const i = Number(id);
        const list = state.drafts.postFiles || [];
        if (list[i]) { try { URL.revokeObjectURL(list[i].url); } catch (_) {} list.splice(i, 1); }
        render(); return;
      }
      if (act === "post-event") { state.drafts.postEvent = id || ""; render(); return; }
      if (act === "clear-composer-media") { clearComposerMedia(); render(); return; }
      if (act === "remove-composer-photo") {
        const i = Number(el.getAttribute("data-i"));
        const media = state.composerMedia || { photos: [], previews: [] };
        if (Number.isInteger(i) && media.photos[i]) {
          const prev = media.previews[i];
          if (prev && String(prev).startsWith("blob:")) { try { URL.revokeObjectURL(prev); } catch (_) {} }
          media.photos.splice(i, 1);
          media.previews.splice(i, 1);
          state.composerMedia = media;
        }
        render(); return;
      }
      if (act === "submit-post") {
        const media = state.composerMedia || { photos: [], video: null, poster: null };
        const caption = state.drafts.caption || "";
        const leftoverPhotos = (state.drafts.postFiles || []).map((f) => f.file).filter(Boolean);
        const photos = (media.photos && media.photos.length) ? media.photos : leftoverPhotos;
        if (!caption && !photos.length && !media.video && !state.drafts.postEvent) {
          state.err = "Add a photo, a short video, a caption, or tag a rave.";
          render(); return;
        }
        const fd = new FormData();
        fd.append("caption", caption);
        if (state.drafts.postEvent) fd.append("eventId", state.drafts.postEvent);
        let prepared = null;
        if (media.video) {
          prepared = media.prep ? await awaitVideoPrep(media.prep) : { file: media.video, poster: media.poster };
          if (state.composerMedia !== media) return; // composer was closed or the video removed meanwhile
          fd.append("video", prepared.file, prepared.file.name || "clip.mp4");
          const poster = prepared.poster || media.poster;
          if (poster) fd.append("poster", poster, "poster.jpg");
        } else {
          const allPhotos = photos;
          for (let i = 0; i < allPhotos.length; i++) {
            if (allPhotos.length > 1) toast(`Preparing photo ${i + 1} of ${allPhotos.length}…`);
            let photo = allPhotos[i];
            try {
              const compressed = await compressImage(photo);
              if (compressed) photo = compressed;
            } catch (_) { /* send the original; the server will normalize it */ }
            fd.append("photos", photo, (photo && photo.name) || ("photo-" + (i + 1) + ".jpg"));
          }
        }
        let created;
        if (media.video && window.KandiVideo) {
          const job = media.prep || { phase: "uploading" };
          job.phase = "uploading";
          job.uploadPct = 0;
          paintVideoPrep(job);
          try {
            created = await window.KandiVideo.upload("/api/posts", fd, (pct) => { job.uploadPct = pct; paintVideoPrep(job); });
          } catch (err) {
            job.phase = "ready";
            paintVideoPrep(job);
            throw err;
          }
        } else {
          created = await api("/api/posts", { method: "POST", body: fd, timeout: 120000 });
        }
        clearComposerMedia();
        clearPostFiles();
        const back = state.overlay && state.overlay.returnTo;
        toast((photos && photos.length) || media.video ? "Posted! 📸" : "Posted!");
        state.err = "";
        state.profileTab = "posts";
        if (back && back.type === "event") {
          state.overlay = back;
          state.overlayBack = null;
          await loadEventPosts(back.id);
          if (created && created.post) state.homePosts = [created.post].concat((state.homePosts || []).filter((x) => x.id !== created.post.id));
          if (state.me) await loadProfile(state.me.id);
          render(); return;
        }
        state.overlay = null;
        state.overlayBack = null;
        if (state.composerReturn === "you") {
          state.tab = "you";
        } else {
          state.feedTab = "following";
          state.tab = "home";
          if (created && created.post) state.homePosts = [created.post].concat((state.homePosts || []).filter((x) => x.id !== created.post.id));
        }
        await loadHome();
        if (created && created.post && !(state.homePosts || []).some((x) => x.id === created.post.id)) state.homePosts.unshift(created.post);
        if (state.me) await loadProfile(state.me.id);
        render(); return;
      }
      if (act === "open-post") {
        let post = findPost(id);
        if (!post) {
          const data = await api("/api/posts/" + id);
          post = data.post;
        }
        if (!post) throw new Error("Couldn't load this post.");
        state.openPost = post;
        if (state.overlay) state.overlayBack = state.overlay;
        state.overlay = { type: "post", id: post.id };
        render(); return;
      }
      if (act === "open-profile") {
        if (!id || id === "undefined") return;
        let prev = state.overlay;
        if (prev && prev.type === "chatMenu") prev = prev.returnTo;
        if (prev && prev.type === "profile") prev = prev.returnTo;
        state.profileFriend = null;
        await loadProfile(id);
        try {
          const fs2 = await api("/api/friends/state/" + encodeURIComponent(id));
          state.profileFriend = { id: Number(id), state: fs2.state || "none" };
        } catch (_) { state.profileFriend = null; }
        state.profileTab = "posts";
        const ret = prev && (prev.type === "group" || prev.type === "groups")
          ? { type: prev.type }
          : prev && ["chat", "notifs", "event", "comments", "live", "settings"].includes(prev.type) ? prev : (prev && prev.returnTo) || null;
        state.overlay = { type: "profile", returnTo: ret };
        render(); return;
      }
      if (act === "follow" || act === "unfollow") {
        const method = act === "follow" ? "POST" : "DELETE";
        const data = await api("/api/users/" + id + "/follow", { method, body: {} });
        (state.homePosts || []).forEach((p) => { if (String(p.author.id) === String(id)) { p.author.following = data.following; if (!data.following) p.author.canFollow = Boolean(state.profile && state.profile.user && String(state.profile.user.id) === String(id) && state.profile.user.matched); } });
        (state.topRavers || []).forEach((p) => { if (String(p.id) === String(id)) p.following = data.following; });
        if (state.profile && state.profile.user && String(state.profile.user.id) === String(id)) {
          state.profile.user.following = data.following;
          state.profile.user.followerCount = data.followerCount;
          state.profile.user.canFollow = !data.following && Boolean(state.profile.user.matched);
        }
        render(); return;
      }
      if (act === "toggle-post-like") {
        const post = findPost(id);
        const liked = post && post.liked;
        const data = await api("/api/posts/" + id + "/like", { method: liked ? "DELETE" : "POST", body: {} });
        const apply = (p) => { if (p && String(p.id) === String(id)) { p.liked = data.liked; p.likeCount = data.likeCount; } };
        (state.homePosts || []).forEach(apply);
        if (state.profile && state.profile.posts) state.profile.posts.forEach(apply);
        if (state.openPost) apply(state.openPost);
        render(); return;
      }
      if (act === "post-like-tap") {
        const now = Date.now();
        const prev = state._lastTap || {};
        if (prev.id === String(id) && now - prev.at < 350) {
          const post = findPost(id);
          if (!post || !post.liked) {
            const data = await api("/api/posts/" + id + "/like", { method: "POST", body: {} });
            const apply = (p) => { if (p && String(p.id) === String(id)) { p.liked = data.liked; p.likeCount = data.likeCount; } };
            (state.homePosts || []).forEach(apply);
            if (state.profile && state.profile.posts) state.profile.posts.forEach(apply);
            if (state.openPost) apply(state.openPost);
          }
          state.heartBurst = Number(id);
          render();
          setTimeout(() => { if (state.heartBurst === Number(id)) { state.heartBurst = null; render(); } }, 700);
        }
        state._lastTap = { id: String(id), at: now };
        return;
      }
      if (act === "open-comments") {
        const data = await api("/api/posts/" + id + "/comments");
        state.comments = data.comments || [];
        state.commentPostId = Number(id);
        state.drafts.commentText = "";
        const prev = state.overlay;
        if (prev && prev.type !== "comments") state.overlayBack = prev;
        state.overlay = { type: "comments", returnTo: prev && (prev.type === "event" || prev.type === "profile" || prev.type === "post") ? prev : null };
        render(); return;
      }
      if (act === "send-comment") {
        const text = (state.drafts.commentText || "").trim();
        if (!text || !state.commentPostId) return;
        const data = await api("/api/posts/" + state.commentPostId + "/comments", { method: "POST", body: { text } });
        state.comments = (state.comments || []).concat(data.comment);
        state.drafts.commentText = "";
        const apply = (p) => { if (p.id === state.commentPostId) p.commentCount = data.commentCount; };
        (state.homePosts || []).forEach(apply);
        if (state.profile && state.profile.posts) state.profile.posts.forEach(apply);
        render(); return;
      }
      if (act === "delete-comment") {
        const data = await api("/api/comments/" + id, { method: "DELETE", body: {} });
        state.comments = (state.comments || []).filter((c) => String(c.id) !== String(id));
        const apply = (p) => { if (p.id === data.postId) p.commentCount = data.commentCount; };
        (state.homePosts || []).forEach(apply);
        render(); return;
      }
      if (act === "delete-post") {
        state.overlay = { type: "confirm", title: "Delete this post?", body: "It'll be removed from the feed and your profile. This can't be undone.", okLabel: "Delete post", danger: true, okAct: "delete-post", okId: String(id) };
        render(); return;
      }
      if (act === "delete-post-legacy") {
        await api("/api/posts/" + id, { method: "DELETE", body: {} });
        state.homePosts = (state.homePosts || []).filter((p) => String(p.id) !== String(id));
        if (state.profile && state.profile.posts) state.profile.posts = state.profile.posts.filter((p) => String(p.id) !== String(id));
        if (state.openPost && String(state.openPost.id) === String(id)) {
          state.openPost = null;
          if (state.overlay && state.overlay.type === "post") {
            state.overlay = state.overlayBack;
            state.overlayBack = null;
          }
        }
        render(); return;
      }
      if (act === "report-post") {
        state.drafts.reportReason = "Something else";
        state.overlay = { type: "reportPost", postId: Number(id) };
        render(); return;
      }
      if (act === "report-reason") {
        // Shared by the post report sheet and the person report/block sheet.
        state.drafts.reportReason = id;
        if (state.overlay && state.overlay.type === "report") state.overlay.reason = id;
        render(); return;
      }
      if (act === "submit-report-post") {
        const postId = state.overlay && state.overlay.postId;
        try {
          await api("/api/posts/" + postId + "/report", { method: "POST", body: { reason: state.drafts.reportReason || "Something else" } });
        } catch (err) { toast((err && err.message) || "Couldn't report that post. Try again.", "err"); return; }
        state.overlay = null;
        toast("Post reported and its author blocked. Our safety team reviews every report within 24 hours.");
        await loadHome();
        render(); return;
      }

      if (act === "filters") {
        state.drafts.filterAgeMin = String((state.filters && state.filters.ageMin) || 18);
        state.drafts.filterAgeMax = String((state.filters && state.filters.ageMax) || 99);
        state.overlay = { type: "filters" }; render(); return;
      }
      if (act === "set-genre") { state.filters.genre = id; render(); return; }
      if (act === "set-gender-filter") { state.filters.gender = id || "all"; render(); return; }
      if (act === "set-event-filter") {
        if (!isPlus() && id && id !== "all" && id !== "same") {
          if (hidePurchases()) return;
          state.overlay = { type: "paywall", reason: "filters" }; render(); return;
        }
        state.filters.event = id; render(); return;
      }
      if (act === "set-sets-filter") {
        state.filters.sets = id || "all";
        render(); return;
      }
      if (act === "event-cat") { state.eventCategory = id || "all"; render(); return; }
      if (act === "apply-filters") {
        const lo = Number(state.drafts.filterAgeMin);
        const hi = Number(state.drafts.filterAgeMax);
        state.filters.ageMin = Number.isFinite(lo) ? Math.max(18, Math.min(99, lo)) : 18;
        state.filters.ageMax = Number.isFinite(hi) ? Math.max(18, Math.min(99, hi)) : 99;
        if (state.filters.ageMin > state.filters.ageMax) {
          const swap = state.filters.ageMin;
          state.filters.ageMin = state.filters.ageMax;
          state.filters.ageMax = swap;
        }
        state.overlay = null;
        await loadFeed();
        render(); return;
      }
      if (act === "like-back-switch") {
        const mode = el.getAttribute("data-mode") || "";
        if (mode) setDiscoverMode(mode, true);
        return handle("like-back", el);
      }
      if (act === "want-like" || act === "like-back" || act === "send-like") {
        const o = state.overlay && state.overlay.type === "likeSheet" ? state.overlay : null;
        const toId = act === "send-like" ? (o && o.id) : Number(id);
        if (!toId) return;
        if (!isPlus() && state.likesLeft === 0) {
          state.overlay = { type: hidePurchases() ? "likeLimit" : "paywall", reason: "likes" };
          render(); return;
        }
        const person = (o && o.person)
          || state.feed.find((x) => String(x.id) === String(toId))
          || (state.inbound.people || []).find((x) => String(x.id) === String(toId))
          || (state.nearby || []).find((x) => String(x.id) === String(toId));
        let result;
        try {
          result = await api("/api/like", { method: "POST", body: { userId: Number(toId), type: "photo", targetId: "0", comment: "", mode: discoverMode() } });
        } catch (e) {
          if (e && e.status === 409) {
            result = Object.assign({ ok: true, already: true, matched: false }, (e.data || {}));
          } else if (act === "like-back" && e && e.data && e.data.code === "mode_mismatch") {
            const cur = (e.data.currentMode || discoverMode());
            const suggested = e.data.suggestedMode || (cur === "dating" ? "friends" : "dating");
            state.likeBackError = { id: Number(toId), message: e.message, suggestedMode: suggested };
            render();
            return;
          } else {
            throw e;
          }
        }
        state.likeBackError = null;
        rememberLiked(toId);
        markLikedOnLists(toId);
        state.feed = (state.feed || []).filter((x) => Number(x.id) !== Number(toId));
        if (result.likesLeft != null) state.likesLeft = result.likesLeft;
        if (act === "like-back" && state.inbound && Array.isArray(state.inbound.people)) {
          state.inbound.people = state.inbound.people.filter((x) => Number(x.id) !== Number(toId));
          if (state.inbound.count) state.inbound.count = Math.max(0, Number(state.inbound.count) - 1);
        }
        if (result.matched) {
          let who = person;
          if (!who) {
            const m = await api("/api/matches");
            state.matches = m.matches;
            who = (m.matches.find((x) => String(x.user.id) === String(toId)) || {}).user;
          }
          state.overlay = { type: "match", person: who || { id: Number(toId), name: "them", photos: [] }, matchKind: result.matchKind || "" };
        } else {
          state.overlay = null;
        }
        render();
        await Promise.allSettled([loadFeed(), loadInbound(), loadMatches()]);
        if (result.matched) {
          if (!(state.overlay && state.overlay.type === "match")) {
            const who = person || ((state.matches || []).find((x) => String(x.user.id) === String(toId)) || {}).user;
            state.overlay = { type: "match", person: who || { id: Number(toId), name: "them", photos: [] }, matchKind: result.matchKind || "" };
          } else if (!state.overlay.person.name) {
            const m = (state.matches || []).find((x) => String(x.user.id) === String(toId));
            if (m) state.overlay.person = m.user;
          }
        }
        render(); return;
      }
      if (act === "like-chip") { state.drafts.comment = el.getAttribute("data-t") || ""; render(); return; }
      if (act === "pass") {
        const passId = Number(id);
        await api("/api/pass", { method: "POST", body: { userId: passId } });
        // Drop the Likes You card and badge count right away, then re-sync with the server.
        if (state.inbound && Array.isArray(state.inbound.people)) {
          const before = state.inbound.people.length;
          state.inbound.people = state.inbound.people.filter((x) => Number(x.id) !== passId);
          if (state.inbound.people.length < before && state.inbound.count) state.inbound.count = Math.max(0, Number(state.inbound.count) - 1);
        }
        render();
        await Promise.allSettled([loadFeed(), loadInbound()]);
        render(); return;
      }
      if (act === "rewind") {
        await api("/api/rewind", { method: "POST", body: {} });
        await loadFeed(); render(); return;
      }
      if (act === "paywall" || act === "upgrade") {
        state.err = "";
        state.drafts.upgradeDob = state.drafts.upgradeDob || (state.me && state.me.dateOfBirth) || "";
        state.drafts.upgradeLocation = state.drafts.upgradeLocation || (state.me && state.me.homeLocation) || "";
        state.overlay = { type: "upgrade", reason: el.getAttribute("data-reason") || "upgrade", returnTo: state.overlay && ["settings", "event"].includes(state.overlay.type) ? state.overlay : null };
        render();
        quiet(Promise.all([loadPlans(), loadFounding()]));
        return;
      }
      if (act === "billing") {
        const allowed = { monthly: 1, "3mo": 1, "6mo": 1, yearly: 1, founding: 1 };
        state.billing = allowed[id] ? id : "monthly";
        state.pendingPlan = id === "founding" ? "founding" : "plus";
        state.billingConsent = null;
        render(); return;
      }
      if (act === "pick-plan") { state.pendingPlan = id; render(); return; }
      if (act === "sub-consent") { state.billingConsent = state.billingConsent === id ? null : id; render(); return; }
      if (act === "open-membership") { state.overlay = { type: "membership", returnTo: state.overlay }; render(); return; }
      if (act === "cancel-membership") { state.overlay = { type: "membership", confirm: true, returnTo: state.overlay && state.overlay.returnTo }; render(); return; }
      if (act === "cancel-membership-confirm") {
        if (hidePurchases()) return;
        const data = await api("/api/billing/cancel", { method: "POST", body: {} });
        if (data && data.user) state.me = data.user;
        state.overlay = { type: "membership", done: data, returnTo: state.overlay && state.overlay.returnTo };
        render(); return;
      }
      if (act === "buy") {
        if (hidePurchases() || !paymentsEnabled()) { state.overlay = { type: "upgrade", reason: "upgrade" }; render(); return; }
        const interval = state.billing === "founding" ? "founding" : (state.billing || "monthly");
        const plan = interval === "founding" ? "founding" : "plus";
        if (iosIapEnabled()) {
          const plugin = iosIapPlugin();
          if (!plugin || typeof plugin.purchase !== "function") { toast("Apple In-App Purchase is unavailable in this build.", "warn"); return; }
          const productMap = {
            founding: "com.marshandbarb.kandi.plus.founding",
            monthly: "com.marshandbarb.kandi.plus.monthly",
            "3mo": "com.marshandbarb.kandi.plus.3mo",
            "6mo": "com.marshandbarb.kandi.plus.6mo",
            yearly: "com.marshandbarb.kandi.plus.yearly",
          };
          const productId = productMap[interval] || productMap.monthly;
          const res = await plugin.purchase({ productId });
          if (!res || res.status === "cancelled") return;
          if (res.status === "pending") { toast("Your purchase is pending Apple approval.", "ok"); return; }
          if (res.status === "purchased" && res.signedTransactionInfo) {
            const verified = await api("/api/iap/verify", { method: "POST", body: { signedTransactionInfo: res.signedTransactionInfo } });
            if (verified && verified.ok) {
              if (res.transactionId && typeof plugin.finishTransaction === "function") {
                try { await plugin.finishTransaction({ transactionId: String(res.transactionId) }); } catch (_) {}
              }
              if (verified.user) state.me = verified.user;
              state.overlay = { type: "purchased" };
              render();
              return;
            }
          }
          throw new Error("Could not complete your Apple purchase.");
        }
        if (state.billingConsent !== (state.billing || "monthly")) { toast("Tick the box to agree to the subscription terms first.", "warn"); return; }
        const data = await api("/api/billing/checkout", { method: "POST", body: { plan, interval, consent: true } });
        if (data && data.url) { location.href = data.url; return; }
        throw new Error("Checkout could not be started.");
      }
      if (act === "iap-restore") {
        if (!iosIapEnabled()) return;
        const plugin = iosIapPlugin();
        if (!plugin || typeof plugin.restorePurchases !== "function") { toast("Apple In-App Purchase is unavailable in this build.", "warn"); return; }
        const res = await plugin.restorePurchases();
        const signedTransactions = (res && Array.isArray(res.transactions) ? res.transactions : [])
          .map((t) => t && t.signedTransactionInfo).filter(Boolean);
        const data = await api("/api/iap/restore", { method: "POST", body: { signedTransactions } });
        if (data && data.user) state.me = data.user;
        toast(data && data.restored ? "Raveheart+ restored." : "No active App Store subscription found.", data && data.restored ? "ok" : "warn");
        render();
        return;
      }
      if (act === "iap-manage") {
        if (!iosIapEnabled()) return;
        const plugin = iosIapPlugin();
        if (!plugin || typeof plugin.manageSubscriptions !== "function") { toast("Open iPhone Settings > Apple Account > Subscriptions.", "ok"); return; }
        await plugin.manageSubscriptions();
        return;
      }
      if (act === "claim-founding") {
        if (!state.me || hidePurchases()) return;
        const data = await api("/api/plus/claim-founding", {
          method: "POST",
          body: {
            dateOfBirth: state.drafts.upgradeDob || state.me.dateOfBirth || "",
            homeLocation: state.drafts.upgradeLocation || state.me.homeLocation || "",
          },
        });
        if (data.user) state.me = data.user;
        if (data.likesLeft != null || data.user) state.likesLeft = data.likesLeft == null ? state.likesLeft : data.likesLeft;
        if (data.founding) state.founding = data.founding;
        state.info = data.message || "";
        state.err = data.ok ? "" : (data.message || "Couldn't claim a founding spot.");
        if (data.granted) state.overlay = { type: "purchased" };
        render();
        return;
      }
      if (act === "manage-billing") {
        // Existing Stripe subscribers can open the portal even while new checkout is off.
        if (hidePurchases() || !(paymentsEnabled() || (state.me && state.me.billing && state.me.billing.managed))) return;
        const data = await api("/api/billing/portal", { method: "POST", body: {} });
        if (data && data.url) { location.href = data.url; return; }
        throw new Error("Could not open the membership portal.");
      }
      if (act === "cancel-sub") {
        if (hidePurchases()) return;
        const data = await api("/api/subscribe/cancel", { method: "POST", body: {} });
        state.me = data.user; render(); return;
      }
      if (act === "duo-photo-prev" || act === "duo-photo-next") {
        const p = (state.feed || []).find((person) => personMatchesLiveEventFilter(person));
        const n = (p && p.photos && p.photos.length) || 0;
        if (n > 1) {
          state.duoPhotoForId = p.id;
          state.duoPhotoIdx = ((state.duoPhotoIdx || 0) + (act === "duo-photo-next" ? 1 : -1) + n) % n;
          render();
        }
        return;
      }
      if (act === "event") {
        if (!state.events.length) await loadEvents();
        if (!findEvent(id)) await loadEventById(id);
        if (isDuoLayout() && state.tab === "events" && !state.overlay) {
          state.duoSelectedEventId = id;
          state.duoLoadingEventId = String(id);
          render();
          await Promise.all([loadEventPosts(id), loadEventSets(id), (window.KandiShowFriends && findEvent(id)) ? KandiShowFriends.loadForEvent(findEvent(id)) : null]);
          if (String(state.duoSelectedEventId) === String(id) && state.tab === "events" && !state.overlay) render();
          return;
        }
        if (state.overlay && state.overlay.type !== "event") state.overlayBack = state.overlay;
        state.overlay = { type: "event", id };
        render();
        await Promise.all([loadEventPosts(id), loadEventSets(id), (window.KandiShowFriends && findEvent(id)) ? KandiShowFriends.loadForEvent(findEvent(id)) : null]);
        if (state.overlay && state.overlay.type === "event" && state.overlay.id === id) render();
        return;
      }
      if (act === "admin-save-ends") {
        if (!(state.me && state.me.isAdmin)) return;
        const current = findEvent(id);
        const endsAt = state.drafts.adminEndsAt != null ? state.drafts.adminEndsAt : denverLocalInput((current && current.endsAt) || "");
        const data = await api("/api/admin/events/" + encodeURIComponent(id), { method: "PATCH", body: { endsAt } });
        if (data && data.event) {
          rememberEvent(data.event);
          const ev = data.event;
          const patch = (list) => {
            if (!Array.isArray(list)) return list;
            const i = list.findIndex((x) => String(x.id) === String(ev.id));
            if (i >= 0) list[i] = Object.assign({}, list[i], ev);
            return eventIsOver(ev) ? list.filter((x) => String(x.id) !== String(ev.id) || (state.me && state.me.isAdmin && list === state.adminEvents)) : list;
          };
          state.events = liveEvents((state.events || []).map((x) => String(x.id) === String(ev.id) ? Object.assign({}, x, ev) : x));
          if (state.adminEvents) state.adminEvents = state.adminEvents.map((x) => String(x.id) === String(ev.id) ? Object.assign({}, x, ev) : x);
        }
        toast(data && data.event && data.event.isPast ? "Saved. This show is now marked Past." : "End time saved.");
        if (state.me && state.me.isAdmin && state.view === "adminVerify") await loadAdminEvents();
        render();
        return;
      }

      if (act === "toggle-catch") {
        const setId = id;
        const ev = (state.events || []).find((e) => (e.sets || []).some((s) => String(s.id) === String(setId))) || findEvent(state.overlay && state.overlay.id);
        const current = ev && (ev.sets || []).find((s) => String(s.id) === String(setId));
        const next = current ? !current.imCatching : true;
        const data = await api("/api/sets/" + encodeURIComponent(setId) + "/catch", { method: "POST", body: { catching: next } });
        if (ev) applyEventSets(ev.id, data);
        else if (data && data.sets && state.overlay && state.overlay.type === "event") applyEventSets(state.overlay.id, data);
        render(); return;
      }
      if (act === "toggle-lineup") {
        state.lineupOpen = Object.assign({}, state.lineupOpen);
        state.lineupOpen[String(id)] = !state.lineupOpen[String(id)];
        render(); return;
      }
      if (act === "lineup-day") {
        state.lineupDay = Object.assign({}, state.lineupDay, { [String(id)]: Number(el.getAttribute("data-n") || 0) });
        render(); return;
      }
      if (act === "lineup-view") {
        state.lineupView = Object.assign({}, state.lineupView, { [String(id)]: el.getAttribute("data-v") || "list" });
        render(); return;
      }
      if (act === "admin-resync") {
        const data = await api("/api/admin/lineups/resync", { method: "POST", body: {} });
        toast(`Re-synced ${data.events || 0} shows (${data.removed || 0} old rows removed, ${data.cleared || 0} placeholder times cleared).`);
        await loadAdminLineups();
        loadEvents().catch(() => {});
        return;
      }
      if (act === "discover-same-sets") {
        state.filters.sets = id || "same";
        state.tab = "discover";
        state.overlay = null;
        render();
        await loadFeed();
        render(); return;
      }
      if (act === "admin-lineup-event") {
        const evId = (el && el.value) || state.drafts.adminLineupEvent || id || "";
        await loadAdminLineups(evId);
        return;
      }
      if (act === "toggle-meet") {
        const ev = findEvent(id);
        if (!ev) return;
        const open = !ev.imOpenToMeet;
        await api("/api/events/" + encodeURIComponent(id) + "/meet", { method: "POST", body: { open, note: ev.meetNote || state.drafts.meetNote || "" } });
        await loadEvents();
        if (open && state.overlay && state.overlay.type === "event") state.drafts.meetNote = ev.meetNote || "";
        render(); return;
      }
      if (act === "meet-note") {
        const note = (el && el.getAttribute("data-t")) || "";
        state.drafts.meetNote = note;
        await api("/api/events/" + encodeURIComponent(id) + "/meet", { method: "POST", body: { open: true, note } });
        await loadEvents(); render(); return;
      }
      if (act === "save-meet-note") {
        const note = String(state.drafts.meetNote || "").trim();
        await api("/api/events/" + encodeURIComponent(id) + "/meet", { method: "POST", body: { open: true, note } });
        await loadEvents(); toast(note ? "Meetup note saved." : "Meetup note cleared."); render(); return;
      }
      if (act === "same-show") {
        state.filters.event = (state.filters.event && state.filters.event !== "all") ? "all" : "same";
        await loadFeed(); render(); return;
      }
      if (act === "pick-same-event") {
        state.filters.event = id || "same";
        await loadFeed(); render(); return;
      }
      if (act === "toggle-show-upcoming") {
        const on = !(state.me && state.me.showUpcoming !== false);
        const data = await api("/api/me", { method: "PUT", body: { showUpcoming: on } });
        state.me = data.user; render(); return;
      }
      if (act === "toggle-hide-sets") {
        const hide = !(state.me && state.me.hideSets);
        const data = await api("/api/me/sets-privacy", { method: "PUT", body: { hideSets: hide } });
        if (state.me) state.me.hideSets = Boolean(data.hideSets);
        render(); return;
      }
      if (act === "pick-meet") {
        const m = state.matches.find((x) => String(x.user.id) === String(id)) || {};
        const shared = state.chatShared && state.chatWith && String(state.chatWith.id) === String(id)
          ? state.chatShared
          : (m.sharedEvents || []);
        const plan = (state.chatWith && String(state.chatWith.id) === String(id) && state.chatMeetPlan) || m.meetPlan || null;
        state.drafts.meetSpot = (plan && plan.spot) || "";
        state.drafts.meetTime = (plan && plan.time) || "";
        state.drafts.meetEvent = (plan && plan.eventKey) || (shared[0] && (shared[0].eventKey || shared[0].id)) || "";
        state.overlay = { type: "meetSpot", id: Number(id), sharedEvents: shared, meetPlan: plan, back: state.overlay && state.overlay.type === "chat" ? "chat" : (state.overlay && state.overlay.type) };
        render(); return;
      }
      if (act === "meet-event") { state.drafts.meetEvent = id; render(); return; }
      if (act === "close-meet") {
        if (state.overlay && state.overlay.back === "chat" && state.chatWith) state.overlay = { type: "chat", id: state.chatWith.id };
        else state.overlay = null;
        state.err = ""; render(); return;
      }
      if (act === "save-meet") {
        const m = state.matches.find((x) => String(x.user.id) === String(id));
        const matchId = state.chatMatchId || (m && m.matchId);
        if (!matchId) { state.err = "Open the chat from Matches to save a meet spot."; render(); return; }
        const data = await api("/api/matches/" + matchId + "/meet", { method: "POST", body: { eventKey: state.drafts.meetEvent || "", spot: state.drafts.meetSpot || "", time: state.drafts.meetTime || "" } });
        state.chatMeetPlan = data.meetPlan;
        state.chatShared = data.sharedEvents || state.chatShared;
        await loadMatches();
        if (state.chatWith) state.overlay = { type: "chat", id: state.chatWith.id };
        else state.overlay = null;
        toast("Meet plan saved."); render(); return;
      }
      if (act === "toggle-going") {
        const ev = findEvent(id);
        const currently = ev ? Boolean(ev.imGoing) : Boolean(state.me && (state.me.events || []).map(String).includes(String(id)));
        const going = !currently;
        const data = await api("/api/events/" + encodeURIComponent(id) + "/going", { method: "POST", body: { going } });
        applyRsvpResult(id, going, data);
        try { await loadEvents(); } catch (_) {}
        if (window.KandiShowFriends && findEvent(id)) { try { await KandiShowFriends.loadForEvent(findEvent(id)); } catch (_) {} }
        render(); return;
      }
      if (act === "open-live") {
        if (id) state.live.eventId = id;
        if (!state.live.eventId && state.events.find((e) => e.imGoing)) state.live.eventId = state.events.find((e) => e.imGoing).id;
        const data = await api("/api/live?eventId=" + encodeURIComponent(state.live.eventId || ""));
        state.live = data.live; state.nearby = data.nearby || [];
        state.overlay = { type: "live" }; render(); return;
      }
      if (act === "toggle-live") {
        const on = !state.live.on;
        const evId = id || state.live.eventId;
        const data = await api("/api/live", { method: "POST", body: { on, eventId: evId, meetupSpot: state.live.meetupSpot } });
        state.live = data.live;
        const near = await api("/api/live?eventId=" + encodeURIComponent(state.live.eventId || evId || ""));
        state.nearby = near.nearby || [];
        await loadEvents(); render(); return;
      }
      if (act === "live-event") {
        state.live.eventId = id;
        if (state.live.on) await api("/api/live", { method: "POST", body: { on: true, eventId: id, meetupSpot: state.live.meetupSpot } });
        const near = await api("/api/live?eventId=" + encodeURIComponent(id));
        state.nearby = near.nearby || [];
        render(); return;
      }
      if (act === "spot-save") {
        const label = String(state.drafts.liveMeetupSpot != null ? state.drafts.liveMeetupSpot : (state.live.meetupSpot || "")).trim();
        state.live.meetupSpot = label;
        state.drafts.liveMeetupSpot = label;
        if (state.live.on) await api("/api/live", { method: "POST", body: { on: true, eventId: state.live.eventId, meetupSpot: label } });
        render(); return;
      }
      if (act === "open-story") {
        const uid = Number(id);
        let rings = (state.storyRings || []).filter((r) => (r.stories || []).length);
        let idx = rings.findIndex((r) => Number(r.user && r.user.id) === uid);
        if (idx < 0) {
          const st = await api("/api/stories/user/" + uid);
          if (!st.stories || !st.stories.length) { toast("No active story."); return; }
          const ring = { user: st.user, stories: st.stories, unseen: st.stories.some((s) => !s.viewed), storyCount: st.stories.length };
          rings = rings.concat([ring]);
          idx = rings.length - 1;
        }
        // From the home bar, start at this person and continue through the rest of the tray.
        const start = rings.splice(idx, 1)[0];
        const ordered = [start].concat(rings.filter((r) => !(r.user && r.user.isMe) || Number(r.user.id) === uid));
        state.drafts.storyReply = "";
        state.overlay = { type: "story" };
        state.storyViewer = { rings: ordered, ringIndex: 0, storyIndex: 0, showViewers: false, viewers: null };
        render();
        return;
      }
      if (act === "story-close") { closeStoryViewer(); return; }
      if (act === "story-next") { goStory(1); return; }
      if (act === "story-prev") { goStory(-1); return; }
      if (act === "open-story-composer") {
        if (state.storyViewer) closeStoryViewer();
        clearStoryDraft();
        state.storyDraft = { file: null, preview: "", kind: "photo" };
        state.overlay = { type: "storyComposer" };
        state.err = "";
        if (!(state.events || []).length) try { await loadEvents(); } catch (_) {}
        render();
        return;
      }
      if (act === "story-composer-close") {
        clearStoryDraft();
        state.overlay = null;
        render();
        return;
      }
      if (act === "story-event") { state.drafts.storyEvent = id || ""; render(); return; }
      if (act === "submit-story") {
        const d = state.storyDraft;
        if (!d || !d.file) { state.err = "Add a photo or a short video first."; render(); return; }
        state.uploadingPhoto = true;
        state.uploadProgress = 0;
        state.uploadError = "";
        render();
        try {
          const fd = new FormData();
          if (d.kind === "video") {
            const prepared = d.prep ? await awaitVideoPrep(d.prep) : { file: d.file, poster: null };
            if (state.storyDraft !== d) { state.uploadingPhoto = false; state.uploadProgress = null; return; }
            fd.append("video", prepared.file, prepared.file.name || "story.mp4");
            if (prepared.poster) fd.append("poster", prepared.poster, "poster.jpg");
            setUploadProgress(0);
          } else fd.append("photo", d.file);
          if (state.drafts.storyText) fd.append("textOverlay", state.drafts.storyText.trim());
          if (state.drafts.storyEvent) fd.append("eventId", state.drafts.storyEvent);
          const data = await new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open("POST", "/api/stories");
            xhr.withCredentials = true;
            xhr.upload.onprogress = (e) => {
              if (e.lengthComputable) setUploadProgress(Math.round((e.loaded / e.total) * 100));
            };
            xhr.onload = () => {
              let body = {};
              try { body = JSON.parse(xhr.responseText || "{}"); } catch (_) {}
              if (xhr.status >= 200 && xhr.status < 300) resolve(body);
              else reject(new Error(body.error || "Couldn't post that story."));
            };
            xhr.onerror = () => reject(new Error("Upload failed. Check your connection and try again."));
            xhr.send(fd);
          });
          clearStoryDraft();
          state.overlay = null;
          state.uploadingPhoto = false;
          state.uploadProgress = null;
          await loadStories();
          render();
          toast("Story is live for 24 hours.");
        } catch (err) {
          state.uploadingPhoto = false;
          state.uploadProgress = null;
          state.uploadError = err.message || "Couldn't post that story.";
          state.err = state.uploadError;
          render();
          toast(state.err, "err");
        }
        return;
      }
      if (act === "delete-story") {
        const sid = Number(id);
        await api("/api/stories/" + sid, { method: "DELETE" });
        const v = state.storyViewer;
        if (v) {
          const ring = v.rings[v.ringIndex];
          if (ring) ring.stories = (ring.stories || []).filter((s) => Number(s.id) !== sid);
          if (!ring || !ring.stories.length) {
            v.rings.splice(v.ringIndex, 1);
            if (!v.rings.length) { await loadStories(); closeStoryViewer(); return; }
            v.ringIndex = Math.min(v.ringIndex, v.rings.length - 1);
            v.storyIndex = 0;
          } else if (v.storyIndex >= ring.stories.length) {
            v.storyIndex = ring.stories.length - 1;
          }
        }
        await loadStories();
        render();
        toast("Story deleted.");
        return;
      }
      if (act === "story-viewers") {
        const cur = currentStory();
        if (!cur) return;
        const data = await api("/api/stories/" + cur.story.id + "/viewers");
        state.storyViewer.showViewers = true;
        state.storyViewer.viewers = data.viewers || [];
        render();
        return;
      }
      if (act === "story-hide-viewers") {
        if (state.storyViewer) { state.storyViewer.showViewers = false; render(); }
        return;
      }
      if (act === "story-reply") {
        const cur = currentStory();
        const text = (state.drafts.storyReply || "").trim();
        if (!cur || !text) return;
        try {
          await api("/api/stories/" + cur.story.id + "/reply", { method: "POST", body: { text } });
          state.drafts.storyReply = "";
          const input = document.querySelector('[data-field="storyReply"]');
          if (input) input.value = "";
          toast("Reply sent.");
        } catch (err) {
          if (err.data && err.data.code === "need_match") toast("Match with them first to reply to their story.", "warn");
          else toast(err.message || "Couldn't send that reply.", "err");
        }
        return;
      }
      if (act === "chat") {
        const m = state.matches.find((x) => String(x.user.id) === String(id));
        state.chatWith = m ? m.user : { id: Number(id), name: "Chat" };
        const data = await api("/api/chats/" + id);
        state.chat = data.messages;
        state.chatShared = data.sharedEvents || (m && m.sharedEvents) || [];
        state.chatMeetPlan = data.meetPlan || (m && m.meetPlan) || null;
        state.chatMatchId = data.matchId || (m && m.matchId) || null;
        state.chatDisappear = Boolean(data.disappear);
        state.chatSheet = null;
        state.chatLightbox = null;
        state.drafts.chat = "";
        if (isDuoLayout() && state.tab === "matches" && !state.overlay) {
          state.duoAutoChatId = String(id);
        } else {
          state.overlay = { type: "chat", id: Number(id) };
        }
        render(); scrollChatToEnd();
        markChatRead(id);
        return;
      }
      if (act === "send-chat") {
        const text = state.drafts.chat.trim();
        if (!text || !state.chatWith) return;
        sendTypingStop();
        rememberFirstSend(act, id);
        const music = parseMusicLink(text);
        if (music && !/\s/.test(text)) {
          await sendChatMedia({ type: "music", linkUrl: music.url });
        } else {
          const data = await api("/api/chats/" + state.chatWith.id, { method: "POST", body: { text } });
          if (!state.chat.some((m) => m.id === data.message.id)) state.chat.push(data.message);
        }
        if (state.firstSendPending && state.firstSendPending.act === "send-chat") state.firstSendPending = null;
        clearChatDraft();
        refreshOpenChat({ scroll: true });
        setTimeout(pushMaybeAsk, 1500);
        return;
      }
      if (act === "chat-attach") { state.chatSheet = state.chatSheet === "attach" ? null : "attach"; render(); return; }
      if (act === "close-chat-sheet") { state.chatSheet = null; render(); return; }
      if (act === "open-chat-music") { state.chatSheet = "music"; render(); return; }
      if (act === "open-disappear") { state.chatSheet = "disappear"; render(); return; }
      if (act === "close-lightbox") { state.chatLightbox = null; render(); return; }
      if (act === "pick-chat-photo") {
        const el = document.querySelector('[data-act-file=chat-photo]');
        if (el) el.click();
        return;
      }
      if (act === "pick-chat-camera") {
        const el = document.querySelector('[data-act-file=chat-camera]');
        if (el) el.click();
        return;
      }
      if (act === "pick-chat-video") {
        const el = document.querySelector('[data-act-file=chat-video]');
        if (el) el.click();
        return;
      }
      if (act === "send-chat-music") {
        const url = (state.drafts.musicUrl || "").trim();
        rememberFirstSend(act, id);
        const music = parseMusicLink(url);
        if (!music) { toast("Paste a Spotify, SoundCloud, or Apple Music link.", "err"); return; }
        await sendChatMedia({ type: "music", linkUrl: music.url, text: state.drafts.chat.trim() });
        state.firstSendPending = null;
        state.drafts.musicUrl = "";
        state.drafts.chat = "";
        state.chatSheet = null;
        render(); scrollChatToEnd(); return;
      }
      if (act === "toggle-disappear") {
        if (!state.chatWith) return;
        const on = !state.chatDisappear;
        const data = await api("/api/chats/" + state.chatWith.id + "/disappear", { method: "POST", body: { on } });
        state.chatDisappear = Boolean(data.disappear);
        if (data.message && !state.chat.some((m) => Number(m.id) === Number(data.message.id))) state.chat.push(data.message);
        render(); scrollChatToEnd(); return;
      }
      if (act === "play-voice") {
        const id = el && el.getAttribute("data-id");
        const audio = document.querySelector('audio[data-voice-id="' + id + '"]');
        if (!audio) return;
        document.querySelectorAll("audio[data-voice-id]").forEach((a) => { if (a !== audio) { try { a.pause(); } catch (_) {} } });
        if (audio.paused) { audio.playsInline = true; audio.play().catch(() => toast("Couldn't play that voice message.", "err")); el.textContent = "❚❚"; audio.onended = () => { el.textContent = "▶"; }; }
        else { audio.pause(); el.textContent = "▶"; }
        return;
      }
      if (act === "open-chat-media") {
        const id = Number(el && el.getAttribute("data-id"));
        const m = state.chat.find((x) => Number(x.id) === id);
        if (!m || !m.mediaUrl) return;
        state.chatLightbox = { type: m.attachType || "photo", url: mediaUrl(m.mediaUrl, 1280), poster: m.posterUrl ? thumbUrl(m.posterUrl) : "", messageId: m.id };
        render(); return;
      }
      if (act === "hold-mic") {
        return;
      }

      if (act === "open-safety" || act === "open-safety-new") {
        state.err = "";
        if (act === "open-safety" && state.safetyCheck && !id) {
          if (state.drafts.safetyNote == null) state.drafts.safetyNote = state.safetyCheck.locationNote || "";
          state.overlay = { type: "safetyActive", returnTo: state.overlay && state.overlay.type === "settings" ? state.overlay : (state.overlay && state.overlay.type === "event" ? state.overlay : (state.overlay && state.overlay.type === "live" ? state.overlay : null)) };
          render();
          quiet(loadSafety().then(() => render()));
          return;
        }
        const eventId = id || state.drafts.safetyEvent || "";
        state.drafts.safetyEvent = eventId;
        state.drafts.safetyKind = state.drafts.safetyKind || "interval";
        state.drafts.safetyInterval = state.drafts.safetyInterval || "120";
        if (!Array.isArray(state.drafts.safetyBuddies)) state.drafts.safetyBuddies = [];
        state.overlay = { type: "safetySetup", eventId };
        render();
        quiet(Promise.all([loadSafetyBuddies(eventId), loadEvents(), loadSafety()]).then(async () => {
          // Default to a show they're going to so the buddy gets the venue, unless they chose "No specific show".
          if (!state.drafts.safetyEvent && !state.drafts.safetyEventTouched && state.overlay && state.overlay.type === "safetySetup") {
            const g = (state.events || []).find((e) => e.imGoing);
            if (g) { state.drafts.safetyEvent = g.id; await loadSafetyBuddies(g.id); }
          }
        }).then(() => render()));
        return;
      }
      if (act === "safety-event") {
        state.drafts.safetyEventTouched = true;
        state.drafts.safetyEvent = id || "";
        render();
        quiet(loadSafetyBuddies(id || "").then(() => render()));
        return;
      }
      if (act === "safety-toggle-buddy") {
        // One buddy per night: picking someone replaces the last pick.
        state.drafts.safetyBuddies = [String(id)];
        state.drafts.safetyLinkOnly = false; state.drafts.safetyEventTouched = false; state.drafts.safetyEvent = "";
        render();
        return;
      }
      if (act === "safety-link-only") {
        state.drafts.safetyLinkOnly = true;
        state.drafts.safetyBuddies = [];
        render();
        return;
      }
      if (act === "safety-kind") {
        state.drafts.safetyKind = id === "at" ? "at" : "interval";
        render();
        return;
      }
      if (act === "safety-interval") {
        state.drafts.safetyInterval = id || "120";
        render();
        return;
      }
      if (act === "safety-toggle-gps") {
        const on = !state.drafts.safetyShareGps;
        state.drafts.safetyShareGps = on;
        render();
        if (on) {
          requestSafetyGps().then((coords) => {
            state.safetyGps = coords;
            if (!coords) toast("Couldn't get GPS. You can still start the check with a location note.", "warn");
          });
        } else state.safetyGps = null;
        return;
      }
      if (act === "safety-start") {
        const kind = state.drafts.safetyKind === "at" ? "at" : "interval";
        const body = {
          scheduleKind: kind,
          buddyIds: state.drafts.safetyLinkOnly ? [] : selectedSafetyBuddyIds().slice(0, 1),
          linkOnly: Boolean(state.drafts.safetyLinkOnly),
          eventId: state.drafts.safetyEvent || (state.drafts.safetyEventTouched ? "" : ((state.events || []).find((e) => e.imGoing) || {}).id || ""),
          locationNote: state.drafts.safetyNote || "",
          shareGps: Boolean(state.drafts.safetyShareGps),
          timezone: (Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Denver"),
        };
        if (state.drafts.safetyDate && state.drafts.safetyDate.userId) {
          body.dateUserId = state.drafts.safetyDate.userId;
          body.dateTime = state.drafts.safetyDate.time || "";
          body.dateSpot = state.drafts.safetyDate.spot || "";
        }
        if (kind === "interval") body.intervalMinutes = Number(state.drafts.safetyInterval || 120);
        else {
          const dueAt = safetyDueAtFromTime(state.drafts.safetyTime);
          if (!dueAt) { state.err = "Pick a time for us to check on you."; render(); return; }
          body.dueAt = dueAt;
        }
        if (body.shareGps && state.safetyGps) { body.lat = state.safetyGps.lat; body.lng = state.safetyGps.lng; }
        if (body.shareGps && !state.safetyGps) {
          const coords = await requestSafetyGps();
          if (coords) { body.lat = coords.lat; body.lng = coords.lng; state.safetyGps = coords; }
        }
        const data = await api("/api/safety", { method: "POST", body });
        state.safetyCheck = data.check;
        state.drafts.safetyDate = null;
        state.err = "";
        state.overlay = { type: "safetyActive" };
        render();
        toast("Safety Buddy is on. We'll remind you to tap I'm good.");
        if (state.drafts.safetyLinkOnly && data.check) await handle("safety-share-link", { getAttribute: (k) => (k === "data-id" ? String(data.check.id) : null) });
        return;
      }
      if (act === "safety-checkin") {
        const check = state.safetyCheck;
        if (!check) return;
        const body = { locationNote: state.drafts.safetyNote != null && state.drafts.safetyNote !== "" ? state.drafts.safetyNote : check.locationNote, shareGps: Boolean(check.shareGps || state.drafts.safetyShareGps) };
        if (body.shareGps) {
          const coords = state.safetyGps || await requestSafetyGps();
          if (coords) { body.lat = coords.lat; body.lng = coords.lng; }
        }
        const data = await api("/api/safety/" + check.id + "/checkin", { method: "POST", body });
        state.safetyCheck = data.check;
        toast("Checked in. You're good.");
        if (state.overlay && (state.overlay.type === "safetyActive" || state.overlay.nag)) render();
        else render();
        return;
      }
      if (act === "safety-save-note") {
        const check = state.safetyCheck;
        if (!check) return;
        const data = await api("/api/safety/" + check.id + "/location", { method: "POST", body: { locationNote: state.drafts.safetyNote || "", shareGps: Boolean(check.shareGps || state.drafts.safetyShareGps) } });
        state.safetyCheck = data.check;
        toast("Location note saved.");
        render();
        return;
      }
      if (act === "safety-help-confirm") {
        state.overlay = { type: "safetyHelpConfirm", returnTo: { type: "safetyActive" } };
        render();
        return;
      }
      if (act === "safety-help") {
        const check = state.safetyCheck;
        if (!check) return;
        const body = { locationNote: state.drafts.safetyNote != null && state.drafts.safetyNote !== "" ? state.drafts.safetyNote : check.locationNote, shareGps: Boolean(check.shareGps || state.drafts.safetyShareGps) };
        if (body.shareGps) {
          const coords = state.safetyGps || await requestSafetyGps();
          if (coords) { body.lat = coords.lat; body.lng = coords.lng; }
        }
        const data = await api("/api/safety/" + check.id + "/help", { method: "POST", body });
        state.safetyCheck = data.check;
        state.overlay = { type: "safetyActive" };
        toast("Your buddy was alerted. If this is an emergency, call 911.", "warn");
        render();
        return;
      }
      if (act === "safety-end" || act === "safety-home") {
        const check = state.safetyCheck;
        if (!check) return;
        const home = act === "safety-home";
        await api("/api/safety/" + check.id + "/end", { method: "POST", body: { reason: home ? "home" : "user" } });
        state.safetyCheck = null;
        state.safetyGps = null;
        state.drafts.safetyNote = "";
        state.drafts.safetyLinkOnly = false; state.drafts.safetyEventTouched = false; state.drafts.safetyEvent = "";
        state.drafts.safetyBuddies = [];
        state.overlay = null;
        toast(home ? "Glad you're home. Safety Buddy is off and your location is deleted." : "Safety Buddy is off and your location is deleted.");
        render();
        return;
      }
      if (act === "safety-share-link") {
        const check = state.safetyCheck;
        if (!check) return;
        const data = await api("/api/safety/" + check.id + "/links", { method: "POST", body: {} });
        if (data.check) state.safetyCheck = data.check;
        const url = data.url;
        const show = check.eventLabel ? " at " + check.eventLabel : " tonight";
        const text = "I'm using Raveheart Safety Buddy" + show + ". If you don't hear from me, open this link to see if I checked in. It stops working when my night ends. If it's an emergency, call 911.";
        try {
          if (navigator.share) { await navigator.share({ title: "My Safety Buddy link", text, url }); render(); return; }
        } catch (e) { if (e && e.name === "AbortError") { render(); return; } }
        let copied = false;
        try { await navigator.clipboard.writeText(text + " " + url); copied = true; } catch (_) {}
        state.overlay = { type: "safetyLinkCopy", url, text, copied, returnTo: { type: "safetyActive" } };
        render();
        return;
      }
      if (act === "safety-link-copy") {
        const o = state.overlay || {};
        try { await navigator.clipboard.writeText((o.text ? o.text + " " : "") + (o.url || "")); toast("Link copied"); }
        catch (_) { toast("Press and hold the link to copy it", "warn"); }
        return;
      }
      if (act === "safety-links-revoke") {
        const check = state.safetyCheck;
        if (!check) return;
        const data = await api("/api/safety/" + check.id + "/links/revoke", { method: "POST", body: {} });
        if (data.check) state.safetyCheck = data.check;
        toast("Links stopped. They can't see anything now.");
        render();
        return;
      }
      if (act === "open-safety-alert") {
        const incoming = (state.safetyIncoming || []).find((a) => String(a.checkId) === String(id)) || (state.notifs || []).find((n) => String(n.checkId) === String(id) && String(n.kind || "").startsWith("safety_"));
        state.safetyAlert = incoming || { checkId: id };
        state.overlay = { type: "safetyIncoming", alert: state.safetyAlert };
        render();
        quiet(loadSafety().then(() => {
          const again = (state.safetyIncoming || []).find((a) => String(a.checkId) === String(id));
          if (again) { state.safetyAlert = again; state.overlay = { type: "safetyIncoming", alert: again }; render(); }
        }));
        return;
      }
      if (act === "pc-nudge") {
        const c = profileCompleteness(state.me);
        const item = c.items.find((i) => i.key === id);
        if (!item) return;
        const inEdit = state.overlay && state.overlay.type === "editProfile";
        if (item.act === "open-get-verified") { await handle("open-get-verified", el); return; }
        if (inEdit) {
          const titles = { photo: "Photos", photo2: "Photos", bio: "Basics", prompts: "Prompts", genres: "Genre badges", shows: "Shows" };
          const want = titles[item.key] || "";
          const target = Array.from(document.querySelectorAll(".ef-sec, .label")).find((n) => (n.textContent || "").trim().startsWith(want));
          if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "smooth", block: "start" });
          return;
        }
        if (item.key === "shows") {
          const sec = document.querySelector('[data-pf="shows"]');
          if (sec && sec.scrollIntoView) sec.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        if (item.id !== "shows") ieOpen(item.id);
        return;
      }
      if (act === "toggle-read-receipts") {
        const on = !readReceiptsOn();
        if (state.me) state.me.readReceiptsEnabled = on;
        render();
        try { await api("/api/me/read-receipts", { method: "POST", body: { enabled: on } }); } catch (e) { if (state.me) state.me.readReceiptsEnabled = !on; render(); }
        return;
      }
      if (act === "blocked-contact-add") {
        const contact = String(state.drafts.blockedContactInput || "").trim();
        state.blockedContactErr = "";
        if (!contact) { state.blockedContactErr = "Enter a phone number or email address."; render(); return; }
        try {
          await api("/api/blocked-contacts", { method: "POST", body: { contact } });
          state.drafts.blockedContactInput = "";
          await loadBlockedContacts();
          toast("Contact blocked.");
        } catch (e) { state.blockedContactErr = (e && e.message) || "Enter a valid phone number or email address."; }
        render();
        return;
      }
      if (act === "blocked-contact-remove") {
        try { await api("/api/blocked-contacts/" + Number(id) + "/remove", { method: "POST", body: {} }); await loadBlockedContacts(); } catch (_) {}
        render();
        return;
      }
      if (act === "share-loc" || act === "share-date") {
        const prev = state.overlay;
        state.err = "";
        state.dateMatches = null;
        state.drafts.shareDateTime = null;
        state.drafts.shareDateSpot = null;
        state.overlay = { type: "shareDate", dateUserId: id ? Number(id) : ((state.safetyCheck && state.safetyCheck.dateShare && state.safetyCheck.dateShare.userId) || null), returnTo: prev && ["settings", "live", "safetySetup", "safetyActive", "chat"].includes(prev.type) ? prev : null };
        render();
        try { const data = await api("/api/safety/date-matches"); state.dateMatches = data.matches || []; } catch (_) { state.dateMatches = []; }
        if (state.overlay && state.overlay.type === "shareDate") render();
        return;
      }
      if (act === "share-date-pick") {
        state.drafts.shareDateTime = null;
        state.drafts.shareDateSpot = null;
        state.overlay = Object.assign({}, state.overlay, { dateUserId: Number(id) });
        render();
        return;
      }
      if (act === "share-date-confirm") {
        const o = state.overlay || {};
        const picked = (state.dateMatches || []).find((m) => String(m.userId) === String(o.dateUserId || ""));
        if (!picked) return;
        const dateTime = String(state.drafts.shareDateTime != null ? state.drafts.shareDateTime : (picked.time || "")).trim();
        const dateSpot = String(state.drafts.shareDateSpot != null ? state.drafts.shareDateSpot : (picked.spot || "")).trim();
        state.err = "";
        try {
          if (state.safetyCheck && state.safetyCheck.id) {
            const data = await api("/api/safety/" + state.safetyCheck.id + "/date", { method: "POST", body: { dateUserId: picked.userId, dateTime, dateSpot } });
            state.safetyCheck = data.check || state.safetyCheck;
            state.overlay = { type: "safetyActive" };
            render();
            toast("Shared your date with " + picked.name + " with your Safety Buddy.");
          } else {
            state.drafts.safetyDate = { userId: picked.userId, name: picked.name, time: dateTime, spot: dateSpot };
            state.overlay = { type: "safetySetup", eventId: state.drafts.safetyEvent || "" };
            render();
            quiet(Promise.all([loadSafetyBuddies(state.drafts.safetyEvent || ""), loadEvents(), loadSafety()]).then(() => render()));
          }
        } catch (e) { state.err = (e && e.message) || "Couldn't share your date. Try again."; render(); }
        return;
      }
      if (act === "share-date-clear") {
        if (state.safetyCheck && state.safetyCheck.id) {
          try { const data = await api("/api/safety/" + state.safetyCheck.id + "/date", { method: "POST", body: { dateUserId: null } }); state.safetyCheck = data.check || state.safetyCheck; } catch (_) {}
        }
        state.drafts.safetyDate = null;
        render();
        return;
      }
      if (act === "report") {
        state.overlay = { type: "report", id: Number(id), reason: "" };
        // Open on the next tick so the same iOS tap cannot fall through and close the sheet.
        setTimeout(() => { if (state.overlay && state.overlay.type === "report") render(); }, 0);
        return;
      }
      if (act === "report-reason") { state.overlay.reason = id; render(); return; }
      if (act === "confirm-block") {
        const o = state.overlay || {};
        const body = { userId: o.id, reason: o.reason || "Something else", details: state.drafts.reportDetails || "" };
        if (o.messageId) body.messageId = o.messageId;
        if (o.photoUrl) body.photoUrl = o.photoUrl;
        try {
          await api("/api/report", { method: "POST", body });
        } catch (err) { toast((err && err.message) || "Couldn't send that report. Try again.", "err"); return; }
        state.drafts.reportDetails = "";
        state.overlay = null;
        toast("Reported and blocked. Our safety team reviews every report within 24 hours.");
        await refreshAll(); render(); return;
      }
      if (act === "block-only") {
        const nm = el && el.getAttribute ? (el.getAttribute("data-name") || "") : "";
        state.overlay = { type: "blockOnly", id: Number(id), name: nm };
        setTimeout(() => { if (state.overlay && state.overlay.type === "blockOnly") render(); }, 0);
        return;
      }
      if (act === "confirm-block-only") {
        const bid = Number(id || (state.overlay && state.overlay.id));
        try {
          await api("/api/block", { method: "POST", body: { userId: bid, reason: "" } });
        } catch (err) { toast((err && err.message) || "Couldn't block them. Try again.", "err"); return; }
        state.overlay = null;
        toast("Blocked. You can unblock them in Settings.");
        await refreshAll(); render(); return;
      }
      if (act === "unblock") {
        await api("/api/blocks/" + id + "/unblock", { method: "POST", body: {} });
        await loadBlocks(); render();
        toast("Unblocked. They can see you again.");
        return;
      }

      if (act === "open-groups") {
        await Promise.all([loadCrews(), loadCrewInbox()]);
        state.overlay = { type: "groups" };
        render(); return;
      }
      if (act === "open-group") {
        await loadGroup(id);
        const ret = state.overlay && (state.overlay.type === "groups" || state.overlay.type === "profile" || state.overlay.type === "inviteFriends")
          ? { type: state.overlay.type === "inviteFriends" ? "group" : state.overlay.type, returnTo: state.overlay.returnTo || null }
          : (state.overlay && state.overlay.type === "group" ? state.overlay.returnTo : (state.overlay && state.overlay.returnTo) || null);
        state.overlay = { type: "group", returnTo: ret };
        state.drafts.crewChat = "";
        render(); return;
      }
      if (act === "create-group") {
        state.err = "";
        state.drafts.crewName = "";
        state.drafts.crewBio = "";
        state.drafts.crewScene = "";
        state.drafts.crewEmoji = "🧡";
        state.drafts.crewJoinMode = "public";
        state.overlay = { type: "createGroup", returnTo: state.overlay && (state.overlay.type === "groups" || state.overlay.type === "group") ? { type: state.overlay.type } : { type: "groups" } };
        render(); return;
      }
      if (act === "pick-crew-emoji") { state.drafts.crewEmoji = id || "🧡"; render(); return; }
      if (act === "crew-join-mode") { state.drafts.crewJoinMode = id === "request" ? "request" : "public"; render(); return; }
      if (act === "submit-group") {
        const data = await api("/api/groups", { method: "POST", body: {
          name: state.drafts.crewName, bio: state.drafts.crewBio, homeScene: state.drafts.crewScene,
          emoji: state.drafts.crewEmoji, joinMode: state.drafts.crewJoinMode,
        } });
        state.group = data;
        state.groupMessages = [];
        await Promise.all([loadCrews(), loadCrewInbox()]);
        state.overlay = { type: "group", returnTo: { type: "groups" } };
        toast("Crew created. Tag some friends.");
        render(); return;
      }
      if (act === "edit-group") {
        const g = state.group && state.group.group;
        if (!g) return;
        state.err = "";
        state.drafts.crewName = g.name || "";
        state.drafts.crewBio = g.bio || "";
        state.drafts.crewScene = g.homeScene || "";
        state.drafts.crewEmoji = g.emoji || "🧡";
        state.drafts.crewJoinMode = g.joinMode === "request" ? "request" : "public";
        state.overlay = { type: "editGroup", returnTo: { type: "group" } };
        render(); return;
      }
      if (act === "save-group") {
        const gid = state.group && state.group.group && state.group.group.id;
        const data = await api("/api/groups/" + gid, { method: "PUT", body: {
          name: state.drafts.crewName, bio: state.drafts.crewBio, homeScene: state.drafts.crewScene,
          emoji: state.drafts.crewEmoji, joinMode: state.drafts.crewJoinMode,
        } });
        state.group = data;
        await loadCrews();
        state.overlay = { type: "group", returnTo: { type: "groups" } };
        render(); return;
      }
      if (act === "join-group") {
        const data = await api("/api/groups/" + id + "/join", { method: "POST", body: {} });
        state.group = data;
        if (data.membership === "member") {
          try { state.groupMessages = (await api("/api/groups/" + id + "/messages")).messages || []; } catch (_) { state.groupMessages = []; }
          toast("You're in " + data.group.name);
        } else {
          toast("Request sent. The crew will review it.");
        }
        await Promise.all([loadCrews(), loadCrewInbox()]);
        const ret = state.overlay && state.overlay.type === "groups" ? { type: "groups" } : (state.overlay && state.overlay.returnTo) || { type: "groups" };
        state.overlay = { type: "group", returnTo: ret };
        render(); return;
      }
      if (act === "leave-group") {
        await api("/api/groups/" + id + "/leave", { method: "POST", body: {} });
        state.group = null;
        state.groupMessages = [];
        await Promise.all([loadCrews(), loadCrewInbox()]);
        state.overlay = { type: "groups" };
        toast("You left the crew.");
        render(); return;
      }
      if (act === "delete-group") {
        await api("/api/groups/" + id, { method: "DELETE", body: {} });
        state.group = null;
        state.groupMessages = [];
        await Promise.all([loadCrews(), loadCrewInbox()]);
        state.overlay = { type: "groups" };
        toast("Crew deleted.");
        render(); return;
      }
      if (act === "accept-crew-request") {
        const rid = el.getAttribute("data-rid");
        await api("/api/groups/" + id + "/requests/" + rid + "/accept", { method: "POST", body: {} });
        await Promise.all([loadCrews(), loadCrewInbox(), loadGroup(id).catch(() => null)]);
        if (state.overlay && state.overlay.type === "group") state.overlay = { type: "group", returnTo: state.overlay.returnTo || { type: "groups" } };
        toast("You're in.");
        render(); return;
      }
      if (act === "deny-crew-request") {
        const rid = el.getAttribute("data-rid");
        await api("/api/groups/" + id + "/requests/" + rid + "/deny", { method: "POST", body: {} });
        await Promise.all([loadCrews(), loadCrewInbox()]);
        if (state.overlay && state.overlay.type === "group" && state.group && state.group.group) await loadGroup(state.group.group.id);
        render(); return;
      }
      if (act === "invite-open") {
        state.drafts.crewSearch = "";
        state.crewPeople = [];
        state.overlay = { type: "inviteFriends", returnTo: { type: "group" } };
        render(); return;
      }
      if (act === "close-invite") {
        state.overlay = { type: "group", returnTo: { type: "groups" } };
        render(); return;
      }
      if (act === "search-people") {
        const gid = (state.group && state.group.group && state.group.group.id) || id;
        const q = (state.drafts.crewSearch || "").trim();
        if (!gid || !q) { state.crewPeople = []; render(); return; }
        const data = await api("/api/groups/" + gid + "/people?q=" + encodeURIComponent(q));
        state.crewPeople = data.people || [];
        render(); return;
      }
      if (act === "invite-friend") {
        const gid = state.group && state.group.group && state.group.group.id;
        await api("/api/groups/" + gid + "/invite", { method: "POST", body: { userId: Number(id) } });
        const q = (state.drafts.crewSearch || "").trim();
        if (q) {
          const data = await api("/api/groups/" + gid + "/people?q=" + encodeURIComponent(q));
          state.crewPeople = data.people || [];
        }
        await loadGroup(gid);
        toast("Invite sent. They have to accept before they're added.");
        render(); return;
      }
      if (act === "remove-member") {
        const uid = el.getAttribute("data-uid");
        const data = await api("/api/groups/" + id + "/members/" + uid + "/remove", { method: "POST", body: {} });
        state.group = data;
        render(); return;
      }
      if (act === "toggle-admin") {
        const uid = el.getAttribute("data-uid");
        const role = el.getAttribute("data-role") || "member";
        const data = await api("/api/groups/" + id + "/members/" + uid + "/role", { method: "POST", body: { role } });
        state.group = data;
        render(); return;
      }
      if (act === "send-crew-chat") {
        const text = (state.drafts.crewChat || "").trim();
        if (text) rememberFirstSend(act, id);
        if (!text) return;
        const data = await api("/api/groups/" + id + "/messages", { method: "POST", body: { text } });
        const row = Object.assign({}, data.message, { from: data.from });
        state.groupMessages = (state.groupMessages || []).concat([row]);
        state.firstSendPending = null;
        state.drafts.crewChat = "";
        const crewInput = document.querySelector('[data-field="crewChat"]');
        if (crewInput) crewInput.value = "";
        if (!appendCrewMessage(row)) render();
        return;
      }
      if (act === "event-from-group") {
        state.overlay = { type: "event", id, returnTo: { type: "group" } };
        render();
        await loadEventPosts(id);
        if (state.overlay && state.overlay.type === "event" && state.overlay.id === id) render();
        return;
      }
    } catch (e) {
      if (e.data && e.data.code === "plus_required") {
        state.overlay = { type: "paywall", reason: e.data.reason || "upgrade" };
        render();
        return;
      }
      if (e.data && e.data.code === "selfie_required") return;
      if (e.data && e.data.code === "terms_required" && state.termsSendBox) return;
      state.err = e.message || "Something went wrong. Try again.";
      render();
      if (state.view === "app" || state.view === "onboard") toast(state.err, "err");
    }
  }

  const root = document.getElementById("app");
  // Actions that only change local UI never need a busy guard.
  const INSTANT = new Set(["close", "hard-reload", "share-close", "share-login", "share-signup", "venue-map-open", "show-invite-open", "show-invite-close", "show-invite-share", "share-reset", "show-signup", "show-login", "show-forgot", "open-email", "song-play", "song-spotify", "song-pick", "song-up", "song-down", "video-tap", "video-sound", "show-pick-open", "show-pick-cancel", "show-pick-cat", "show-pick-toggle", "song-change", "song-cancel-change", "song-remove", "toggle-agree-terms", "tab", "feed-tab", "billing", "pick-plan", "report-reason", "share-with",
    "set-genre", "set-event-filter", "set-sets-filter", "set-gender-filter", "toggle-admin-set", "set-signup-gender", "set-signup-intent", "event-cat", "post-event", "like-chip", "pick-prompt", "dismiss-ios-tip", "dismiss-photo-nudge", "dismiss-launch-banner", "launch-banner-open", "dismiss-selfie-banner", "dismiss-dob-banner", "dismiss-email-nudge", "open-dob-prompt", "close-dob-prompt", "admin-delete-user", "admin-delete-cancel", "admin-delete-fraud",
    "edit-profile", "event", "paywall", "remove-post-photo", "report", "report-post", "delete-account", "share-loc", "onboard-back", "post-like-tap", "filters", "city-change",
    "settings", "profile-tab", "post-view", "pf-expand", "photo-view", "photo-view-close", "photo-view-prev", "photo-view-next", "edit-set-gender", "edit-set-pronouns", "edit-set-sex", "edit-set-trades",
    "edit-toggle-vibe", "edit-toggle-look", "edit-toggle-interested", "edit-toggle-hobby", "edit-add-hobby",
    "clear-composer-media", "remove-composer-photo", "same-show", "pick-same-event", "meet-event",
    "preview-profile", "edit-back",
    "open-story-composer", "story-close", "story-next", "story-prev", "story-composer-close", "story-event", "story-hide-viewers",
    "invite-person-close", "create-group", "pick-crew-emoji", "crew-join-mode", "edit-group", "invite-open", "close-invite",
    "close-genre", "discover-genre", "open-safety", "open-safety-new", "safety-event", "safety-toggle-buddy", "safety-kind", "safety-interval", "safety-toggle-gps", "safety-help-confirm"]);
  root.addEventListener("click", (e) => {
    const t = e.target;
    if (t.closest && t.closest("input[type=file], .file-sr, label[for^='kandi-file-']")) return;
    // Tapping the dimmed backdrop of a bottom sheet closes it; taps inside the sheet never do.
    if (t.classList && t.classList.contains("sheet-bg") && t.classList.contains("over-chat")) { e.preventDefault(); return; }
    if (t.classList && t.classList.contains("sheet-bg")) { e.preventDefault(); state.err = ""; handle(t.classList.contains("show-pick-bg") ? "show-pick-cancel" : (t.classList.contains("sc-sheet-bg") ? "screw-sheet-close" : "close"), t); return; }
    let actEl = t.closest("[data-act]");
    if (!actEl || !root.contains(actEl)) return;
    // Genre chips inside a tappable row should win (open that genre), not the parent row.
    if (actEl.classList.contains("sheet-bg")) return; // a tap on a field, label or text inside the sheet
    if (actEl.disabled || actEl.getAttribute("aria-disabled") === "true") return;
    e.preventDefault();
    const act = actEl.getAttribute("data-act");
    if (INSTANT.has(act) || (window.KandiTrades && KandiTrades.INSTANT && KandiTrades.INSTANT.has(act)) || (window.KandiShowFriends && KandiShowFriends.INSTANT.has(act))) { handle(act, actEl); return; }
    const key = act + ":" + (actEl.getAttribute("data-id") || "");
    if (busyActs.has(key)) return; // ignore double taps while the first one is still working
    busyActs.add(key);
    actEl.classList.add("busy");
    actEl.setAttribute("aria-busy", "true");
    Promise.resolve(handle(act, actEl)).finally(() => {
      busyActs.delete(key);
      document.querySelectorAll("[data-act].busy").forEach((n) => {
        const k = n.getAttribute("data-act") + ":" + (n.getAttribute("data-id") || "");
        if (!busyActs.has(k)) { n.classList.remove("busy"); n.removeAttribute("aria-busy"); }
      });
    });
  });
  let photoViewerKeyBound = false;
  function bindPhotoViewer() {
    if (!photoViewerKeyBound) {
      photoViewerKeyBound = true;
      document.addEventListener("keydown", (e) => {
        const pv = state.photoViewer;
        if (!pv) return;
        if (e.key === "Escape") { e.preventDefault(); closePhotoViewer(); }
        else if (e.key === "ArrowRight") { e.preventDefault(); pv.index = (pv.index + 1) % pv.items.length; render(); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); pv.index = (pv.index - 1 + pv.items.length) % pv.items.length; render(); }
      });
    }
    const rootEl = document.querySelector("[data-photo-viewer]");
    if (!rootEl || rootEl.getAttribute("data-bound") === "1") return;
    rootEl.setAttribute("data-bound", "1");
    const stage = rootEl.querySelector(".mv-stage");
    const frame = rootEl.querySelector(".mv-frame");
    if (!stage || !frame) return;
    const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
    let scale = 1, tx = 0, ty = 0;
    const pointers = new Map();
    let pinch0 = 1, pinchScale = 1, pinchTx = 0, pinchTy = 0;
    let startX = 0, startY = 0, lastX = 0, lastY = 0, panTx = 0, panTy = 0;
    let moved = false, dragging = false, pinching = false, closed = false;
    let lastTapT = 0, lastTapX = 0, lastTapY = 0;
    const apply = () => { frame.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + scale + ")"; };
    const resetZoom = (anim) => {
      scale = 1; tx = 0; ty = 0;
      frame.style.transition = anim ? "transform .2s ease" : "none";
      apply();
      if (anim) setTimeout(() => { if (frame) frame.style.transition = ""; }, 200);
    };
    const showAt = (index) => {
      const pv = state.photoViewer;
      if (!pv || !pv.items.length) return;
      const n = pv.items.length;
      const i = (index + n) % n;
      pv.index = i;
      scale = 1; tx = 0; ty = 0;
      frame.style.transition = "";
      frame.style.transform = "";
      rootEl.style.transition = "";
      rootEl.style.transform = "";
      rootEl.style.opacity = "";
      frame.innerHTML = photoViewerSlideHtml(pv.items[i]);
      const c = rootEl.querySelector(".mv-counter");
      if (c) c.textContent = (i + 1) + " / " + n;
      const vid = frame.querySelector("video");
      if (vid) { const pr = vid.play(); if (pr && pr.catch) pr.catch(() => {}); }
    };
    const close = () => { if (closed) return; closed = true; closePhotoViewer(); };
    const onChrome = (t) => t && t.closest && t.closest(".mv-close, video, .mv-counter");
    stage.addEventListener("pointerdown", (e) => {
      if (e.button && e.button !== 0) return;
      if (onChrome(e.target)) return;
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        pinching = true;
        dragging = false;
        const pts = Array.from(pointers.values());
        pinch0 = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        pinchScale = scale;
        pinchTx = tx; pinchTy = ty;
        moved = true;
        return;
      }
      dragging = true;
      moved = false;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      panTx = tx; panTy = ty;
    });
    stage.addEventListener("pointermove", (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinching && pointers.size >= 2) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        scale = clamp(pinchScale * (dist / pinch0), 1, 4);
        tx = pinchTx; ty = pinchTy;
        apply();
        try { e.preventDefault(); } catch (_) {}
        return;
      }
      if (!dragging) return;
      lastX = e.clientX; lastY = e.clientY;
      const adx = e.clientX - startX, ady = e.clientY - startY;
      if (Math.abs(adx) + Math.abs(ady) > 8) moved = true;
      if (scale > 1.05) {
        tx = panTx + adx;
        ty = panTy + ady;
        apply();
        try { e.preventDefault(); } catch (_) {}
        return;
      }
      if (ady > 12 && ady > Math.abs(adx) * 1.1) {
        const o = clamp(1 - ady / 420, 0.28, 1);
        rootEl.style.transition = "none";
        rootEl.style.transform = "translateY(" + ady + "px)";
        rootEl.style.opacity = String(o);
      } else if (Math.abs(adx) > 12 && Math.abs(adx) > Math.abs(ady)) {
        frame.style.transition = "none";
        frame.style.transform = "translateX(" + adx + "px)";
      }
    });
    const endPointer = (e) => {
      pointers.delete(e.pointerId);
      if (pinching) {
        if (pointers.size < 2) {
          pinching = false;
          if (scale < 1.08) resetZoom(true);
        }
        dragging = false;
        return;
      }
      if (!dragging) return;
      dragging = false;
      const adx = (e.clientX != null ? e.clientX : lastX) - startX;
      const ady = (e.clientY != null ? e.clientY : lastY) - startY;
      const pv = state.photoViewer;
      if (scale > 1.05) return;
      if (ady > 80 && ady > Math.abs(adx) * 1.15) { close(); return; }
      rootEl.style.transition = "transform .2s ease, opacity .2s ease";
      rootEl.style.transform = "";
      rootEl.style.opacity = "";
      if (pv && pv.items.length > 1 && Math.abs(adx) > 50 && Math.abs(adx) > Math.abs(ady)) {
        showAt(pv.index + (adx < 0 ? 1 : -1));
        return;
      }
      frame.style.transition = "transform .2s ease";
      frame.style.transform = "";
      setTimeout(() => { if (frame) frame.style.transition = ""; }, 200);
      if (moved) return;
      const now = Date.now();
      const cx = e.clientX != null ? e.clientX : lastX;
      const cy = e.clientY != null ? e.clientY : lastY;
      if (now - lastTapT < 280 && Math.hypot(cx - lastTapX, cy - lastTapY) < 30) {
        lastTapT = 0;
        if (scale > 1.05) resetZoom(true);
        else { scale = 2.4; tx = 0; ty = 0; frame.style.transition = "transform .2s ease"; apply(); setTimeout(() => { if (frame) frame.style.transition = ""; }, 200); }
        return;
      }
      lastTapT = now; lastTapX = cx; lastTapY = cy;
      if (!(e.target && e.target.closest && e.target.closest(".mv-media, .mv-close, .mv-counter"))) close();
    };
    stage.addEventListener("pointerup", endPointer);
    stage.addEventListener("pointercancel", endPointer);
    stage.addEventListener("click", (e) => { if (moved) { e.preventDefault(); e.stopPropagation(); } }, true);
    stage.addEventListener("gesturestart", (e) => { try { e.preventDefault(); } catch (_) {} pinchScale = scale; }, { passive: false });
    stage.addEventListener("gesturechange", (e) => { try { e.preventDefault(); } catch (_) {} scale = clamp(pinchScale * e.scale, 1, 4); apply(); }, { passive: false });
    stage.addEventListener("gestureend", (e) => { try { e.preventDefault(); } catch (_) {} if (scale < 1.08) resetZoom(true); }, { passive: false });
  }


  // Story viewer: tap left/right, hold to pause, swipe down to close. Real buttons stay tappable in WKWebView.
  (function bindStoryNav() {
    let startX = 0, startY = 0, startT = 0, held = false, tracking = false, pointerId = null;
    let holdTimer = null;
    const clearHold = () => { if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; } };
    const viewerOf = (e) => e.target && e.target.closest && e.target.closest("[data-story-nav]");
    const onChrome = (t) => t.closest && t.closest(".story-chrome, .story-foot, .story-viewers, .story-event, input, textarea, button.btn, button.icon-btn, button.who");
    root.addEventListener("pointerdown", (e) => {
      const viewer = viewerOf(e);
      if (!viewer || !state.storyViewer) return;
      if (onChrome(e.target)) return;
      tracking = true;
      held = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      startT = Date.now();
      clearHold();
      holdTimer = setTimeout(() => {
        held = true;
        setStoryPaused(true);
      }, 180);
    });
    root.addEventListener("pointermove", (e) => {
      if (!tracking || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 12) clearHold();
      if (dy > 70 && dy > Math.abs(dx) * 1.2) {
        tracking = false;
        clearHold();
        setStoryPaused(false);
        closeStoryViewer();
      }
    });
    const end = (e) => {
      if (!tracking || (e.pointerId != null && e.pointerId !== pointerId)) return;
      tracking = false;
      clearHold();
      if (held) { setStoryPaused(false); return; }
      const dx = (e.clientX || startX) - startX;
      const dy = (e.clientY || startY) - startY;
      if (Math.abs(dy) > 70 && dy > Math.abs(dx)) { closeStoryViewer(); return; }
      const viewer = document.querySelector("[data-story-nav]");
      if (!viewer) return;
      const rect = viewer.getBoundingClientRect();
      const x = e.clientX != null ? e.clientX : startX;
      if (x - rect.left < rect.width * 0.33) goStory(-1);
      else goStory(1);
    };
    root.addEventListener("pointerup", end);
    root.addEventListener("pointercancel", (e) => {
      if (!tracking || e.pointerId !== pointerId) return;
      tracking = false;
      clearHold();
      setStoryPaused(false);
    });
  })();

  // Keyboard users: Enter/Space on non-button elements that carry an action.
  root.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const t = e.target;
    if (!t || !t.getAttribute || !t.getAttribute("data-act") || /^(BUTTON|A|INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return;
    e.preventDefault();
    t.click();
  });
  // Signup safety card: remember whether it's expanded so re-renders (chips, terms box) keep it open.
  root.addEventListener("toggle", (e) => {
    const d = e.target;
    if (d && d.matches && d.matches("details.signup-safety-card")) state.signupSafetyOpen = d.open;
  }, true);
  root.addEventListener("input", (e) => {
    const field = e.target.getAttribute("data-field");
    if (!field) return;
    let v = e.target.value;
    if (field === "user") {
      v = v.toLowerCase();
      if (e.target.value !== v) e.target.value = v;
    }
    state.drafts[field] = v;
    if (field === "showPickQ" && state.showPicker) { state.showPicker.q = v; filterShowPicker(); }
    if (field === "chat" && String(v || "").trim()) sendTyping();
    const cityCtx = e.target.getAttribute("data-city-input");
    if (cityCtx) { state.cityTyping = state.cityTyping || {}; state.cityTyping[cityCtx] = true; setCityErr(cityCtx, ""); paintCityResults(cityCtx, { typed: true }); }
  });
  root.addEventListener("change", (e) => {
    const field = e.target.getAttribute("data-field");
    if (field === "adminLineupEvent") {
      state.drafts.adminLineupEvent = e.target.value;
      handle("admin-lineup-event", e.target);
    }
  });
  root.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "commentText") {
      e.preventDefault();
      handle("send-comment", e.target);
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "chat") {
      e.preventDefault();
      const send = document.querySelector("[data-act=send-chat]");
      if (send) handle("send-chat", send);
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "storyReply") {
      e.preventDefault();
      handle("story-reply", e.target);
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "crewChat") {
      e.preventDefault();
      const send = document.querySelector("[data-act=send-crew-chat]");
      if (send) handle("send-crew-chat", send);
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "friendSearch") {
      e.preventDefault();
      handle("friend-search", e.target);
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "crewSearch") {
      e.preventDefault();
      handle("search-people", e.target);
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "artistQuery") {
      e.preventDefault();
      handle("artist-search", e.target);
      return;
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "songQuery") {
      e.preventDefault();
      handle("song-search", e.target);
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "tradeCode") {
      e.preventDefault(); handle("trade-submit-code", e.target); return;
    }
    if (e.key === "Enter" && e.target.getAttribute("data-field") === "forgotLogin") {
      e.preventDefault();
      handle("forgot-send", e.target);
    }
    if (e.key === "Enter" && (e.target.getAttribute("data-field") === "pass" || e.target.getAttribute("data-field") === "user")) {
      e.preventDefault();
      handle(state.overlay && state.overlay.type === "signup" ? "signup" : "login", e.target);
    }
  });
  function probeVideoDuration(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.muted = true;
      v.playsInline = true;
      v.onloadedmetadata = () => {
        const d = v.duration;
        URL.revokeObjectURL(url);
        resolve(Number.isFinite(d) ? d : 0);
      };
      v.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Couldn't read that video.")); };
      v.src = url;
    });
  }
  async function onPickedFile(e) {
    const kind = e.target.getAttribute("data-act-file");
    if (kind === "chat-photo" || kind === "chat-camera") {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      state.chatSheet = null;
      if (!file) return;
      try { await sendChatPhoto(file); } catch (err) { if (!(err && err.data && err.data.code === "terms_required" && state.termsSendBox)) toast((err && err.message) || "Couldn't send that photo.", "err"); }
      return;
    }
    if (kind === "chat-video") {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      state.chatSheet = null;
      if (!file) return;
      try { await sendChatVideo(file); } catch (err) { if (!(err && err.data && err.data.code === "terms_required" && state.termsSendBox)) toast((err && err.message) || "Couldn't send that video.", "err"); }
      return;
    }
    if (kind === "story-media") {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      const typ = String(file.type || "").toLowerCase();
      const name = String(file.name || "").toLowerCase();
      const isVideo = typ.startsWith("video/") || /\.(mov|mp4|m4v|webm|qt)$/.test(name);
      if (isVideo) {
        let meta = null;
        try {
          meta = window.KandiVideo ? await window.KandiVideo.probe(file) : { duration: await probeVideoDuration(file), poster: null };
          if (meta.duration > MAX_STORY_VIDEO_SECONDS + 0.5) toast("Stories can be up to 60 seconds, so we'll use the first 60.", "warn");
        } catch (err) {
          if (!window.KandiVideo) { toast(err.message || "Couldn't read that video.", "err"); return; }
          meta = { duration: 0, poster: null };
        }
        clearStoryDraft();
        const poster = meta.poster;
        const draft = { file, preview: poster ? URL.createObjectURL(poster) : "", videoUrl: "", kind: "video" };
        if (!draft.preview) draft.preview = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
        draft.prep = startVideoPrep(file, MAX_STORY_VIDEO_SECONDS, meta, (r) => {
          if (state.storyDraft !== draft) return;
          draft.videoUrl = URL.createObjectURL(r.file);
          const box = document.querySelector(".story-preview");
          if (box) {
            const img = box.querySelector("img");
            const v = document.createElement("video");
            v.src = draft.videoUrl; v.muted = true; v.autoplay = true; v.loop = true; v.playsInline = true;
            v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", "");
            if (img) img.replaceWith(v); else box.prepend(v);
            v.play().catch(() => {});
          }
        });
        state.storyDraft = draft;
        state.overlay = { type: "storyComposer" };
        render();
        return;
      }
      let ready = file;
      try { ready = (await compressImage(file)) || file; } catch (_) { ready = file; }
      if (state.storyDraft && state.storyDraft.preview) {
        try { URL.revokeObjectURL(state.storyDraft.preview); } catch (_) {}
      }
      state.storyDraft = { file: ready, preview: URL.createObjectURL(ready), kind: "photo" };
      state.overlay = { type: "storyComposer" };
      render();
      return;
    }
    if (kind === "post-photo" || kind === "post-photos") {
      const files = Array.from((e.target.files || [])).filter(Boolean);
      e.target.value = "";
      if (!files.length) return;
      if (state.overlay && state.overlay.type === "composer") state.err = "";
      if (state.composerMedia && state.composerMedia.video) clearComposerMedia();
      const next = (state.composerMedia && state.composerMedia.photos) ? state.composerMedia : { photos: [], video: null, poster: null, previews: [] };
      const room = MAX_POST_PHOTOS - (next.photos || []).length;
      const accepted = files.slice(0, Math.max(0, room));
      for (const file of accepted) {
        next.photos.push(file);
        next.previews.push(URL.createObjectURL(file));
      }
      if (files.length > room) toast(`Up to ${MAX_POST_PHOTOS} photos per post — added the first ${Math.max(0, room)}.`, "warn");
      next.video = null;
      next.poster = null;
      next.videoUrl = "";
      state.composerMedia = next;
      render();
      return;
    }
    if (kind === "post-video") {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      if (state.overlay && state.overlay.type === "composer") state.err = "";
      let meta = { duration: 0, poster: null };
      try {
        if (window.KandiVideo) meta = await window.KandiVideo.probe(file);
      } catch (_) { /* the shrink step tries again and reports a clear error if it really can't */ }
      clearComposerMedia();
      if (meta.duration > MAX_VIDEO_SECONDS + 0.5) toast("Videos can be up to 60 seconds, so we'll post the first 60.", "warn");
      const preview = meta.poster ? URL.createObjectURL(meta.poster) : "";
      const media = {
        photos: [],
        video: file,
        poster: meta.poster || null,
        previews: preview ? [preview] : [],
        videoUrl: "",
      };
      // The preview plays the shrunk copy once ready, so the phone isn't decoding a huge 4K original twice.
      media.prep = startVideoPrep(file, MAX_VIDEO_SECONDS, meta, (r) => {
        if (state.composerMedia !== media) return;
        media.videoUrl = URL.createObjectURL(r.file);
        media.previews.push(media.videoUrl);
        const el = document.querySelector(".composer-video");
        if (el) el.src = media.videoUrl;
      });
      state.composerMedia = media;
      state.err = "";
      render();
      return;
    }
    if (kind === "claim-photo") {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      if (state.drafts.claimPreview && String(state.drafts.claimPreview).startsWith("blob:")) {
        try { URL.revokeObjectURL(state.drafts.claimPreview); } catch (_) {}
      }
      state.drafts.claimFile = file;
      state.drafts.claimPreview = URL.createObjectURL(file);
      render();
      return;
    }
    if (kind === "verify-selfie") {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file) return;
      try {
        const compact = await compressImage(file) || file;
        const url = URL.createObjectURL(compact);
        if (state.overlay && state.overlay.type === "getVerified") {
          if (state.overlay.previewUrl) try { URL.revokeObjectURL(state.overlay.previewUrl); } catch (_) {}
          state.overlay.file = compact;
          state.overlay.previewUrl = url;
        } else {
          try { URL.revokeObjectURL(url); } catch (_) {}
        }
        render();
      } catch (err) {
        toast((err && err.message) || "Couldn't read that photo.", "err");
      }
      return;
    }
    if (kind === "upload-video") {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (file) await uploadProfileVideo(file);
      return;
    }
    if (kind === "upload-photo" || kind === "upload-photo-main") {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      await uploadProfilePhoto(file, kind === "upload-photo-main");
      e.target.value = "";
    }
  }
  root.addEventListener("click", (e) => {
    const t = e.target;
    if (t && t.matches && t.matches("input[type=file]") && window.KandiVideo) window.KandiVideo.unlock();
  }, true);
  root.addEventListener("change", onPickedFile);
  root.addEventListener("input", onPickedFile);

  // Pull to refresh (Instagram-style) on the main scrolling area of each tab.
  let ptr = null;
  function ptrEl() {
    let el = document.getElementById("kandi-ptr");
    if (!el) { el = document.createElement("div"); el.id = "kandi-ptr"; el.setAttribute("aria-hidden", "true"); el.innerHTML = '<span class="spin"></span>'; document.body.appendChild(el); }
    return el;
  }
  async function refreshTab() {
    const t = state.tab;
    const jobs = [loadNotifs(), loadUnread()];
    if (t === "home") jobs.push(loadHome());
    if (t === "discover") jobs.push(loadFeed());
    if (t === "likes") jobs.push(loadInbound());
    if (t === "events") jobs.push(loadEvents());
    if (t === "kandi" && window.KandiTrades && KandiTrades.loadTab) jobs.push(KandiTrades.loadTab());
    if (t === "matches") jobs.push(loadMatches());
    if (t === "you" && state.me) jobs.push(loadProfile(state.me.id));
    await Promise.allSettled(jobs);
    render();
  }
  root.addEventListener("touchstart", (e) => {
    if (state.view !== "app" || state.overlay) return;
    const sc = e.target.closest && e.target.closest(".screen > .scroll");
    if (!sc || sc.scrollTop > 0) return;
    ptr = { y: e.touches[0].clientY, dy: 0 };
  }, { passive: true });
  root.addEventListener("touchmove", (e) => {
    if (!ptr) return;
    ptr.dy = e.touches[0].clientY - ptr.y;
    const el = ptrEl();
    const d = Math.max(0, Math.min(90, ptr.dy * 0.5));
    el.style.transform = `translate(-50%, ${d}px)`;
    el.style.opacity = String(Math.min(1, d / 45));
  }, { passive: true });
  root.addEventListener("touchend", async () => {
    if (!ptr) return;
    const go = ptr.dy > 80;
    ptr = null;
    const el = ptrEl();
    if (!go) { el.style.opacity = "0"; el.style.transform = "translate(-50%, 0)"; return; }
    el.classList.add("on");
    try { await refreshTab(); } finally { el.classList.remove("on"); el.style.opacity = "0"; el.style.transform = "translate(-50%, 0)"; }
  });
  // Keep the bell and chat badges fresh while the app is open.
  setInterval(() => {
    if (document.hidden || !state.me || state.view !== "app") return;
    Promise.allSettled([loadNotifs()]).then(() => { if (!isTypingInField()) render(); });
  }, 60000);

  // Keyboard inset: throttle to one rAF. Never call scrollIntoView (it fights .chat-log on iOS).
  let kbRaf = 0;
  let lastKb = 0;
  let kbWasOpen = false;
  function syncKeyboardInset() {
    kbRaf = 0;
    const vv = window.visualViewport;
    let kb = 0;
    if (vv) kb = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
    if (kb < 40) kb = 0;
    if (kb === lastKb) return;
    lastKb = kb;
    document.documentElement.style.setProperty("--kb", kb + "px");
    const open = kb > 0 && state.overlay && state.overlay.type === "chat";
    if (open && !kbWasOpen) scrollChatToEnd();
    kbWasOpen = !!open;
  }
  function onViewportChange() {
    if (kbRaf) return;
    kbRaf = requestAnimationFrame(syncKeyboardInset);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", onViewportChange, { passive: true });
    window.visualViewport.addEventListener("scroll", onViewportChange, { passive: true });
  }
  window.addEventListener("resize", onViewportChange, { passive: true });

  // Multi-photo posts: keep the "2/5" counter in sync while swiping.
  root.addEventListener("scroll", (e) => {
    const c = e.target;
    if (!c || !c.classList || !c.classList.contains("post-carousel")) return;
    const n = c.children.length;
    const i = Math.min(n, Math.round(c.scrollLeft / Math.max(1, c.clientWidth)) + 1);
    const badge = c.parentNode && c.parentNode.querySelector(".carousel-count");
    if (badge) badge.textContent = i + "/" + n;
  }, true);

  let dragFrom = null;
  root.addEventListener("dragstart", (e) => {
    const slot = e.target.closest && e.target.closest("[data-drag-i]");
    if (!slot) return;
    dragFrom = Number(slot.getAttribute("data-drag-i"));
    try { e.dataTransfer.setData("text/plain", String(dragFrom)); e.dataTransfer.effectAllowed = "move"; } catch (_) {}
  });
  root.addEventListener("dragover", (e) => {
    const slot = e.target.closest && e.target.closest("[data-drag-i]");
    if (!slot) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = "move"; } catch (_) {}
  });
  root.addEventListener("drop", async (e) => {
    const slot = e.target.closest && e.target.closest("[data-drag-i]");
    if (!slot) return;
    e.preventDefault();
    const to = Number(slot.getAttribute("data-drag-i"));
    const from = dragFrom;
    dragFrom = null;
    const photos = mediaOf(state.me);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from === to || from < 0 || to < 0 || from >= photos.length || to >= photos.length) return;
    const order = photos.map((_, n) => n);
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    try {
      const data = await api("/api/me/photos", { method: "PUT", body: { order } });
      state.me = data.user;
      render();
    } catch (err) {
      toast(err.message || "Couldn't reorder photos.", "err");
    }
  });

  // Never fail silently: surface unexpected script errors as a visible toast.
  function hardReload() {
    const go = () => { try { location.reload(); } catch (_) { location.href = "/"; } };
    try {
      const jobs = [];
      if (window.caches && caches.keys) jobs.push(caches.keys().then((ks) => Promise.all(ks.map((k) => caches.delete(k)))));
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistrations) jobs.push(navigator.serviceWorker.getRegistrations().then((rs) => Promise.all(rs.map((r) => r.unregister()))));
      Promise.all(jobs).catch(() => {}).then(go);
      setTimeout(go, 2500);
    } catch (_) { go(); }
  }
  function unstickTaps() {
    busyActs.clear();
    document.querySelectorAll("[data-act].busy").forEach((n) => { n.classList.remove("busy"); n.removeAttribute("aria-busy"); });
    document.body.classList.remove("net-busy");
  }
  window.addEventListener("online", () => {
    if (state.view === "offline") {
      state.view = "boot";
      state.err = "";
      render();
      boot();
    }
  });
  window.addEventListener("error", (ev) => {
    if (ev && ev.target && ev.target !== window) return; // broken image etc.
    unstickTaps();
    toast("Something glitched: " + ((ev && ev.message) || "unknown error") + ". Try again.", "err");
  });
  window.addEventListener("unhandledrejection", (ev) => {
    const r = ev && ev.reason;
    unstickTaps();
    toast((r && r.message) || "Something didn't finish. Try again.", "err");
  });
  if ("serviceWorker" in navigator) {
    // Tapped web notification while Raveheart was already open: the service worker focuses us and says where to go.
    try {
      navigator.serviceWorker.addEventListener("message", (ev) => {
        const m = ev && ev.data;
        if (m && m.type === "push-open") { const d = pushDataClean(m.data); if (d) pushOpen(d); }
      });
    } catch (_) {}
    navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" })
      .then((reg) => { try { reg.update(); } catch (_) {} })
      .catch(() => { /* not supported inside some iOS app WebViews; the app works without it */ });
  }
  // If a newer build is deployed while the app sits open in the background, reload into it on return.
  const BOOT_BUILD = (document.querySelector('script[src*="app.js"]') || {}).src || "";
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || state.overlay || !BOOT_BUILD.includes("?v=")) return;
    fetch("/api/version", { cache: "no-store" }).then((r) => r.json()).then((v) => {
      if (v && v.build && !BOOT_BUILD.includes("v=" + v.build)) location.reload();
    }).catch(() => {});
  });
  if (window.matchMedia("(display-mode: standalone)").matches) document.body.classList.add("standalone");
  applyDynamicType();
  startIconizer();
  function endedShowsVisible() {
    const now = Date.now();
    const lists = [state.events, state.adminEvents, state.me && state.me.upcomingShows,
      state.profile && state.profile.upcomingShows, state.feed];
    if (state.feed) {
      for (const p of state.feed) {
        lists.push(p.upcomingShows, p.sharedEvents);
      }
    }
    return lists.some((list) => Array.isArray(list) && list.some((e) => e && e.id && eventIsOver(e, now)));
  }
  setInterval(() => {
    if (state.view === "app" && state.me) quiet(loadSafety());
    if (state.me && endedShowsVisible() && !isTypingInField()) render();
  }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && state.view === "app" && state.me) quiet(loadSafety());
  });
  if (window.KandiTrades && KandiTrades.attach) {
    KandiTrades.attach({ getState: () => state, api, esc, toast, render, personAvatar, personName, timeAgo });
  }
  if (window.KandiShowFriends && KandiShowFriends.attach) {
    KandiShowFriends.attach({ getState: () => state, api, esc, toast, render, personAvatar });
  }
  // Universal Links / deep links (Priority 1 launch gap, Dec 2026): when iOS opens a shared
  // raveheart.app link in the app, route it to the same screen the website would show.
  function sharedLinkPath(raw) {
    let u;
    try { u = new URL(String(raw || ""), location.origin); } catch (_) { return ""; }
    const host = String(u.hostname || "").toLowerCase();
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    if (host !== "raveheart.app" && host !== "www.raveheart.app" && host !== String(location.hostname || "").toLowerCase()) return "";
    const p = u.pathname || "/";
    const bare = p.replace(/\/+$/, "") || "/";
    if (bare === "/" && (u.searchParams.get("u") || u.searchParams.get("post"))) return "/" + u.search;
    if (/^\/(join|invite)(\/[^/]+)?$/i.test(p)) return p + u.search;
    return "";
  }
  function openSharedLink(raw) {
    const target = sharedLinkPath(raw);
    if (!target) return false;
    if ((location.pathname || "/") + location.search === target) { boot(); return true; }
    location.assign(target);
    return true;
  }
  window.RaveheartDeepLinks = { sharedLinkPath, openSharedLink };
  (function listenForUniversalLinks() {
    try {
      const App = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
      if (!App || typeof App.addListener !== "function") return;
      App.addListener("appUrlOpen", (ev) => { try { openSharedLink(ev && ev.url); } catch (_) {} });
      // Cold start from a link: if the shell loaded its home URL instead of the link, route it now.
      if (typeof App.getLaunchUrl === "function") {
        App.getLaunchUrl().then((launch) => {
          const target = launch && sharedLinkPath(launch.url);
          if (target && ((location.pathname || "/") + location.search) !== target && (location.pathname || "/") === "/" && !location.search) openSharedLink(launch.url);
        }).catch(() => {});
      }
    } catch (_) { /* web browser or older shell without the App plugin */ }
  })();
  boot();
})();
