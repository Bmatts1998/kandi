/* Add a friend at a show: Scan to add (personal QR + in-app scanner) and Here now.
   Loaded before app.js, attached from inside the app IIFE. Black + neon orange. */
(function () {
  const QR_PREFIX = "RAVEHEART-FRIEND:";
  const TYPES = new Set(["myCode", "friendScan", "scanResult"]);
  const INSTANT = new Set(["sf-close", "sf-open-code", "sf-open-scan", "sf-reset-ask", "sf-reset-cancel", "sf-scan-again"]);
  let api, esc, toast, render, personAvatar, getState;
  let scanStream = null, scanTimer = null, scanBusy = false, lastQr = "";

  const state = () => getState();

  function parsePayload(raw) {
    const s = String(raw || "").trim();
    if (!s.toUpperCase().startsWith(QR_PREFIX)) return null;
    const code = s.slice(QR_PREFIX.length).toUpperCase().replace(/[^A-Z0-9]/g, "");
    return code.length === 10 ? QR_PREFIX + code : null;
  }

  function fmtTime(iso) {
    const t = Date.parse(iso || "");
    if (!Number.isFinite(t)) return "";
    try {
      return new Intl.DateTimeFormat("en-US", { timeZone: "America/Denver", weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(t));
    } catch (_) { return new Date(t).toLocaleString(); }
  }

  function header(title, back) {
    return `<div class="header"><div class="left"><button type="button" class="icon-btn" data-act="sf-close" aria-label="${back ? "Back" : "Close"}">${back ? "‹" : "✕"}</button><span style="font-weight:600">${esc(title)}</span></div></div>`;
  }

  function open(overlay) {
    const s = state();
    const prev = s.overlay && !TYPES.has(s.overlay.type) ? s.overlay : (s.overlay && s.overlay.returnTo) || null;
    s.overlay = Object.assign({ returnTo: prev }, overlay);
  }

  // ---------- My code ----------
  function myCodeHtml(s, o) {
    const me = s.me || {};
    const fc = s.friendCode || {};
    let body;
    if (fc.error) body = `<div class="err">${esc(fc.error)}</div><button type="button" class="btn primary" data-act="sf-open-code">Try again</button>`;
    else if (!fc.payload) body = `<div class="sf-qr-card"><div class="sf-qr-wrap sf-loading"></div></div>`;
    else body = `<div class="sf-qr-card">
        <div class="sf-who">${personAvatar(me, "av sf-av")}<div><div class="sf-name">${esc(me.name || "")}</div><div class="tiny">@${esc(me.username || "")}</div></div></div>
        <div class="sf-qr-wrap"><canvas id="sf-qr" width="240" height="240" role="img" aria-label="Your Raveheart friend code"></canvas></div>
        <p class="sf-qr-cap">Friends scan this in Raveheart to add you.</p>
      </div>`;
    const confirm = o.confirmReset ? `<div class="sf-confirm" role="alertdialog" aria-label="Reset your code?">
        <strong>Reset your code?</strong>
        <p class="tiny">Your old code stops working right away. Anyone who saved a photo of it won't be able to add you with it.</p>
        <div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn sm ghost" data-act="sf-reset-cancel">Cancel</button><button type="button" class="btn sm primary" data-act="sf-reset">Reset code</button></div>
      </div>` : "";
    return `<div class="overlay top-pad sf-overlay">${header("My code", Boolean(o.returnTo))}
      <div class="scroll pad">
        ${body}
        <button type="button" class="btn primary sf-wide" data-act="sf-open-scan">${scanIcon()} Scan a code</button>
        <ul class="sf-points">
          <li>It only works inside Raveheart. A regular camera app just sees text, not your profile.</li>
          <li>Scanning sends you a friend request. You still choose to accept.</li>
        </ul>
        ${confirm || `<button type="button" class="btn ghost sf-wide" data-act="sf-reset-ask">Reset my code</button>`}
      </div></div>`;
  }

  function scanIcon() {
    return `<svg class="sf-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M4 12h16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
  }
  function qrIcon() {
    return `<svg class="sf-ico" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM14 18h2v2h-2zM18 14h2v2h-2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
  }

  function drawQr() {
    const canvas = document.getElementById("sf-qr");
    const fc = state().friendCode || {};
    if (!canvas || !fc.payload || typeof qrcode !== "function") return;
    if (canvas.dataset.payload === fc.payload) return;
    try {
      const qr = qrcode(0, "M");
      qr.addData(fc.payload);
      qr.make();
      const cells = qr.getModuleCount();
      const size = 480;
      const scale = Math.floor(size / (cells + 4));
      const dim = scale * (cells + 4);
      canvas.width = dim; canvas.height = dim;
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, dim, dim);
      ctx.fillStyle = "#000000";
      for (let r = 0; r < cells; r++) for (let c = 0; c < cells; c++) {
        if (qr.isDark(r, c)) ctx.fillRect((c + 2) * scale, (r + 2) * scale, scale, scale);
      }
      canvas.dataset.payload = fc.payload;
      lastQr = fc.payload;
    } catch (err) { try { console.error("qr", err); } catch (_) {} }
  }

  async function loadCode(reset) {
    const s = state();
    try {
      const data = reset ? await api("/api/friend-code/reset", { method: "POST", body: {} }) : await api("/api/friend-code");
      s.friendCode = { code: data.code, payload: data.payload };
    } catch (err) {
      s.friendCode = { error: (err && err.message) || "Couldn't load your code." };
    }
  }

  // ---------- Scanner ----------
  function scanHtml(s, o) {
    return `<div class="overlay top-pad sf-overlay sf-scan">${header("Scan to add", Boolean(o.returnTo))}
      <div class="scroll pad">
        <div class="sf-cam">
          <video id="sf-scan-video" playsinline muted autoplay></video>
          <canvas id="sf-scan-canvas" hidden></canvas>
          <div class="sf-frame" aria-hidden="true"><i></i><i></i><i></i><i></i><b class="sf-laser"></b></div>
        </div>
        <p class="sf-scan-status" id="sf-scan-status" role="status">${esc(o.status || "Point your camera at a friend's Raveheart code.")}</p>
        <button type="button" class="btn ghost sf-wide" data-act="sf-open-code">${qrIcon()} Show my code</button>
      </div></div>`;
  }

  function setStatus(msg) {
    const o = state().overlay;
    if (o && o.type === "friendScan") o.status = msg;
    const el = document.getElementById("sf-scan-status");
    if (el) el.textContent = msg;
  }

  function stopScan() {
    if (scanTimer) { cancelAnimationFrame(scanTimer); scanTimer = null; }
    if (scanStream) {
      scanStream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
      scanStream = null;
    }
  }

  async function startScan() {
    const video = document.getElementById("sf-scan-video");
    if (!video) { stopScan(); return; }
    if (scanStream && video.srcObject === scanStream) { loopScan(); return; }
    stopScan();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("The camera isn't available here. Ask your friend for their @username instead.");
      return;
    }
    try {
      scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
    } catch (_) {
      setStatus("Camera access is off. Turn it on in Settings, then try again.");
      return;
    }
    const still = document.getElementById("sf-scan-video");
    if (!still || !(state().overlay && state().overlay.type === "friendScan")) { stopScan(); return; }
    still.srcObject = scanStream;
    try { await still.play(); } catch (_) {}
    loopScan();
  }

  function loopScan() {
    if (scanTimer) cancelAnimationFrame(scanTimer);
    const tick = () => {
      const o = state().overlay;
      if (!(o && o.type === "friendScan")) { stopScan(); return; }
      const video = document.getElementById("sf-scan-video");
      const canvas = document.getElementById("sf-scan-canvas");
      if (video && canvas && typeof jsQR === "function" && video.readyState >= 2 && video.videoWidth && !scanBusy) {
        const w = Math.min(video.videoWidth, 720);
        const h = Math.round(video.videoHeight * (w / video.videoWidth));
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(video, 0, 0, w, h);
        try {
          const img = ctx.getImageData(0, 0, w, h);
          const hit = jsQR(img.data, w, h, { inversionAttempts: "attemptBoth" });
          if (hit && hit.data) {
            const payload = parsePayload(hit.data);
            if (payload) { onScanned(payload); return; }
            setStatus("That isn't a Raveheart friend code.");
          }
        } catch (_) {}
      }
      scanTimer = requestAnimationFrame(tick);
    };
    scanTimer = requestAnimationFrame(tick);
  }

  async function onScanned(payload) {
    if (scanBusy) return;
    scanBusy = true;
    stopScan();
    try { if (navigator.vibrate) navigator.vibrate(30); } catch (_) {}
    setStatus("Got it. Sending a friend request…");
    try {
      const data = await api("/api/friends/scan", { method: "POST", body: { payload } });
      const s = state();
      const ret = s.overlay && s.overlay.returnTo;
      s.overlay = { type: "scanResult", person: data.person || {}, state: data.state || "pending_out", returnTo: ret || null };
      render();
    } catch (err) {
      setStatus((err && err.message) || "Couldn't add from that code.");
      setTimeout(() => { if (state().overlay && state().overlay.type === "friendScan") startScan(); }, 1600);
    } finally {
      scanBusy = false;
    }
  }

  // ---------- Scan result ----------
  function resultHtml(s, o) {
    const p = o.person || {};
    const matched = o.state === "matched";
    const title = matched ? "You're friends" : "Friend request sent";
    const sub = matched
      ? `You and ${esc(p.name || "them")} are now friends on Raveheart.`
      : `${esc(p.name || "They")} will see your request. You're friends once they accept.`;
    return `<div class="overlay top-pad sf-overlay">${header("Scan to add", false)}
      <div class="scroll pad sf-result">
        <div class="sf-result-ring">${personAvatar(p, "av sf-result-av")}</div>
        <div class="sf-check" aria-hidden="true">✓</div>
        <h2 class="sf-result-ttl">${esc(title)}</h2>
        <div class="sf-result-name">${esc(p.name || "")}${p.age ? `, ${esc(p.age)}` : ""}</div>
        ${p.username ? `<div class="tiny">@${esc(p.username)}</div>` : ""}
        <p class="sub sf-result-sub">${sub}</p>
        <button type="button" class="btn primary sf-wide" data-act="sf-close">Done</button>
        <button type="button" class="btn ghost sf-wide" data-act="sf-scan-again">${scanIcon()} Scan another</button>
      </div></div>`;
  }

  // ---------- Here now (one section with Who's going / Open to meet) ----------
  // The show page has ONE section. Its "Here now" group sits at the top and only shows for a
  // member who said "I'm going" AND turned Here now on for this show (off by default). Everyone
  // else sees exactly the Who's going / Open to meet lists they always did. Saying "I'm going"
  // never puts anyone in Here now; only the separate opt-in does.
  function hereData(e) {
    const d = state().hereNow;
    return d && String(d.eventId) === String(e.id) ? d : null;
  }

  function promptHtml(e, d) {
    return `<div class="sf-prompt sf-inline" role="group" aria-label="Show me in Here now?">
      <div class="sf-prompt-head"><span class="sf-live-dot" aria-hidden="true"></span><h3 class="sf-prompt-ttl">Here now</h3></div>
      <p class="sub">See who's at this show and add friends. It's off until you turn it on. When it's on, other people at this show who turned it on can see you and send a friend request.</p>
      <ul class="sf-points">
        <li><b>Only "here at this show."</b> We never share your exact location.</li>
        <li><b>Only people who opt in</b> see the list, and blocked people never do.</li>
        <li><b>Turns off on its own</b>${d.endsAt ? " when the show ends, " + esc(fmtTime(d.endsAt)) : " when the show ends"}.</li>
      </ul>
      <button type="button" class="btn primary sf-wide" data-act="sf-here-on" data-id="${esc(e.id)}">Show me in Here now</button>
    </div>`;
  }

  function personRow(p, goer) {
    let btn;
    if (p.state === "matched") btn = `<span class="sf-pill">Friends</span>`;
    else if (p.state === "pending_out") btn = `<span class="sf-pill">Requested</span>`;
    else if (p.state === "pending_in") btn = `<button type="button" class="btn sm primary" data-act="sf-here-add" data-id="${Number(p.id)}">Accept</button>`;
    else btn = `<button type="button" class="btn sm primary" data-act="sf-here-add" data-id="${Number(p.id)}">Add friend</button>`;
    // Their own Open to meet choice still controls what is said about them.
    const meet = goer && goer.openToMeet ? `<span class="tiny">Open to meet${goer.meetNote ? " · " + esc(goer.meetNote) : ""}</span>` : "";
    return `<div class="sf-person">
      <button type="button" class="sf-person-hit" data-act="open-profile" data-id="${Number(p.id)}">${personAvatar(p, "av sf-person-av")}
        <span class="sf-person-txt"><span class="sf-person-name">${esc(p.name || "")}${p.age ? `, ${esc(p.age)}` : ""}</span><span class="tiny">${esc(p.here || "Here at this show")}</span>${meet}</span></button>
      ${btn}</div>`;
  }

  function hereGroupHtml(e, d) {
    const people = d.people || [];
    const byId = new Map((e.going || []).map((g) => [Number(g.id), g]));
    const list = people.length
      ? `<div class="sf-list">${people.map((p) => personRow(p, byId.get(Number(p.id)))).join("")}</div>`
      : `<p class="tiny sf-empty">No one else yet. When others at this show turn on Here now, they'll show up here.</p>`;
    return `<div class="sf-on"><div><strong>You're visible in Here now</strong><div class="tiny">Until ${esc(fmtTime(d.visibleUntil))}, then it turns off on its own.</div></div>
        <button type="button" class="toggle on" data-act="sf-here-off" data-id="${esc(e.id)}" aria-pressed="true" aria-label="Show me in Here now"><i></i></button></div>
      <div class="row sf-list-head"><div class="label" style="margin:0">Here now (${people.length})</div><button type="button" class="btn sm ghost" data-act="sf-here-refresh" data-id="${esc(e.id)}">Refresh</button></div>
      ${list}`;
  }

  function hereBlockHtml(e) {
    if (!e || !e.imGoing || e.isExample) return "";
    if (e.overAt && Date.parse(e.overAt) <= Date.now()) return "";
    const d = hereData(e);
    if (!d || d.error || !d.going) return "";
    if (!d.open) return d.reason === "not_yet" ? `<div class="sf-card sf-inline"><strong>Here now opens closer to the show</strong><p class="tiny">${d.opensAt ? "It opens " + esc(fmtTime(d.opensAt)) + "." : ""}</p></div>` : "";
    return d.visible ? hereGroupHtml(e, d) : promptHtml(e, d);
  }

  // The whole "Who's going" section: Here now group on top, then the same lists as before.
  // opts: { goerRow(p), head(label, count) -> html, v2 }
  function goingSectionHtml(e, opts) {
    const d = hereData(e);
    const visible = Boolean(d && d.open && d.visible && e.imGoing);
    const here = visible ? new Set((d.people || []).map((p) => Number(p.id))) : new Set();
    const going = (e.going || []).filter((p) => !here.has(Number(p.id)));
    const open = (e.openToMeet || []).filter((p) => !here.has(Number(p.id)));
    const total = e.goingCount != null ? e.goingCount : (e.going || []).length;
    let html = opts.head("Who's going", total);
    html += `<div class="sf-section">`;
    html += hereBlockHtml(e);
    html += going.length ? going.map((p) => opts.goerRow(p)).join("")
      : ((e.going || []).length ? "" : `<p class="tiny">No one has marked this show yet. Be the first.</p>`);
    if (open.length) html += opts.head("Open to meet", e.openCount != null ? e.openCount : (e.openToMeet || []).length, true) + open.map((p) => opts.goerRow(p)).join("");
    return html + `</div>`;
  }

  async function loadHere(eventId) {
    const s = state();
    try {
      s.hereNow = await api("/api/events/" + encodeURIComponent(eventId) + "/here-now");
    } catch (err) {
      s.hereNow = { eventId, error: (err && err.message) || "Couldn't load Here now." };
    }
  }

  // Called when a show page opens or the RSVP changes. Members who aren't going never load it.
  async function loadForEvent(e) {
    const s = state();
    if (!e || !e.imGoing) { if (s.hereNow && String(s.hereNow.eventId) === String(e && e.id)) s.hereNow = null; return; }
    await loadHere(e.id);
  }

  // Buttons for the Friends section and your own profile.
  function friendsButtonsHtml() {
    return `<div class="sf-btns"><button type="button" class="btn sm ghost" data-act="sf-open-code">${qrIcon()} My code</button><button type="button" class="btn sm primary" data-act="sf-open-scan">${scanIcon()} Scan</button></div>`;
  }

  function overlayHtml(s) {
    const o = s.overlay;
    if (!o || !TYPES.has(o.type)) return "";
    if (o.type === "myCode") return myCodeHtml(s, o);
    if (o.type === "friendScan") return scanHtml(s, o);
    if (o.type === "scanResult") return resultHtml(s, o);
    return "";
  }

  async function handle(act, el) {
    if (!act || act.indexOf("sf-") !== 0) return false;
    const s = state();
    const id = el && el.getAttribute("data-id");
    const o = s.overlay;
    if (act === "sf-close") {
      stopScan();
      s.overlay = (o && o.returnTo) || null;
      render();
      return true;
    }
    if (act === "sf-open-code") {
      stopScan();
      open({ type: "myCode" });
      if (!(s.friendCode && s.friendCode.payload)) { s.friendCode = null; render(); await loadCode(false); }
      render();
      return true;
    }
    if (act === "sf-open-scan" || act === "sf-scan-again") {
      open({ type: "friendScan", status: "" });
      render();
      return true;
    }
    if (act === "sf-reset-ask") { if (o) o.confirmReset = true; render(); return true; }
    if (act === "sf-reset-cancel") { if (o) o.confirmReset = false; render(); return true; }
    if (act === "sf-reset") {
      await loadCode(true);
      if (s.overlay) s.overlay.confirmReset = false;
      render();
      if (s.friendCode && s.friendCode.payload) toast("New code ready. Your old one no longer works.");
      return true;
    }
    if (act === "sf-here-refresh") {
      if (id) { await loadHere(id); render(); }
      return true;
    }
    if (act === "sf-here-on" || act === "sf-here-off") {
      if (!id) return true;
      try {
        await api("/api/events/" + encodeURIComponent(id) + "/here-now", { method: "POST", body: { visible: act === "sf-here-on" } });
      } catch (err) {
        toast((err && err.message) || "Couldn't update Here now.", "err");
      }
      await loadHere(id);
      render();
      if (act === "sf-here-off") toast("You're hidden from Here now.");
      return true;
    }
    if (act === "sf-here-add") {
      const eid = s.hereNow && s.hereNow.eventId;
      if (!eid) return true;
      try {
        const data = await api("/api/events/" + encodeURIComponent(eid) + "/here-now/add", { method: "POST", body: { userId: Number(id) } });
        const d = s.hereNow;
        if (d && d.people) d.people = d.people.map((p) => Number(p.id) === Number(id) ? Object.assign({}, p, { state: data.state }) : p);
        toast(data.state === "matched" ? "You're friends now." : "Friend request sent.");
      } catch (err) {
        toast((err && err.message) || "Couldn't send that request.", "err");
      }
      render();
      return true;
    }
    return false;
  }

  function afterRender() {
    const o = state().overlay;
    if (o && o.type === "myCode") drawQr();
    if (o && o.type === "friendScan") startScan();
    else stopScan();
  }

  function attach(helpers) {
    api = helpers.api;
    esc = helpers.esc;
    toast = helpers.toast;
    render = helpers.render;
    personAvatar = helpers.personAvatar;
    getState = helpers.getState;
  }

  window.KandiShowFriends = { attach, INSTANT, TYPES, overlayHtml, handle, afterRender, goingSectionHtml, loadForEvent, friendsButtonsHtml, parsePayload, stopScan };
})();
