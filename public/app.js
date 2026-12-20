import { LESSONS, TRACKS } from "./content/academy.js";
import { LEVELS } from "./content/skills.js";
import { GLOSSARY, lookup } from "./content/glossary.js";
import { GUESSTIMATES } from "./content/reps.js";
import { PLAYBOOK, HOOKS, CHECKLIST, CATEGORY_INFO } from "./content/xplaybook.js";
import { FORMATS, formatById } from "./content/xformats.js";
import { drawGraphic } from "./graphics.js";

// ───────────────────────── compatibility (older phones) ─────────────────────────
if (typeof AbortSignal !== "undefined" && !AbortSignal.timeout) {
  AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(new DOMException("Timed out", "TimeoutError")), ms); return c.signal; };
}
const last = (a) => (a && a.length ? a[a.length - 1] : undefined);
window.__dcBooted = true;

// ───────────────────────── state & storage ─────────────────────────
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const LS = {
  get(k, d) { try { const v = localStorage.getItem("dc:" + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem("dc:" + k, JSON.stringify(v)); } catch {} },
};
const S = {
  edition: null, meta: null, viewing: null, markets: null, newLinks: new Set(), polling: null, pollStart: 0,
  read: new Set(LS.get("read", [])), saved: LS.get("saved", {}), lessons: LS.get("lessons", {}),
  steps: LS.get("steps", {}), quiz: LS.get("quiz", {}), used: LS.get("xused", {}),
  prefs: { name: "", level: 2, handle: "", ...LS.get("prefs", {}) },
};
const persist = () => {
  LS.set("read", [...S.read].slice(-1500)); LS.set("saved", S.saved); LS.set("lessons", S.lessons);
  LS.set("steps", S.steps); LS.set("quiz", S.quiz); LS.set("prefs", S.prefs); LS.set("xused", S.used);
};

// ───────────────────────── helpers ─────────────────────────
const esc = (s = "") => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const TZ = "Asia/Kolkata";
const fmtTime = (d) => new Date(d).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const fmtDate = (d, o = {}) => new Date(d).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: TZ, ...o });
const istDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const editionDay = (d = new Date()) => new Date(d).toISOString().slice(0, 10); // edition day starts 5:30 am IST
const edDay = (ed) => ed?.day || ed?.istDay;
function ago(d) {
  if (!d) return "";
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return "just now"; if (m < 60) return m + " min ago";
  const h = Math.round(m / 60); if (h < 24) return h + "h ago";
  return Math.round(h / 24) + "d ago";
}
const dayIndex = () => Math.floor((new Date(istDay()) - new Date("2026-01-01")) / 864e5);
const rot = (arr, off = 0) => arr[(((dayIndex() + off) % arr.length) + arr.length) % arr.length];
const searchUrl = (q) => "https://www.google.com/search?q=" + encodeURIComponent(q);
function toast(msg, ms = 3400) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms); }
const itemKey = (it) => it.link || it.id;
const PE_LESSONS = LESSONS.filter((l) => l.track === "pe");

// Jargon highlighting: AI-chosen terms first, then the built-in glossary (max 4 per text).
const AUTO_SKIP = new Set(["equity", "stake", "exit", "yield", "valuation", "inflation", "acquisition", "liquidity", "corpus", "tariff", "leverage", "recession", "volatility", "consolidated", "standalone", "buyback", "promoter", "mutual fund", "private equity", "venture capital", "gdp", "ipo", "upi", "ev", "nii", "roc", "fii", "carry", "nifty", "sensex", "deleveraging", "net profit", "dau", "mau", "nav", "lp", "gp", "pat", "bps", "cad", "aum", "fpi", "dii", "nim", "fta", "escrow", "covenants", "indemnity", "sha", "spa", "ncd", "ccd", "ioi", "cim", "ibc", "reit", "invit", "pipe", "catch-up", "clawback", "senior debt", "data room", "carve-out"]);
const AUTO_TERMS = Object.keys(GLOSSARY).filter((k) => !AUTO_SKIP.has(k) && k.length >= 3).sort((a, b) => b.length - a.length);
const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function highlight(text, jargon = []) {
  let html = esc(text);
  if (!text) return html;
  const defs = new Map();
  for (const j of jargon || []) if (j.term && j.meaning) defs.set(j.term.toLowerCase(), j.meaning);
  const terms = [...defs.keys(), ...AUTO_TERMS.filter((t) => !defs.has(t))];
  const used = new Set(); let count = 0;
  const pattern = new RegExp("(^|[^\\w-])(" + terms.map((t) => reEsc(esc(t))).join("|") + ")(?=$|[^\\w-])", "gi");
  html = html.replace(pattern, (m, pre, word) => {
    const key = word.toLowerCase();
    if (used.has(key) || count >= 4) return m;
    const def = defs.get(key) || GLOSSARY[key];
    if (!def) return m;
    if (!defs.has(key) && word.length <= 4 && word !== word.toUpperCase()) return m;
    used.add(key); count++;
    return `${pre}<span class="term" tabindex="0" data-def="${esc(def)}" data-term="${esc(word)}">${word}</span>`;
  });
  return html;
}

// Tiny markdown renderer for lessons & guides.
function md(src) {
  const lines = src.replace(/\r/g, "").split("\n");
  let out = "", list = null, inCode = false, code = [], table = [];
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  const flushList = () => { if (list) { out += `</${list}>`; list = null; } };
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter((r) => !/^\|\s*-/.test(r)).map((r) => r.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim()));
    out += "<table><thead><tr>" + rows[0].map((c) => `<th>${inline(c)}</th>`).join("") + "</tr></thead><tbody>" +
      rows.slice(1).map((r) => "<tr>" + r.map((c) => `<td>${inline(c)}</td>`).join("") + "</tr>").join("") + "</tbody></table>";
    table = [];
  };
  for (const l of lines) {
    if (l.trim().startsWith("```")) {
      if (inCode) { out += `<pre><code>${esc(code.join("\n"))}</code></pre>`; code = []; inCode = false; } else { flushList(); flushTable(); inCode = true; }
      continue;
    }
    if (inCode) { code.push(l); continue; }
    if (/^\s*\|/.test(l)) { flushList(); table.push(l); continue; } else flushTable();
    if (/^###\s+/.test(l)) { flushList(); out += `<h3>${inline(l.replace(/^###\s+/, ""))}</h3>`; continue; }
    if (/^\s*-\s+/.test(l)) { if (list !== "ul") { flushList(); out += "<ul>"; list = "ul"; } out += `<li>${inline(l.replace(/^\s*-\s+/, ""))}</li>`; continue; }
    if (/^\s*\d+\.\s+/.test(l)) { if (list !== "ol") { flushList(); out += "<ol>"; list = "ol"; } out += `<li>${inline(l.replace(/^\s*\d+\.\s+/, ""))}</li>`; continue; }
    if (!l.trim()) { flushList(); continue; }
    flushList(); out += `<p>${inline(l)}</p>`;
  }
  flushList(); flushTable();
  return out;
}

function spark(values, w = 140, h = 26, color) {
  if (!values || values.length < 2) return "";
  const min = Math.min(...values), max = Math.max(...values), r = max - min || 1;
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * w},${h - 3 - ((v - min) / r) * (h - 6)}`).join(" ");
  const c = color || (values[values.length - 1] >= values[0] ? "#15925E" : "#D2453B");
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><polyline fill="none" stroke="${c}" stroke-width="2" points="${pts}"/></svg>`;
}
function fmtNum(q) {
  const v = q.price; if (v == null) return "–";
  if (q.fmt === "inr") return "₹" + Math.round(v).toLocaleString("en-IN");
  if (q.fmt === "fx" || q.fmt === "dec") return v.toFixed(2);
  if (q.fmt === "usd") return "$" + v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return v.toLocaleString(q.sym?.startsWith("^NSE") || q.sym?.startsWith("^BSE") ? "en-IN" : "en-US", { maximumFractionDigits: 2 });
}
const isUpGood = (q) => (q.inverseColor ? q.pct < 0 : q.pct >= 0);

// ───────────────────────── data loading & live refresh ─────────────────────────
async function getJSON(url, timeout = 20000, opts = {}) {
  const r = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(timeout), ...opts });
  if (!r.ok) {
    let msg = "HTTP " + r.status;
    try { const j = await r.json(); if (j.error) msg += ": " + j.error; } catch {}
    throw new Error(msg);
  }
  return r.json();
}
function allItems(ed) {
  if (!ed) return [];
  return [...(ed.business || []), ...(ed.policy || []), ...(ed.global || []), ...(ed.vc?.stories || []), ...(ed.pe?.stories || []), ...(ed.ai || []), ...(ed.insider || [])];
}
function markNew(ed) {
  const seen = LS.get("seen", { day: null, links: [] });
  const links = allItems(ed).map((x) => x.link);
  if (seen.day === edDay(ed) && seen.links.length) {
    const old = new Set(seen.links);
    links.forEach((l) => { if (!old.has(l)) S.newLinks.add(l); });
  }
  const merged = seen.day === edDay(ed) ? [...new Set([...seen.links, ...links])] : links;
  LS.set("seen", { day: edDay(ed), links: merged.slice(-600) });
}
async function loadEdition({ poll = false } = {}) {
  const basicWait = !S.edition;
  const r = await getJSON(poll ? `/api/edition?poll=1&t=${Date.now()}` : "/api/edition", basicWait ? 295000 : 30000);
  S.meta = r._meta || {};
  if (r.error) throw new Error(r.error);
  if (r.empty) { S.edition = null; return false; }
  delete r._meta;
  const changed = !S.edition || S.edition.generatedAt !== r.generatedAt;
  // A separate X Studio run updates the drafts without changing the edition's timestamp.
  const xChanged = !changed && (S.edition?.xstudio?.generatedAt || null) !== (r.xstudio?.generatedAt || null);
  if (changed) { markNew(r); S.edition = r; }
  else if (xChanged) S.edition = r;
  return changed ? true : xChanged ? "x" : false;
}
function startPolling() {
  if (S.polling) return;
  S.pollStart = Date.now();
  S.polling = setInterval(async () => {
    const elapsed = Date.now() - S.pollStart;
    try {
      const before = S.edition?.generatedAt;
      const changed = await loadEdition({ poll: true });
      if (changed) {
        stopPolling();
        const n = before ? [...S.newLinks].length : 0;
        toast(changed === "x" ? (S.edition.xstudio?.posts?.length ? "Today's X Studio drafts are ready" : "X Studio drafts will be retried shortly") : before ? (n ? `Updated: ${n} new stor${n === 1 ? "y" : "ies"} (marked NEW)` : "Updated with the latest edition") : "Today's edition is ready");
        renderHeader(); route(); return;
      }
      if (!S.meta.refreshing) {
        stopPolling();
        if (S.meta.lastError) toast("The update didn't finish. Details are on the Sources & status page.", 5000);
        renderHeader(); route(); return;
      }
    } catch {}
    if (elapsed > 6.5 * 60000) { stopPolling(); toast("Still working in the background. Check back in a few minutes."); }
    renderRefreshBar();
  }, 10000);
  renderRefreshBar();
  clearInterval(S.barTimer); S.barTimer = setInterval(() => (S.polling ? renderRefreshBar() : clearInterval(S.barTimer)), 1000);
}
function stopPolling() { clearInterval(S.polling); S.polling = null; renderRefreshBar(); setUpdateBtn(false); }
function renderRefreshBar() {
  const bar = $("#refreshBar");
  if (!S.polling) { bar.hidden = true; return; }
  const s = Math.round((Date.now() - S.pollStart) / 1000);
  const mode = S.meta?.refreshMode;
  bar.hidden = false;
  bar.innerHTML = `<span class="spin"></span> ${mode === "deep" ? "Preparing today's full edition (analysis, desks and X Studio drafts). This takes 2–4 minutes" : mode === "x" ? "Writing today's X Studio drafts. This takes 2–4 minutes" : "Fetching the latest stories and rewriting them. About a minute"} · ${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} — you can keep reading.`;
  setUpdateBtn(true);
}
function setUpdateBtn(busy) {
  const btn = $("#btnUpdate"); btn.classList.toggle("busy", busy); btn.querySelector("span").textContent = busy ? "Updating…" : "Update now";
}
async function updateNow() {
  if (S.polling) { toast("An update is already running."); return; }
  setUpdateBtn(true);
  try {
    const r = await getJSON("/api/refresh", 30000, { method: "POST" });
    if (r.status === "started" || r.status === "running") { S.meta = { ...(S.meta || {}), refreshing: true, refreshMode: r.mode }; startPolling(); return; }
    if (r.status === "too-soon") toast(`Updated ${r.minutes} min ago. You can update again in ${r.wait} min.`);
    else if (r.status === "no-storage") toast("Live updates need Vercel Blob connected (see Sources & status).", 5000);
    else toast("Couldn't start an update: " + (r.error || r.status));
  } catch { toast("Couldn't reach the server. Check your connection."); }
  setUpdateBtn(false);
}
async function loadMarkets() {
  try { const m = await getJSON("/api/markets", 20000); if (m.quotes?.length) S.markets = m; } catch {}
  if (!S.markets && S.edition?.markets?.quotes?.length) S.markets = { ...S.edition.markets, snapshot: true };
  renderTicker();
  const el = document.getElementById("mkCard");
  if (el) el.outerHTML = marketsCard();
}

// ───────────────────────── header & ticker ─────────────────────────
function renderHeader() {
  const now = new Date();
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: TZ }).format(now));
  const greet = h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  const name = S.prefs.name ? ", " + esc(S.prefs.name) : "";
  const ed = S.edition;
  $("#dateline").innerHTML = `${fmtDate(now)} · ${greet}${name}${ed ? ` — today is about a <b>${estimateMinutes(ed)}-minute read</b>` : ""}`;
  const parts = [];
  if (ed) parts.push(`Updated <b>${fmtTime(ed.generatedAt)}</b> · ${ago(ed.generatedAt)}`);
  if (ed?.deepAt && ed.deepAt !== ed.generatedAt) parts.push(`Morning edition ${fmtTime(ed.deepAt)}`);
  $("#updated").innerHTML = parts.join("<br>");
  const st = LS.get("streak", { last: null, count: 0 });
  $("#streak").textContent = `◆ ${st.count}-day streak`;
}
function estimateMinutes(ed) {
  const n = 3 + (ed.business?.length || 0) * 0.6 + (ed.policy?.length || 0) * 0.6 + (ed.vc?.stories?.length || 0) * 0.5 + (ed.pe?.stories?.length || 0) * 0.5 + 8;
  return Math.max(8, Math.round(n));
}
function bumpStreak() {
  const st = LS.get("streak", { last: null, count: 0 });
  const today = istDay();
  if (st.last === today) return;
  const y = istDay(new Date(Date.now() - 864e5));
  st.count = st.last === y ? st.count + 1 : 1; st.last = today;
  LS.set("streak", st);
}
function renderTicker() {
  const q = S.markets?.quotes || [];
  const track = $("#tickerTrack");
  if (!q.length) { track.innerHTML = `<span class="tk-empty">Market data unavailable right now</span>`; track.style.animation = "none"; return; }
  const one = q.map((x) => `<span class="tk"><b>${esc(x.name)}</b>${fmtNum(x)} <span class="${isUpGood(x) ? "u" : "d"}">${x.pct >= 0 ? "▲" : "▼"} ${Math.abs(x.pct ?? 0).toFixed(2)}%</span></span>`).join("");
  track.innerHTML = one + one;
  track.style.animation = "";
}

// ───────────────────────── story rendering ─────────────────────────
const SECTION_NAME = { business: "Business", policy: "Policy", vc: "Startups", pe: "PE", global: "Global", ai: "AI", insider: "Insider" };
function storyHTML(it, { big = false, showSection = false } = {}) {
  const key = itemKey(it);
  const read = S.read.has(key) ? " read" : "";
  const saved = S.saved[key] ? " on" : "";
  const isNew = S.newLinks.has(it.link) && !S.viewing;
  const imp = it.impact ? `<div class="imp">Impact&nbsp;${[1, 2, 3, 4, 5].map((i) => `<s class="${i <= it.impact ? "f" : ""}"></s>`).join("")}&nbsp;${esc(it.scope || "")}${it.sector ? " · " + esc(it.sector) : ""}</div>` : "";
  const also = it.alsoIn?.length ? `<span>· also in ${esc(it.alsoIn.slice(0, 3).join(", "))}</span>` : "";
  const sec = showSection ? `<span class="kind">${esc(SECTION_NAME[it.section] || it.section)}</span>` : "";
  const kind = it.kind ? `<span class="kind ${it.section === "pe" ? "pe" : ""}">${esc(it.kind)}</span>` : "";
  return `<article class="story${read}" data-key="${esc(key)}">
    <div class="src">${isNew ? '<span class="fresh-tag">NEW</span>' : ""}${sec}${kind}<b>${esc(it.source)}</b>${it.published ? `<span>· ${ago(it.published)}</span>` : ""}${also}</div>
    <h4 style="${big ? "font-size:20px" : ""}"><a href="${esc(it.link)}" target="_blank" rel="noopener" data-open="${esc(key)}">${esc(it.headline)}</a></h4>
    ${it.summary ? `<div class="sum">${highlight(it.summary, it.jargon)}</div>` : ""}
    ${it.why ? `<div class="why"><b>Why it matters:</b> ${highlight(it.why, it.jargon)}</div>` : ""}
    ${it.watch ? `<div class="why"><b>Watch:</b> ${esc(it.watch)}</div>` : ""}
    ${it.takeaway ? `<div class="why"><b>Takeaway:</b> ${esc(it.takeaway)}</div>` : ""}
    ${it.tryThis ? `<div class="why"><b>Try this:</b> ${esc(it.tryThis)}</div>` : ""}
    ${imp}
    <div class="acts"><a href="${esc(it.link)}" target="_blank" rel="noopener" data-open="${esc(key)}">Read original ↗</a><button data-save="${esc(key)}" class="${saved}">${saved ? "★ Saved" : "☆ Save"}</button><button data-read="${esc(key)}">${read ? "Mark unread" : "✓ Mark read"}</button></div>
  </article>`;
}
const list = (items, opts) => (items?.length ? items.map((x) => storyHTML(x, opts)).join("") : `<div class="muted small">Nothing here in this edition.</div>`);
function card(title, color, meta, body, moreHref, id = "") {
  return `<section class="card"${id ? ` id="${id}"` : ""}><div class="card-h"><h3><i style="background:var(--${color})"></i>${title}</h3><span class="meta">${meta || ""}</span></div>${body}${moreHref ? `<div style="margin-top:12px"><a class="more" href="${moreHref}">See all →</a></div>` : ""}</section>`;
}
function marketsCard() {
  const q = S.markets?.quotes || [];
  if (!q.length) return `<section class="card" id="mkCard"><div class="card-h"><h3><i style="background:var(--sat)"></i>Markets</h3></div><div class="muted small">Loading market data…</div></section>`;
  const pick = ["^NSEI", "^BSESN", "INR=X", "GOLDINR"];
  const main = pick.map((s) => q.find((x) => x.sym === s)).filter(Boolean);
  const rest = q.filter((x) => !pick.includes(x.sym));
  const cell = (x) => `<div class="m" title="${esc(x.note || "")}"><div class="n">${esc(x.name)}</div><div class="v">${fmtNum(x)}</div><div class="c ${isUpGood(x) ? "up" : "dn"}">${x.pct >= 0 ? "▲" : "▼"} ${Math.abs(x.pct).toFixed(2)}%${x.sym === "INR=X" ? (x.pct >= 0 ? " (₹ weaker)" : " (₹ stronger)") : ""}</div>${spark(x.spark, 140, 24, x.inverseColor ? (last(x.spark) >= x.spark?.[0] ? "#D2453B" : "#15925E") : null)}</div>`;
  return `<section class="card" id="mkCard"><div class="card-h"><h3><i style="background:var(--sat)"></i>Markets</h3><span class="meta">${S.markets.snapshot ? "snapshot " : "as of "}${fmtTime(S.markets.asOf)} · delayed</span></div>
    <div class="mk">${main.map(cell).join("")}</div>
    <div class="mk-mini">${rest.map((x) => `<div><span>${esc(x.name)}</span><span>${fmtNum(x)} <span class="${isUpGood(x) ? "up" : "dn"}">${x.pct >= 0 ? "+" : ""}${x.pct.toFixed(2)}%</span></span></div>`).join("")}</div>
    <div class="muted small" style="margin-top:8px">*Gold ₹/10g is international parity (excludes import duty and GST).</div></section>`;
}
function briefCard(ed) {
  const items = (ed.brief || []).slice(0, 3);
  return `<section class="card dark"><div class="card-h"><h3>Today's must-knows</h3><span class="meta">the 3 things that matter</span></div>
    ${items.map((b, i) => `<div class="bitem"><div class="bnum">${i + 1}</div><div><span class="tag ${esc(b.tag || "")}">${esc(b.tag || "Top")}</span>
      <h4><a href="${esc(b.link)}" target="_blank" rel="noopener">${esc(b.headline)}</a></h4>
      <p><b>So what:</b> ${esc(b.sowhat || "")}</p>
      ${b.analysis ? `<details class="analysis"><summary>Read the analysis</summary><p>${highlight(b.analysis)}</p></details>` : ""}</div></div>`).join("") || '<div class="muted">No brief yet.</div>'}
  </section>`;
}
function dealsTable(deals, max = 99, { showDesk = false } = {}) {
  if (!deals?.length) return `<div class="muted small">No deals extracted in this edition.</div>`;
  return `<table class="tbl"><thead><tr><th>Company</th><th>Type</th><th class="hide-sm">Round / stake</th><th>Amount</th><th class="hide-sm">Investors / buyer</th><th class="hide-sm">Sector</th></tr></thead><tbody>
    ${deals.slice(0, max).map((d) => `<tr><td>${S.newLinks.has(d.link) && !S.viewing ? '<span class="fresh-tag">NEW</span>' : ""}<a class="co" href="${esc(d.link)}" target="_blank" rel="noopener">${esc(d.company)}</a>${d.oneLiner ? `<div class="sub">${esc(d.oneLiner)}</div>` : ""}</td>
      <td><span class="pill ${esc((d.type || "").split(/[ /]/)[0])}">${esc(d.type || "")}</span>${showDesk && d.desk === "pe" ? ' <span class="pill PE">PE</span>' : ""}</td><td class="hide-sm">${esc(d.round || "")}</td><td class="num">${esc(d.amount || "—")}</td>
      <td class="hide-sm">${esc(d.investors || "")}</td><td class="hide-sm sub">${esc(d.sector || "")}</td></tr>`).join("")}
  </tbody></table>`;
}
function dealOfDayHTML(dd, { compact = false, pe = false } = {}) {
  if (!dd) return "";
  const ul = (a) => `<ul>${(a || []).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`;
  if (compact) return `<div class="x"><div class="k">${pe ? "PE deal of the day" : "VC deal of the day"}</div><h4>${esc(dd.title)}</h4><p>${esc(dd.whatHappened)}</p><div class="row-btns"><a class="btn ${pe ? "navy" : "vio"}" href="#/${pe ? "pe" : "vc"}">Break it down →</a></div></div>`;
  return `<section class="card dod"><div class="card-h"><h3><i style="background:var(--${pe ? "navy" : "vio"})"></i>${pe ? "PE deal of the day · think like an associate" : "Deal of the day · think like an analyst"}</h3><a class="more" href="${esc(dd.link)}" target="_blank" rel="noopener">Source: ${esc(dd.source)} ↗</a></div>
    <h4>${esc(dd.title)}</h4><div class="sum">${highlight(dd.whatHappened)}</div>
    <div class="cols ${pe && dd.exitRoutes?.length ? "c4" : ""}"><div><h5>${pe ? "Investment case & levers" : "Why investors might back it"}</h5>${ul(dd.thesis)}</div><div><h5>What could go wrong</h5>${ul(dd.risks)}</div>${pe && dd.exitRoutes?.length ? `<div><h5>Possible exits</h5>${ul(dd.exitRoutes)}</div>` : ""}<div><h5>${pe ? "Questions for management" : "Questions for the founder"}</h5>${ul(dd.askFounder)}</div></div>
    ${dd.concept ? `<div class="concept"><b>Concept this teaches:</b> ${highlight(dd.concept)}</div>` : ""}
  </section>`;
}
function quizHTML(lesson, ctx) {
  const q = lesson.quiz; if (!q) return "";
  const ans = S.quiz[lesson.id];
  return `<div class="k">Concept check</div><h4 style="font-size:15.5px">${esc(q.q)}</h4>
    ${q.options.map((o, i) => `<button class="opt ${ans != null ? (i === q.answer ? "right" : i === ans ? "wrong" : "") : ""}" data-quiz="${lesson.id}" data-i="${i}" data-ctx="${ctx}" ${ans != null ? "disabled" : ""}>${String.fromCharCode(65 + i)} · ${esc(o)}</button>`).join("")}
    ${ans != null ? `<div class="explain">${ans === q.answer ? "✓ Correct. " : "Not quite. "}${esc(q.explain)} <a href="#/academy/${lesson.id}">Lesson →</a></div>` : ""}`;
}

// ───────────────────────── views ─────────────────────────
function banners(ed, { archive = false } = {}) {
  const b = [];
  if (archive) b.push(`<div class="banner info">You're viewing the edition from <b>${fmtDate(ed.generatedAt)}</b>. <a href="#/today">Back to today →</a></div>`);
  if (!archive && S.meta?.lastError && !S.polling) b.push(`<div class="banner">The last update didn't finish, so you're seeing the previous edition. <a href="#/status">See why →</a></div>`);
  if (!archive && S.meta?.storage === "none") b.push(`<div class="banner">${S.meta.storageError ? "Storage isn't responding, so this edition was built on request." : "Running in basic mode: connect Vercel Blob for faster, fuller updates."} <a href="#/status">Details →</a></div>`);
  if (!ed.aiUsed) b.push(`<div class="banner">AI summaries weren't available for this edition, so headlines are ranked by rules. <a href="#/status">Details →</a></div>`);
  if (!archive && edDay(ed) && edDay(ed) !== editionDay() && !S.polling) b.push(`<div class="banner info">This is ${fmtDate(ed.generatedAt, { weekday: "long", year: undefined })}'s edition; today's is being prepared.</div>`);
  return b.join("");
}
function viewToday(ed, { archive = false } = {}) {
  if (!ed) return noEdition();
  const lesson = rot(LESSONS);
  const peLesson = rot(PE_LESSONS, 3);
  const g = rot(GUESSTIMATES);
  const posts = ed.xstudio?.posts || [];
  const allDeals = [...(ed.vc?.deals || []), ...(ed.pe?.deals || [])];
  return `${banners(ed, { archive })}
    <div class="grid g-2-1">${briefCard(ed)}${marketsCard()}</div>
    <section class="card"><div class="card-h"><h3><i style="background:var(--vio)"></i>Today's deals · VC &amp; PE</h3><span class="meta"><a class="more" href="#/vc">VC Desk →</a> &nbsp; <a class="more" href="#/pe">PE Desk →</a></span></div>
      ${ed.vc?.pulse ? `<div class="pulse-box"><b>VC pulse:</b> ${highlight(ed.vc.pulse)}</div>` : ""}${ed.pe?.pulse ? `<div class="pulse-box pe" style="margin-top:8px"><b>PE pulse:</b> ${highlight(ed.pe.pulse)}</div>` : ""}
      <div style="margin-top:14px">${dealsTable(allDeals, 8, { showDesk: true })}</div></section>
    <div class="grid g-2">
      ${card("Startups & VC", "vio", `${ed.vc?.stories?.length || 0} stories`, list((ed.vc?.stories || []).slice(0, 3)), "#/vc")}
      ${card("Private Equity", "navy", `${ed.pe?.stories?.length || 0} stories`, list((ed.pe?.stories || []).slice(0, 3)), "#/pe")}
      ${card("Business & Markets", "sat", `${ed.business?.length || 0} stories`, list((ed.business || []).slice(0, 3)), "#/news/business")}
      ${card("Policy & Politics", "crim", "business-impact only", list((ed.policy || []).slice(0, 3)), "#/news/policy")}
    </div>
    <div class="grid g-4">
      <section class="card x"><div class="k">Academy · lesson of the day</div><h4>${esc(lesson.title)}</h4><p>${esc(lesson.summary)}</p><div class="row-btns"><a class="btn teal" href="#/academy/${lesson.id}">Read · ${lesson.mins} min</a></div></section>
      <section class="card x pe-concept"><div class="k">PE concept of the day</div><h4>${esc(peLesson.title)}</h4><p>${esc(peLesson.summary)}</p><div class="row-btns"><a class="btn navy" href="#/academy/${peLesson.id}">Learn · ${peLesson.mins} min</a></div></section>
      <section class="card x" id="todayQuiz">${quizHTML(lesson, "today")}</section>
      <section class="card x"><div class="k">Guesstimate · 7 minutes</div><h4>${esc(g.q)}</h4><details><summary class="small muted" style="cursor:pointer;margin-top:6px">Show a structure</summary><p style="margin-top:6px">${esc(g.hint)}</p></details></section>
    </div>
    <section class="card xteaser"><div class="card-h"><h3><i style="background:var(--ink)"></i>X Studio · today's post drafts</h3><a class="more" href="#/x">Open X Studio →</a></div>
      ${posts.length ? `<div class="xt-grid">${["news", "explainer", "data", "engagement"].map((c) => posts.find((p) => p.category === c)).filter(Boolean).map((p) => `<a class="xt" href="#/x/${p.category}"><span class="k">${esc(CATEGORY_INFO[p.category]?.label || p.category)}</span><span class="xt-text">${esc(p.text.slice(0, 140))}${p.text.length > 140 ? "…" : ""}</span></a>`).join("")}</div><div class="small muted" style="margin-top:8px">${posts.length} drafts across ${new Set(posts.map((p) => p.category)).size} formats, with hooks explained and graphics ready to download.</div>` : `<div class="muted small">Drafts are written with the morning edition.</div>`}
    </section>
    <div class="grid g-2">
      ${card("Global", "teal", "what moves Indian markets", list((ed.global || []).slice(0, 4)), "#/news/global")}
      ${card("Insider reads", "ink", "essays from investors", list((ed.insider || []).slice(0, 3)))}
    </div>`;
}

function viewVC(ed) {
  if (!ed) return noEdition();
  const deals = ed.vc?.deals || [];
  const types = ["All", ...new Set(deals.map((d) => d.type).filter(Boolean))];
  const filt = viewVC.filter || "All";
  return `<div><h2 class="section-title">VC Desk</h2><p class="section-sub">Every startup funding round, acquisition, fund launch and IPO filing in today's news, and how an analyst would think about it.</p></div>
    ${banners(ed)}
    ${ed.vc?.pulse ? `<div class="pulse-box"><b>Deal-flow pulse:</b> ${highlight(ed.vc.pulse)}</div>` : ""}
    <section class="card"><div class="card-h"><h3><i style="background:var(--vio)"></i>Deals tracker</h3><div class="chips">${types.map((t) => `<button class="chip ${t === filt ? "on" : ""}" data-dealfilter="${esc(t)}">${esc(t)}</button>`).join("")}</div></div>${dealsTable(deals.filter((d) => filt === "All" || d.type === filt))}</section>
    ${dealOfDayHTML(ed.vc?.dealOfDay)}
    <div class="grid g-2-1">
      ${card("Startup, VC & M&A stories", "vio", `${ed.vc?.stories?.length || 0} stories`, list(ed.vc?.stories))}
      <div class="grid" style="align-content:start">
        ${card("Insider reads", "ink", "how investors think", list(ed.insider))}
        <section class="card x"><div class="k">Build insider knowledge</div><h4>The Academy</h4><p>${LESSONS.length} short lessons: fund economics, term sheets, metrics, India's ecosystem, private equity and the intern playbook.</p><div class="row-btns"><a class="btn teal" href="#/academy">Open Academy →</a></div></section>
      </div>
    </div>`;
}

function viewPE(ed) {
  if (!ed) return noEdition();
  const done = PE_LESSONS.filter((l) => S.lessons[l.id]).length;
  return `<div><h2 class="section-title">PE Desk</h2><p class="section-sub">Buyouts, growth stakes, exits, fundraises and private credit, plus the concepts behind them.</p></div>
    ${banners(ed)}
    ${ed.pe?.pulse ? `<div class="pulse-box pe"><b>PE pulse:</b> ${highlight(ed.pe.pulse)}</div>` : ""}
    <section class="card"><div class="card-h"><h3><i style="background:var(--navy)"></i>PE deals tracker</h3><span class="meta">${ed.pe?.deals?.length || 0} deals</span></div>${dealsTable(ed.pe?.deals)}</section>
    ${dealOfDayHTML(ed.pe?.dealOfDay, { pe: true })}
    <div class="grid g-2-1">
      ${card("Private equity stories", "navy", `${ed.pe?.stories?.length || 0} stories`, list(ed.pe?.stories))}
      <section class="card"><div class="card-h"><h3><i style="background:var(--navy)"></i>PE concepts</h3><span class="meta">${done}/${PE_LESSONS.length} done</span></div>
        <div class="progress" style="margin-bottom:10px"><i style="width:${(done / PE_LESSONS.length) * 100}%;background:var(--navy)"></i></div>
        ${PE_LESSONS.map((l) => `<a class="concept-row ${S.lessons[l.id] ? "done" : ""}" href="#/academy/${l.id}"><span class="check">✓</span><span><b>${esc(l.title)}</b><br><span class="small muted">${l.mins} min · ${esc(l.summary.slice(0, 90))}${l.summary.length > 90 ? "…" : ""}</span></span></a>`).join("")}
      </section>
    </div>`;
}

function viewNews(ed, tab = "business") {
  if (!ed) return noEdition();
  const tabs = [["business", "Business & Markets"], ["policy", "Policy & Politics"], ["global", "Global"]];
  const notes = { business: "Indian companies, markets and the economy.", policy: "Only government, regulatory, court and political news with real business or nationwide impact, scored 1–5.", global: "World business news that moves Indian markets." };
  return `<div><h2 class="section-title">News</h2><p class="section-sub">${notes[tab] || ""}</p></div>
    ${banners(ed)}
    <div class="chips">${tabs.map(([k, l]) => `<a class="chip ${k === tab ? "on" : ""}" href="#/news/${k}" style="text-decoration:none">${l}</a>`).join("")}</div>
    <section class="card">${list(ed[tab] || [])}</section>`;
}

// ───────────────────────── X Studio ─────────────────────────
function charCount(t) { // X counts links as 23 and most emoji as 2
  return [...String(t || "").replace(/https?:\/\/\S+/g, "x".repeat(23))].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2000 && /\p{Extended_Pictographic}/u.test(ch) ? 2 : 1), 0);
}
function postText(p) {
  if (p.format === "poll" && p.poll) return `${p.text}\n\nPoll: ${p.poll.question}\n${p.poll.options.map((o, i) => `${i + 1}. ${o}`).join("\n")}`;
  return [p.text, ...(p.thread || [])].join("\n\n");
}
function postCard(p, ed) {
  const used = S.used[`${edDay(ed)}:${p.id}`];
  const tweets = [p.text, ...(p.thread || [])];
  const style = p.style && p.style !== "Original" ? `<span class="xstyle">${esc(p.style)} style</span>` : "";
  const fmt = p.format === "thread" ? `Thread · ${tweets.length} posts` : p.format === "poll" ? "Poll" : "Single post";
  const f = p.formatId ? formatById(p.formatId) : null;
  return `<article class="xpost ${used ? "used" : ""}" id="post-${esc(p.id)}">
    <div class="xpost-h"><div><div class="xangle">${esc(p.angle || "")}</div><div class="xmeta"><span class="xfmt">${fmt}</span>${style}${f ? `<a class="xformat" href="#/x/formats" data-fmt="${f.n}" title="${esc(f.why)}">#${f.n} ${esc(f.name)}</a>` : ""}</div></div>${used ? '<span class="xused">Posted ✓</span>' : ""}</div>
    ${p.flags?.length ? `<div class="xflag">⚠ Contains "${esc(p.flags[0])}", which could read as investment advice. Reword before posting.</div>` : ""}
    ${p.verify?.length ? `<div class="xverify">Uses "${esc(p.verify[0])}": only keep it if the source actually confirms it.</div>` : ""}
    ${p.blanks ? `<div class="xverify">Template: replace every [bracket] with your real details before posting.</div>` : ""}
    <div class="xtweets">${tweets.map((t, i) => { const n = charCount(t); return `<div class="xtweet"><div class="xtext">${esc(t)}</div><div class="xcount ${n > 280 ? "over" : ""}">${tweets.length > 1 ? `${i + 1}/${tweets.length} · ` : ""}${n}/280</div></div>`; }).join("")}
      ${p.poll ? `<div class="xpoll"><div class="small"><b>${esc(p.poll.question)}</b></div>${p.poll.options.map((o) => `<div class="xopt">${esc(o)}<span class="${o.length > 25 ? "over" : ""}">${o.length}/25</span></div>`).join("")}</div>` : ""}
    </div>
    ${p.graphic ? `<div class="xgraphic"><canvas data-graphic="${esc(p.id)}" width="1600" height="900"></canvas><div class="row-btns"><button class="btn ghost" data-dl="${esc(p.id)}">⬇ Download image</button><span class="small muted">Attach this to the ${p.format === "thread" ? "first post" : "post"}</span></div></div>` : ""}
    <div class="xhook"><b>Why it works:</b> ${esc(p.hook || "")}</div>
    ${p.sources?.length ? `<div class="xsrc">Based on: ${p.sources.map((s) => `<a href="${esc(s.link)}" target="_blank" rel="noopener">${esc(s.source)} ↗</a>`).join(" · ")}</div>` : ""}
    <div class="row-btns"><button class="btn" data-copypost="${esc(p.id)}">Copy ${p.format === "thread" ? "thread" : "text"}</button>
      <a class="btn ghost" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(p.text)}">Open in X${p.format === "thread" ? " (first post)" : ""}</a>
      <button class="btn ghost" data-usedpost="${esc(p.id)}">${used ? "Undo posted" : "Mark as posted"}</button></div>
  </article>`;
}
function viewFormats(ed) {
  const posts = ed?.xstudio?.posts || [];
  const filt = viewFormats.filter || "all";
  const tags = { use: "✓ Use as is", adapt: "⚠ Adapt (safer version)", avoid: "✗ Study only: post the honest version" };
  const list = FORMATS.filter((f) => filt === "all" || f.use === filt);
  return `<div class="grid g-2-1" style="align-items:end"><div><h2 class="section-title">Format library · 42 formats</h2><p class="section-sub">Post formats that repeatedly travel on X, adapted for a business, finance, VC and MBA account. Every daily draft in X Studio is tagged with the format it uses.</p></div>
      <div style="text-align:right"><a class="more" href="#/x">← Back to today's drafts</a></div></div>
    <div class="chips">${[["all", `All (${FORMATS.length})`], ["use", "✓ Use"], ["adapt", "⚠ Adapt"], ["avoid", "✗ Study only"]].map(([k, l]) => `<button class="chip ${filt === k ? "on" : ""}" data-fmtfilter="${k}">${l}</button>`).join("")}</div>
    <div class="fmt-grid">${list.map((f) => {
      const uses = posts.filter((p) => p.formatId === f.n);
      return `<article class="fmt ${f.use}" id="fmt-${f.n}"><div class="fmt-h"><span class="fmt-n">#${f.n}</span><span class="fmt-tag ${f.use}">${tags[f.use].split(":")[0]}</span></div>
        <h4>${esc(f.name)}</h4>
        <p><b>Why it works:</b> ${esc(f.why)}</p>
        <p><b>How to use it here:</b> ${esc(f.how)}</p>
        <div class="fmt-ex">${esc(f.example)}</div>
        <div class="fmt-f"><span class="small muted">${f.cats.map((c) => CATEGORY_INFO[c]?.short || c).join(" · ")}${f.graphic !== "none" ? " · graphic: " + f.graphic : ""}</span>${uses.length ? `<a class="more" href="#/x/${uses[0].category}">${uses.length} draft${uses.length > 1 ? "s" : ""} today →</a>` : ""}</div></article>`;
    }).join("")}</div>`;
}
function viewX(ed, cat) {
  if (cat === "formats") return viewFormats(ed);
  if (!ed) return noEdition();
  const posts = ed.xstudio?.posts || [];
  const cats = Object.keys(CATEGORY_INFO);
  const counts = Object.fromEntries(cats.map((c) => [c, posts.filter((p) => p.category === c).length]));
  const active = cats.includes(cat) ? cat : "all";
  const shown = active === "all" ? cats : [active];
  const body = posts.length ? shown.filter((c) => counts[c]).map((c) => `<section class="xcat" id="cat-${c}"><div class="xcat-h"><h3>${esc(CATEGORY_INFO[c].label)}</h3><p>${esc(CATEGORY_INFO[c].tip)}</p></div><div class="xgrid">${posts.filter((p) => p.category === c).map((p) => postCard(p, ed)).join("")}</div></section>`).join("")
    : ed.xstudio?.pending ? `<div class="empty"><b>Today's drafts are being written.</b><br>They're prepared in a separate step after the morning news and usually appear within a few minutes. If they don't, tap <b>Update now</b>.</div>`
    : `<div class="empty"><b>No drafts yet today.</b><br>Drafts are written with the morning edition (around 6:30 am). If it's later than that, tap <b>Update now</b>.</div>`;
  return `<div class="grid g-2-1" style="align-items:end"><div><h2 class="section-title">X Studio</h2><p class="section-sub">Post drafts built from today's edition. Read them for the idea and the structure, then post in your own words. ${ed.xstudio?.generatedAt ? `Written ${fmtTime(ed.xstudio.generatedAt)}.` : ""}</p></div>
      <div class="banner info small" style="margin:0"><b>Rule:</b> no investment advice, ever. Talk about businesses, deals and ideas, never about what to buy or sell. Check facts against the linked source before posting.</div></div>
    <div class="chips"><a class="chip ${active === "all" ? "on" : ""}" href="#/x" style="text-decoration:none">All (${posts.length})</a>${cats.filter((c) => counts[c] || active === c).map((c) => `<a class="chip ${active === c ? "on" : ""}" href="#/x/${c}" style="text-decoration:none">${esc(CATEGORY_INFO[c].short)} (${counts[c]})</a>`).join("")}<a class="chip lib" href="#/x/formats" style="text-decoration:none">📚 Format library (42)</a></div>
    ${body}
    <section class="card"><details ${posts.length ? "" : "open"}><summary class="pb-sum">The creator playbook: how the best finance accounts write</summary>
      <div class="pb-grid">${PLAYBOOK.map((c) => `<div class="pb"><h4>${esc(c.name)}</h4><div class="small muted">${esc(c.lane)}</div><ul>${c.moves.map((m) => `<li>${esc(m)}</li>`).join("")}</ul><div class="small"><b>Borrow:</b> ${esc(c.borrow)}</div></div>`).join("")}</div>
      <h4 style="margin:18px 0 8px">Hook library</h4><div class="hooks">${HOOKS.map((h) => `<div class="hook"><b>${esc(h.name)}</b><div class="small">${esc(h.how)}</div><div class="small muted">e.g. ${esc(h.example)}</div></div>`).join("")}</div>
      <h4 style="margin:18px 0 8px">Before you post</h4><ul class="checklist">${CHECKLIST.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
    </details></section>`;
}
async function paintGraphics() {
  const ed = S.viewing || S.edition;
  const canvases = [...document.querySelectorAll("canvas[data-graphic]")];
  if (!canvases.length || !ed) return;
  try { await document.fonts.ready; } catch {}
  for (const c of canvases) {
    const p = (ed.xstudio?.posts || []).find((x) => x.id === c.dataset.graphic);
    if (p?.graphic) drawGraphic(c, p.graphic, { datasets: ed.xstudio.datasets || [], handle: S.prefs.handle, date: fmtDate(ed.generatedAt, { weekday: undefined }) });
  }
}

// ───────────────────────── academy, skills, saved, archive, status ─────────────────────────
function viewAcademy() {
  const done = Object.keys(S.lessons).filter((k) => S.lessons[k]).length;
  const today = rot(LESSONS);
  return `<div class="grid g-2-1" style="align-items:end"><div><h2 class="section-title">VC & PE Academy</h2><p class="section-sub">Evergreen lessons so you understand the industry like an insider. About 5–8 minutes each, with a quiz and a practical exercise.</p></div>
      <div><div class="small muted" style="margin-bottom:6px">${done} of ${LESSONS.length} lessons completed</div><div class="progress"><i style="width:${(done / LESSONS.length) * 100}%"></i></div></div></div>
    <section class="card x" style="background:var(--teal-soft);border-color:#BFDDD6"><div class="k" style="color:var(--teal)">Lesson of the day</div><h4>${esc(today.title)}</h4><p>${esc(today.summary)}</p><div class="row-btns"><a class="btn teal" href="#/academy/${today.id}">Start · ${today.mins} min</a></div></section>
    <div class="chips">${TRACKS.map((t) => `<a class="chip" href="#track-${t.id}" data-jump="track-${t.id}" style="text-decoration:none">${esc(t.title)} (${LESSONS.filter((l) => l.track === t.id).length})</a>`).join("")}</div>
    ${TRACKS.map((t) => {
      const ls = LESSONS.filter((l) => l.track === t.id);
      return `<div class="track" id="track-${t.id}"><h3>${esc(t.title)}</h3><div class="muted small">${esc(t.blurb)}</div><div class="lessons">${ls.map((l) => `<a class="lesson-card ${S.lessons[l.id] ? "done" : ""}" href="#/academy/${l.id}"><span class="check">✓</span><div class="small muted">${l.mins} min</div><h4>${esc(l.title)}</h4><p>${esc(l.summary)}</p></a>`).join("")}</div></div>`;
    }).join("")}`;
}
function viewLesson(id) {
  const i = LESSONS.findIndex((l) => l.id === id);
  if (i < 0) return `<div class="empty">Lesson not found. <a href="#/academy">Back to Academy</a></div>`;
  const l = LESSONS[i], prev = LESSONS[i - 1], next = LESSONS[i + 1];
  const track = TRACKS.find((t) => t.id === l.track);
  return `<div class="grid g-2-1" style="align-items:start">
    <article class="card"><div class="lesson-head"><a class="more" href="#/academy">← Academy</a> <span class="muted small">· ${esc(track.title)} · ${l.mins} min</span><h2>${esc(l.title)}</h2><p class="muted" style="font-size:16px;margin:0">${esc(l.summary)}</p></div>
      <div class="prose" style="margin-top:14px">${md(l.body)}</div>
      <div class="callout" style="margin-top:18px"><b>Try this:</b> ${esc(l.tryThis)}</div>
      <div class="row-btns" style="margin-top:18px"><button class="btn ${S.lessons[l.id] ? "ghost" : "teal"}" data-lessondone="${l.id}">${S.lessons[l.id] ? "✓ Completed (undo)" : "Mark lesson complete"}</button>
        ${prev ? `<a class="btn ghost" href="#/academy/${prev.id}">← ${esc(prev.title.slice(0, 32))}…</a>` : ""}${next ? `<a class="btn ghost" href="#/academy/${next.id}">Next: ${esc(next.title.slice(0, 32))}… →</a>` : ""}</div>
    </article>
    <aside class="grid" style="align-content:start">
      <section class="card x" id="lessonQuiz">${quizHTML(l, "lesson")}</section>
      <section class="card"><div class="card-h"><h3>Key terms</h3></div><div class="chips">${l.terms.map((t) => { const d = lookup(t); return `<span class="chip ${d ? "term" : ""}" ${d ? `data-def="${esc(d)}" data-term="${esc(t)}"` : ""}>${esc(t)}</span>`; }).join("")}</div><div class="small muted" style="margin-top:8px">Tap a term with a dotted underline for its meaning.</div></section>
      <section class="card side-links"><div class="card-h"><h3>Go deeper</h3></div>${l.further.map((f) => `<a href="${searchUrl(f)}" target="_blank" rel="noopener">🔎 ${esc(f)}</a>`).join("")}</section>
    </aside></div>`;
}
function viewSkills(levelParam) {
  const ed = S.viewing || S.edition;
  const cur = Number(S.prefs.level) || 2;
  const open = Number(levelParam) || cur;
  const pct = (L) => Math.round((L.steps.filter((_, i) => S.steps[`${L.level}.${i}`]).length / L.steps.length) * 100);
  const L = LEVELS.find((x) => x.level === open) || LEVELS[1];
  const news = (ed?.ai || []).slice().sort((a, b) => Math.abs((a.level || 3) - cur) - Math.abs((b.level || 3) - cur));
  return `<div><h2 class="section-title">Skill Lab · AI builder track</h2><p class="section-sub">Five levels from power user to builder. Tick off steps as you go; your current level is set in Settings.</p></div>
    <div class="ladder">${LEVELS.map((x) => `<a class="rung ${x.level === cur ? "now" : ""}" href="#/skills/${x.level}" style="${x.level === open ? "outline:2px solid var(--ink);outline-offset:2px" : ""}"><div class="st">${x.level < cur ? "Done" : x.level === cur ? "You are here" : "Level " + x.level}</div><h4>${x.level} · ${esc(x.title)}</h4><p>${esc(x.tagline)}</p><div class="progress"><i style="width:${pct(x)}%"></i></div></a>`).join("")}</div>
    <div class="grid g-2-1" style="align-items:start">
      <section class="card"><div class="card-h"><h3><i style="background:var(--olive)"></i>Level ${L.level} · ${esc(L.title)}: how to proceed</h3><span class="meta">${pct(L)}% done</span></div>
        <div class="callout teal"><b>By the end:</b> ${esc(L.outcome)}</div>
        <div style="margin-top:8px">${L.steps.map((s, i) => `<div class="step"><label class="step-h"><input type="checkbox" data-step="${L.level}.${i}" ${S.steps[`${L.level}.${i}`] ? "checked" : ""}/><h4>${i + 1}. ${esc(s.title)}</h4></label><div class="prose">${md(s.md)}</div></div>`).join("")}</div>
        <div class="callout" style="margin-top:10px"><b>Build challenge:</b> ${esc(L.challenge)}</div>
        <div class="side-links" style="margin-top:12px"><b class="small">Resources</b>${L.resources.map((r) => `<a href="${esc(r.url || searchUrl(r.q))}" target="_blank" rel="noopener">${r.url ? "↗" : "🔎"} ${esc(r.label)}</a>`).join("")}</div>
        <div class="row-btns" style="margin-top:14px">${L.level > 1 ? `<a class="btn ghost" href="#/skills/${L.level - 1}">← Level ${L.level - 1}</a>` : ""}${L.level < 5 ? `<a class="btn ghost" href="#/skills/${L.level + 1}">Level ${L.level + 1} →</a>` : ""}${L.level !== cur ? `<button class="btn olive" data-setlevel="${L.level}">Set as my current level</button>` : ""}</div>
      </section>
      <section class="card"><div class="card-h"><h3><i style="background:var(--olive)"></i>New this week in AI tools</h3><span class="meta">sorted for your level</span></div>
        ${news.length ? news.map((x) => `<div class="story"><div class="src">${x.level ? `<span class="lvl">L${x.level}</span>` : ""}<b>${esc(x.source)}</b><span>· ${ago(x.published)}</span></div><h4><a href="${esc(x.link)}" target="_blank" rel="noopener">${esc(x.headline)}</a></h4>${x.summary ? `<div class="sum">${highlight(x.summary, x.jargon)}</div>` : ""}${x.tryThis ? `<div class="why"><b>Try this:</b> ${esc(x.tryThis)}</div>` : ""}</div>`).join("") : `<div class="muted small">AI tool news arrives with the morning edition.</div>`}
      </section>
    </div>`;
}
function viewSaved() {
  const items = Object.values(S.saved).sort((a, b) => (b._savedAt || 0) - (a._savedAt || 0));
  return `<div><h2 class="section-title">Saved</h2><p class="section-sub">Stories you starred. Stored in this browser only.</p></div>
    <section class="card">${items.length ? list(items, { showSection: true }) : `<div class="empty">Nothing saved yet. Tap ☆ Save on any story.</div>`}</section>`;
}
async function viewArchive(day) {
  if (day) {
    try { const ed = await getJSON(`/api/archive?day=${day}`); S.viewing = ed; return viewToday(ed, { archive: true }); }
    catch { return `<div class="empty">No edition saved for ${esc(day)}.</div>`; }
  }
  let days = [];
  try { days = (await getJSON("/api/archive")).days || []; } catch {}
  return `<div><h2 class="section-title">Archive</h2><p class="section-sub">Each day's final edition. Today's lives on the Today page.</p></div>
    <section class="card">${days.length ? `<div class="chips">${days.map((d) => `<a class="chip" style="text-decoration:none" href="#/archive/${d}">${new Date(d + "T12:00:00+05:30").toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</a>`).join("")}</div>` : `<div class="empty">The archive starts filling from tomorrow: each day's final edition is kept here.</div>`}</section>`;
}
async function viewStatus() {
  let st = null;
  try { st = await getJSON("/api/status"); } catch (e) { return `<div class="empty">Couldn't reach the status service (${esc(e.message)}).</div>`; }
  const ok = (b) => (b ? `<span class="status-ok">✓</span>` : `<span class="status-bad">✗</span>`);
  const ed = st.edition, h = st.feedHealth || [];
  const usage = ed?.usage?.counts ? Object.entries(ed.usage.counts).map(([m, n]) => `${esc(m)}: <b>${n}</b>`).join(" · ") : "none yet";
  const exhausted = ed?.usage?.exhausted?.length ? `<div class="small status-bad">Daily limit reached today: ${esc(ed.usage.exhausted.join(", "))}</div>` : "";
  return `<div><h2 class="section-title">Sources & status</h2><p class="section-sub">Health check for the site. Nothing here is secret: keys are only shown as set or not set.</p></div>
    <div class="grid g-2">
      <section class="card"><div class="card-h"><h3>Setup checklist</h3></div>
        <div class="checkrow">${ok(st.storage === "blob")} Vercel Blob storage connected ${st.storage !== "blob" ? `<div class="small muted">Vercel → your project → Storage → Create → Blob → Connect, then redeploy.</div>` : ""}</div>
        <div class="checkrow">${ok(st.keys.gemini || st.keys.claude || st.keys.openai)} AI key set (${["gemini", "claude", "openai"].filter((k) => st.keys[k]).join(", ") || "none"}) ${!st.keys.gemini ? `<div class="small muted">Add GEMINI_API_KEY in Vercel → Settings → Environment Variables, then redeploy.</div>` : ""}</div>
        <div class="checkrow">${ok(!!ed)} An edition has been built ${ed ? `<span class="small muted">(${fmtTime(ed.generatedAt)}, ${ago(ed.generatedAt)})</span>` : ""}</div>
        <div class="checkrow">${ok(ed && ed.day === editionDay() && ed.deepAt)} Today's morning edition done ${st.morningDue ? '<span class="small muted">(due: it will run on the next visit or the 6 am schedule)</span>' : ""}</div>
        <div class="checkrow">${ok(ed?.xPosts > 0)} X Studio drafts today: <b>${ed?.xPosts || 0}</b></div>
      </section>
      <section class="card"><div class="card-h"><h3>Last build</h3></div>
        ${ed ? `<div class="small">Mode: <b>${esc(ed.mode)}</b> · took ${ed.buildSeconds}s · models: <b>${esc((ed.models || []).join(", ") || "none")}</b></div>
        <div class="small">Articles enriched with publisher synopses: ${ed.enriched ?? "–"} · stories fetched: ${ed.counts?.fetched ?? "–"}</div>
        <div class="small" style="margin-top:6px">AI calls today (resets 1:30 pm IST): ${usage}</div>${exhausted}
        ${(ed.notes || []).length ? `<div class="banner small" style="margin-top:8px">${ed.notes.map(esc).join("<br>")}</div>` : ""}` : `<div class="muted small">No edition yet.</div>`}
        ${st.refreshing ? `<div class="banner info small" style="margin-top:8px">A ${esc(st.lock?.mode || "")} build is running now (started ${ago(st.lock?.since)}).</div>` : ""}
        ${st.lock?.ok === false ? `<div class="banner small" style="margin-top:8px"><b>Last failed attempt</b> (${ago(st.lock.doneAt)}): ${esc(st.lock.error || "")}</div>` : ""}
        ${st.error ? `<div class="banner small" style="margin-top:8px">${esc(st.error)}</div>` : ""}
        <div class="small muted" style="margin-top:8px">Refreshes automatically when someone visits and the edition is over ${st.rules.autoStaleMin} min old; a full morning edition runs daily around 6 am IST.</div>
      </section>
    </div>
    <section class="card"><div class="card-h"><h3>News sources</h3><span class="meta">${h.filter((x) => x.ok).length}/${h.length} working in the last build</span></div>
      ${h.length ? `<table class="tbl"><thead><tr><th>Feed</th><th>Section</th><th>Status</th><th>Items</th><th class="hide-sm">Detail</th></tr></thead><tbody>
      ${h.map((x) => `<tr><td>${esc(x.name)} <span class="sub">(${esc(x.id)})</span></td><td>${esc(x.section)}</td><td class="${x.ok ? "status-ok" : "status-bad"}">${x.ok ? "OK" : "Failed"}</td><td class="num">${x.count}</td><td class="hide-sm sub">${esc(x.error || x.ms + " ms")}</td></tr>`).join("")}
      </tbody></table><p class="small muted">To replace a failing feed, edit <code>config/feeds.mjs</code> on GitHub.</p>` : `<div class="muted small">Appears after the first build.</div>`}
    </section>`;
}
function viewAbout() {
  return `<article class="card prose" style="max-width:none">${md(`### How The Daily Compounder works
- **A full morning edition** is prepared every day around 6 am IST: about 50 news feeds are read, duplicates merged, the top stories' publisher synopses fetched, and an AI editor picks what matters and rewrites it in plain English with analysis, jargon explained, the VC and PE desks, and X Studio drafts.
- **During the day** the site refreshes itself in the background whenever it's opened and the edition is over 90 minutes old. **Update now** forces a refresh (at most every 12 minutes). New stories are marked NEW.
- **Your progress** (saved stories, read marks, lessons, Skill Lab steps, posted drafts, streak) is stored only in your browser.
- **Summaries and drafts are AI-written** from headlines and short publisher synopses. Read the original before relying on details or posting.
- **Double-click any word** (or select a phrase) for a definition. Dotted underlines mark explained jargon.
- **Market data** is delayed and indicative. Nothing on this site is investment advice.`)}</article>`;
}
function noEdition() {
  if (S.polling || S.meta?.refreshing) return `<div class="empty building"><span class="spin dark"></span><b>Preparing today's edition…</b><br>The first build reads about 50 sources and writes the analysis and X drafts. It takes 2–4 minutes; this page updates by itself.</div>`;
  if (S.meta?.lastError) return `<div class="empty"><b>The edition couldn't be built.</b><br>${esc(S.meta.lastError)}<br><br><a class="btn" href="#/status">See what's wrong</a> &nbsp; <button class="btn ghost" id="btnRetry">Try again</button></div>`;
  return `<div class="empty"><b>No edition yet.</b><br>Tap <b>Update now</b> to build the first one, or check <a href="#/status">Sources & status</a>.</div>`;
}

// ───────────────────────── router ─────────────────────────
async function route() {
  const [, r = "today", a] = (location.hash || "#/today").split("/");
  document.querySelectorAll("#nav a").forEach((x) => x.classList.toggle("on", x.dataset.route === r));
  if (r !== "archive") S.viewing = null;
  let html;
  switch (r) {
    case "vc": html = viewVC(S.edition); break;
    case "pe": html = viewPE(S.edition); break;
    case "news": html = viewNews(S.edition, a || "business"); break;
    case "x": html = viewX(S.edition, a); break;
    case "academy": html = a ? viewLesson(a) : viewAcademy(); break;
    case "skills": html = viewSkills(a); break;
    case "saved": html = viewSaved(); break;
    case "archive": html = await viewArchive(a); break;
    case "status": html = await viewStatus(); break;
    case "about": html = viewAbout(); break;
    default: html = viewToday(S.edition);
  }
  app.innerHTML = html;
  hidePop();
  if (r === "x" || r === "archive") paintGraphics();
}
let lastHash = location.hash;
window.addEventListener("hashchange", () => {
  const sameView = lastHash.split("/")[1] === location.hash.split("/")[1];
  lastHash = location.hash;
  if (location.hash.startsWith("#track-")) return;
  route().then(() => { if (!sameView || location.hash.startsWith("#/academy/")) window.scrollTo({ top: 0 }); });
});

// ───────────────────────── interactions ─────────────────────────
function findItem(key) {
  const pool = [...allItems(S.viewing || S.edition), ...Object.values(S.saved)];
  return pool.find((x) => itemKey(x) === key);
}
const findPost = (id) => ((S.viewing || S.edition)?.xstudio?.posts || []).find((p) => p.id === id);
document.addEventListener("click", (e) => {
  const t = e.target.closest("[data-save],[data-read],[data-open],[data-quiz],[data-copy],[data-copypost],[data-usedpost],[data-dl],[data-lessondone],[data-setlevel],[data-dealfilter],[data-fmtfilter],[data-fmt],[data-jump],#btnRetry,.term");
  if (!t) { if (!e.target.closest("#pop")) hidePop(); return; }
  if (t.id === "btnRetry") { updateNow(); return; }
  if (t.dataset.fmtfilter) { viewFormats.filter = t.dataset.fmtfilter; route(); return; }
  if (t.dataset.fmt) {
    e.preventDefault(); viewFormats.filter = "all";
    const go = () => { const el = document.getElementById("fmt-" + t.dataset.fmt); if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); } };
    if (location.hash === "#/x/formats") go(); else { location.hash = "#/x/formats"; setTimeout(go, 250); }
    return;
  }
  if (t.dataset.jump) { e.preventDefault(); document.getElementById(t.dataset.jump)?.scrollIntoView({ behavior: "smooth" }); return; }
  if (t.matches(".term")) { e.preventDefault(); showPop(t.dataset.term, t.dataset.def, t.getBoundingClientRect()); return; }
  if (t.dataset.open) { S.read.add(t.dataset.open); persist(); setTimeout(() => t.closest(".story")?.classList.add("read"), 300); return; }
  if (t.dataset.save) {
    const k = t.dataset.save;
    if (S.saved[k]) delete S.saved[k]; else { const it = findItem(k); if (it) S.saved[k] = { ...it, _savedAt: Date.now() }; }
    persist(); t.classList.toggle("on", !!S.saved[k]); t.textContent = S.saved[k] ? "★ Saved" : "☆ Save";
    toast(S.saved[k] ? "Saved. Find it under Saved." : "Removed from Saved.", 1800); return;
  }
  if (t.dataset.read) {
    const k = t.dataset.read; S.read.has(k) ? S.read.delete(k) : S.read.add(k); persist();
    t.closest(".story")?.classList.toggle("read", S.read.has(k)); t.textContent = S.read.has(k) ? "Mark unread" : "✓ Mark read"; return;
  }
  if (t.dataset.quiz) {
    const id = t.dataset.quiz; if (S.quiz[id] != null) return;
    S.quiz[id] = Number(t.dataset.i); persist();
    const l = LESSONS.find((x) => x.id === id); const box = t.closest(".card"); if (box) box.innerHTML = quizHTML(l, t.dataset.ctx); return;
  }
  if (t.dataset.copy) { navigator.clipboard?.writeText(t.dataset.copy).then(() => toast("Copied", 1500)); return; }
  if (t.dataset.copypost) { const p = findPost(t.dataset.copypost); if (p) navigator.clipboard?.writeText(postText(p)).then(() => toast(p.format === "thread" ? "Thread copied (posts separated by blank lines)" : "Copied", 2200)); return; }
  if (t.dataset.usedpost) {
    const k = `${edDay(S.viewing || S.edition)}:${t.dataset.usedpost}`;
    if (S.used[k]) delete S.used[k]; else S.used[k] = Date.now();
    persist(); route(); return;
  }
  if (t.dataset.dl) {
    const c = document.querySelector(`canvas[data-graphic="${CSS.escape(t.dataset.dl)}"]`);
    if (c) c.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `compounder-${t.dataset.dl}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png");
    return;
  }
  if (t.dataset.lessondone) { const id = t.dataset.lessondone; S.lessons[id] = !S.lessons[id]; persist(); route(); if (S.lessons[id]) toast("Lesson complete. Nice work.", 1800); return; }
  if (t.dataset.setlevel) { S.prefs.level = Number(t.dataset.setlevel); persist(); route(); toast(`Current level set to ${S.prefs.level}`, 1800); return; }
  if (t.dataset.dealfilter) { viewVC.filter = t.dataset.dealfilter; route(); }
});
document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.dataset.step) { S.steps[t.dataset.step] = t.checked; persist(); const L = LEVELS.find((x) => x.level === Number(t.dataset.step.split(".")[0])); if (L && L.steps.every((_, i) => S.steps[`${L.level}.${i}`])) toast(`Level ${L.level} complete! Try the build challenge.`); route(); }
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape") hidePop(); if (e.key === "Enter" && e.target.matches?.(".term")) e.target.click(); });

// Dictionary popover: double-click a word, or select a short phrase and tap "Define".
const pop = $("#pop"), chip = $("#defineChip");
function hidePop() { pop.hidden = true; chip.hidden = true; }
async function showPop(term, def, rect) {
  term = (term || "").trim().replace(/^[^\w₹$]+|[^\w%]+$/g, "");
  if (!term || term.length > 60) return;
  const local = def || lookup(term);
  const links = `<div class="links"><a target="_blank" rel="noopener" href="${searchUrl(term + " meaning finance")}">Search Google ↗</a><a target="_blank" rel="noopener" href="https://www.investopedia.com/search?q=${encodeURIComponent(term)}">Investopedia ↗</a></div>`;
  pop.innerHTML = `<button class="x-close" aria-label="Close">×</button><h5>${esc(term)}</h5><div class="def">${local ? esc(local) : "Looking it up…"}</div>${links}`;
  pop.hidden = false; chip.hidden = true;
  pop.style.top = window.scrollY + rect.bottom + 8 + "px";
  pop.style.left = Math.max(10, Math.min(window.scrollX + rect.left, window.scrollX + document.documentElement.clientWidth - 345)) + "px";
  pop.querySelector(".x-close").onclick = hidePop;
  if (!local) {
    let text = "No built-in definition. Try the links below.";
    if (/^[a-z-]+$/i.test(term)) {
      try {
        const r = await getJSON("https://api.dictionaryapi.dev/api/v2/entries/en/" + encodeURIComponent(term.toLowerCase()), 6000);
        const m = r?.[0]?.meanings?.[0]; const d = m?.definitions?.[0]?.definition;
        if (d) text = (m.partOfSpeech ? `(${m.partOfSpeech}) ` : "") + d;
      } catch {}
    }
    const el = pop.querySelector(".def"); if (el) el.textContent = text;
  }
}
document.addEventListener("dblclick", (e) => {
  if (e.target.closest("input,textarea,select,button,.pop,canvas")) return;
  const sel = window.getSelection(); const word = sel?.toString();
  if (!word || !sel.rangeCount) return;
  showPop(word, null, sel.getRangeAt(0).getBoundingClientRect());
});
let selTimer;
document.addEventListener("selectionchange", () => {
  clearTimeout(selTimer);
  selTimer = setTimeout(() => {
    const sel = window.getSelection(); const txt = sel?.toString().trim();
    if (!txt || txt.split(/\s+/).length > 5 || txt.length > 60 || !sel.rangeCount || !pop.hidden) { chip.hidden = true; return; }
    if (sel.anchorNode && sel.anchorNode.parentElement?.closest("input,textarea,.pop,.xtext")) return;
    const r = sel.getRangeAt(0).getBoundingClientRect(); if (!r.width) return;
    chip.style.top = window.scrollY + r.top - 36 + "px"; chip.style.left = window.scrollX + r.left + r.width / 2 - 30 + "px"; chip.hidden = false;
    chip.onclick = () => showPop(txt, null, r);
  }, 350);
});

// Settings
$("#btnSettings").onclick = () => { $("#setName").value = S.prefs.name || ""; $("#setHandle").value = S.prefs.handle || ""; $("#setLevel").value = S.prefs.level; $("#settings").showModal(); };
$("#settings").addEventListener("close", () => {
  if ($("#settings").returnValue !== "save") return;
  S.prefs.name = $("#setName").value.trim();
  const h = $("#setHandle").value.trim().replace(/^@?/, "");
  S.prefs.handle = h ? "@" + h : "";
  S.prefs.level = Number($("#setLevel").value);
  persist(); renderHeader(); route();
});
$("#btnReset").onclick = () => { if (confirm("Reset your saved stories, read marks, lesson, Skill Lab and X Studio progress in this browser?")) { ["read", "saved", "lessons", "steps", "quiz", "streak", "seen", "xused"].forEach((k) => localStorage.removeItem("dc:" + k)); location.reload(); } };
$("#btnUpdate").onclick = () => updateNow();

// ───────────────────────── boot ─────────────────────────
(async function boot() {
  bumpStreak();
  app.innerHTML = `<div class="loading">Loading today's edition…</div>`;
  const slow = setTimeout(() => { if (!S.edition) app.innerHTML = `<div class="empty building"><span class="spin dark"></span><b>Preparing today's edition…</b><br>This can take a couple of minutes the first time.</div>`; }, 6000);
  try { await loadEdition(); }
  catch (e) { S.meta = { ...(S.meta || {}), lastError: S.meta?.lastError || "Couldn't load the edition (" + e.message + ")." }; }
  clearTimeout(slow);
  renderHeader();
  await route();
  loadMarkets();
  if (S.meta?.refreshing) startPolling();
  else if (!S.edition && S.meta?.storage === "blob" && !S.meta?.lastError) updateNow();
  setInterval(loadMarkets, 5 * 60000);
  setInterval(renderHeader, 60000);
})();
