"use strict";
// Admin page for CSAM evidence holds and general legal holds (src/evidence-hold.js), one hold store.
// Uses /api/admin/evidence/* and /api/admin/legal-holds/* only. Admin-only: there is no public form.
// Media is never loaded unblurred until an admin taps it (the reveal is logged server-side).
(function () {
  const app = document.getElementById("app");
  const errEl = document.getElementById("err");
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const when = (iso) => { if (!iso) return ""; const t = Date.parse(String(iso).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? "" : "Z")); return Number.isFinite(t) ? new Date(t).toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" }) + " MT" : String(iso); };
  async function api(path, opts) {
    opts = opts || {};
    const res = await fetch(path, { method: opts.method || "GET", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || ("Error " + res.status)); e.status = res.status; throw e; }
    return data;
  }
  function showErr(e) { errEl.textContent = e ? (e.message || String(e)) : ""; }
  const holdText = (c) => c.leHold ? "Law enforcement hold (until released)" : (c.holdUntil ? "Held until " + when(c.holdUntil) : "");

  async function list() {
    showErr(null);
    const r = await api("/api/admin/evidence/cases");
    const legal = r.cases.filter((c) => c.type !== "csam");
    const holdRows = legal.map((c) => `<div class="card"><a href="#hold-${c.id}"><strong>Hold #${c.id}</strong></a> · ${esc(c.type)} · ${esc(c.reference || "")}
      <span class="chip">${esc(c.status)}</span>${c.nondisclosure ? '<span class="chip hi">Nondisclosure</span>' : ""}${c.source ? '<span class="chip">police_hold mirror</span>' : ""}
      <div class="muted">Created ${esc(when(c.quarantinedAt))} · ${c.leHold ? "No end date (until released)" : "Ends " + esc(when(c.holdUntil))}</div></div>`).join("");
    const rows = r.cases.filter((c) => c.type === "csam").map((c) => `<div class="card"><a href="#case-${c.id}"><strong>Case #${c.id}</strong></a> · ${esc(c.targetKind)} ${esc(c.targetId)} ${c.subject ? "· @" + esc(c.subject.username || c.subject.id) : ""}
      <span class="chip">${esc(c.status)}</span>${c.unencrypted ? '<span class="chip hi">Unencrypted</span>' : ""}${c.leHold ? '<span class="chip hi">LE hold</span>' : ""}
      <div class="muted">Quarantined ${esc(when(c.quarantinedAt))} · ${c.reportId ? "CyberTipline " + esc(c.reportId) + " filed " + esc(when(c.reportFiledAt)) : "report not filed yet"} · ${esc(holdText(c))}</div></div>`).join("");
    app.innerHTML = `<h2>Quarantine</h2>
      <div class="card">
        <select id="qk"><option value="member">Member (id or @username)</option><option value="photo">Photo (file id or link)</option><option value="video">Video (file id or link)</option><option value="message">Message (id)</option><option value="crew_message">Crew chat message (id)</option><option value="story">Story (id)</option><option value="post">Post (id)</option></select>
        <input id="qi" placeholder="ID, @username or link" />
        <input id="qn" placeholder="Internal note (optional)" />
        <button type="button" class="danger" data-a="quarantine">CSAM quarantine</button>
      </div>
      <h2>Cases</h2>${rows || '<p class="muted">No cases.</p>'}
      <h2>Legal holds</h2>
      <div class="card">
        <select id="lt"><option value="preservation">Preservation (18 USC 2703(f), 90 days)</option><option value="other">Other (court order, subpoena, litigation)</option></select>
        <input id="lr" placeholder="Reference number (agency case / letter no.)" />
        <input id="la" placeholder="Accounts: ids or @usernames, comma separated" />
        <input id="li" placeholder="Items: photo:ID, video:ID, message:ID, crew_message:ID, story:ID, post:ID (optional)" />
        <label class="muted">End date (other only) <input id="le" type="date" /></label>
        <label><input id="lnd" type="checkbox" /> Nondisclosure (no member notice)</label>
        <input id="ln" placeholder="Internal note (optional)" />
        <button type="button" data-a="hold-create">Create legal hold</button>
        <div class="muted">Holds keep existing records from deletion; nothing is hidden. Emergency requests stay email-only.</div>
      </div>
      ${holdRows || '<p class="muted">No legal holds.</p>'}`;
  }

  async function holdDetail(id) {
    showErr(null);
    const { hold: c } = await api("/api/admin/legal-holds/" + id);
    const active = c.status === "active";
    const covered = Object.entries(c.covered || {}).map(([t, n]) => esc(t) + " " + n).join(" · ");
    const audit = (c.audit || []).map((a) => `<tr><td>${esc(when(a.at))}</td><td>${esc(a.actor || "system")}</td><td>${esc(a.action)}</td><td>${esc(a.detail || "")}</td></tr>`).join("");
    app.innerHTML = `<p><a href="#">‹ All holds</a></p>
      <div class="card"><h2 style="margin-top:0">Legal hold #${c.id} <span class="chip">${esc(c.status)}</span></h2>
        <div><strong>${esc(c.type)}</strong> · reference ${esc(c.reference || "")}${c.nondisclosure ? " · nondisclosure" : ""}${c.source ? " · mirrored from " + esc(c.source) + " #" + esc(c.sourceId) : ""}</div>
        <div class="muted">Created ${esc(when(c.quarantinedAt))} · ${c.leHold ? "No end date (until released)" : "Ends " + esc(when(c.holdUntil))}${c.extendedCount ? " · extended " + c.extendedCount + "×" : ""}${c.endedAt ? " · ended " + esc(when(c.endedAt)) + " (" + esc(c.endReason) + ")" : ""}</div>
        <div class="muted">Covers: ${covered || "nothing live"}</div>
        ${c.note ? `<p>${esc(c.note)}</p>` : ""}</div>
      ${active && !c.source ? `<div class="card"><textarea id="note" rows="2" placeholder="Note (required to release)"></textarea>
        ${c.type === "preservation" ? '<button type="button" data-a="hold-extend">Extend 90 days (renewal)</button>' : '<input id="hend" type="date" /> <button type="button" data-a="hold-extend">Set new end date</button>'}
        <button type="button" class="ghost" data-a="hold-release">Release hold</button></div>` : (active ? '<p class="muted">Clear the police hold on the source record to release this mirror.</p>' : "")}
      <h2>Audit log</h2><div class="card"><table><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr>${audit}</table></div>`;
    app.dataset.holdId = String(c.id);
  }

  async function detail(id) {
    showErr(null);
    const { case: c } = await api("/api/admin/evidence/cases/" + id);
    const active = c.status === "active";
    const tiles = (c.items || []).map((it) => {
      const media = /^(image|video)\//.test(it.mime || "") && !it.destroyed && !it.missing;
      const json = it.mime === "application/json" && !it.destroyed;
      return `<div class="tile"><div class="ph" data-item="${it.id}" data-mime="${esc(it.mime || "")}" data-kind="${media ? "media" : (json ? "json" : "none")}">${it.destroyed ? "Destroyed" : (it.missing ? "File was missing" : (media ? "Blurred · tap to reveal" : (json ? "Tap to open" : "")))}</div>
        <div><strong>${esc(it.kind)}</strong> #${it.id}${it.encrypted ? "" : ' <span style="color:#ff6b6b">unencrypted</span>'}</div>
        ${it.sha256 ? `<div>SHA-256 ${esc(it.sha256)}</div>` : ""}${it.dhash ? `<div>dHash ${esc(it.dhash)}</div>` : ""}
        <div class="muted">${esc(it.sourceTable || "")} ${esc(it.sourceId || "")}</div></div>`;
    }).join("");
    const audit = (c.audit || []).map((a) => `<tr><td>${esc(when(a.at))}</td><td>${esc(a.actor || "system")}</td><td>${esc(a.action)}</td><td>${esc(a.detail || "")}</td></tr>`).join("");
    app.innerHTML = `<p><a href="#">‹ All cases</a></p>
      <div class="card"><h2 style="margin-top:0">Case #${c.id} <span class="chip">${esc(c.status)}</span></h2>
        ${c.unencrypted ? '<p class="warn">Some evidence in this case is stored unencrypted because EVIDENCE_ENCRYPTION_KEY was not set.</p>' : ""}
        <div class="muted">${esc(c.targetKind)} ${esc(c.targetId)}${c.subject ? " · account @" + esc(c.subject.username || "") + " (id " + c.subject.id + ")" + (c.ownerSuspended ? " · quietly suspended" : "") : ""}</div>
        <div class="muted">Quarantined ${esc(when(c.quarantinedAt))} · ${esc(holdText(c))}${c.endedAt ? " · ended " + esc(when(c.endedAt)) + " (" + esc(c.endReason) + ")" : ""}${c.destroyedAt ? " · destroyed " + esc(when(c.destroyedAt)) : ""}</div>
        <div class="muted">Chat context: ${esc(c.contextWindow || "none")}</div>
        ${c.note ? `<p>${esc(c.note)}</p>` : ""}</div>
      <h2>Evidence</h2><div class="tiles">${tiles || '<p class="muted">No items.</p>'}</div><div id="jsonview"></div>
      <p><a href="/api/admin/evidence/cases/${c.id}/export" data-a="export">Export case bundle for law enforcement (logged)</a></p>
      ${active ? `<h2>CyberTipline report</h2>
      <div class="card">
        <input id="rid" placeholder="CyberTipline report ID" value="${esc(c.reportId || "")}" />
        <input id="rdate" type="date" value="${esc((c.reportFiledAt || "").slice(0, 10))}" />
        <button type="button" data-a="report">Save report filed</button>
        <div class="muted">The hold runs 1 year from the report date (or from quarantine until a report is filed).</div>
      </div>
      <h2>Hold</h2>
      <div class="card">
        <textarea id="note" rows="2" placeholder="Note (required)"></textarea>
        ${c.leHold ? '<button type="button" class="ghost" data-a="le-off">Clear law enforcement hold</button>' : '<button type="button" class="ghost" data-a="le-on">Law enforcement hold</button>'}
        <button type="button" class="ghost" data-a="release">Release hold</button>
        <button type="button" class="danger" data-a="destroy">Destroy on law enforcement request</button>
      </div>` : (c.status !== "destroyed" ? `<div class="card"><textarea id="note" rows="2" placeholder="Note (required)"></textarea><button type="button" class="danger" data-a="destroy">Destroy on law enforcement request</button></div>` : "")}
      <h2>Audit log</h2><div class="card"><table><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr>${audit}</table></div>`;
    app.dataset.caseId = String(c.id);
    // Blurred previews (server-side blur; logged as a view).
    for (const el of app.querySelectorAll('.ph[data-kind="media"]')) {
      if (!/^image\//.test(el.getAttribute("data-mime"))) continue;
      const img = new Image();
      img.alt = "";
      img.onload = () => { el.textContent = ""; el.appendChild(img); };
      img.src = "/api/admin/evidence/cases/" + c.id + "/items/" + el.getAttribute("data-item") + "/preview";
    }
  }

  async function route() {
    try {
      const m = /^#case-(\d+)$/.exec(location.hash);
      const h = /^#hold-(\d+)$/.exec(location.hash);
      if (m) await detail(m[1]); else if (h) await holdDetail(h[1]); else await list();
    } catch (e) { if (e.status === 401 || e.status === 404) app.innerHTML = '<p class="muted">Sign in to Raveheart as an admin, then reload.</p>'; else showErr(e); }
  }

  app.addEventListener("click", async (ev) => {
    const ph = ev.target.closest(".ph[data-item]");
    const caseId = app.dataset.caseId;
    if (ph && caseId) {
      const kind = ph.getAttribute("data-kind");
      const url = "/api/admin/evidence/cases/" + caseId + "/items/" + ph.getAttribute("data-item");
      if (kind === "media") {
        if (ph.classList.contains("revealed")) return;
        if (!window.confirm("Reveal this item? The reveal is logged.")) return;
        const mime = ph.getAttribute("data-mime");
        ph.innerHTML = /^video\//.test(mime) ? `<video src="${url}" controls playsinline style="width:100%;height:100%"></video>` : `<img src="${url}" alt="">`;
        ph.classList.add("revealed");
      } else if (kind === "json") {
        try {
          const res = await fetch(url, { credentials: "same-origin" });
          document.getElementById("jsonview").innerHTML = "<pre>" + esc(await res.text()) + "</pre>";
        } catch (e) { showErr(e); }
      }
      return;
    }
    const btn = ev.target.closest("[data-a]");
    if (!btn) return;
    const a = btn.getAttribute("data-a");
    if (a === "export") return; // plain download link (logged server-side)
    ev.preventDefault();
    showErr(null);
    const note = (document.getElementById("note") || {}).value || "";
    try {
      if (a === "quarantine") {
        const kind = document.getElementById("qk").value;
        const id = document.getElementById("qi").value.trim();
        if (!id) return showErr(new Error("Enter an ID."));
        if (!window.confirm("CSAM quarantine this " + kind + "? It is hidden from everyone at once and the account is quietly suspended.")) return;
        const r = await api("/api/admin/evidence/quarantine", { method: "POST", body: { kind, id, note: document.getElementById("qn").value } });
        location.hash = "#case-" + r.case.id;
        return;
      }
      if (a === "hold-create") {
        const val = (i) => document.getElementById(i).value.trim();
        const items = val("li").split(/[\s,]+/).filter(Boolean).map((x) => { const [kind, id] = x.split(":"); return { kind, id }; });
        const body = { type: val("lt"), reference: val("lr"), accounts: val("la").split(/[\s,]+/).filter(Boolean), items, nondisclosure: document.getElementById("lnd").checked, note: val("ln") };
        if (val("le")) body.endAt = new Date(val("le") + "T23:59:59").toISOString();
        const r = await api("/api/admin/legal-holds", { method: "POST", body });
        location.hash = "#hold-" + r.case.id;
        return;
      }
      if (a === "hold-extend" || a === "hold-release") {
        const hid = app.dataset.holdId;
        if (a === "hold-extend") {
          const end = document.getElementById("hend");
          await api("/api/admin/legal-holds/" + hid + "/extend", { method: "POST", body: { note, endAt: end && end.value ? new Date(end.value + "T23:59:59").toISOString() : undefined } });
        } else {
          const typed = window.prompt("Release this legal hold? Normal deletion rules apply again. Type RELEASE to confirm.");
          if (typed == null) return;
          await api("/api/admin/legal-holds/" + hid + "/release", { method: "POST", body: { confirm: typed.trim(), note } });
        }
        await route();
        return;
      }
      if (a === "report") {
        await api("/api/admin/evidence/cases/" + caseId + "/report", { method: "POST", body: { reportId: document.getElementById("rid").value, reportedAt: document.getElementById("rdate").value } });
      } else if (a === "le-on" || a === "le-off") {
        await api("/api/admin/evidence/cases/" + caseId + "/le-hold", { method: "POST", body: { on: a === "le-on", note } });
      } else if (a === "release") {
        const typed = window.prompt("Release this hold? Normal deletion rules apply again and the evidence copies are destroyed by the next cleanup run. Type RELEASE to confirm.");
        if (typed == null) return;
        await api("/api/admin/evidence/cases/" + caseId + "/release", { method: "POST", body: { confirm: typed.trim(), note } });
      } else if (a === "destroy") {
        const typed = window.prompt("Destroy all evidence in this case now, on a law enforcement request? This can't be undone. Type DESTROY to confirm.");
        if (typed == null) return;
        await api("/api/admin/evidence/cases/" + caseId + "/destroy", { method: "POST", body: { confirm: typed.trim(), note } });
      }
      await route();
    } catch (e) { showErr(e); }
  });
  window.addEventListener("hashchange", route);
  route();
})();
