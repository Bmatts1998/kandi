"use strict";

// Keeps every show's Tickets link legit, live and as cheap as we can honestly verify, on its own.
//  1. Clean pass (no network): re-run the allowlist on every upcoming show and replace a bad link
//     with the best legit candidate we already know (ticket_url, then the show's source page).
//  2. Check pass: for sellers that allow normal page loads, fetch the event page like a browser
//     would, mark 404/410 pages as dead and record the real in-stock "from" price when the page
//     publishes one (schema.org Offer data). Sellers that block bots are left unchecked.
// Members and admins never type any of this.

const T = require("./ticket-links");

const UA = "RaveheartTicketCheck/1.0 (+https://raveheart.app)";
const FETCH_TIMEOUT_MS = 12000;
const MAX_BYTES = 3 * 1024 * 1024;

async function fetchPage(url, { fetchImpl } = {}) {
  const f = fetchImpl || globalThis.fetch;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await f(url, { redirect: "follow", signal: ctl.signal, headers: { "user-agent": UA, accept: "text/html,application/xhtml+xml" } });
    let text = "";
    if (res.status === 200) {
      text = String(await res.text()).slice(0, MAX_BYTES);
    }
    return { status: res.status, text, finalUrl: res.url || url };
  } finally {
    clearTimeout(timer);
  }
}

function upcomingSql() {
  return `SELECT id, ticket_url, ticket_seller, source_url, ticket_info FROM events
          WHERE COALESCE(status,'active') <> 'removed' AND COALESCE(is_example,0)=0 AND starts_at >= ?`;
}

function sinceIso(now) {
  return new Date((now || Date.now()) - 12 * 3600 * 1000).toISOString();
}

async function cleanPass(db, { now } = {}) {
  const rows = await db.prepare(upcomingSql()).all(sinceIso(now));
  let fixed = 0;
  let cleared = 0;
  for (const r of rows) {
    const info = T.parseInfo(r.ticket_info);
    const dead = new Set();
    if (info && info.dead && info.url) dead.add(info.url);
    const best = T.chooseTicketLink([r.ticket_url, r.source_url], { dead });
    const url = best ? best.url : "";
    const seller = best ? best.seller : "";
    if (url !== (r.ticket_url || "") || seller !== (r.ticket_seller || "")) {
      await db.prepare(`UPDATE events SET ticket_url=?, ticket_seller=? WHERE id=?`).run(url, seller, r.id);
      if (url) fixed += 1; else cleared += 1;
    }
  }
  return { checked: rows.length, fixed, cleared };
}

async function checkPass(db, { now, fetchImpl, concurrency, log } = {}) {
  log = log || (() => {});
  const rows = await db.prepare(upcomingSql()).all(sinceIso(now));
  const stats = { fetched: 0, priced: 0, dead: 0, skipped: 0, errors: 0 };
  const queue = rows.filter((r) => {
    const c = T.checkTicketUrl(r.ticket_url);
    if (!c || !T.canCheck(c.host)) { stats.skipped += 1; return false; }
    return true;
  });
  // One fetch per distinct URL even when the same show is listed twice.
  const byUrl = new Map();
  for (const r of queue) {
    const url = T.checkTicketUrl(r.ticket_url).url;
    if (!byUrl.has(url)) byUrl.set(url, []);
    byUrl.get(url).push(r);
  }
  const urls = Array.from(byUrl.keys());
  let i = 0;
  async function worker() {
    while (i < urls.length) {
      const url = urls[i++];
      let page;
      try {
        page = await fetchPage(url, { fetchImpl });
      } catch (err) {
        stats.errors += 1;
        log("ticket check failed for " + url + ": " + (err && err.message || err));
        continue; // network trouble says nothing about the link: leave it as is
      }
      stats.fetched += 1;
      const stamp = new Date(now || Date.now()).toISOString();
      let rec;
      if (page.status === 404 || page.status === 410) {
        rec = { url, dead: true, status: page.status, checkedAt: stamp };
        stats.dead += 1;
      } else if (page.status === 200) {
        const p = T.extractPrice(page.text);
        rec = { url, dead: false, status: 200, cents: p.cents || 0, soldOut: !!p.soldOut, currency: "USD", checkedAt: stamp };
        if (p.cents) stats.priced += 1;
      } else {
        continue; // 401/403/429/5xx: inconclusive, never treated as dead
      }
      for (const r of byUrl.get(url)) {
        await db.prepare(`UPDATE events SET ticket_info=? WHERE id=?`).run(JSON.stringify(rec), r.id);
      }
    }
  }
  const n = Math.max(1, Math.min(6, concurrency || 3));
  await Promise.all(Array.from({ length: n }, worker));
  return stats;
}

async function runOnce(db, opts = {}) {
  const log = opts.log || ((...a) => console.log("[tickets]", ...a));
  const out = {};
  out.clean = await cleanPass(db, opts);
  if (opts.network !== false) {
    out.check = await checkPass(db, { ...opts, log });
    // A link that turned out dead gets replaced by the next best candidate (or hidden).
    out.after = await cleanPass(db, opts);
  }
  log(JSON.stringify(out));
  return out;
}

function start({ getDb, log, intervalMs } = {}) {
  const network = process.env.KANDI_TICKET_REFRESH === "1" || (!!process.env.DATABASE_URL && process.env.KANDI_TICKET_REFRESH !== "0");
  let running = false;
  async function tick() {
    if (running) return;
    running = true;
    try { await runOnce(getDb(), { network, log }); } catch (err) { (log || console.log)("[tickets] run failed:", err && err.message || err); } finally { running = false; }
  }
  const first = setTimeout(tick, 15 * 1000);
  const iv = setInterval(tick, intervalMs || 6 * 3600 * 1000);
  if (first.unref) first.unref();
  if (iv.unref) iv.unref();
  return { tick, stop() { clearTimeout(first); clearInterval(iv); } };
}

module.exports = { runOnce, cleanPass, checkPass, fetchPage, start };
