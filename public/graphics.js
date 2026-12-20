// Draws X post graphics on a 1600x900 canvas (16:9, X's preferred image size).
// kinds: explainer | chart | meme | quote. Charts only use datasets computed from real data.

const C = { ink: "#121417", ink2: "#1E2227", sat: "#D98324", white: "#FFFFFF", muted: "#9AA0A6", grey: "#6B7076", bg: "#F2F3F0", line: "#E3E5E1", up: "#15925E", dn: "#D2453B", navy: "#2F4B7C" };
const SERIF = '"Lora", Georgia, serif', SANS = '"Inter", system-ui, sans-serif';
const W = 1600, H = 900, PAD = 90;

function wrap(ctx, text, maxW) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const lines = []; let line = "";
  for (const w of words) {
    const t = line ? line + " " + w : w;
    if (ctx.measureText(t).width > maxW && line) { lines.push(line); line = w; } else line = t;
  }
  if (line) lines.push(line);
  return lines;
}
function rr(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
function footer(ctx, { handle, right, dark }) {
  ctx.font = `600 30px ${SANS}`; ctx.fillStyle = dark ? C.muted : C.grey; ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left"; ctx.fillText(handle || "", PAD, H - 50);
  ctx.textAlign = "right"; ctx.font = `400 26px ${SANS}`; ctx.fillText(right || "", W - PAD, H - 50);
  ctx.textAlign = "left";
}

function explainer(ctx, g, o) {
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.sat; ctx.fillRect(PAD, 78, 56, 6);
  ctx.font = `700 30px ${SANS}`; ctx.fillStyle = C.sat; ctx.fillText("EXPLAINED", PAD + 72, 92);
  for (let scale = 1.35; scale > 0.7; scale -= 0.05) {
    ctx.save();
    let y = 150;
    ctx.font = `700 ${Math.round(68 * scale)}px ${SERIF}`;
    const tl = wrap(ctx, g.title, W - 2 * PAD).slice(0, 2);
    const sub = g.subtitle ? (ctx.font = `400 ${Math.round(32 * scale)}px ${SANS}`, wrap(ctx, g.subtitle, W - 2 * PAD).slice(0, 2)) : [];
    ctx.font = `500 ${Math.round(34 * scale)}px ${SANS}`;
    const pts = (g.points || []).slice(0, 5).map((p) => wrap(ctx, p, W - 2 * PAD - 90));
    const ex = g.example ? (ctx.font = `500 ${Math.round(30 * scale)}px ${SANS}`, wrap(ctx, g.example, W - 2 * PAD - 60)) : [];
    const lh = (px) => Math.round(px * scale);
    const need = tl.length * lh(80) + sub.length * lh(44) + 30 + pts.reduce((a, l) => a + l.length * lh(46) + lh(26), 0) + (ex.length ? ex.length * lh(42) + lh(90) : 0);
    if (need > H - 150 - 110 && scale > 0.75) { ctx.restore(); continue; }
    ctx.fillStyle = C.white; ctx.font = `700 ${lh(68)}px ${SERIF}`;
    tl.forEach((l) => { y += lh(70); ctx.fillText(l, PAD, y); y += lh(10); });
    ctx.fillStyle = "#B5BAC0"; ctx.font = `400 ${lh(32)}px ${SANS}`;
    sub.forEach((l) => { y += lh(44); ctx.fillText(l, PAD, y); });
    y += 34;
    pts.forEach((lines, i) => {
      const cy = y + lh(20);
      ctx.fillStyle = C.sat; ctx.beginPath(); ctx.arc(PAD + 26, cy, lh(24), 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = C.ink; ctx.font = `700 ${lh(26)}px ${SANS}`; ctx.textAlign = "center"; ctx.fillText(String(i + 1), PAD + 26, cy + lh(9)); ctx.textAlign = "left";
      ctx.fillStyle = C.white; ctx.font = `500 ${lh(34)}px ${SANS}`;
      lines.forEach((l, j) => ctx.fillText(l, PAD + 80, y + lh(32) + j * lh(46)));
      y += lines.length * lh(46) + lh(26);
    });
    if (ex.length) {
      const bh = ex.length * lh(42) + lh(70);
      rr(ctx, PAD, y + 4, W - 2 * PAD, bh, 18); ctx.fillStyle = C.ink2; ctx.fill(); ctx.strokeStyle = C.sat; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = C.sat; ctx.font = `700 ${lh(22)}px ${SANS}`; ctx.fillText("EXAMPLE (ILLUSTRATIVE)", PAD + 30, y + lh(44));
      ctx.fillStyle = C.white; ctx.font = `500 ${lh(30)}px ${SANS}`;
      ex.forEach((l, j) => ctx.fillText(l, PAD + 30, y + lh(86) + j * lh(42)));
    }
    ctx.restore();
    break;
  }
  footer(ctx, { handle: o.handle, right: o.date, dark: true });
}

function fmtVal(v, unit) {
  if (unit === "%") return (v > 0 ? "+" : "") + v.toFixed(Math.abs(v) < 10 ? 2 : 1) + "%";
  if (unit === "$M") return "$" + (v >= 1000 ? (v / 1000).toFixed(2) + "B" : v.toFixed(v < 10 ? 1 : 0) + "M");
  return v + (unit ? " " + unit : "");
}
function chart(ctx, g, o) {
  const ds = (o.datasets || []).find((d) => d.id === g.datasetId);
  ctx.fillStyle = C.white; ctx.fillRect(0, 0, W, H);
  if (!ds) { ctx.fillStyle = C.ink; ctx.font = `600 40px ${SANS}`; ctx.fillText("Chart data not available", PAD, H / 2); return; }
  ctx.fillStyle = C.sat; ctx.fillRect(PAD, 78, 56, 6);
  ctx.font = `700 30px ${SANS}`; ctx.fillStyle = C.sat; ctx.fillText("BY THE NUMBERS", PAD + 72, 92);
  ctx.fillStyle = C.ink; ctx.font = `700 72px ${SERIF}`;
  const tl = wrap(ctx, g.title || ds.title, W - 2 * PAD).slice(0, 1);
  let y = 150; tl.forEach((l) => { y += 74; ctx.fillText(l, PAD, y); y += 6; });
  ctx.fillStyle = C.grey; ctx.font = `400 36px ${SANS}`;
  const unitLabel = { "%": "Change, %", deals: "Number of deals", "$M": "Disclosed amount, US$ million" }[ds.unit] || ds.unit || "";
  const sub = g.subtitle || ((g.title && g.title !== ds.title) ? `${ds.title} · ${unitLabel}` : unitLabel);
  y += 44; ctx.fillText(wrap(ctx, sub, W - 2 * PAD)[0] || "", PAD, y);

  const items = ds.items.slice(0, 9);
  const top = y + 36, bottom = H - 110, rowH = Math.min(80, (bottom - top) / items.length);
  const fsz = Math.round(Math.min(40, rowH * 0.55));
  ctx.font = `500 ${fsz}px ${SANS}`;
  const labelW = Math.min(480, Math.max(...items.map((i) => ctx.measureText(i.label).width)) + 30);
  const x0 = PAD + labelW, x1 = W - PAD - 210;
  const max = Math.max(...items.map((i) => i.value), 0), min = Math.min(...items.map((i) => i.value), 0);
  const span = max - min || 1;
  const zx = x0 + ((0 - min) / span) * (x1 - x0);
  items.forEach((it, i) => {
    const cy = top + i * rowH + rowH / 2;
    ctx.fillStyle = C.ink; ctx.font = `500 ${fsz}px ${SANS}`; ctx.textAlign = "right";
    ctx.fillText(it.label, x0 - 20, cy + fsz * 0.36); ctx.textAlign = "left";
    const bx = Math.min(zx, x0 + ((it.value - min) / span) * (x1 - x0));
    const bw = Math.max(4, Math.abs(((it.value) / span) * (x1 - x0)));
    ctx.fillStyle = ds.unit === "%" ? (it.value >= 0 ? C.up : C.dn) : (i === 0 ? C.sat : C.navy);
    rr(ctx, bx, cy - rowH * 0.32, bw, rowH * 0.64, 6); ctx.fill();
    ctx.fillStyle = C.ink; ctx.font = `700 ${fsz}px ${SANS}`;
    // values sit in a fixed right-hand column so they never collide with labels or bars
    ctx.fillStyle = ds.unit === "%" ? (it.value >= 0 ? C.up : C.dn) : C.ink;
    ctx.textAlign = "right"; ctx.fillText(fmtVal(it.value, ds.unit), W - PAD, cy + fsz * 0.36); ctx.textAlign = "left";
  });
  if (min < 0) { ctx.strokeStyle = C.line; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(zx, top - 10); ctx.lineTo(zx, bottom); ctx.stroke(); }
  footer(ctx, { handle: o.handle, right: `Source: ${ds.source} · ${o.date || ""}` });
}

function meme(ctx, g, o) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  const panels = (g.panels || []).slice(0, 2);
  while (panels.length < 2) panels.push({ label: "", text: "" });
  let y = 80;
  if (g.title) { ctx.fillStyle = C.ink; ctx.font = `700 54px ${SERIF}`; wrap(ctx, g.title, W - 2 * PAD).slice(0, 1).forEach((l) => { y += 50; ctx.fillText(l, PAD, y); }); y += 30; }
  const ph = (H - y - 120 - 30) / 2;
  panels.forEach((p, i) => {
    const py = y + i * (ph + 30);
    rr(ctx, PAD, py, W - 2 * PAD, ph, 22); ctx.fillStyle = i === 0 ? C.white : C.ink; ctx.fill();
    ctx.fillStyle = C.sat; ctx.font = `800 34px ${SANS}`; ctx.fillText((p.label || "").toUpperCase(), PAD + 44, py + 62);
    ctx.fillStyle = i === 0 ? C.ink : C.white;
    let fs = 68; ctx.font = `600 ${fs}px ${SERIF}`;
    let lines = wrap(ctx, p.text, W - 2 * PAD - 88);
    while (lines.length * fs * 1.2 > ph - 100 && fs > 36) { fs -= 4; ctx.font = `600 ${fs}px ${SERIF}`; lines = wrap(ctx, p.text, W - 2 * PAD - 88); }
    lines.forEach((l, j) => ctx.fillText(l, PAD + 44, py + 62 + 24 + fs + j * fs * 1.2));
  });
  footer(ctx, { handle: o.handle, right: "" });
}

function quote(ctx, g, o) {
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = C.sat; ctx.font = `700 220px ${SERIF}`; ctx.fillText("\u201C", PAD - 10, 260);
  const text = (g.points && g.points[0]) || g.title || "";
  let fs = 80; ctx.font = `600 ${fs}px ${SERIF}`;
  let lines = wrap(ctx, text, W - 2 * PAD);
  while (lines.length * fs * 1.25 > 470 && fs > 38) { fs -= 4; ctx.font = `600 ${fs}px ${SERIF}`; lines = wrap(ctx, text, W - 2 * PAD); }
  ctx.fillStyle = C.white;
  lines.forEach((l, i) => ctx.fillText(l, PAD, 330 + i * fs * 1.25));
  if (g.subtitle && g.points?.[0]) { ctx.fillStyle = C.muted; ctx.font = `400 30px ${SANS}`; ctx.fillText(g.subtitle, PAD, 330 + lines.length * fs * 1.25 + 40); }
  footer(ctx, { handle: o.handle, right: o.date, dark: true });
}


function label(ctx, text) {
  ctx.fillStyle = C.sat; ctx.fillRect(PAD, 78, 56, 6);
  ctx.font = `700 30px ${SANS}`; ctx.fillStyle = C.sat; ctx.fillText(text, PAD + 72, 92);
}
function titleBlock(ctx, g, { dark, maxLines = 1, size = 66 } = {}) {
  ctx.fillStyle = dark ? C.white : C.ink; ctx.font = `700 ${size}px ${SERIF}`;
  let y = 150;
  wrap(ctx, g.title || "", W - 2 * PAD).slice(0, maxLines).forEach((l) => { y += size + 4; ctx.fillText(l, PAD, y); });
  if (g.subtitle) { ctx.fillStyle = dark ? "#B5BAC0" : C.grey; ctx.font = `400 34px ${SANS}`; y += 54; ctx.fillText(wrap(ctx, g.subtitle, W - 2 * PAD)[0] || "", PAD, y); }
  return y + 52;
}

// S/A/B/C tier list (formats #5, #21, #26)
const TIER_COLORS = ["#D98324", "#E9A23B", "#2F4B7C", "#6B7076", "#9AA0A6"];
function tierlist(ctx, g, o) {
  ctx.fillStyle = C.white; ctx.fillRect(0, 0, W, H);
  label(ctx, "TIER LIST");
  const top = titleBlock(ctx, g);
  const tiers = (g.tiers || []).filter((t) => t && (t.items || []).length).slice(0, 5);
  const rowH = Math.min(120, (H - 110 - top) / Math.max(tiers.length, 1)) - 10;
  tiers.forEach((t, i) => {
    const y = top + i * (rowH + 10);
    rr(ctx, PAD, y, 120, rowH, 12); ctx.fillStyle = TIER_COLORS[i] || C.grey; ctx.fill();
    ctx.fillStyle = C.white; ctx.font = `800 ${Math.round(rowH * 0.45)}px ${SANS}`; ctx.textAlign = "center";
    ctx.fillText(String(t.label || "").slice(0, 3), PAD + 60, y + rowH * 0.64); ctx.textAlign = "left";
    rr(ctx, PAD + 136, y, W - 2 * PAD - 136, rowH, 12); ctx.fillStyle = C.bg; ctx.fill();
    let fs = 34; ctx.font = `600 ${fs}px ${SANS}`;
    let text = (t.items || []).slice(0, 4).join("   ·   ");
    while (ctx.measureText(text).width > W - 2 * PAD - 180 && fs > 22) { fs -= 2; ctx.font = `600 ${fs}px ${SANS}`; }
    ctx.fillStyle = C.ink; ctx.fillText(wrap(ctx, text, W - 2 * PAD - 180)[0] || "", PAD + 160, y + rowH / 2 + fs * 0.36);
  });
  footer(ctx, { handle: o.handle, right: o.date });
}

// Ordered steps (formats #6, #22, #32, #35, #39, #40): outcome ladder, skill tree, budget ladder
function ladder(ctx, g, o) {
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
  label(ctx, (g.label || "STEP BY STEP").toUpperCase());
  const top = titleBlock(ctx, g, { dark: true });
  const steps = (g.points || []).slice(0, 7);
  const n = Math.max(steps.length, 1), rowH = Math.min(92, (H - 110 - top) / n) - 8;
  const indent = Math.min(70, (W - 2 * PAD - 700) / n);
  steps.forEach((st, i) => {
    const y = top + i * (rowH + 8), x = PAD + i * indent, w = W - PAD - x;
    rr(ctx, x, y, w, rowH, 12); ctx.fillStyle = i === n - 1 ? C.sat : C.ink2; ctx.fill();
    ctx.fillStyle = i === n - 1 ? C.ink : C.sat; ctx.font = `800 ${Math.round(rowH * 0.42)}px ${SANS}`;
    ctx.fillText(String(i + 1), x + 26, y + rowH * 0.64);
    let fs = Math.round(Math.min(36, rowH * 0.44)); ctx.font = `600 ${fs}px ${SANS}`;
    while (ctx.measureText(st).width > w - 110 && fs > 22) { fs -= 2; ctx.font = `600 ${fs}px ${SANS}`; }
    ctx.fillStyle = i === n - 1 ? C.ink : C.white;
    ctx.fillText(wrap(ctx, st, w - 110)[0] || "", x + 80, y + rowH / 2 + fs * 0.36);
  });
  footer(ctx, { handle: o.handle, right: o.date, dark: true });
}

// Text-tile grid (formats #13, #33, #34, #36): starter pack, moodboard, Wrapped
function grid(ctx, g, o) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
  label(ctx, (g.label || "STARTER PACK").toUpperCase());
  const top = titleBlock(ctx, g);
  const tiles = (g.points || []).slice(0, 9);
  const cols = tiles.length <= 4 ? 2 : 3, rows = Math.ceil(tiles.length / cols);
  const gap = 18, tw = (W - 2 * PAD - gap * (cols - 1)) / cols, th = (H - 100 - top - gap * (rows - 1)) / Math.max(rows, 1);
  tiles.forEach((t, i) => {
    const x = PAD + (i % cols) * (tw + gap), y = top + Math.floor(i / cols) * (th + gap);
    rr(ctx, x, y, tw, th, 16); ctx.fillStyle = i % 4 === 0 ? C.ink : C.white; ctx.fill();
    let fs = 40; ctx.font = `600 ${fs}px ${SERIF}`;
    let lines = wrap(ctx, t, tw - 40);
    while ((lines.length * fs * 1.2 > th - 30 || lines.some((l) => ctx.measureText(l).width > tw - 40)) && fs > 22) { fs -= 2; ctx.font = `600 ${fs}px ${SERIF}`; lines = wrap(ctx, t, tw - 40); }
    ctx.fillStyle = i % 4 === 0 ? C.white : C.ink;
    const y0 = y + th / 2 - ((lines.length - 1) * fs * 1.2) / 2 + fs * 0.35;
    lines.forEach((l, j) => ctx.fillText(l, x + 20, y0 + j * fs * 1.2));
  });
  footer(ctx, { handle: o.handle, right: o.date });
}

// Accurate news card (format #3, honest version): headline + what's confirmed
function headline(ctx, g, o) {
  ctx.fillStyle = C.ink; ctx.fillRect(0, 0, W, H);
  rr(ctx, PAD, 80, 230, 56, 10); ctx.fillStyle = C.sat; ctx.fill();
  ctx.fillStyle = C.ink; ctx.font = `800 30px ${SANS}`; ctx.fillText((g.label || "UPDATE").toUpperCase().slice(0, 10), PAD + 22, 119);
  let fs = 76; ctx.font = `700 ${fs}px ${SERIF}`;
  let lines = wrap(ctx, g.title || "", W - 2 * PAD);
  while (lines.length > 4 && fs > 46) { fs -= 4; ctx.font = `700 ${fs}px ${SERIF}`; lines = wrap(ctx, g.title || "", W - 2 * PAD); }
  lines = lines.slice(0, 4);
  const sub = [g.subtitle, ...(g.points || [])].filter(Boolean).slice(0, 3);
  const blockH = lines.length * fs * 1.15 + (sub.length ? 30 + sub.length * 56 : 0);
  let y = Math.max(170, 160 + (H - 110 - 160 - blockH) / 2);
  ctx.fillStyle = C.white;
  lines.forEach((l) => { y += fs * 1.15; ctx.fillText(l, PAD, y); });
  if (sub.length) y += 30;
  ctx.font = `400 34px ${SANS}`; ctx.fillStyle = "#B5BAC0";
  sub.forEach((l) => { y += 56; ctx.fillText(wrap(ctx, l, W - 2 * PAD)[0] || "", PAD, y); });
  footer(ctx, { handle: o.handle, right: o.date, dark: true });
}

export function drawGraphic(canvas, g, o = {}) {
  const ctx = canvas.getContext("2d");
  canvas.width = W; canvas.height = H;
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ({ explainer, chart, meme, quote, tierlist, ladder, grid, headline }[g.kind] || quote)(ctx, g, o);
}
