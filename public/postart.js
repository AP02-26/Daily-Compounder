// Pictures for X posts, drawn in the browser. Two looks only, both meant to feel like something a person made:
//   chart   a plain printed chart: white page, black bars, one yellow highlight, the source underneath
//   sketch  a page from a notebook: ink lines, handwriting, a highlighter
// Numbers always come from the post's own data, never from an AI picture.
const INK = "#17181A", GREY = "#8B9096", LIGHT = "#D9DBDD", HL = "#FFCB2E", W = 1600;
const SANS = 'Inter, "Segoe UI", Arial, sans-serif', HAND = '"Kalam", "Comic Sans MS", cursive';

const fontsReady = () => Promise.all(["700 60px Kalam", "400 40px Kalam", "700 40px Inter", "400 30px Inter", "500 30px Inter"].map((f) => document.fonts.load(f, "₹Aa").catch(() => {})));
const r1 = (v) => String(Math.round(v * 10) / 10);
const fmt = (v) => { const a = Math.abs(v); return a >= 1e7 ? r1(v / 1e7) + " crore" : a >= 1e5 ? r1(v / 1e5) + " lakh" : a >= 1000 ? Math.round(v).toLocaleString("en-IN") : r1(v); };

function lines(g, text, max) {
  const out = []; let cur = "";
  for (const w of String(text || "").split(/\s+/)) { const t = cur ? cur + " " + w : w; if (cur && g.measureText(t).width > max) { out.push(cur); cur = w; } else cur = t; }
  if (cur) out.push(cur);
  return out;
}
function fit(g, text, max, size, make, min = 18) { let s = size; do { g.font = make(s); if (g.measureText(text).width <= max) break; s -= 2; } while (s > min); return s; }
function setup(canvas, h, bg) { canvas.width = W; canvas.height = h; const g = canvas.getContext("2d"); g.fillStyle = bg; g.fillRect(0, 0, W, h); g.textBaseline = "alphabetic"; g.lineCap = g.lineJoin = "round"; return g; }

// ───────────────────────── charts ─────────────────────────
const sans = (w) => (s) => `${w} ${s}px ${SANS}`;
function frame(canvas, c, h) {
  const g = setup(canvas, h, "#fff"); let y = 104;
  g.fillStyle = INK; g.font = sans(700)(58);
  for (const l of lines(g, c.title, W - 180)) { g.fillText(l, 90, y); y += 68; }
  if (c.sub) { g.font = sans(400)(32); g.fillStyle = "#5C6166"; for (const l of lines(g, c.sub, W - 180).slice(0, 2)) { g.fillText(l, 90, y - 14); y += 42; } }
  g.strokeStyle = LIGHT; g.lineWidth = 2; g.beginPath(); g.moveTo(90, h - 92); g.lineTo(W - 90, h - 92); g.stroke();
  g.font = sans(400)(26); g.fillStyle = "#73787E"; g.textAlign = "left"; g.fillText(`Source: ${c.source || ""}`, 90, h - 48);
  return { g, top: y + 14, bottom: h - 130 };
}
const heights = { hbars: (c) => 330 + c.rows.length * 92, stack: (c) => 360 + c.rows.length * 250, pairs: (c) => 380 + c.rows.length * 128, columns: () => 960, line: () => 960 };
const CHARTS = {
  hbars(canvas, c) {
    const { g, top, bottom } = frame(canvas, c, heights.hbars(c)), n = c.rows.length, step = (bottom - top) / n, bar = Math.min(58, step * 0.64);
    g.font = sans(500)(34); const lab = Math.min(520, Math.max(...c.rows.map((r) => g.measureText(r.label).width)) + 34), x0 = 90 + lab, max = Math.max(...c.rows.map((r) => r.v)) || 1, room = W - 90 - x0 - 190;
    c.rows.forEach((r, i) => {
      const y = top + step * i + step / 2, w = Math.max(4, (r.v / max) * room);
      g.font = sans(r.hl ? 700 : 500)(34); g.fillStyle = INK; g.textAlign = "left"; g.fillText(r.label, 90, y + 12);
      g.fillStyle = r.hl ? HL : INK; g.fillRect(x0, y - bar / 2, w, bar);
      g.fillStyle = INK; g.font = sans(700)(34); g.fillText((c.pre || "") + fmt(r.v) + (c.post || ""), x0 + w + 18, y + 12);
    });
  },
  columns(canvas, c) {
    const { g, top, bottom } = frame(canvas, c, heights.columns()), n = c.rows.length, base = bottom - 62, max = Math.max(...c.rows.map((r) => r.v)) || 1, step = (W - 180) / n, bw = Math.min(190, step * 0.66);
    c.rows.forEach((r, i) => {
      const x = 90 + step * i + step / 2, h = Math.max(4, (r.v / max) * (base - top - 70));
      g.fillStyle = r.hl ? HL : INK; g.fillRect(x - bw / 2, base - h, bw, h);
      g.textAlign = "center"; g.fillStyle = INK; g.font = sans(700)(38); g.fillText((c.pre || "") + fmt(r.v) + (c.post || ""), x, base - h - 18);
      g.font = sans(500)(32); g.fillText(r.label, x, base + 48);
    });
    g.strokeStyle = INK; g.lineWidth = 3; g.beginPath(); g.moveTo(90, base); g.lineTo(W - 90, base); g.stroke();
  },
  stack(canvas, c) {
    const { g, top } = frame(canvas, c, heights.stack(c)), max = Math.max(...c.rows.map((r) => r.parts.reduce((a, p) => a + p.v, 0))), room = W - 180;
    c.rows.forEach((r, i) => {
      const y = top + 36 + i * 250; let x = 90;
      g.textAlign = "left"; g.fillStyle = INK; g.font = sans(700)(38); g.fillText(r.label, 90, y);
      g.font = sans(500)(34); g.fillStyle = "#5C6166"; const tw = g.measureText(r.total || "").width; g.fillText(r.total || "", W - 90 - tw, y);
      r.parts.forEach((p, k) => {
        const w = (p.v / max) * room, shade = p.hl ? HL : k % 2 ? "#6A6F75" : INK;
        g.fillStyle = shade; g.fillRect(x, y + 24, w - 5, 88);
        g.textAlign = "left"; g.fillStyle = p.hl ? INK : "#fff"; const v = (c.pre ?? "₹") + fmt(Math.round(p.v)); g.font = sans(700)(34);
        const inside = g.measureText(v).width < w - 30; if (inside) g.fillText(v, x + 16, y + 80);
        g.fillStyle = INK; g.font = sans(500)(27); const l = (inside ? "" : v + " ") + p.label; const lw = g.measureText(l).width;
        const lx = lw > w - 10 && k === 0 ? x : lw > w - 10 ? Math.max(x, 90) : x; // short parts: label starts under the part
        g.fillText(l, lx, y + 150 + (lw > w - 4 && k % 2 ? 34 : 0)); x += w;
      });
    });
  },
  pairs(canvas, c) {
    const { g, top, bottom } = frame(canvas, c, heights.pairs(c)), n = c.rows.length, step = (bottom - top - 50) / n;
    g.font = sans(500)(34); const lab = Math.min(460, Math.max(...c.rows.map((r) => g.measureText(r.label).width)) + 34), x0 = 90 + lab, max = Math.max(...c.rows.flatMap((r) => [r.a, r.b])) || 1, room = W - 90 - x0 - 210;
    const key = (x, col, t) => { g.fillStyle = col; g.fillRect(x, top + 2, 30, 30); g.fillStyle = INK; g.font = sans(500)(30); g.textAlign = "left"; g.fillText(t, x + 44, top + 28); return x + 44 + g.measureText(t).width + 50; };
    key(key(90, "#B9BDC1", c.a), INK, c.b);
    c.rows.forEach((r, i) => {
      const y = top + 74 + step * i; g.textAlign = "left"; g.fillStyle = INK; g.font = sans(r.hl ? 700 : 500)(34); g.fillText(r.label, 90, y + 50);
      [[r.a, "#B9BDC1", y], [r.b, r.hl ? HL : INK, y + 42]].forEach(([v, col, yy]) => { const w = Math.max(4, (v / max) * room); g.fillStyle = col; g.fillRect(x0, yy, w, 36); g.fillStyle = INK; g.font = sans(700)(28); g.fillText((c.pre || "") + fmt(v), x0 + w + 14, yy + 28); });
    });
  },
  line(canvas, c) {
    const { g, top, bottom } = frame(canvas, c, heights.line()), pts = c.series.flatMap((s) => s.pts), xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), span = Math.max(...ys) - Math.min(...ys), lowest = Math.min(...ys), y0 = lowest > 0 && lowest > span * 1.2 ? Math.floor((lowest - span * 0.15) / 10) * 10 : Math.min(0, lowest);
    const raw = (Math.max(...ys) - y0) / 4, mag = 10 ** Math.floor(Math.log10(raw)), tick = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((t) => t >= raw), y1 = y0 + tick * Math.ceil((Math.max(...ys) - y0) / tick);
    g.font = sans(700)(34); const right = Math.max(...c.series.map((s) => g.measureText(`${s.label} ${fmt(s.pts.at(-1)[1])}`).width)) + 40, L = 190, R = W - 90 - right, B = bottom - 56, X = (x) => L + ((x - x0) / (x1 - x0)) * (R - L), Y = (y) => B - ((y - y0) / (y1 - y0)) * (B - top - 20);
    for (let v = y0; v <= y1 + 1e-9; v += tick) { g.strokeStyle = v === y0 ? INK : "#E4E6E8"; g.lineWidth = v === y0 ? 3 : 2; g.beginPath(); g.moveTo(L, Y(v)); g.lineTo(R, Y(v)); g.stroke(); g.textAlign = "right"; g.fillStyle = "#73787E"; g.font = sans(400)(28); g.fillText(fmt(v), L - 18, Y(v) + 10); }
    const ny = 5, sy = Math.max(1, Math.round((x1 - x0) / ny / 5) * 5 || 1); g.textAlign = "center"; for (let x = Math.ceil(x0 / sy) * sy; x <= x1; x += sy) g.fillText(String(x), X(x), B + 46);
    const ends = c.series.map((s) => ({ s, y: Y(s.pts.at(-1)[1]) })).sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 46) ends[i].y = ends[i - 1].y + 46;
    [...c.series].sort((a, b) => (a.hl || 0) - (b.hl || 0)).forEach((s) => {
      const path = () => { g.beginPath(); s.pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); };
      if (s.hl) { path(); g.strokeStyle = HL; g.lineWidth = 20; g.stroke(); }
      path(); g.strokeStyle = s.hl ? INK : GREY; g.lineWidth = s.hl ? 7 : 5; g.stroke();
      const e = ends.find((x) => x.s === s); g.textAlign = "left"; g.fillStyle = s.hl ? INK : "#5C6166"; g.font = sans(700)(34); g.fillText(`${s.label} ${fmt(s.pts.at(-1)[1])}`, X(s.pts.at(-1)[0]) + 22, e.y + 12);
    });
  },
};

// ───────────────────────── sketches ─────────────────────────
const hand = (w) => (s) => `${w} ${s}px ${HAND}`;
const say = (t) => String(t || "").replace(/\s*(?:→|->)\s*/g, " to ").replace(/−/g, "-");
function pen(g, seed) {
  let r = 7; for (const c of String(seed)) r = (r * 31 + c.charCodeAt(0)) >>> 0;
  const rnd = () => ((r = (r * 1664525 + 1013904223) >>> 0) / 4294967296), j = (k) => (rnd() - 0.5) * k;
  const P = {
    j,
    // one stroke of a real pen: slightly bowed, never quite straight, and drawn once more over itself
    line(x1, y1, x2, y2, { w = 5, c = INK, twice = true, loose = 1 } = {}) {
      const d = Math.hypot(x2 - x1, y2 - y1), k = Math.min(9, 2 + d / 90) * loose; g.strokeStyle = c;
      for (let n = 0; n < (twice ? 2 : 1); n++) { g.lineWidth = n ? w * 0.55 : w; g.beginPath(); g.moveTo(x1 + j(k), y1 + j(k)); g.bezierCurveTo(x1 + (x2 - x1) * 0.3 + j(k * 1.6), y1 + (y2 - y1) * 0.3 + j(k * 1.6), x1 + (x2 - x1) * 0.7 + j(k * 1.6), y1 + (y2 - y1) * 0.7 + j(k * 1.6), x2 + j(k), y2 + j(k)); g.stroke(); }
    },
    box(x, y, w, h, o) { P.line(x, y, x + w, y, o); P.line(x + w, y, x + w, y + h, o); P.line(x + w, y + h, x, y + h, o); P.line(x, y + h, x, y, o); },
    hatch(x, y, w, h, c = INK, gap = 17) { g.save(); g.beginPath(); g.rect(x + 3, y + 3, w - 6, h - 6); g.clip(); for (let k = -h; k < w; k += gap) P.line(x + k, y + h, x + k + h, y, { w: 2.6, c, twice: false, loose: 0.7 }); g.restore(); },
    mark(x, y, w, h) { g.save(); g.globalAlpha = 0.85; g.strokeStyle = HL; g.lineCap = "butt"; g.lineWidth = h; g.beginPath(); g.moveTo(x, y + j(5)); g.quadraticCurveTo(x + w / 2, y + j(9), x + w, y + j(5)); g.stroke(); g.restore(); },
    arrow(x1, y1, x2, y2, o = {}) { P.line(x1, y1, x2, y2, o); const a = Math.atan2(y2 - y1, x2 - x1), s = o.head || 26; for (const t of [2.62, -2.62]) P.line(x2, y2, x2 + Math.cos(a + t) * s, y2 + Math.sin(a + t) * s, { ...o, twice: false }); },
    curve(x1, y1, cx, cy, x2, y2, o = {}) { g.strokeStyle = o.c || INK; g.lineWidth = o.w || 5; g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx + j(8), cy + j(8), x2, y2); g.stroke(); const a = Math.atan2(y2 - cy, x2 - cx), s = 26; for (const t of [2.62, -2.62]) P.line(x2, y2, x2 + Math.cos(a + t) * s, y2 + Math.sin(a + t) * s, { ...o, twice: false }); },
    dot(x, y, r0, c = INK) { g.fillStyle = c; g.beginPath(); for (let a = 0; a < 6.3; a += 0.4) { const q = r0 + j(r0 * 0.16); g[a ? "lineTo" : "moveTo"](x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); },
    // text wrapped in a box, centred on x; returns the bottom
    text(t, x, y, { size = 38, max = 400, w = 400, align = "center", c = INK, most = 3 } = {}) {
      t = say(t); let s = size, l; do { g.font = hand(w)(s); l = lines(g, t, max); s -= 2; } while ((l.length > most || l.some((q) => g.measureText(q).width > max)) && s > 22);
      s += 2; g.fillStyle = c; g.textAlign = align; l.forEach((q, i) => g.fillText(q, x, y + i * s * 1.18)); return y + (l.length - 1) * s * 1.18;
    },
  };
  return P;
}
function page(canvas, s, h) {
  const g = setup(canvas, h, "#FDFCF9"), p = pen(g, s.title + s.layout); let y = 118;
  g.font = hand(700)(66); g.textAlign = "left";
  const l = lines(g, say(s.title), W - 200), last = l.at(-1);
  l.forEach((t, i) => { if (i === l.length - 1) p.mark(84, y + i * 76 + 8, g.measureText(last).width + 22, 26); });
  g.fillStyle = INK; l.forEach((t, i) => g.fillText(t, 92, y + i * 76)); y += (l.length - 1) * 76;
  if (s.caption) { g.font = hand(400)(38); g.fillStyle = "#4A4E53"; g.textAlign = "left"; const c = lines(g, say(s.caption), W - 200).slice(0, 2); c.forEach((t, i) => g.fillText(t, 92, h - 56 - (c.length - 1 - i) * 46)); }
  return { g, p, top: y + 70, bottom: h - (s.caption ? 130 : 70) };
}
const hs = { compare: (s) => 300 + 150 * s.items.length + (s.caption ? 80 : 0), split: () => 720, flow: () => 760, timeline: () => 860, seesaw: () => 940, loop: () => 1080, triangle: () => 1080 };
const SKETCHES = {
  bars({ g, p, top, bottom }, s) {
    const n = s.items.length, max = Math.max(...s.items.map((i) => Math.abs(i.value))) || 1, base = bottom - 96, step = (W - 240) / n, bw = Math.min(230, step * 0.56);
    s.items.forEach((it, i) => {
      const x = 120 + step * i + step / 2, h = (Math.abs(it.value) / max) * (base - top - 84);
      if (h > 6) { if (i === n - 1) { g.fillStyle = HL; g.globalAlpha = 0.8; g.fillRect(x - bw / 2 + 6, base - h + 5, bw - 10, h - 7); g.globalAlpha = 1; } else p.hatch(x - bw / 2, base - h, bw, h); p.box(x - bw / 2, base - h, bw, h); }
      p.text(it.note || fmt(it.value), x, base - Math.max(h, 6) - 26, { size: 50, w: 700, max: step - 20, most: 1 });
      p.text(it.label, x, base + 58, { size: 38, max: step - 26, most: 2 });
    });
    p.line(110, base, W - 110, base, { w: 6 });
  },
  split({ g, p, top, bottom }, s) {
    const sum = s.items.reduce((a, i) => a + i.value, 0) || 1, y = top + 96, h = 150, room = W - 220; let x = 110;
    const big = s.items.reduce((a, i, k) => (i.value > s.items[a].value ? k : a), 0);
    s.items.forEach((it, i) => {
      const w = (it.value / sum) * room; if (i === big) { g.fillStyle = HL; g.globalAlpha = 0.8; g.fillRect(x + 5, y + 5, w - 8, h - 9); g.globalAlpha = 1; } else p.hatch(x, y, w, h, "#6A6F75", 20);
      p.line(x + w, y, x + w, y + h); if (w > 120) { g.fillStyle = "#FDFCF9"; if (i !== big) { g.font = hand(700)(46); const tw = Math.min(w - 20, g.measureText(say(it.note || fmt(it.value))).width + 26); g.fillRect(x + w / 2 - tw / 2, y + h / 2 - 34, tw, 66); } p.text(it.note || fmt(it.value), x + w / 2, y + h / 2 + 17, { size: 46, w: 700, max: w - 14, most: 1 }); } else p.text(it.note || fmt(it.value), x + w / 2, y - 22, { size: 36, w: 700, max: Math.max(w + 60, 150), most: 1 });
      p.text(it.label, x + w / 2, y + h + 64 + (w < 190 && i % 2 ? 84 : 0), { size: 36, max: Math.max(w - 14, 210), most: 2 }); x += w;
    });
    p.box(110, y, room, h, { w: 6 });
  },
  compare({ g, p, top, bottom }, s) {
    const n = s.items.length, c0 = 100, c1 = 520, c2 = 1020, hd = top + 34, y0 = hd + 34, step = (bottom - y0) / n;
    p.text(s.a, (c1 + c2) / 2, hd, { size: 46, w: 700, max: c2 - c1 - 30, most: 1 }); p.text(s.b, (c2 + W - 90) / 2, hd, { size: 46, w: 700, max: W - 120 - c2, most: 1 });
    p.line(c0, y0, W - 90, y0, { w: 6 }); p.line(c1, hd - 50, c1, bottom - 8); p.line(c2, hd - 50, c2, bottom - 8);
    s.items.forEach((it, i) => { const y = y0 + step * i + step / 2 + 14; p.text(it.label, c0 + 8, y, { size: 42, w: 700, max: c1 - c0 - 30, align: "left", most: 2 }); p.text(it.a, (c1 + c2) / 2, y, { size: 40, max: c2 - c1 - 40, most: 2 }); p.text(it.b, (c2 + W - 90) / 2, y, { size: 40, max: W - 130 - c2, most: 2 }); if (i < n - 1) p.line(c0, y0 + step * (i + 1), W - 90, y0 + step * (i + 1), { w: 2.5, c: "#A9AEB4", twice: false }); });
  },
  flow({ g, p, top, bottom }, s) {
    const n = s.items.length, gap = 74, bw = (W - 180 - gap * (n - 1)) / n, bh = 190, y = top + 40;
    s.items.forEach((it, i) => {
      const x = 90 + i * (bw + gap); if (i === n - 1) { g.fillStyle = HL; g.globalAlpha = 0.75; g.fillRect(x + 6, y + 6, bw - 12, bh - 12); g.globalAlpha = 1; }
      p.box(x, y, bw, bh); g.font = hand(700)(42); const k = Math.min(3, lines(g, say(it.label), bw - 34).length); p.text(it.label, x + bw / 2, y + bh / 2 + 14 - (k - 1) * 24, { size: 42, w: 700, max: bw - 34 });
      if (it.note) p.text(it.note, x + bw / 2, y + bh + 62, { size: 35, max: bw + 30, c: "#3C4045" }); if (i < n - 1) p.arrow(x + bw + 10, y + bh / 2, x + bw + gap - 12, y + bh / 2);
    });
  },
  loop({ g, p, top, bottom }, s) {
    const n = s.items.length, cx = W / 2, cy = (top + bottom) / 2, rx = 470, ry = (bottom - top) / 2 - 66, bw = 340, bh = 120, at = (i) => -Math.PI / 2 + (i / n) * Math.PI * 2;
    const pos = s.items.map((_, i) => [cx + Math.cos(at(i)) * rx, cy + Math.sin(at(i)) * ry]);
    pos.forEach(([x, y], i) => { const [u, v] = pos[(i + 1) % n], m = at(i) + Math.PI / n, d = Math.hypot(u - x, v - y) || 1, k1 = 118 / d, ex = x + (u - x) * k1 * 1.35, ey = y + (v - y) * k1; const fx = u - (u - x) * k1 * 1.45, fy = v - (v - y) * k1 * 1.05; p.curve(ex, ey, cx + Math.cos(m) * rx * 1.12, cy + Math.sin(m) * ry * 1.12, fx, fy); });
    s.items.forEach((it, i) => { const [x, y] = pos[i]; g.fillStyle = "#FDFCF9"; g.fillRect(x - bw / 2, y - bh / 2, bw, bh); if (i === 0) { g.fillStyle = HL; g.globalAlpha = 0.75; g.fillRect(x - bw / 2 + 5, y - bh / 2 + 5, bw - 10, bh - 10); g.globalAlpha = 1; } p.box(x - bw / 2, y - bh / 2, bw, bh); g.font = hand(700)(38); const k = Math.min(2, lines(g, say(it.label), bw - 30).length); p.text(it.label, x, y + 13 - (k - 1) * 22, { size: 38, w: 700, max: bw - 30, most: 2 }); });
  },
  seesaw({ g, p, top, bottom }, s) {
    const cx = W / 2, y = top + 190, d = 92, L = 560;
    p.line(cx - L, y + d, cx + L, y - d, { w: 10 }); p.line(cx, y + 6, cx - 82, y + 138); p.line(cx, y + 6, cx + 82, y + 138); p.line(cx - 82, y + 138, cx + 82, y + 138);
    p.text(s.left, cx + L - 6, y - d - 62, { size: 50, w: 700, max: 470, most: 1, align: "right" }); p.arrow(cx + L + 42, y - d + 8, cx + L + 42, y - d - 104, { w: 6 });
    p.text(s.right, cx - L + 6, y + d - 66, { size: 50, w: 700, max: 470, most: 1, align: "left" }); p.arrow(cx - L - 42, y + d - 78, cx - L - 42, y + d + 38, { w: 6 });
    let yy = y + d + 150; g.font = hand(400)(42);
    (s.items || []).forEach((it, i) => { p.dot(124, yy - 13, 8); if (i === s.items.length - 1) { g.font = hand(400)(42); p.mark(146, yy + 4, Math.min(1300, g.measureText(say(it.label)).width + 18), 22); } yy = p.text(it.label + (it.note ? `: ${it.note}` : ""), 154, yy, { size: 42, max: W - 260, align: "left", most: 2 }) + 62; });
  },
  gap({ g, p, top, bottom }, s) {
    const v = s.items.flatMap((i) => [i.a, i.b]), hi = Math.max(0, ...v), lo = Math.min(0, ...v), L = 150, R = W - 430, T = top + 20, B = bottom - 70, X = (i) => L + (i / (s.items.length - 1)) * (R - L), Y = (y) => B - ((y - lo) / (hi - lo || 1)) * (B - T);
    p.line(L - 40, Y(0), R + 30, Y(0), { w: 4, c: "#8B9096" }); p.text("0", L - 66, Y(0) + 14, { size: 36, max: 60, c: "#5C6166" });
    const run = (k, o) => { for (let i = 1; i < s.items.length; i++) p.line(X(i - 1), Y(s.items[i - 1][k]), X(i), Y(s.items[i][k]), o); s.items.forEach((it, i) => p.dot(X(i), Y(it[k]), 11, o.c)); };
    run("a", { w: 7 }); run("b", { w: 7, c: "#C2413A" });
    const e = s.items.at(-1), f = (t) => (t < 0 ? "-" : "") + fmt(Math.abs(t)); let ya = Y(e.a), yb = Y(e.b); if (Math.abs(ya - yb) < 100) { const m = (ya + yb) / 2, d = ya <= yb ? -52 : 52; ya = m + d; yb = m - d; }
    p.text(`${s.a}: ${f(e.a)}`, R + 40, ya + 12, { size: 42, w: 700, max: 350, align: "left", most: 2 }); p.text(`${s.b}: ${f(e.b)}`, R + 40, yb + 12, { size: 42, w: 700, max: 350, align: "left", c: "#C2413A", most: 2 });
    s.items.forEach((it, i) => p.text(it.label, X(i), B + 64, { size: 34, max: (R - L) / (s.items.length - 1) - 10, most: 1, c: "#4A4E53" }));
  },
  triangle({ g, p, top, bottom }, s) {
    const A = [W / 2, top + 96], B = [W / 2 - 390, bottom - 96], C = [W / 2 + 390, bottom - 96];
    p.line(...A, ...B, { w: 7 }); p.line(...B, ...C, { w: 7 }); p.line(...C, ...A, { w: 7 }); [A, B, C].forEach(([x, y]) => p.dot(x, y, 17));
    p.text(s.items[0].label, A[0], A[1] - 42, { size: 46, w: 700, max: 900, most: 1 }); p.text(s.items[1].label, B[0] - 20, B[1] + 74, { size: 46, w: 700, max: 620, most: 1 }); p.text(s.items[2].label, C[0] + 20, C[1] + 74, { size: 46, w: 700, max: 620, most: 1 });
    // a note on a side = who picked the two corners it joins
    const side = [[A, B, -1], [A, C, 1], [B, C, 0]]; (s.notes || []).slice(0, 3).forEach((t, i) => { const [m, n, k] = side[i], x = (m[0] + n[0]) / 2, y = (m[1] + n[1]) / 2; p.text(t, k ? x + k * 46 : x, k ? y : y - 32, { size: 40, max: 380, align: k < 0 ? "right" : k > 0 ? "left" : "center", c: "#0F7B6C", most: 2 }); });
  },
  timeline({ g, p, top, bottom }, s) {
    const n = s.items.length, y = (top + bottom) / 2, X = (i) => 170 + (i / (n - 1)) * (W - 340), max = (W - 340) / (n - 1) * 1.45;
    p.arrow(90, y, W - 80, y, { w: 7 });
    s.items.forEach((it, i) => { const up = i % 2 === 0, x = X(i); p.dot(x, y, 15, i === n - 1 ? "#C2413A" : INK); g.font = hand(400)(36); const end = i === 0 ? "left" : i === n - 1 ? "right" : "center", tx = i === 0 ? x - 72 : i === n - 1 ? x + 78 : x, m = Math.min(max, end === "center" ? 460 : 380), k = Math.min(3, lines(g, say(it.note), m).length); if (up) { p.text(it.label, tx, y - 46, { size: 48, w: 700, max: m, most: 1, align: end }); p.text(it.note, tx, y - 108 - (k - 1) * 43, { size: 36, max: m, align: end }); } else { p.text(it.label, tx, y + 76, { size: 48, w: 700, max: m, most: 1, align: end }); p.text(it.note, tx, y + 132, { size: 36, max: m, align: end }); } });
  },
};

/** Draws a chart or sketch onto a canvas. Returns false if the picture can't be drawn. */
export async function drawArt(canvas, image) {
  await fontsReady();
  try {
    if (image?.k === "chart" && CHARTS[image.c?.type]) { CHARTS[image.c.type](canvas, image.c); return true; }
    if (image?.k === "sketch" && SKETCHES[image.s?.layout]) { const s = image.s; SKETCHES[s.layout](page(canvas, s, (hs[s.layout] || (() => 960))(s)), s); return true; }
  } catch (e) { console.warn("picture:", e.message); }
  return false;
}
/** Height divided by width, so the page can leave the right space before the picture is drawn. */
export const artRatio = (image) => (image?.k === "chart" ? (heights[image.c?.type] || (() => 960))(image.c) : (hs[image?.s?.layout] || (() => 960))(image?.s || {})) / W;
