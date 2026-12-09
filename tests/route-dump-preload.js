"use strict";

// Test-only preload for tests/screening-notice.test.js (T40). Loaded with
// `node --require` in front of src/server.js. Captures the express app handed to
// http.createServer, and once the server is listening writes every route (method,
// path, and whether a screening-notice guard middleware is on it) to the JSON file
// named by ROUTE_DUMP_PATH. Production never loads this file.

const http = require("http");
const fs = require("fs");

const origCreate = http.createServer;
let captured = null;
http.createServer = function patchedCreateServer(...args) {
  const handler = args.find((a) => typeof a === "function");
  if (handler) captured = handler;
  return origCreate.apply(this, args);
};

const origListen = http.Server.prototype.listen;
http.Server.prototype.listen = function patchedListen(...args) {
  const out = origListen.apply(this, args);
  this.once("listening", () => {
    try {
      const routes = [];
      const stack = (captured && captured._router && captured._router.stack) || [];
      for (const layer of stack) {
        const r = layer.route;
        if (!r) continue;
        const guarded = (r.stack || []).some((l) => l && l.handle && l.handle.screeningGuard === true);
        const paths = Array.isArray(r.path) ? r.path : [r.path];
        for (const method of Object.keys(r.methods || {})) {
          if (!r.methods[method]) continue;
          for (const p of paths) routes.push({ method: method.toUpperCase(), path: String(p), guarded });
        }
      }
      if (process.env.ROUTE_DUMP_PATH) fs.writeFileSync(process.env.ROUTE_DUMP_PATH, JSON.stringify(routes));
    } catch (err) {
      console.error("route dump failed", err);
    }
  });
  return out;
};
