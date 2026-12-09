"use strict";
// Plain case page for admins and the fallback responder (Spec A.5 / A.13).
// Uses /api/responder/* only (admins also get the admin-only buttons).
(function () {
  const app = document.getElementById("app");
  const errEl = document.getElementById("err");
  let role = null;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const when = (iso) => { if (!iso) return ""; const t = Date.parse(String(iso).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? "" : "Z")); return Number.isFinite(t) ? new Date(t).toLocaleString("en-US", { timeZone: "America/Denver", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " MT" : String(iso); };
  async function api(path, opts) {
    opts = opts || {};
    const res = await fetch(path, { method: opts.method || "GET", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || ("Error " + res.status)); e.status = res.status; throw e; }
    return data;
  }
  function showErr(e) { errEl.textContent = e ? (e.message || String(e)) : ""; }

  async function list() {
    showErr(null);
    const r = await api("/api/responder/cases");
    role = r.role;
    const rows = r.cases.map((c) => `<div class="card"><a href="#case-${c.id}"><strong>#${c.id}</strong></a> · @${esc(c.target.username)} <span class="muted">id ${c.target.id}</span>
      <span class="chip${c.priority ? " hi" : ""}">${esc(c.state)}</span>${c.priority ? '<span class="chip hi">High priority</span>' : ""}
      <div class="muted">Opened ${esc(when(c.openedAt))} (${esc(c.source)}) · ${c.recipientCount} people messaged or matched${c.fraudBanInitiatedAt ? " · notice deadline " + esc(when(c.noticeDeadlineAt)) : ""}</div></div>`).join("");
    app.innerHTML = `<p class="muted">Signed in as ${esc(role)}.</p>${rows || '<p class="muted">No cases.</p>'}`;
  }

  async function detail(id) {
    showErr(null);
    const r = await api("/api/responder/cases/" + id);
    role = r.role;
    const c = r.case;
    const p = c.profile || {};
    const active = c.state === "open" || c.state === "held";
    const reports = (c.reports || []).map((rp) => `<div class="card"><strong>Report #${rp.id}</strong> · ${esc(rp.reason)} <span class="muted">by @${esc(rp.reporter.username)} · ${esc(when(rp.createdAt))}</span>
      ${rp.details ? `<p>“${esc(rp.details)}”</p>` : ""}${(rp.messages || []).map((m) => `<div class="msg"><strong>${Number(m.fromId) === Number(c.target.id) ? "@" + esc(c.target.username) : "@" + esc(rp.reporter.username)}</strong> ${esc(m.text || "[" + (m.attachType || "media") + "]")} <span class="muted">${esc(when(m.at))}</span></div>`).join("")}</div>`).join("");
    const notices = (c.notices || []).map((n) => `<tr><td>@${esc(n.username || n.userId)}</td><td>${esc(n.source)}</td><td>${n.channels.map((x) => esc(x.channel + ": " + x.status + (x.attempts > 1 ? " ×" + x.attempts : ""))).join("<br>")}</td></tr>`).join("");
    const recips = (c.recipients || []).map((x) => `@${esc(x.username || x.userId)} (${esc(x.status === "active" ? x.source : x.status)})`).join(", ");
    const templates = (c.replyTemplates || []).map((t) => `<option value="${esc(t.id)}">${esc(t.id + ": " + t.title + (t.approved ? "" : " (not approved yet)"))}</option>`).join("");
    const admin = role === "admin";
    app.innerHTML = `<p><a href="#">‹ All cases</a></p>
      <div class="card"><h2 style="margin-top:0">Case #${c.id} · @${esc(c.target.username)} <span class="chip">${esc(c.state)}</span></h2>
        <div class="muted">Opened ${esc(when(c.openedAt))} (${esc(c.source)})${c.holdAt && !c.holdLiftedAt ? " · on hold since " + esc(when(c.holdAt)) : ""}${c.fraudBanInitiatedAt ? " · fraud ban " + esc(when(c.fraudBanInitiatedAt)) + " · notice deadline " + esc(when(c.noticeDeadlineAt)) : ""}${c.leDelayUntil ? " · law-enforcement delay until " + esc(when(c.leDelayUntil)) : ""}</div>
        <p><strong>${esc(p.name || "")}</strong> ${p.deleted ? "(deleted account)" : ""} ${p.age ? "· " + esc(p.age) : ""}</p>${p.bio ? `<p>${esc(p.bio)}</p>` : ""}
        <div class="muted">Decision: ${esc(c.decision || "none yet")} ${c.decisionNote ? "· " + esc(c.decisionNote) : ""}</div></div>
      <h2>Reports and messages</h2>${reports || '<p class="muted">No reports linked.</p>'}
      <h2>Actions</h2>
      <div class="card">
        <button type="button" class="ghost" data-a="preserve">Preserve evidence</button>
        ${active ? `<button type="button" class="ghost" data-a="hold-on">Place hold</button><button type="button" class="ghost" data-a="hold-off">Lift hold</button>` : ""}
        <textarea id="note" rows="2" placeholder="Note: one or two sentences of why (required for a decision)"></textarea>
        ${active ? `<p><strong>Is this a ban because of a significant risk the member will get money from another member by fraud?</strong></p>
        <button type="button" class="danger" data-a="fraud_ban">Yes: fraud ban (starts the 24-hour notice clock)</button>
        <button type="button" data-a="ordinary_ban">No: ordinary ban</button>
        <button type="button" class="ghost" data-a="reject">Reject (no violation)</button>` : ""}
      </div>
      <h2>Notices</h2>
      <div class="card"><div class="muted">${c.recipientCount} on the frozen list: ${recips || "none"}</div>
        ${notices ? `<table><tr><th>Member</th><th>Source</th><th>Delivery</th></tr>${notices}</table>` : '<p class="muted">No notices yet (they go out only after a fraud ban).</p>'}
        ${c.fraudBanInitiatedAt ? `<button type="button" class="ghost" data-a="resend">Resend failed</button>
        <textarea id="ext" rows="2" placeholder="Why the circumstances require up to 3 days (required)"></textarea><button type="button" class="ghost" data-a="extend">Extend to 3 days</button>` : ""}
      </div>
      <h2>Reply to an affected member</h2>
      <div class="card"><input id="rid" placeholder="Member id from the list above" /><select id="tpl">${templates}</select>
        <button type="button" class="ghost" data-a="reply">Send approved reply</button><div class="muted">Approved templates only; no free text.</div></div>
      ${admin ? `<h2>Admin only</h2><div class="card">
        <input id="le-until" placeholder="Law-enforcement delay until (e.g. 2026-12-20T17:00:00-07:00)" /><input id="le-note" placeholder="Who asked and why" /><button type="button" class="ghost" data-a="le">Set law-enforcement delay</button>
        <button type="button" class="ghost" data-a="police-on">Police hold</button><button type="button" class="ghost" data-a="police-off">Clear police hold</button>
        <button type="button" class="ghost" data-a="close">Close case</button></div>
        <h2>Audit log</h2><div class="card">${(c.events || []).map((e) => `<div class="msg"><span class="muted">${esc(when(e.at))}</span> ${esc(e.event)} <span class="muted">${esc(e.role)}${e.actorId ? " " + esc(e.actorId) : ""}</span></div>`).join("")}</div>` : ""}`;
    app.querySelectorAll("button[data-a]").forEach((b) => b.addEventListener("click", () => act(c, b.getAttribute("data-a")).catch(showErr)));
  }

  async function act(c, a) {
    const note = (document.getElementById("note") || {}).value || "";
    const base = "/api/responder/cases/" + c.id;
    if (a === "preserve") await api(base + "/preserve", { method: "POST" });
    else if (a === "hold-on") { if (!confirm("Place a protective hold? The account is hidden and can't message anyone. No notices are sent.")) return; await api(base + "/hold", { method: "POST", body: { on: true, note } }); }
    else if (a === "hold-off") await api(base + "/hold", { method: "POST", body: { on: false, note } });
    else if (a === "fraud_ban" || a === "ordinary_ban") {
      const fraud = a === "fraud_ban";
      if (!confirm(fraud ? "Record a FRAUD ban? Everyone who messaged or matched with this account gets a fraud notice within 24 hours." : "Record an ordinary ban (not fraud)?")) return;
      await api(base + "/decision", { method: "POST", body: { decision: a, fraudRisk: fraud, note } });
    } else if (a === "reject") { if (!confirm("Reject the reports?")) return; await api(base + "/decision", { method: "POST", body: { decision: "reject", note } }); }
    else if (a === "resend") await api(base + "/notices/resend", { method: "POST" });
    else if (a === "extend") await api(base + "/extend-notice", { method: "POST", body: { reason: document.getElementById("ext").value } });
    else if (a === "reply") await api(base + "/reply", { method: "POST", body: { recipientId: Number(document.getElementById("rid").value), template: document.getElementById("tpl").value } });
    else if (a === "le") await api("/api/admin/cases/" + c.id + "/le-delay", { method: "POST", body: { until: document.getElementById("le-until").value, note: document.getElementById("le-note").value } });
    else if (a === "police-on" || a === "police-off") await api("/api/admin/fraud-cases/" + c.id + "/police-hold", { method: "POST", body: { on: a === "police-on" } });
    else if (a === "close") { const n = prompt("One-line outcome:"); if (n == null) return; await api("/api/admin/fraud-cases/" + c.id + "/close", { method: "POST", body: { note: n } }); }
    await detail(c.id);
  }

  async function route() {
    const m = /^#case-(\d+)$/.exec(location.hash || "");
    try { if (m) await detail(Number(m[1])); else await list(); }
    catch (e) { if (e.status === 401 || e.status === 404) app.innerHTML = '<p class="muted">Sign in to Raveheart with an admin or responder account, then reload. <a href="/">Open Raveheart</a></p>'; showErr(e.status === 404 || e.status === 401 ? null : e); }
  }
  window.addEventListener("hashchange", route);
  route();
})();
