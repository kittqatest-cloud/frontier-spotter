"use strict";
// The curve as a bundle of strings on a canvas. The bundle follows the record line, opens into the
// forecast corridor, ties a knot at the picked event and rings when plucked.
const PALETTES = {
  sunset: { name: "Закат", light: ["#3a1c8c", "#c2185b", "#ff4b1f", "#ff9a00"], dark: ["#8a7bff", "#ff4f93", "#ff6a3d", "#ffc23d"], acc: ["#c2185b", "#ff7a9f"], tint: ["#f6e5dc", "#33282f"] },
  fire: { name: "Огонь", light: ["#0d0d0d", "#8f1402", "#e82c07", "#ff5a1f"], dark: ["#ffe9e2", "#ff9a7a", "#ff4a22", "#ff7a3d"], acc: ["#d12805", "#ff7350"], tint: ["#f7e3d9", "#33292a"] },
  ocean: { name: "Океан", light: ["#062b4f", "#0077b6", "#00a896", "#ff6b4a"], dark: ["#7cc4ff", "#2ea8ff", "#2fe0c0", "#ff8a6b"], acc: ["#006a9e", "#5cc8ff"], tint: ["#e2ede8", "#243039"] },
  spectrum: { name: "Спектр", across: true, light: ["#e4002b", "#ff7a00", "#e0b000", "#00a35c", "#0a84d6", "#6a3fd6"], dark: ["#ff4766", "#ff9838", "#ffd23b", "#2fd88a", "#46aeff", "#a484ff"], acc: ["#0a5fb4", "#7db8ff"], tint: ["#efebe2", "#2a2b33"] },
  neon: { name: "Неон", light: ["#19e3ff", "#4d7dff", "#ff3d9a", "#ffe14d"], dark: ["#19e3ff", "#4d7dff", "#ff3d9a", "#ffe14d"], acc: ["#c2185b", "#ff7dc0"], tint: ["#f0eadf", "#282a32"] },
};
const LABS = [
  { name: "OpenAI", org: /OpenAI/, model: /^(gpt|davinci|o\d)/i, c: ["#0b8f6a", "#22c08e"] },
  { name: "Google", org: /Google|DeepMind/, model: /^gemini/i, c: ["#2a6fe8", "#4f94ff"] },
  { name: "Anthropic", org: /Anthropic/, model: /^claude/i, c: ["#d4622a", "#f5854a"] },
  { name: "Meta", org: /\bMeta\b|Facebook/, model: /^llama/i, c: ["#8a3fd1", "#b07cf5"] },
  { name: "xAI", org: /xAI/, model: /^grok/i, c: ["#a67c00", "#e0b52e"] },
  { name: "Китай", org: /DeepSeek|Alibaba|Moonshot|Zhipu|Z\.ai|ByteDance|Tencent|Baidu|MiniMax|Huawei|01\.AI|StepFun|Xiaomi|Tsinghua/, model: /^(deepseek|qwen|kimi)/i, c: ["#0a8fa3", "#35d6e6"] },
];

function makeThreads(cv, on) {
  const c = cv.getContext("2d"), TAU = Math.PI * 2, N = 200;
  const still = matchMedia("(prefers-reduced-motion: reduce)"), night = matchMedia("(prefers-color-scheme: dark)");
  const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const rnd = (i) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
  const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
  // three changes move instead of jumping: morph (metric or period), mix (one rope <-> lab lines), dye (palette)
  let G = null, from = null, was = null, morph = 0, mix = 0, dye = 1, dyeWas = null, opt = {}, W = 0, H = 0, B, L, col = {}, dark = false;
  let P = 1, playing = 0, T = 0, raf = 0, prev = 0, seen = true, busy = 0, year = 0, waves = [], rung = 0, dim = LABS.map(() => 1);
  const mouse = { x: -999, y: -999 };

  // ---------- geometry: u is time 0..1, h is height 0..1 ----------
  const time = (s) => new Date(s + "T00:00:00").getTime();
  function at(arr, t, k = 1) {
    if (t <= arr[0][0]) return arr[0][k];
    for (let i = 1; i < arr.length; i++) if (t <= arr[i][0]) return lerp(arr[i - 1][k], arr[i][k], (t - arr[i - 1][0]) / (arr[i][0] - arr[i - 1][0] || 1));
    return arr.at(-1)[k];
  }
  function records(list, g) {
    let top = -Infinity;
    const out = [];
    for (const p of list) { const v = g(p.v); if (v > top) { top = v; out.push([time(p.d), v]); } }
    return out;
  }
  function smoother(rec, first, last, win) {
    return (t) => { let s = 0, w = 0; for (let j = -4; j <= 4; j++) { const k = Math.exp((-j * j) / 6); s += at(rec, clamp(t + (j * win) / 4, first, last)) * k; w += k; } return s / w; };
  }
  function prep(o) {
    const g = o.linear ? (v) => v : Math.log10;
    const all = o.points.filter((p) => p.v > 0).sort((p, q) => (p.d < q.d ? -1 : 1));
    const start = Math.max(o.start, +all[0].d.slice(0, 4)), a = new Date(start, 0, 1).getTime();
    const line = o.line.map((p) => [time(p.d), g(p.v), g(p.lo), g(p.hi)]), b = line.at(-1)[0], U = (t) => (t - a) / (b - a);
    const rec = records(all, g), last = time(o.last.d), first = Math.max(a, rec[0][0]), win = (b - a) / 60;
    const smooth = smoother(rec, first, last, win), join = smooth(last) - at(line, last), S = [];
    for (let i = 0; i <= N; i++) {
      const t = lerp(first, b, i / N), fut = t > last, ramp = fut ? 1 - Math.exp(-(t - last) / 6e9) : 0; // the corridor opens gradually
      const v = fut ? at(line, t) + join * Math.exp(-(t - last) / 1.5e10) : smooth(t);
      S.push({ u: U(t), v, lo: fut ? lerp(v, Math.min(v, at(line, t, 2)), ramp) : v, hi: fut ? lerp(v, Math.max(v, at(line, t, 3)), ramp) : v });
    }
    const vis = all.filter((p) => time(p.d) >= a), min = Math.min(S[0].v, ...vis.map((p) => g(p.v))), end = S.at(-1), max = end.v + 0.6 * (end.hi - end.v);
    const h = (v) => (v - min) / (max - min);
    const labs = LABS.map((lab, i) => {
      const own = all.filter((p) => (p.o ? lab.org.test(p.o) : lab.model.test(p.n)));
      if (own.length < 2) return null;
      const r = records(own, g), s0 = Math.max(a, r[0][0]), s1 = time(own.at(-1).d);
      if (s1 <= s0 || s1 < a) return null;
      const f = smoother(r, s0, s1, win), pts = [], M = 240; // u, h, shift in px (set by weave)
      for (let j = 0; j <= M; j++) { const t = lerp(a, s1, j / M); if (t >= s0) pts.push([U(t), h(f(t)), 0]); }
      let top = -Infinity;
      const best = new Set(own.filter((p) => { const up = p.v > top; if (up) top = p.v; return up; }));
      return { i, name: lab.name, pts, best };
    }).filter(Boolean);
    return {
      a, b, start, U, last: U(last), labs,
      S: S.map((s) => ({ u: s.u, h: h(s.v), a: h(s.lo), b: h(s.hi) })),
      pts: vis.map((p) => ({ p, u: U(time(p.d)), h: h(g(p.v)), lab: LABS.findIndex((l) => (p.o ? l.org.test(p.o) : l.model.test(p.n))) })),
      ev: o.events.filter((e) => time(e.date) >= a).map((e) => ({ e, u: U(time(e.date)), row: o.cats.findIndex((k) => k[0] === e.cat) })),
      rel: o.releases.filter((p) => time(p.d) >= a).map((p) => ({ p, u: U(time(p.d)) })),
      ticks: o.ticks(min, max).map(([v, l]) => [h(g(v)), l]).filter((x) => x[0] >= 0.02 && x[0] <= 0.99),
      inv: (x) => { const v = lerp(min, max, x); return o.linear ? v : 10 ** v; },
    };
  }
  // Lab lines never lie on top of each other: the leader keeps its place, the rest move down to leave a gap.
  function weave() {
    const gap = W < 640 ? 7 : 11, steps = 240, y = (p) => (1 - p[1]) * B.h, labs = G.labs;
    const raw = labs.map(() => new Array(steps + 1).fill(0));
    const pos = (l, u) => (u < l.pts[0][0] || u > l.pts.at(-1)[0] ? null : at(l.pts.map((p) => [p[0], y(p)]), u));
    for (let j = 0; j <= steps; j++) {
      const row = labs.map((l, n) => [n, pos(l, j / steps)]).filter((q) => q[1] != null).sort((p, q) => p[1] - q[1]);
      let low = -Infinity;
      for (const [n, v] of row) { const to = Math.max(v, low + gap); raw[n][j] = to - v; low = to; }
    }
    labs.forEach((l, n) => l.pts.forEach((p) => { // smoothed, so a change of order is a crossing and not a step
      const c0 = p[0] * steps; let sum = 0, w = 0;
      for (let k = -7; k <= 7; k++) { const j = Math.round(c0 + k); if (j / steps < l.pts[0][0] || j / steps > l.pts.at(-1)[0]) continue; const e = Math.exp((-k * k) / 18); sum += raw[n][j] * e; w += e; }
      p[2] = w ? sum / w : 0;
    }));
  }
  // shape on screen: while morphing, between the old curve and the new one
  function shape() {
    if (!from || morph >= 1) return G.S;
    const k = ease(morph);
    return G.S.map((s, i) => { const f = from[i]; return { u: lerp(f.u, s.u, k), h: lerp(f.h, s.h, k), a: lerp(f.a, s.a, k), b: lerp(f.b, s.b, k) }; });
  }
  const byName = (g) => g.index || (g.index = new Map(g.pts.map((p) => [p.p.n, p])));
  // a lab line on its way from the old scale to the new one, both read at the same share of their length
  function labPts(l) {
    const old = was && morph < 1 && was.labs.find((q) => q.i === l.i);
    if (!old) return l.pts;
    const k = ease(morph), M = 120, read = (a, f) => { const x = f * (a.length - 1), i = Math.min(a.length - 2, Math.floor(x)); return a[i].map((v, n) => lerp(v, a[i + 1][n], x - i)); };
    if (!l.way || l.wayAt !== morph) { l.wayAt = morph; l.way = Array.from({ length: M + 1 }, (_, i) => { const a = read(old.pts, i / M), b = read(l.pts, i / M); return a.map((v, n) => lerp(v, b[n], k)); }); }
    return l.way;
  }
  const X = (u) => B.x + u * B.w, Y = (h) => B.y + (1 - h) * B.h;
  const curve = (S, u) => { const i = clamp(((u - S[0].u) / (S[N].u - S[0].u)) * N, 0, N), j = Math.min(N - 1, Math.floor(i)); return lerp(S[j].h, S[j + 1].h, i - j); };
  const disc = (x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, TAU); };
  // The same letter forms as in style.css: Sofia Sans is Bulgarian by default
  const usual = "lang" in c, sans = () => usual || document.documentElement.lang !== "uk" ? "Sofia Sans" : "Fira Sans";
  const font = (px, w = 500) => { if (usual) c.lang = "ru"; return `${w} ${px}px "${sans()}", system-ui, sans-serif`; };
  function label(t, x, y, color, align = "left") {
    c.textAlign = align; c.lineJoin = "round"; c.lineWidth = 4; c.strokeStyle = col.bg; c.strokeText(t, x, y); c.fillStyle = color; c.fillText(t, x, y);
  }

  // ---------- drawing ----------
  function draw() {
    const S = shape(), small = W < 640, low = B.y + B.h, byLab = opt.mode === "labs", un = ease(mix), fade = was && morph < 1 ? ease(morph) : 1;
    c.setTransform(cv.width / W, 0, 0, cv.height / H, 0, 0);
    c.clearRect(0, 0, W, H);
    const yr = new Date(lerp(G.a, G.b, P)).getFullYear(); // big year: a counter while the curve is drawn, gone afterwards
    c.globalAlpha = year * (dark ? 0.16 : 0.09); c.fillStyle = col.acc; c.textAlign = "right"; c.font = `800 ${Math.min(W * 0.34, B.h * 0.95)}px "Sofia Sans Extra Condensed", sans-serif`;
    c.fillText(yr, B.x + B.w, low - 6);
    c.globalAlpha = 1; c.font = font(14);
    if (was && morph < 1) for (const [h, t] of was.ticks) { c.globalAlpha = 1 - ease(Math.min(1, morph * 2)); c.fillStyle = col.ink2; c.textAlign = "left"; c.fillText(t, small ? 0 : B.x, Y(h) - 6); }
    c.globalAlpha = fade;
    for (const [h, t] of G.ticks) { c.fillStyle = col.line; c.fillRect(small ? 0 : B.x, Y(h), W, 1); c.fillStyle = col.ink2; c.textAlign = "left"; c.fillText(t, small ? 0 : B.x, Y(h) - 6); }
    c.globalAlpha = 1;
    const now = X(G.U(Date.now()));

    // per-sample movement: idle wave, ringing strings, knot at the picked event
    const picked = G.ev.find((e) => e.e.id === opt.picked), seenTo = Math.min(P, S[N].u);
    const ring = S.map((s) => { let r = 0; for (const w of waves) { const age = T - w.t, d = Math.abs(s.u - w.u); if (age > 0) r += w.k * Math.exp(-age * 2.1) * Math.sin(age * 17 - d * 46) * Math.exp(-((d / (0.05 + age * 0.22)) ** 2)); } return r; });
    const knot = S.map((s) => (picked && picked.u <= P ? 1 - 0.9 * Math.exp(-(((s.u - picked.u) / 0.016) ** 2)) : 1));
    const step = small ? 3 : 2, K = small ? 40 : 76, idx = [];
    for (let i = 0; i <= N; i += step) if (S[i].u <= seenTo) idx.push(i);
    if (idx.length > 1) {
      const endU = G.last, rope = (name) => {
        const pal = PALETTES[name], stops = pal[dark ? "dark" : "light"];
        if (pal.across) return { of: (k) => stops[Math.min(stops.length - 1, Math.floor((k / K) * stops.length))], flat: true };
        const g = c.createLinearGradient(X(S[0].u), 0, X(1), 0);
        stops.forEach((q, i) => g.addColorStop(clamp(i === stops.length - 1 ? Math.min(1, endU + 0.03) : (i / (stops.length - 1)) * endU, 0, 1), q));
        return { of: () => g, flat: false };
      };
      const paints = dyeWas && dye < 1 ? [[rope(dyeWas), 1 - ease(dye)], [rope(opt.palette), ease(dye)]] : [[rope(opt.palette), 1]];
      const plain = c.createLinearGradient(B.x, 0, B.x + B.w, 0), none = col.ink.replace("rgb(", "rgba(").replace(")", ", 0)");
      if (mix > 0) {
        const u0 = Math.min(1, ...G.labs.map((l) => l.pts[0][0])), head = u0 > S[0].u + 0.03 ? col.ink : none, z = (u) => clamp(u, 0, 1);
        [[0, head], [z(u0 - 0.03), head], [z(u0 + 0.03), none], [z(endU + 0.004), none], [z(endU + 0.05), col.ink], [1, col.ink]].forEach(([u, v]) => plain.addColorStop(u, v));
      }
      const lines = mix > 0 && mix < 1 ? G.labs.map((l) => { const q = labPts(l); return { l, a: q[0][0], z: q.at(-1)[0], y: idx.map((i) => { const p = at(q, S[i].u), d = at(q, S[i].u, 2); return Y(p) + d; }) }; }) : [];
      for (let k = 0; k < K; k++) {
        const q = (k / (K - 1)) * 2 - 1, aq = Math.abs(q), bend = Math.sign(q) * aq ** 1.35;
        const ys = idx.map((i) => {
          const s = S[i], x = X(s.u), wave = Math.sin(s.u * 11 + k * 0.33 + T * 0.9) * (3 + 7 * s.u) + Math.sin(s.u * 23 - k * 0.2 - T * 1.3) * 2.5;
          let y = Y(s.h) - (bend * (6 + 13 * s.u) - wave * (0.35 + aq)) * knot[i] + ring[i] * Math.cos(k * 0.55);
          y -= (bend > 0 ? (s.b - s.h) * bend : (s.h - s.a) * bend) * B.h;
          if (mouse.x > 0) { const d = (x - mouse.x) / 75, e = (y - mouse.y) / 80; y += Math.exp(-d * d - e * e) * 30 * Math.tanh((y - mouse.y) / 24); }
          return y;
        });
        c.lineWidth = k % 9 === 4 ? 1.9 : 1.15;
        const trace = (y, keep) => { let pen = false; c.beginPath(); idx.forEach((i, n) => { if (keep && !keep(S[i].u)) { pen = false; return; } pen ? c.lineTo(X(S[i].u), y[n]) : c.moveTo(X(S[i].u), y[n]); pen = true; }); c.stroke(); };
        const full = (flat) => (flat ? 0.55 : (dark ? 0.42 : 0.36) + 0.4 * (1 - aq));
        if (mix < 1) {
          // the rope comes undone: every string leaves for the line of its lab, the left end first
          const own = lines.length ? lines[k % lines.length] : null, go = own ? idx.map((i, n) => { const u = S[i].u, inside = clamp(Math.min((u - own.a) / 0.05, (own.z - u) / 0.03) + 1, 0, 1), f = ease(clamp(mix * 1.45 - 0.45 * u, 0, 1)); return lerp(ys[n], own.y[n] + (q * 3), f * inside); }) : ys;
          for (const [p, w] of paints) { c.strokeStyle = p.of(k); c.globalAlpha = full(p.flat) * w * (1 - un); trace(go); }
          if (own) { c.strokeStyle = tone(own.l); c.globalAlpha = 0.5 * Math.sin(Math.PI * Math.min(1, mix)) * dim[own.l.i]; trace(go, (u) => u >= own.a && u <= own.z); }
        }
        if (mix > 0) { c.strokeStyle = plain; c.globalAlpha = (0.16 + 0.16 * (1 - aq)) * un; trace(ys); }
      }
      if (mix > 0.35) ribbons(S, knot, ring, small, ease(clamp((mix - 0.35) / 0.65, 0, 1)));
      c.globalAlpha = 1;
      if (!still.matches) for (let i = 0; i < 14; i++) { // beads run along the strings
        const run = (T * (0.045 + 0.05 * rnd(i)) + rnd(i + 40)) % 1, u = S[0].u + run * (Math.min(P, G.last) - S[0].u);
        if (mix > 0.5) {
          const l = G.labs[i % (G.labs.length || 1)], p = l && l.pts[Math.floor(run * l.pts.length)];
          if (p && p[0] <= P) { c.globalAlpha = dim[l.i]; c.fillStyle = col.ink; disc(X(p[0]), Y(p[1]) + p[2], 1.8); c.fill(); }
          continue;
        }
        c.globalAlpha = 1; c.fillStyle = col.acc; disc(X(u), Y(curve(S, u)) + (rnd(i + 9) - 0.5) * 22 * u, 2.4); c.fill();
      }
    }
    c.globalAlpha = 1;
    // events, releases and years below the plot, on the same time axis
    c.font = font(14); c.fillStyle = col.line; c.fillRect(0, low, W, 1);
    const step2 = Math.max(1, Math.ceil((new Date(G.b).getFullYear() - G.start) / (B.w / 58)));
    for (let q = G.start; q <= new Date(G.b).getFullYear(); q += step2) { const x = X(G.U(new Date(q, 0, 1).getTime())); if (x < W - 34) { c.fillStyle = col.ink2; c.textAlign = "left"; c.fillText(q, x, low + 21); } }
    opt.lanes.forEach((t, i) => { c.fillStyle = col.ink2; c.textAlign = "left"; c.fillText(t, 0, small ? L.y(i) - 14 : L.y(i) + 5); });
    c.globalAlpha = fade;
    for (const r of G.rel) if (r.u <= P) { r.x = X(r.u); c.globalAlpha = fade * (r.p.f ? 0.9 : 0.25); c.fillStyle = col.ink; c.fillRect(r.x, L.y(0) - 8, 1, 16); }
    const used = [];
    for (const e of G.ev) {
      if (e.u > P) { e.x = null; continue; }
      const x = Math.min(X(e.u), W - 6), y = L.y(e.row + 1), sel = e === picked, pre = used[e.row] || {}, dy = x - (pre.x ?? -99) < 9 ? (pre.dy === 5 ? -5 : 5) : 0;
      used[e.row] = { x, dy }; e.x = x; e.y = y + dy;
      c.globalAlpha = fade * (sel ? lerp(1, 0.6, un) : 0.13 * (1 - un)); c.fillStyle = sel ? col.acc : col.ink; c.fillRect(x - (sel ? 1 : 0.5), Y(curve(S, e.u)), sel ? 2 : 1, e.y - Y(curve(S, e.u)));
      c.globalAlpha = fade; disc(x, e.y, sel ? 7 : 4.2); c.fillStyle = sel ? col.acc : e.e.status === "confirmed" ? col.ink : col.bg; c.fill(); c.strokeStyle = sel ? col.acc : col.ink; c.lineWidth = 1.5; c.stroke();
    }
    if (was && morph < 1) { const here = byName(G); c.fillStyle = col.ink; for (const p of was.pts) if (!here.has(p.p.n) && p.u <= P) { c.globalAlpha = (1 - ease(Math.min(1, morph * 1.6))) * (p.p.f ? 0.9 : 0.2); disc(X(p.u), Y(p.h), p.p.f ? 3.4 : 2); c.fill(); } }
    for (const p of G.pts) {
      if (p.u > P) { p.x = null; continue; }
      const old = was && morph < 1 ? byName(was).get(p.p.n) : null, k = ease(morph), show = old ? 1 : fade;
      const l = mix > 0 ? G.labs.find((q) => q.i === p.lab) : null, top = l && l.best.has(p.p), r0 = p.p.f ? (small ? 3 : 3.8) : 2, r1 = top ? (small ? 2.6 : 3.4) : p.p.f && !l ? 2.6 : 1.7;
      p.x = X(old ? lerp(old.u, p.u, k) : p.u); p.y = Y(old ? lerp(old.h, p.h, k) : p.h) + (top ? at(l.pts, p.u, 2) * un : 0);
      const a0 = p.p.f ? 1 : 0.2, a1 = top ? dim[p.lab] : l ? 0.28 * dim[p.lab] : p.p.f ? 0.4 : 0.14, rad = lerp(r0, r1, un);
      if (mix < 1) { c.globalAlpha = show * a0 * (l ? 1 - un : 1 - un * (1 - a1 / a0)); c.fillStyle = col.ink; disc(p.x, p.y, rad); c.fill(); }
      if (mix > 0 && (l || mix >= 1)) { c.globalAlpha = show * a1 * un; c.fillStyle = l ? LABS[p.lab].c[dark ? 1 : 0] : col.ink; disc(p.x, p.y, rad); c.fill(); }
      const edge = lerp(p.p.f ? 1 : 0, top ? 1 : 0, un);
      if (edge > 0.02) { c.globalAlpha = show * edge; c.strokeStyle = col.bg; c.lineWidth = 1.35; disc(p.x, p.y, rad); c.stroke(); }
    }
    if (small && mix < 1) { c.globalAlpha = fade * (1 - ease(mix)); c.font = font(14); for (const [h, t] of G.ticks) label(t, 0, Y(h) - 6, col.ink2, "left"); c.globalAlpha = 1; } // on a phone the curve runs over the scale
    const mine = opt.model && G.pts.find((p) => p.p.n === opt.model && p.x != null);
    if (mine) { c.globalAlpha = 1; c.strokeStyle = col.acc; c.lineWidth = 2.5; disc(mine.x, mine.y, 10 + Math.sin(T * 4) * 1.5); c.stroke(); }
    c.globalAlpha = fade; c.font = font(14, 600);
    if (P >= 1) {
      label(on.say("сегодня"), now, 14, col.ink2, "center");
      c.fillStyle = col.ink2; for (let y = 20; y < low; y += 7) c.fillRect(now, y, 1, 3);
    }
    const placed = small ? G.ticks.map(([h, t]) => [0, Y(h) - 20, c.measureText(t).width + 4, Y(h) - 2]) : [];
    if (mix > 0.45 && !small && P >= 1) names(S, now, low, ease((mix - 0.45) / 0.55) * fade);
    else if (mix < 1) for (const l of G.labs) l.box = null;
    c.font = font(14, 600);
    if (mix < 0.55) for (const [raw, name] of opt.names) {
      c.globalAlpha = fade * (1 - ease(Math.min(1, mix / 0.55)));
      const p = G.pts.find((q) => q.p.n === raw && q.x != null);
      if (!p) continue;
      const w = c.measureText(name).width, x = Math.max(p.x - 14, B.x + w), y = p.y - (small ? 18 : 30), box = [x - w, y - 14, x, y + 4];
      if (placed.some((o) => !(box[2] < o[0] || box[0] > o[2] || box[3] < o[1] || box[1] > o[3]))) continue;
      placed.push(box); label(name, x, y, col.ink, "right");
    }
    c.globalAlpha = 1;
    if (P < 1 && P > S[0].u) { // the running tip carries date and value
      const h = curve(S, P), x = X(P), y = Y(h), right = x > W * 0.6;
      c.fillStyle = col.acc; disc(x, y, 7); c.fill();
      c.font = `800 ${small ? 30 : 42}px "${sans()} Extra Condensed", sans-serif`; label(opt.format(G.inv(h)), x + (right ? -16 : 16), y - 26, col.acc, right ? "right" : "left");
      c.font = font(14); label(opt.month(lerp(G.a, G.b, P)) + (P > G.last ? ", " + on.say("прогноз") : ""), x + (right ? -16 : 16), y - 8, col.ink2, right ? "right" : "left");
    }
  }

  const tone = (lab) => LABS[lab.i].c[dark ? 1 : 0];
  // each lab is a thin ribbon of its own strings; a gap in the ground colour keeps crossings clean
  function ribbons(S, knot, ring, small, pow) {
    const n = small ? 3 : 5, mid = (n - 1) / 2, near = G.labs.map((l) => [l, l.box && mouse.x > l.box[0] && mouse.x < l.box[2] && mouse.y > l.box[1] && mouse.y < l.box[3] ? 0 : mouse.x > 0 && (mouse.x - B.x) / B.w <= l.pts.at(-1)[0] + 0.01 && (mouse.x - B.x) / B.w >= l.pts[0][0] ? Math.abs(Y(at(l.pts, (mouse.x - B.x) / B.w)) + at(l.pts, (mouse.x - B.x) / B.w, 2) - mouse.y) : 99]).sort((p, q) => p[1] - q[1])[0];
    const hot = near && near[1] < 9 ? near[0] : null;
    for (const l of G.labs) dim[l.i] = still.matches ? (!hot || hot === l ? 1 : 0.16) : lerp(dim[l.i], !hot || hot === l ? 1 : 0.16, 0.14);
    const order = [...G.labs].sort((p, q) => p.pts.at(-1)[1] - q.pts.at(-1)[1]);
    if (hot) order.push(...order.splice(order.indexOf(hot), 1));
    for (const l of order) {
      const line = labPts(l), pts = line.filter((p) => p[0] <= P), last = line.at(-1)[0], first = line[0][0];
      if (pts.length < 2) continue;
      const path = (off) => { c.beginPath(); pts.forEach((p, i) => {
        const j = clamp(Math.round(((p[0] - S[0].u) / (S[N].u - S[0].u)) * N), 0, N), open = Math.min(1, (p[0] - first) / 0.035, (last - p[0]) / 0.02 + 0.15) * knot[j];
        const y = Y(p[1]) + p[2] + ring[j] * 0.55 + (off * 1.45 + Math.sin(p[0] * 19 + off * 1.1 + l.i * 2 + T * 0.9) * 0.9 * Math.abs(off)) * open;
        i ? c.lineTo(X(p[0]), y) : c.moveTo(X(p[0]), y);
      }); };
      c.lineJoin = c.lineCap = "round";
      c.globalAlpha = pow; c.strokeStyle = col.bg; c.lineWidth = small ? 7 : 11; path(0); c.stroke();
      c.strokeStyle = tone(l); c.globalAlpha = pow * (dark ? 0.2 : 0.13) * dim[l.i]; c.lineWidth = small ? 5 : 8; path(0); c.stroke();
      for (let k = 0; k < n; k++) { const off = k - mid; c.globalAlpha = pow * (off ? 0.62 : 1) * dim[l.i]; c.lineWidth = off ? 1 : 2.2; path(off); c.stroke(); }
      c.lineCap = "butt";
    }
  }
  // names stand in one column under the forecast; a dotted tail means there is no newer data for that lab
  function names(S, now, low, pow) {
    const x = now + 34, wide = Math.max(...G.labs.map((l) => c.measureText(on.say(l.name)).width)), step = 21;
    const under = Math.max(...S.filter((s) => X(s.u) >= now && X(s.u) <= x + wide + 6).map((s) => Y(s.a))) + 34;
    const ends = G.labs.map((l) => { const p = labPts(l).at(-1); return { l, x: X(p[0]), y: Y(p[1]) + p[2] }; }).sort((p, q) => p.y - q.y);
    ends.forEach((e, i) => { e.to = Math.max(e.y, i ? ends[i - 1].to + step : under); });
    const over = Math.max(0, ends.length ? ends.at(-1).to - (low - 12) : 0);
    for (const e of ends) {
      const to = e.to - over, turn = Math.max(e.x, now + 3);
      c.strokeStyle = c.fillStyle = tone(e.l); c.globalAlpha = pow * 0.75 * dim[e.l.i]; c.lineWidth = 1.4;
      if (turn - e.x > 14) { c.setLineDash([1.5, 4.5]); c.beginPath(); c.moveTo(e.x + 5, e.y); c.lineTo(turn, e.y); c.stroke(); c.setLineDash([]); }
      c.beginPath(); c.moveTo(turn - e.x > 14 ? turn : e.x, e.y); c.bezierCurveTo(turn + 16, e.y, x - 20, to, x - 6, to); c.stroke();
      c.globalAlpha = pow * Math.max(0.35, dim[e.l.i]); c.textAlign = "left"; label(on.say(e.l.name), x, to + 5, tone(e.l));
      e.l.box = [x - 10, to - 10, x + wide + 8, to + 10];
    }
    c.globalAlpha = 1;
  }

  // ---------- loop ----------
  function pluck(u, k = 16) { if (still.matches) return; waves.push({ u, k, t: T }); waves = waves.slice(-7); busy = T + 2.5; wake(); }
  const goal = () => (opt.mode === "labs" ? 1 : 0);
  function frame(ms) {
    raf = 0;
    if (!G || !B) return;
    const dt = Math.min(0.05, (ms - prev) / 1000 || 0.016), calm = T > busy && !playing && !year && morph >= 1 && dye >= 1 && mix === goal() && mouse.x < 0;
    if (calm && ms - prev < 30 && !still.matches) return wake(); // half rate when nothing happens
    prev = ms;
    if (still.matches) { T = 2; P = 1; playing = 0; year = 0; morph = 1; mix = goal(); dye = 1; } else {
      T += dt;
      year = clamp(year + (playing ? dt * 4 : -dt / 0.9), 0, 1);
      if (morph < 1) { morph = Math.min(1, morph + dt / 1.1); if (morph >= 1) was = null; }
      if (mix !== goal()) mix = goal() ? Math.min(1, mix + dt / 1.3) : Math.max(0, mix - dt / 1.1);
      if (dye < 1) { dye = Math.min(1, dye + dt / 0.6); colors(); }
      if (playing) {
        P = Math.min(1, P + dt / 7);
        for (const p of G.pts) if (p.p.f && p.u > rung && p.u <= P) { rung = p.u + 0.012; pluck(p.u, 9); }
        if (P >= 1) { playing = 0; on.play(false); }
      }
      if (T > busy + 5 && !playing) pluck(rnd(Math.floor(T)) * G.last, 8); // a string rings now and then
      waves = waves.filter((w) => T - w.t < 2.5);
    }
    draw();
    if (!still.matches) wake();
  }
  function wake() { if (!raf && G && seen && !document.hidden) raf = requestAnimationFrame(frame); }
  function colors() {
    const probe = cv.parentElement, was = probe.style.color, read = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
    col = { bg: read("--bg"), ink: read("--ink"), ink2: read("--ink2"), line: read("--line"), acc: read("--acc") };
    probe.style.color = was;
    const [r, g, b] = col.bg.match(/[\d.]+/g).map(Number); dark = r + g + b < 380;
    wake();
  }
  document.documentElement.addEventListener("transitionend", (ev) => { if (ev.target === document.documentElement && G) colors(); }); // --acc fades for .6s, the first reading is still the old colour
  function size() {
    W = cv.parentElement.clientWidth;
    if (!W) return;
    const small = W < 640, ph = small ? 300 : clamp(innerHeight * 0.5, 320, 500), gap = small ? 42 : 27, n = opt.lanes.length;
    B = { x: small ? 0 : 104, y: small ? 40 : 34, w: W - (small ? 4 : 108), h: ph };
    L = { gap, y: (i) => B.y + ph + 34 + (small ? 30 : 14) + i * gap };
    H = L.y(n - 1) + 18;
    const k = Math.min(2, devicePixelRatio || 1);
    cv.style.height = H + "px"; cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    cv.parentElement.toggleAttribute("data-small", small);
    if (G) { weave(); cancelAnimationFrame(raf); raf = 0; prev = 0; if (P >= 1 || !playing) { draw(); } wake(); }
  }

  // ---------- pointer ----------
  const place = (ev) => { const r = cv.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };
  function find(x, y) {
    let best = null, bd = touch ? 26 : 16;
    for (const e of G.ev) if (e.x != null) { const d = Math.hypot(e.x - x, e.y - y) - 5; if (d < bd) { bd = d; best = { e: e.e, u: e.u }; } }
    for (const p of G.pts) if (p.x != null) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = { p: p.p, u: p.u }; } }
    if (!best && Math.abs(y - L.y(0)) < 12) for (const r of G.rel) if (r.x != null) { const d = Math.abs(r.x - x); if (d < bd) { bd = d; best = { r: r.p, u: r.u }; } }
    if (opt.mode === "labs" && G.labs.some((l) => l.box && x > l.box[0] && x < l.box[2] && y > l.box[1] && y < l.box[3])) return best; // a lab name only lights its line up
    if (!best && y < B.y + B.h && y > B.y && (x - B.x) / B.w > G.last && P >= 1) best = { future: new Date(lerp(G.a, G.b, clamp((x - B.x) / B.w, 0, 1))) };
    return best;
  }
  let touch = false;
  cv.addEventListener("pointerdown", (ev) => { touch = ev.pointerType !== "mouse"; });
  cv.addEventListener("pointermove", (ev) => { if (!G) return; const [x, y] = place(ev); if (ev.pointerType === "mouse") { mouse.x = y < B.y + B.h + 20 ? x : -999; mouse.y = y; } const hit = find(x, y); cv.style.cursor = hit && (hit.e || hit.p || hit.r) ? "pointer" : ""; on.hover(ev, hit); wake(); });
  cv.addEventListener("pointerleave", () => { mouse.x = mouse.y = -999; on.hover(null, null); });
  cv.addEventListener("click", (ev) => { if (!G) return; const [x, y] = place(ev), hit = find(x, y); on.hover(ev, hit); if (hit && hit.e) on.pick(hit.e.id); else if (hit && (hit.p || hit.r)) on.model(hit.p || hit.r, ev.clientX, ev.clientY); else if (y < B.y + B.h) pluck((x - B.x) / B.w, 24); });
  document.addEventListener("visibilitychange", () => { prev = 0; wake(); });
  still.addEventListener("change", wake); night.addEventListener("change", colors);
  const io = new IntersectionObserver((l) => { seen = l[0].isIntersecting; prev = 0; wake(); }); io.observe(cv);
  const mo = new MutationObserver(colors); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  document.fonts.ready.then(wake);

  return {
    set(o) { const old = G ? shape() : null, same = G && opt.key === o.key, last = G; opt = { ...opt, ...o }; G = prep(opt); if (!last) mix = goal(); if (old && !same) { from = old; was = last; morph = 0; } else if (!same || morph >= 1) { from = was = null; morph = 1; } size(); colors(); },
    look(o) { if (opt.palette && o.palette && o.palette !== opt.palette) { dyeWas = opt.palette; dye = 0; } opt = { ...opt, ...o }; colors(); setTimeout(colors, 700); },
    mark(n) { opt.model = n; wake(); },
    pick(id) { opt.picked = id; const e = G && G.ev.find((q) => q.e.id === id); if (e) pluck(e.u, 12); wake(); },
    play() { if (still.matches) return; P = 0; rung = 0; playing = 1; waves = []; on.play(true); wake(); },
    start: () => (G ? G.start : opt.start), size,
  };
}
