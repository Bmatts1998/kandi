"use strict";

// Sentry error reporting + privacy-light PostHog analytics (Boston approved, Dec 20 2026).
// Everything here is env-var gated and a clean no-op when the vars are unset:
//   SENTRY_DSN          server-side error reporting (Sentry envelope HTTP API, no SDK dependency)
//   SENTRY_PUBLIC_DSN   browser/iOS-WebView crash reporting (falls back to SENTRY_CLIENT_DSN)
//   POSTHOG_KEY         privacy-light analytics via a tiny first-party fetch wrapper (no posthog-js)
//   POSTHOG_HOST        optional, default https://us.i.posthog.com
// No PII leaves the server or the app: emails, phones, tokens, cookies, auth headers, IPs,
// message text and request bodies are stripped before anything is sent.

const crypto = require("crypto");

const DEFAULT_POSTHOG_HOST = "https://us.i.posthog.com";
const REDACTED = "[redacted]";

// ---------------------------------------------------------------- scrubbing
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?<!\d)(?:\+?\d[\d\s().-]{7,}\d)(?!\d)/g;
const IPV4_RE = /\b(?:\d{1,3}\.){3}\d{1,3}\b/g;
const IPV6_RE = /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi;
const BEARER_RE = /\b(bearer|basic)\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\b/g;
const QUERY_RE = /(https?:\/\/[^\s"'?#]+)\?[^\s"']*/gi;
const LONG_TOKEN_RE = /\b[A-Za-z0-9_-]{32,}\b/g;

function scrubString(value) {
  let s = String(value);
  s = s.replace(QUERY_RE, "$1?[redacted]");
  s = s.replace(EMAIL_RE, "[email]");
  s = s.replace(JWT_RE, REDACTED);
  s = s.replace(BEARER_RE, "$1 [redacted]");
  s = s.replace(IPV4_RE, "[ip]");
  s = s.replace(IPV6_RE, "[ip]");
  s = s.replace(PHONE_RE, (m) => (m.replace(/\D/g, "").length >= 10 ? "[phone]" : m));
  s = s.replace(LONG_TOKEN_RE, REDACTED);
  return s.length > 500 ? s.slice(0, 500) + "…" : s;
}

// Keys whose values are always dropped, whatever they contain.
const SENSITIVE_KEY_RE = /(e-?mail|phone|mobile|pass(word)?|token|secret|auth|cookie|session|csrf|api[-_]?key|dsn|message|body|text|bio|content|caption|comment|name|username|handle|address|lat|lng|lon|latitude|longitude|coord|location|ip|forwarded|dob|birth|selfie|photo|otp|code)/i;
// Keys that are safe to keep verbatim (route templates, methods, statuses, versions).
const SAFE_KEYS = new Set(["route", "method", "status", "status_code", "mechanism", "type", "handled", "level", "platform", "release", "environment", "event_id", "timestamp", "filename", "function", "lineno", "colno", "in_app", "module", "transaction", "logger", "sdk", "name", "version", "server_name_removed"]);

function scrubValue(value, key, depth) {
  if (depth > 6) return REDACTED;
  if (value == null) return value;
  if (key && !SAFE_KEYS.has(String(key).toLowerCase()) && SENSITIVE_KEY_RE.test(String(key))) return REDACTED;
  if (typeof value === "string") return scrubString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => scrubValue(v, key, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = scrubValue(v, k, depth + 1);
    return out;
  }
  return undefined;
}

function safeRoute(req) {
  let p = "";
  try {
    p = String((req && (req.route && req.route.path ? (req.baseUrl || "") + req.route.path : req.path)) || "");
  } catch (_) { p = ""; }
  p = p.split("?")[0].replace(/\/\d+(?=\/|$)/g, "/:id").replace(/[A-Za-z0-9_-]{20,}/g, ":token");
  return p.slice(0, 120);
}

// ---------------------------------------------------------------- Sentry DSN
function parseDsn(dsn) {
  try {
    const u = new URL(String(dsn || "").trim());
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    const parts = u.pathname.split("/").filter(Boolean);
    const projectId = parts.pop();
    if (!u.username || !projectId || !/^\d+$/.test(projectId)) return null;
    const prefix = parts.length ? "/" + parts.join("/") : "";
    return {
      publicKey: decodeURIComponent(u.username),
      host: u.host,
      origin: u.protocol + "//" + u.host,
      projectId,
      envelopeUrl: u.protocol + "//" + u.host + prefix + "/api/" + projectId + "/envelope/",
      publicDsn: u.protocol + "//" + encodeURIComponent(decodeURIComponent(u.username)) + "@" + u.host + prefix + "/" + projectId,
    };
  } catch (_) { return null; }
}

function posthogHost(env) {
  const raw = String((env && env.POSTHOG_HOST) || "").trim().replace(/\/+$/, "");
  if (!raw) return DEFAULT_POSTHOG_HOST;
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" && u.protocol !== "http:") return DEFAULT_POSTHOG_HOST;
    return u.origin;
  } catch (_) { return DEFAULT_POSTHOG_HOST; }
}

function environmentName(env) {
  if (env.SENTRY_ENVIRONMENT) return String(env.SENTRY_ENVIRONMENT).slice(0, 40);
  if (env.RENDER) return "production";
  return String(env.NODE_ENV || "development").slice(0, 40);
}

function releaseName(env) {
  return env.RENDER_GIT_COMMIT ? String(env.RENDER_GIT_COMMIT).slice(0, 12) : undefined;
}

// ---------------------------------------------------------------- public config
function clientConfig(env) {
  env = env || process.env;
  const sentry = parseDsn(env.SENTRY_PUBLIC_DSN || env.SENTRY_CLIENT_DSN || "");
  const phKey = String(env.POSTHOG_KEY || "").trim();
  const posthog = /^[A-Za-z0-9_-]{8,120}$/.test(phKey) ? phKey : "";
  const out = {
    sentry: sentry ? { enabled: true, dsn: sentry.publicDsn } : { enabled: false },
    posthog: posthog ? { enabled: true, key: posthog, host: posthogHost(env) } : { enabled: false },
  };
  const rel = releaseName(env);
  if (rel) out.release = rel;
  out.environment = environmentName(env);
  return out;
}

// connect-src origins that must be allowed for configured telemetry. Empty when nothing is configured.
function telemetryConnectOrigins(env) {
  env = env || process.env;
  const cfg = clientConfig(env);
  const out = [];
  if (cfg.sentry.enabled) { const d = parseDsn(cfg.sentry.dsn); if (d) out.push(d.origin); }
  if (cfg.posthog.enabled) out.push(cfg.posthog.host);
  return [...new Set(out)];
}

// ---------------------------------------------------------------- Sentry server client
function createSentry(opts) {
  opts = opts || {};
  const env = opts.env || process.env;
  const dsn = parseDsn(env.SENTRY_DSN || "");
  const send = opts.fetch || (typeof fetch === "function" ? fetch : null);
  const enabled = Boolean(dsn && send);
  const release = releaseName(env);
  const environment = environmentName(env);
  let inFlight = 0;
  const pending = new Set();

  function buildEvent(err, context) {
    context = context || {};
    const e = err instanceof Error ? err : new Error(typeof err === "string" ? err : "Non-error thrown");
    const frames = String(e.stack || "").split("\n").slice(1, 40).map((line) => {
      const m = line.match(/at (?:(.+?) \()?(.+?):(\d+):(\d+)\)?$/);
      if (!m) return null;
      const file = m[2].replace(/^.*\/(src|node_modules|scripts)\//, "$1/");
      return { function: scrubString(m[1] || "?"), filename: file, lineno: Number(m[3]), colno: Number(m[4]), in_app: !/node_modules|^node:/.test(file) };
    }).filter(Boolean).reverse();
    const event = {
      event_id: crypto.randomUUID().replace(/-/g, ""),
      timestamp: Date.now() / 1000,
      platform: "node",
      level: context.level || "error",
      logger: "raveheart-server",
      environment,
      exception: { values: [{ type: scrubString(e.name || "Error"), value: scrubString(e.message || ""), stacktrace: { frames }, mechanism: { type: context.mechanism || "generic", handled: context.handled !== false } }] },
      tags: scrubValue(context.tags || {}, null, 0),
      request: context.req ? { method: String(context.req.method || "").toUpperCase(), url: safeRoute(context.req) } : undefined,
      sdk: { name: "raveheart.envelope", version: "1.0.0" },
    };
    if (release) event.release = release;
    if (!event.request) delete event.request;
    return event;
  }

  function envelope(event) {
    const header = { event_id: event.event_id, sent_at: new Date().toISOString(), dsn: dsn.publicDsn };
    return JSON.stringify(header) + "\n" + JSON.stringify({ type: "event" }) + "\n" + JSON.stringify(event) + "\n";
  }

  function captureException(err, context) {
    if (!enabled) return null;
    if (inFlight >= 20) return null; // never let an error storm pile up memory
    let event;
    try { event = buildEvent(err, context); } catch (_) { return null; }
    inFlight++;
    const p = Promise.resolve()
      .then(() => send(dsn.envelopeUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-sentry-envelope",
          "X-Sentry-Auth": "Sentry sentry_version=7, sentry_client=raveheart-server/1.0, sentry_key=" + dsn.publicKey,
        },
        body: envelope(event),
        signal: typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(5000) : undefined,
      }))
      .catch(() => null)
      .finally(() => { inFlight--; pending.delete(p); });
    pending.add(p);
    return event;
  }

  async function flush(ms) {
    const t = new Promise((r) => setTimeout(r, ms || 2000));
    await Promise.race([Promise.allSettled([...pending]), t]);
  }

  return { enabled, captureException, buildEvent, flush, dsn };
}

// Hooks the Express error path is wired separately; this installs process-level capture.
function installProcessHandlers(sentry, proc) {
  proc = proc || process;
  if (!sentry || !sentry.enabled) return false;
  proc.on("unhandledRejection", (reason) => {
    try { sentry.captureException(reason, { mechanism: "onunhandledrejection", handled: false, tags: { mechanism: "unhandledRejection" } }); } catch (_) {}
  });
  proc.on("uncaughtExceptionMonitor", (err, origin) => {
    try { sentry.captureException(err, { mechanism: "uncaughtexception", handled: false, tags: { mechanism: String(origin || "uncaughtException") } }); } catch (_) {}
  });
  return true;
}

// Express error middleware companion: call from the app error handler for 5xx.
function reportExpressError(sentry, err, req) {
  if (!sentry || !sentry.enabled) return;
  const status = Number((err && (err.status || err.statusCode)) || 500);
  if (status < 500) return;
  try {
    sentry.captureException(err, { req, mechanism: "express", handled: true, tags: { route: safeRoute(req), method: String((req && req.method) || "").toUpperCase(), status } });
  } catch (_) {}
}

module.exports = {
  DEFAULT_POSTHOG_HOST,
  scrubString,
  scrubValue,
  safeRoute,
  parseDsn,
  posthogHost,
  clientConfig,
  telemetryConnectOrigins,
  createSentry,
  installProcessHandlers,
  reportExpressError,
};
