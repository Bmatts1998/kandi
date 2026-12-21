/* Raveheart telemetry (Boston approved, Dec 20 2026): Sentry crash reporting + privacy-light PostHog.
   Loads /api/telemetry-config and does NOTHING unless the server says a service is enabled
   (SENTRY_PUBLIC_DSN / POSTHOG_KEY set in Render). No third-party scripts, no cookies,
   no localStorage, no autocapture, no session recording, no IDFA, no ATT prompt.
   PostHog gets only an anonymous id kept in memory for this page load (person profiles off). */
(function () {
  "use strict";
  if (window.rhTelemetry) return;

  var cfg = null;
  var ready = false;
  var queue = [];
  var distinctId = null;
  var sentErrors = 0;
  var MAX_ERRORS = 10;
  var ALLOWED_EVENTS = ["app_open", "screen_view", "signup_complete", "discover_swipe", "match_created", "message_sent", "event_rsvp", "safety_report_submitted"];
  var ALLOWED_PROP_KEYS = ["screen", "action", "platform", "native"];

  // ---------------------------------------------------------- scrubbing
  function scrubString(v) {
    var s = String(v);
    s = s.replace(/(https?:\/\/[^\s"'?#]+)\?[^\s"']*/gi, "$1?[redacted]");
    s = s.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]");
    s = s.replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g, "[redacted]");
    s = s.replace(/\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 [redacted]");
    s = s.replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]");
    s = s.replace(/(^|[^\d])(\+?\d[\d\s().-]{7,}\d)(?!\d)/g, function (m, pre, num) { return num.replace(/\D/g, "").length >= 10 ? pre + "[phone]" : m; });
    s = s.replace(/\b[A-Za-z0-9_-]{32,}\b/g, "[redacted]");
    return s.length > 500 ? s.slice(0, 500) + "…" : s;
  }

  function dnt() {
    try {
      var v = navigator.doNotTrack || window.doNotTrack || navigator.msDoNotTrack;
      return v === "1" || v === "yes" || navigator.globalPrivacyControl === true;
    } catch (_) { return false; }
  }

  function isNative() {
    try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (_) { return false; }
  }

  function platform() {
    try {
      if (window.Capacitor && window.Capacitor.getPlatform) return String(window.Capacitor.getPlatform());
    } catch (_) {}
    return "web";
  }

  function post(url, body, type) {
    try {
      return fetch(url, {
        method: "POST",
        body: body,
        headers: { "Content-Type": type },
        credentials: "omit",
        mode: "cors",
        keepalive: true,
        referrerPolicy: "no-referrer",
      }).catch(function () {});
    } catch (_) { return Promise.resolve(); }
  }

  function parseDsn(dsn) {
    try {
      var u = new URL(String(dsn));
      var parts = u.pathname.split("/").filter(Boolean);
      var project = parts.pop();
      if (!u.username || !project) return null;
      var prefix = parts.length ? "/" + parts.join("/") : "";
      return { key: u.username, project: project, origin: u.origin, envelope: u.origin + prefix + "/api/" + project + "/envelope/" };
    } catch (_) { return null; }
  }

  function uuid() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (_) {}
    var b = new Uint8Array(16);
    try { crypto.getRandomValues(b); } catch (_) { for (var i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256); }
    return Array.prototype.map.call(b, function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }

  // ---------------------------------------------------------- Sentry (client crashes)
  function framesFromStack(stack) {
    var out = [];
    String(stack || "").split("\n").slice(0, 40).forEach(function (line) {
      var m = line.match(/^\s*at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?\s*$/) || line.match(/^(.*?)@(.+?):(\d+):(\d+)$/);
      if (!m) return;
      var file = String(m[2] || "").split("?")[0];
      try { var fu = new URL(file); file = fu.pathname; } catch (_) {}
      out.push({ function: scrubString(m[1] || "?"), filename: file, lineno: Number(m[3]), colno: Number(m[4]), in_app: true });
    });
    return out.reverse();
  }

  function captureError(err, mechanism) {
    if (!ready || !cfg || !cfg.sentry || !cfg.sentry.enabled) return false;
    if (sentErrors >= MAX_ERRORS) return false;
    var d = parseDsn(cfg.sentry.dsn);
    if (!d) return false;
    sentErrors++;
    var e = err && typeof err === "object" && (typeof err.message === "string" || typeof err.stack === "string") ? err : null;
    var type = e ? (e.name || "Error") : "Error";
    var value = e ? (e.message || "") : (typeof err === "string" ? err : "Unknown error");
    var id = uuid().replace(/-/g, "");
    var event = {
      event_id: id,
      timestamp: Date.now() / 1000,
      platform: "javascript",
      level: "error",
      environment: cfg.environment || "production",
      exception: { values: [{ type: scrubString(type), value: scrubString(value), stacktrace: { frames: framesFromStack(e && e.stack) }, mechanism: { type: mechanism || "generic", handled: false } }] },
      tags: { platform: platform(), native: isNative() ? "yes" : "no" },
      request: { url: String(location.pathname || "/").replace(/\/\d+(?=\/|$)/g, "/:id") },
      sdk: { name: "raveheart.browser", version: "1.0.0" }
    };
    if (cfg.release) event.release = cfg.release;
    var env = JSON.stringify({ event_id: id, sent_at: new Date().toISOString() }) + "\n" + JSON.stringify({ type: "event" }) + "\n" + JSON.stringify(event) + "\n";
    post(d.envelope + "?sentry_version=7&sentry_key=" + encodeURIComponent(d.key) + "&sentry_client=raveheart.browser%2F1.0", env, "text/plain");
    return true;
  }

  // ---------------------------------------------------------- PostHog (privacy-light)
  function posthogOn() {
    return !!(ready && cfg && cfg.posthog && cfg.posthog.enabled && cfg.posthog.key && !dnt());
  }

  function cleanProps(props) {
    var out = {};
    if (props && typeof props === "object") {
      ALLOWED_PROP_KEYS.forEach(function (k) {
        var v = props[k];
        if (v === undefined || v === null) return;
        if (typeof v === "boolean") { out[k] = v; return; }
        if (typeof v === "string" && /^[a-z0-9_:-]{1,40}$/i.test(v)) out[k] = v;
      });
    }
    out.platform = platform();
    out.native = isNative();
    out.$process_person_profile = false;
    out.$geoip_disable = true;
    if (cfg && cfg.release) out.release = cfg.release;
    return out;
  }

  function track(name, props) {
    if (ALLOWED_EVENTS.indexOf(name) === -1) return false;
    if (!ready) { if (queue.length < 50) queue.push([name, props]); return false; }
    if (!posthogOn()) return false;
    if (!distinctId) distinctId = "anon-" + uuid();
    var host = String(cfg.posthog.host || "https://us.i.posthog.com").replace(/\/+$/, "");
    var payload = { api_key: cfg.posthog.key, event: name, distinct_id: distinctId, properties: cleanProps(props), timestamp: new Date().toISOString() };
    payload.properties.distinct_id = distinctId;
    post(host + "/capture/", JSON.stringify(payload), "text/plain");
    return true;
  }

  // ---------------------------------------------------------- funnel events from API calls (no bodies read for content)
  var lastScreen = null;
  function screenName() {
    try {
      var active = document.querySelector(".tabbar [aria-current='page'][data-id]");
      if (active && active.getAttribute("data-id")) return String(active.getAttribute("data-id")).slice(0, 40);
    } catch (_) {}
    var p = String(location.pathname || "/");
    return p === "/" ? "home" : p.replace(/^\//, "").split("/")[0].slice(0, 40) || "home";
  }
  function maybeScreen() {
    if (!posthogOn()) return;
    var s = screenName();
    if (s !== lastScreen) { lastScreen = s; track("screen_view", { screen: s }); }
  }

  function observeApi(method, url, status, readJson) {
    try {
      if (method !== "POST" || status < 200 || status >= 300) return;
      var path = String(url || "");
      try { path = new URL(path, location.href).pathname; } catch (_) { path = path.split("?")[0]; }
      if (path.indexOf("/api/") !== 0) return;
      if (path === "/api/signup") return track("signup_complete");
      if (path === "/api/pass") return track("discover_swipe", { action: "pass" });
      if (path === "/api/like") {
        track("discover_swipe", { action: "like" });
        if (readJson) readJson(function (d) { if (d && d.matched === true && d.already !== true) track("match_created"); });
        return;
      }
      if (/^\/api\/chats\/\d+$/.test(path) || /^\/api\/groups\/\d+\/messages$/.test(path)) return track("message_sent");
      if (/^\/api\/events\/[^/]+\/going$/.test(path)) return track("event_rsvp");
      if (path === "/api/report" || path === "/api/report/misconduct") return track("safety_report_submitted");
    } catch (_) {}
  }

  function hookFetch() {
    if (typeof window.fetch !== "function" || window.fetch.__rhTelemetry) return;
    var orig = window.fetch;
    var wrapped = function (input, init) {
      var p = orig.apply(this, arguments);
      try {
        var method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
        var url = typeof input === "string" ? input : (input && input.url) || "";
        if (method === "POST" && String(url).indexOf("/api/") !== -1) {
          p.then(function (res) {
            if (!res || !posthogOn()) return;
            observeApi(method, url, res.status, function (cb) {
              try { res.clone().json().then(cb, function () {}); } catch (_) {}
            });
          }, function () {});
        }
      } catch (_) {}
      return p;
    };
    wrapped.__rhTelemetry = true;
    window.fetch = wrapped;
  }

  // ---------------------------------------------------------- boot
  function start(c) {
    cfg = c || {};
    ready = true;
    if (cfg.sentry && cfg.sentry.enabled) {
      window.addEventListener("error", function (ev) { try { captureError(ev && (ev.error || ev.message), "onerror"); } catch (_) {} });
      window.addEventListener("unhandledrejection", function (ev) { try { captureError(ev && ev.reason, "onunhandledrejection"); } catch (_) {} });
    }
    if (cfg.posthog && cfg.posthog.enabled) {
      hookFetch();
      track("app_open");
      maybeScreen();
      document.addEventListener("click", function () { setTimeout(maybeScreen, 0); }, true);
      window.addEventListener("popstate", function () { setTimeout(maybeScreen, 0); });
    }
    var q = queue; queue = [];
    q.forEach(function (item) { track(item[0], item[1]); });
  }

  window.rhTelemetry = {
    track: track,
    captureError: captureError,
    scrubString: scrubString,
    config: function () { return cfg; },
    _observeApi: observeApi,
    _cleanProps: cleanProps,
    allowedEvents: ALLOWED_EVENTS.slice()
  };

  try {
    fetch("/api/telemetry-config", { credentials: "omit", cache: "no-store" })
      .then(function (r) { return r && r.ok ? r.json() : {}; })
      .then(start, function () { start({}); });
  } catch (_) { start({}); }
})();
