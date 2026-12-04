/* Raveheart app-open intro (nav v2 only). A dark stage, sweeping lasers, smoke,
   opening on the flash and the bass drop, then the heart logo fades in. About 2 seconds, plays on every app open, can't be skipped.
   The sound is synthesized here with Web Audio (original, no samples). If the browser or app
   doesn't allow audio to start without a tap, the visuals still play and the sound is skipped.
   app.js calls KandiIntro.play() once the nav v2 gate is known. */
(function () {
  "use strict";
  const DURATION_MS = 2000;
  const DROP_S = 0; // the drop hits with the opening flash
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

  // ---- Sound: a sub-bass drop on the opening flash. All synthesized, original. ----
  // Works on any BaseAudioContext (real or offline) so it can be tested and rendered offline.
  function noiseBuffer(ctx, seconds) {
    const n = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let seed = 1337;
    for (let i = 0; i < n; i++) { seed = (seed * 1664525 + 1013904223) >>> 0; d[i] = (seed / 4294967296) * 2 - 1; }
    return buf;
  }
  function buildSound(ctx, dest, t0) {
    const T = t0 == null ? ctx.currentTime + 0.02 : t0;
    const D = T + DROP_S;
    const master = ctx.createGain();
    master.gain.value = 0.87;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.knee.value = 8; comp.ratio.value = 10; comp.attack.value = 0.003; comp.release.value = 0.18;
    comp.connect(master); master.connect(dest || ctx.destination);
    const env = (g, at, peak, rise, endAt) => {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(peak, at + rise);
      g.gain.exponentialRampToValueAtTime(0.0001, endAt);
    };
    // Drop: sub sine falling from 150Hz to 48Hz, a gritty growl for small speakers, a short impact hiss.
    const sub = ctx.createOscillator(); sub.type = "sine";
    sub.frequency.setValueAtTime(150, D); sub.frequency.exponentialRampToValueAtTime(48, D + 0.14);
    const sg = ctx.createGain(); env(sg, D, 0.8, 0.006, D + 0.95);
    sub.connect(sg); sg.connect(comp); sub.start(D); sub.stop(D + 1);
    const gr = ctx.createOscillator(); gr.type = "sawtooth";
    gr.frequency.setValueAtTime(110, D); gr.frequency.exponentialRampToValueAtTime(55, D + 0.2);
    const ws = ctx.createWaveShaper();
    const curve = new Float32Array(257);
    for (let i = 0; i < 257; i++) { const x = (i / 128) - 1; curve[i] = Math.tanh(x * 3.2); }
    ws.curve = curve;
    const glp = ctx.createBiquadFilter(); glp.type = "lowpass"; glp.Q.value = 6;
    glp.frequency.setValueAtTime(2200, D); glp.frequency.exponentialRampToValueAtTime(240, D + 0.55);
    const gg = ctx.createGain(); env(gg, D, 0.34, 0.008, D + 0.6);
    gr.connect(ws); ws.connect(glp); glp.connect(gg); gg.connect(comp); gr.start(D); gr.stop(D + 0.7);
    const hit = ctx.createBufferSource(); hit.buffer = noiseBuffer(ctx, 0.3);
    const hlp = ctx.createBiquadFilter(); hlp.type = "lowpass";
    hlp.frequency.setValueAtTime(5000, D); hlp.frequency.exponentialRampToValueAtTime(200, D + 0.28);
    const hg = ctx.createGain(); env(hg, D, 0.4, 0.004, D + 0.3);
    hit.connect(hlp); hlp.connect(hg); hg.connect(comp); hit.start(D); hit.stop(D + 0.3);
    return comp;
  }

  function playSound() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      try { const p = ctx.resume && ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (_) {}
      buildSound(ctx, ctx.destination);
      // If the context never started (no tap yet in a browser), don't leave it armed to play late on the next tap.
      setTimeout(function () { if (ctx.state !== "running") { try { ctx.close(); } catch (_) {} } }, 250);
      setTimeout(function () { try { ctx.close(); } catch (_) {} }, DURATION_MS + 1200);
    } catch (_) { /* no sound is fine */ }
  }

  let played = false;
  function play() {
    if (played || root() || !document.body) return false;
    played = true;
    window.__kandiIntroPlayed = true;
    const el = buildDom();
    document.body.appendChild(el);
    playSound();
    setTimeout(function () { const r = root(); if (r && r.parentNode) r.parentNode.removeChild(r); }, DURATION_MS);
    return true;
  }

  window.KandiIntro = { play, buildSound, DURATION_MS, DROP_S };
})();
