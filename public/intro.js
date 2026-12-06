/* Raveheart app-open intro (nav v2 only). A dark stage, sweeping lasers, smoke,
   opening on the flash, then the heart logo fades in. About 2 seconds, plays on every app open, can't be skipped, silent.
   app.js calls KandiIntro.play() once the nav v2 gate is known. */
(function () {
  "use strict";
  const DURATION_MS = 2000;
  // Orange (#ff5c00) is the prominent laser color; the rest are the brand genre colors.
  const O = "255,92,0", M = "255,61,154", V = "180,74,255", C = "46,240,255", A = "255,138,26";
  // x (% across), start / middle / end angles (deg), color, top-hung?
  const BEAMS = [
    [8, -24, 18, 52, O], [22, -10, 40, 14, V], [36, -50, -14, 28, O], [50, 0, -34, 30, C],
    [50, 0, 34, -30, O], [64, 50, 14, -28, O], [78, 10, -40, -14, M], [92, 24, -18, -52, O],
    [18, 60, 24, -20, A, 1], [50, -40, 0, 40, O, 1], [82, -60, -24, 20, V, 1],
  ];
  const root = () => document.getElementById("rh-intro");

  function buildDom() {
    const el = document.createElement("div");
    el.id = "rh-intro";
    el.setAttribute("aria-hidden", "true");
    let beams = "";
    BEAMS.forEach((b) => {
      beams += `<i class="ri-beam${b[5] ? " top" : ""}" style="--x:${b[0]}%;--a0:${b[1]}deg;--am:${b[2]}deg;--a1:${b[3]}deg;--rgb:${b[4]}"></i>`;
    });
    el.innerHTML = `<div class="ri-stage"><div class="ri-haze h1"></div><div class="ri-haze h2"></div><div class="ri-haze h3"></div>`
      + `<div class="ri-beams">${beams}</div><div class="ri-burst"></div><div class="ri-flash"></div>`
      + `<div class="ri-mark"><img src="/icons/icon-512.png" alt="" width="512" height="512"></div></div>`;
    return el;
  }

  let played = false;
  function play() {
    if (played || root() || !document.body) return false;
    played = true;
    window.__kandiIntroPlayed = true;
    const el = buildDom();
    document.body.appendChild(el);
    setTimeout(function () { const r = root(); if (r && r.parentNode) r.parentNode.removeChild(r); }, DURATION_MS);
    return true;
  }

  window.KandiIntro = { play, DURATION_MS };
})();
