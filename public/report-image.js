// Public TAKE IT DOWN request form (/report-image). No account needed.
(function () {
  "use strict";
  var form = document.getElementById("td-form");
  if (!form) return;
  var params = new URLSearchParams(location.search);
  var ref = params.get("ref");
  if (ref) document.getElementById("td-ref").value = ref.slice(0, 500);
  var err = document.getElementById("td-err");
  var btn = document.getElementById("td-submit");
  function showErr(msg, field) {
    err.textContent = msg; err.hidden = false;
    var el = field && form.querySelector('[name="' + field + '"]');
    if (el && el.focus) el.focus();
  }
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    err.hidden = true;
    var fd = new FormData(form);
    var shot = document.getElementById("td-shot");
    if (!(shot.files && shot.files.length)) fd.delete("screenshot");
    if (!document.getElementById("td-attest").checked) fd.delete("attest");
    btn.disabled = true; btn.textContent = "Sending…";
    fetch("/api/takedown", { method: "POST", body: fd, credentials: "same-origin" })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        btn.disabled = false; btn.textContent = "Send request";
        if (!res.ok) return showErr(res.d.error || "Something went wrong. Try again.", res.d.field);
        var due = new Date(res.d.deadlineAt);
        var dueText = isNaN(due) ? "within 48 hours" : "by " + due.toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
        document.getElementById("td-ok-text").textContent = "Request #" + res.d.requestId + " is in. We'll remove a valid request " + dueText + ".";
        form.hidden = true;
        document.getElementById("td-ok").hidden = false;
        document.getElementById("td-ok").scrollIntoView({ behavior: "smooth", block: "start" });
      })
      .catch(function () { btn.disabled = false; btn.textContent = "Send request"; showErr("We couldn't reach Raveheart. Check your connection and try again."); });
  });
})();
