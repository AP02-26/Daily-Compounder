// X Studio page: today's drafts as a mixed feed, a refresh panel, posting tools and the "what have I posted" checker.
import { PLAYBOOK, HOOKS, CHECKLIST, CATEGORY_INFO } from "./content/xplaybook.js";
import { FORMATS, formatById } from "./content/xformats.js";
import { drawGraphic } from "./graphics.js";

export function createStudio(ctx) {
  const { S, LS, esc, toast, getJSON, fmtTime, fmtDate, ago, rerender } = ctx;
  const X = { data: null, error: null, timer: null, pollStart: 0, types: new Set(), edit: null, edits: LS.get("xedits", {}), shelf: LS.get("xshelf", []), steer: "" };
  const LIGHT = new Set(["humor", "engagement", "everyday"]);
  const label = (c) => CATEGORY_INFO[c]?.short || c;

  // The pass lives in this tab only: closing the tab, 20 idle minutes or "Lock" ends it. The code itself is never stored.
  const IDLE = 20 * 60000;
  const Pass = {
    get() { try { const p = JSON.parse(sessionStorage.getItem("dc:pass") || "null"); if (p && Date.now() - p.at < IDLE) return p.v; sessionStorage.removeItem("dc:pass"); } catch {} return ""; },
    set(v) { try { sessionStorage.setItem("dc:pass", JSON.stringify({ v, at: Date.now() })); } catch {} X.pass = v; },
    touch() { const v = Pass.get(); if (v) Pass.set(v); },
    clear() { try { sessionStorage.removeItem("dc:pass"); } catch {} X.pass = ""; },
  };
  const headers = () => { const p = Pass.get(); return p ? { "x-studio-pass": p } : {}; };
  const inStudio = () => location.hash.split("/")[1] === "x";
  function lockNow() { stop(); Pass.clear(); X.data = { storage: X.data?.storage, locked: true, ready: true }; X.edit = null; rerender(); }
  const post = async (body) => {
    try { return await getJSON("/api/xstudio", 30000, { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) }); }
    catch (e) { if (/^HTTP 401/.test(e.message)) lockNow(); throw e; }
  };

  // ───────────── data ─────────────
  function todays() {
    if (X.data?.storage === "none" || !X.data) return (S.edition?.xstudio?.posts || []).map((p) => ({ ...p, batch: 0 }));
    return (X.data.batches || []).flatMap((b, i) => b.posts.map((p) => ({ ...p, batch: i })));
  }
  const datasets = () => X.data?.datasets || S.edition?.xstudio?.datasets || [];
  const find = (id) => todays().find((p) => p.id === id) || X.shelf.find((p) => p.id === id);
  const raw = (id) => { for (const b of X.data?.batches || []) { const p = b.posts.find((x) => x.id === id); if (p) return p; } return null; };
  const tweetsOf = (p) => { const e = X.edits[p.id]; return e ? [e.text, ...(e.thread || [])] : [p.text, ...(p.thread || [])]; };

  async function load() {
    try { X.data = await getJSON("/api/xstudio", 30000, { headers: headers() }); X.error = null; }
    catch (e) { X.error = e.message; }
    if (X.data?.writing) startPolling();
    return X.data;
  }
  function startPolling() {
    if (X.timer) return;
    X.pollStart = X.data?.writingSince ? new Date(X.data.writingSince).getTime() : Date.now();
    let busy = false, ticks = 0;
    X.timer = setInterval(async () => {
      const bar = document.getElementById("xWriting");
      if (bar) bar.querySelector(".xw-t").textContent = clock();
      if (++ticks % 8 || busy) return;
      busy = true;
      try {
        const before = todays().length;
        X.data = await getJSON("/api/xstudio", 30000, { headers: headers() });
        if (X.data.locked) { lockNow(); return; }
        if (!X.data.writing) {
          stop();
          const n = todays().length - before;
          toast(n > 0 ? `${n} new drafts are ready` : X.data.lastError ? "No new drafts this time. The reason is on the page." : "Done", 4000);
          rerender();
        }
      } catch {}
      busy = false;
      if (Date.now() - X.pollStart > 7 * 60000) { stop(); rerender(); }
    }, 1000);
  }
  const stop = () => { clearInterval(X.timer); X.timer = null; if (X.data) X.data.writing = false; };
  const clock = () => { const s = Math.max(0, Math.round((Date.now() - X.pollStart) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

  async function refresh(types) {
    if (X.data?.writing) { toast("Already writing. Give it a minute."); return; }
    try {
      const r = await post({ action: "refresh", types: types || [...X.types], steer: X.steer });
      if (r.status === "started" || r.status === "running") { X.data = { ...X.data, writing: true, writingMode: r.mode, writingSince: r.since || new Date().toISOString(), lastError: null }; startPolling(); rerender(); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
      const msg = { limit: `That's all ${r.limit} refreshes for today. They reset at 5:30 am.`, "too-soon": `Just refreshed. Try again in ${r.wait} min.`, "no-storage": "Refreshing needs storage connected.", "no-ai": "No free AI key is set." }[r.status];
      toast(msg || "Couldn't start: " + (r.error || r.status), 4500);
    } catch (e) { toast(/401/.test(e.message) ? "Locked. Enter the code again." : "Couldn't reach the server.", 4000); }
  }

  // ───────────── three picks for today: one timely, one that lasts, one light ─────────────
  function picks() {
    const due = X.data?.mix?.due || [];
    const rank = (p) => { const i = due.indexOf(p.category); return (i < 0 ? 50 : i) + (p.blanks ? 30 : 0) + (p.check ? 3 : 0); };
    const open = todays().filter((p) => !p.posted && !p.skipped).sort((a, b) => rank(a) - rank(b));
    const out = [];
    const take = (why, f) => { const p = open.find((x) => !out.some((o) => o.p.id === x.id) && f(x)); if (p) out.push({ why, p }); };
    take("While it's in the news", (p) => p.kind === "timely" && p.category !== "data");
    take("Works any day", (p) => p.kind === "evergreen" && !LIGHT.has(p.category) && p.category !== "journey");
    take("Something light", (p) => LIGHT.has(p.category));
    return out;
  }
  function teaser() {
    const list = picks();
    if (X.data?.locked) return `<div class="muted small">🔒 Locked. <a href="#/x">Open X Studio and enter the code →</a></div>`;
    if (!list.length) return `<div class="muted small">${X.data?.writing ? "Today's drafts are being written right now." : "Drafts are written after the morning edition."}</div>`;
    return `<div class="xt-grid three">${list.map(({ why, p }) => `<a class="xt" href="#/x" data-xgo="${esc(p.id)}"><span class="k">${why} · ${esc(label(p.category))}</span><span class="xt-text">${esc(tweetsOf(p)[0].slice(0, 170))}${tweetsOf(p)[0].length > 170 ? "…" : ""}</span></a>`).join("")}</div>`;
  }

  // ───────────── one draft ─────────────
  function count(t) { return [...String(t || "").replace(/https?:\/\/\S+/g, "x".repeat(23))].reduce((n, ch) => n + (ch.codePointAt(0) > 0x2000 && /\p{Extended_Pictographic}/u.test(ch) ? 2 : 1), 0); }
  const counter = (t) => { const n = count(t); return `<span class="xcount ${n > 280 ? "over" : ""}">${n}/280</span>`; };
  function card(p, { shelf = false } = {}) {
    if (p.skipped && !shelf) return `<article class="tw gone" id="post-${esc(p.id)}"><span class="small muted">Hidden. You'll see fewer like this.</span><button class="linkbtn" data-xa="unskip" data-id="${esc(p.id)}">Undo</button></article>`;
    const tw = tweetsOf(p), editing = X.edit === p.id, name = S.prefs.name || "You", handle = S.prefs.handle || "@yourhandle";
    const f = p.formatId ? formatById(p.formatId) : null;
    const saved = X.shelf.some((s) => s.id === p.id);
    const notes = [];
    if (p.blanks) notes.push("Fill in the [brackets] with what really happened. If you can't, skip it.");
    if (p.check) notes.push("Written from general knowledge. Check the figure before posting.");
    if (p.verify?.length) notes.push(`Says "${esc(p.verify[0])}". Keep it only if the source does too.`);
    return `<article class="tw ${p.posted ? "done" : ""}" id="post-${esc(p.id)}">
      <div class="tw-h"><span class="tw-av">${esc(name[0].toUpperCase())}</span><span class="tw-who"><b>${esc(name)}</b> <span class="muted">${esc(handle)}</span></span>
        <span class="tw-tags"><a class="tw-type" href="#/x/${esc(p.category)}">${esc(label(p.category))}</a><span class="tw-kind ${p.kind === "timely" ? "now" : ""}">${p.kind === "timely" ? "Today" : "Any day"}</span></span></div>
      ${tw.map((t, i) => editing ? `<div class="tw-t"><textarea class="tw-edit" data-xedit="${i}" rows="${Math.max(3, Math.ceil(t.length / 46))}">${esc(t)}</textarea>${counter(t)}</div>`
        : `<div class="tw-t ${tw.length > 1 ? "multi" : ""}"><div class="xtext">${esc(t)}</div><div class="tw-tf">${tw.length > 1 ? `<span class="xcount">${i + 1} of ${tw.length}</span>` : ""}${counter(t)}${tw.length > 1 ? `<button class="linkbtn" data-xa="copy1" data-i="${i}" data-id="${esc(p.id)}">Copy</button>` : ""}</div></div>`).join("")}
      ${p.poll ? `<div class="xpoll">${p.poll.options.map((o) => `<div class="xopt">${esc(o)}<span>${o.length}/25</span></div>`).join("")}<div class="small muted">Add these as a poll in the X app.</div></div>` : ""}
      ${p.graphic ? `<div class="xgraphic"><canvas data-graphic="${esc(p.id)}" width="1600" height="900"></canvas><button class="linkbtn" data-dl="${esc(p.id)}">⬇ Download image</button></div>` : ""}
      ${notes.map((n) => `<div class="xverify">${n}</div>`).join("")}
      <div class="tw-acts">${editing
        ? `<button class="btn" data-xa="saveedit" data-id="${esc(p.id)}">Save</button><button class="btn ghost" data-xa="canceledit" data-id="${esc(p.id)}">Cancel</button>${X.edits[p.id] ? `<button class="linkbtn" data-xa="resetedit" data-id="${esc(p.id)}">Back to original</button>` : ""}`
        : `<button class="btn" data-xa="copy" data-id="${esc(p.id)}">Copy${tw.length > 1 ? " all" : ""}</button>
        <a class="btn ghost" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(tw[0])}">Post on X ↗</a>
        <button class="btn ghost" data-xa="edit" data-id="${esc(p.id)}">Edit</button>
        ${shelf ? `<button class="btn ghost" data-xa="unsave" data-id="${esc(p.id)}">Remove</button>` : `<button class="btn ghost ${p.posted ? "on" : ""}" data-xa="${p.posted ? "unposted" : "posted"}" data-id="${esc(p.id)}">${p.posted ? "✓ Posted" : "Mark posted"}</button>
        <button class="btn ghost" data-xa="${saved ? "unsave" : "save"}" data-id="${esc(p.id)}">${saved ? "★ Saved" : "☆ Later"}</button>
        ${p.posted ? "" : `<button class="linkbtn" data-xa="skip" data-id="${esc(p.id)}">Not my style</button>`}`}`}</div>
      <details class="tw-more"><summary>Why this could work${p.sources?.length ? " · source" : ""}</summary><div class="small">${esc(p.hook || "")}</div>
        ${p.sources?.length ? `<div class="small">Based on: ${p.sources.map((s) => `<a href="${esc(s.link)}" target="_blank" rel="noopener">${esc(s.title)} (${esc(s.source)}) ↗</a>`).join("<br>")}</div>` : p.topicTitle ? `<div class="small muted">Topic: ${esc(p.topicTitle)}</div>` : ""}
        ${f ? `<div class="small">Format: <a href="#/x/formats" data-fmt="${f.n}">#${f.n} ${esc(f.name)}</a></div>` : ""}</details>
    </article>`;
  }

  // ───────────── the page ─────────────
  function refreshPanel() {
    const d = X.data || {}, left = d.refreshesLeft ?? 0, types = Object.keys(CATEGORY_INFO);
    if (d.writing) return `<section class="card xw" id="xWriting"><span class="spin dark"></span><div><b>${d.writingMode === "morning" ? "Writing today's drafts" : "Writing new drafts"} · <span class="xw-t">${clock()}</span></b><div class="small muted">Each one gets its own topic, then a second pass to take out anything that sounds like a robot. Usually 1-3 minutes. You can keep reading.</div></div></section>`;
    return `<section class="card xr"><div class="xr-top"><div><h3>Want different posts?</h3><p class="small muted">Pick types, or leave it on surprise and it fills the gaps in what you've posted lately. Nothing you have now gets deleted.</p></div>
        <button class="btn big" data-xa="refresh" ${left ? "" : "disabled"}>↻ Write 10 new</button></div>
      <div class="chips"><button class="chip ${X.types.size ? "" : "on"}" data-xtype="">Surprise me</button>${types.map((t) => `<button class="chip ${X.types.has(t) ? "on" : ""}" data-xtype="${t}">${esc(CATEGORY_INFO[t].short)}</button>`).join("")}</div>
      ${d.private ? `<input class="xr-steer" id="xSteer" maxlength="160" value="${esc(X.steer)}" placeholder="Optional: anything you want it to lean towards, e.g. pricing, cricket, placements" />` : ""}
      <div class="small muted">Free. Uses your Gemini key's free allowance only. ${left} of ${d.refreshPerDay || 8} left today.</div>
      ${d.lastError ? `<div class="banner small">Last try didn't work: ${esc(d.lastError)}</div>` : ""}</section>`;
  }
  function mixPanel() {
    const m = X.data?.mix; if (!m) return "";
    const max = Math.max(3, ...Object.values(m.rows).map((r) => r.posted));
    const due = m.due.filter((c) => c !== "journey" && !m.rows[c]?.posted).slice(0, 3);
    return `<section class="card xmix"><div class="card-h"><h3>What you've posted</h3><span class="meta">last 14 days · ${m.total}</span></div>
      ${Object.keys(CATEGORY_INFO).map((c) => { const r = m.rows[c] || { posted: 0 }; return `<a class="mixrow" href="#/x/${c}"><span>${esc(label(c))}</span><i><b style="width:${(r.posted / max) * 100}%"></b></i><em>${r.posted}</em></a>`; }).join("")}
      ${m.total && due.length ? `<div class="small" style="margin-top:10px">Missing lately: <b>${due.map((c) => esc(label(c))).join(", ")}</b></div><button class="btn ghost" data-xa="filldue" data-types="${due.join(",")}">Write some of these</button>` : `<div class="small muted" style="margin-top:10px">Tap <b>Mark posted</b> after you post. It remembers the topic, won't bring it back for four months, and balances the next batch.</div>`}</section>`;
  }
  // Placeholder cards only. The real drafts aren't on this page until the code is accepted.
  function lockScreen() {
    const bar = (w) => `<i style="width:${w}%"></i>`;
    const fake = (l) => `<div class="lk-card"><div class="lk-h"><b></b><span>${bar(38)}</span></div>${l.map(bar).join("")}<div class="lk-b"><u></u><u></u><u></u></div></div>`;
    const ready = X.data?.ready !== false;
    return `<div class="lk"><div class="lk-back" aria-hidden="true"><div class="lk-top">${bar(22)}${bar(60)}</div><div class="lk-grid">${[[96, 88, 60], [92, 70], [97, 94, 90, 42], [85, 55], [96, 91, 73], [90, 64], [94, 82, 88, 50], [80, 40], [95, 87, 66]].map(fake).join("")}</div></div>
      <div class="lk-front"><form class="lk-box" id="pinForm" autocomplete="off"><div class="lk-ic">🔒</div><h2>X Studio is locked</h2>
        ${ready ? `<p>Enter the 4-digit code to open it.</p><label class="lk-pin"><input id="pinInput" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" data-1p-ignore data-lpignore="true" aria-label="4-digit code" /><span></span><span></span><span></span><span></span></label><div class="lk-msg" id="pinMsg" role="alert"></div>` : `<p>No code has been set yet. In Vercel, open your project's <b>Settings → Environment Variables</b>, add <b>STUDIO_PIN</b> with 4 digits, then redeploy.</p>`}
        <a class="small" href="#/today">← Back to Today</a></form></div></div>`;
  }
  function paintPin() { const i = document.getElementById("pinInput"); if (i) document.querySelectorAll(".lk-pin span").forEach((el, k) => { el.textContent = k < i.value.length ? "•" : ""; el.classList.toggle("on", k === Math.min(i.value.length, 3) && document.activeElement === i); }); }
  async function tryPin() {
    const i = document.getElementById("pinInput"), msg = document.getElementById("pinMsg");
    if (!i || i.value.length < 4 || X.trying) return;
    X.trying = true; msg.textContent = "Checking…"; i.disabled = true;
    let text = "";
    try {
      const r = await getJSON("/api/xstudio", 30000, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "unlock", pin: i.value }) });
      if (r.status === "ok") { Pass.set(r.pass); await load(); X.trying = false; if (!X.data?.locked) { rerender(); return; } text = "Couldn't open it. Try again."; }
      else text = r.status === "wrong" ? `Wrong code. ${r.left ? `${r.left} ${r.left === 1 ? "try" : "tries"} left.` : "Try again in 15 minutes."}` : r.status === "blocked" ? `Too many wrong tries. Wait ${r.minutes} min.` : "No code has been set yet.";
    } catch { text = "Couldn't reach the server. Check your connection."; }
    X.trying = false; i.disabled = false; i.value = ""; msg.textContent = text; paintPin(); i.focus();
    const box = document.querySelector(".lk-box"); box?.classList.add("shake"); setTimeout(() => box?.classList.remove("shake"), 450);
  }
  function view(cat) {
    if (!X.data && !X.error) { return `<div class="loading">Opening X Studio…</div>`; }
    if (X.data?.private && !Pass.get()) { stop(); X.data = { storage: X.data.storage, locked: true, ready: true }; }
    if (X.data?.locked) { setTimeout(() => { document.getElementById("pinInput")?.focus({ preventScroll: true }); paintPin(); }, 30); return lockScreen(); }
    if (cat === "formats") return viewFormats();
    const all = todays(), cats = Object.keys(CATEGORY_INFO);
    const F = { all: [`All (${all.filter((p) => !p.posted && !p.skipped).length})`, (p) => !p.posted], now: ["Today's news", (p) => p.kind === "timely" && !p.posted], any: ["Works any day", (p) => p.kind === "evergreen" && !LIGHT.has(p.category) && !p.posted], light: ["Light", (p) => LIGHT.has(p.category) && !p.posted], later: [`Saved (${X.shelf.length})`, null], posted: [`Posted (${all.filter((p) => p.posted).length})`, (p) => p.posted] };
    const key = F[cat] ? cat : cats.includes(cat) ? cat : "all";
    const list = key === "later" ? X.shelf : all.filter(F[key] ? F[key][1] : (p) => p.category === key);
    const pk = key === "all" ? picks() : [];
    const batches = [...new Set(list.map((p) => p.batch))];
    const feed = !list.length ? `<div class="empty">${key === "later" ? "Nothing saved. Tap <b>☆ Later</b> on a draft to keep it here for another day." : key === "posted" ? "Nothing marked as posted today." : X.data?.writing ? "<b>Today's drafts are on their way.</b>" : X.error && !X.data ? `Couldn't load drafts (${esc(X.error)}).` : all.length ? "Nothing of this type in today's drafts. Pick it above and tap <b>Write 10 new</b>." : "<b>No drafts yet today.</b><br>They're written after the morning edition, around 6 to 6:30 am."}</div>`
      : key === "later" ? `<div class="twfeed">${list.map((p) => card(p, { shelf: true })).join("")}</div>`
      : batches.map((b) => `${batches.length > 1 || b > 0 ? `<div class="batch-h">${b === 0 ? "Newest" : "Earlier today"}${X.data?.batches?.[b] ? ` · ${fmtTime(X.data.batches[b].at)}` : ""}</div>` : ""}<div class="twfeed">${list.filter((p) => p.batch === b).map((p) => card(p)).join("")}</div>`).join("");
    return `<div class="xhead"><div><h2 class="section-title">X Studio</h2><p class="section-sub">Rough drafts to react to, each on a different topic. Change a few words so it's yours, then post. ${X.data?.batches?.[0] ? `Last written ${fmtTime(X.data.batches[0].at)}.` : ""}</p></div>${X.data?.private ? `<button class="btn ghost" data-xa="lock">🔒 Lock</button>` : ""}</div>
      ${X.data?.writing ? refreshPanel() : ""}
      ${pk.length ? `<section class="card xpicks"><div class="card-h"><h3>If you only post three today</h3><span class="meta">chosen from what you haven't covered lately</span></div><div class="xt-grid three">${pk.map(({ why, p }) => `<a class="xt" href="#post-${esc(p.id)}" data-xgo="${esc(p.id)}"><span class="k">${why} · ${esc(label(p.category))}</span><span class="xt-text">${esc(tweetsOf(p)[0].slice(0, 200))}${tweetsOf(p)[0].length > 200 ? "…" : ""}</span></a>`).join("")}</div></section>` : ""}
      ${X.data && X.data.storage !== "none" && !X.data.writing ? refreshPanel() : ""}
      <div class="chips">${Object.entries(F).map(([k, [l]]) => `<a class="chip ${key === k ? "on" : ""}" href="#/x${k === "all" ? "" : "/" + k}">${l}</a>`).join("")}<select class="chip" id="xTypeSel" aria-label="Filter by type"><option value="">By type…</option>${cats.map((c) => { const n = all.filter((p) => p.category === c).length; return `<option value="${c}" ${key === c ? "selected" : ""}>${esc(CATEGORY_INFO[c].short)} (${n})</option>`; }).join("")}</select><a class="chip lib" href="#/x/formats">Format library (42)</a></div>
      ${CATEGORY_INFO[key] ? `<div class="banner info small"><b>${esc(CATEGORY_INFO[key].label)}.</b> ${esc(CATEGORY_INFO[key].tip)}</div>` : ""}
      <div class="xlayout"><div class="xmain">${feed}</div><aside class="xside">${mixPanel()}
        ${X.data?.private ? `<section class="card"><details><summary class="pb-sum">Teach it your voice</summary><p class="small muted">Paste 3-5 posts or messages you've actually written, and anything true it may mention. Kept private, used in every batch.</p><textarea id="xVoice" rows="8" maxlength="3000">${esc(X.data.voice || "")}</textarea><button class="btn" data-xa="voice">Save</button></details></section>` : ""}
        <section class="card small"><b>One rule.</b> No investment advice, ever: nothing about buying, selling or where a price is going. Drafts that drift there are thrown away before you see them.</section></aside></div>
      <section class="card"><details><summary class="pb-sum">How good finance accounts write, hooks and a checklist</summary>
        <div class="pb-grid">${PLAYBOOK.map((c) => `<div class="pb"><h4>${esc(c.name)}</h4><div class="small muted">${esc(c.lane)}</div><ul>${c.moves.map((m) => `<li>${esc(m)}</li>`).join("")}</ul><div class="small"><b>Borrow:</b> ${esc(c.borrow)}</div></div>`).join("")}</div>
        <h4 style="margin:18px 0 8px">Hook library</h4><div class="hooks">${HOOKS.map((h) => `<div class="hook"><b>${esc(h.name)}</b><div class="small">${esc(h.how)}</div><div class="small muted">e.g. ${esc(h.example)}</div></div>`).join("")}</div>
        <h4 style="margin:18px 0 8px">Before you post</h4><ul class="checklist">${CHECKLIST.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></details></section>`;
  }
  function viewFormats() {
    const posts = todays(), filt = viewFormats.filter || "all";
    const tags = { use: "✓ Use as is", adapt: "⚠ Adapt", avoid: "✗ Study only" };
    return `<div class="grid g-2-1" style="align-items:end"><div><h2 class="section-title">Format library · 42 formats</h2><p class="section-sub">Post formats that travel well on X, adapted for a business and MBA account. About half of the daily drafts borrow one; the rest are plain posts.</p></div><div style="text-align:right"><a class="more" href="#/x">← Back to drafts</a></div></div>
      <div class="chips">${[["all", `All (${FORMATS.length})`], ["use", "✓ Use"], ["adapt", "⚠ Adapt"], ["avoid", "✗ Study only"]].map(([k, l]) => `<button class="chip ${filt === k ? "on" : ""}" data-fmtfilter="${k}">${l}</button>`).join("")}</div>
      <div class="fmt-grid">${FORMATS.filter((f) => filt === "all" || f.use === filt).map((f) => { const uses = posts.filter((p) => p.formatId === f.n); return `<article class="fmt ${f.use}" id="fmt-${f.n}"><div class="fmt-h"><span class="fmt-n">#${f.n}</span><span class="fmt-tag ${f.use}">${tags[f.use]}</span></div>
        <h4>${esc(f.name)}</h4><p><b>Why it works:</b> ${esc(f.why)}</p><p><b>How to use it here:</b> ${esc(f.how)}</p><div class="fmt-ex">${esc(f.example)}</div>
        <div class="fmt-f"><span class="small muted">${f.cats.map((c) => label(c)).join(" · ")}</span>${uses.length ? `<a class="more" href="#/x/${uses[0].category}">${uses.length} today →</a>` : ""}</div></article>`; }).join("")}</div>`;
  }

  // ───────────── actions ─────────────
  const keepShelf = () => LS.set("xshelf", X.shelf.slice(0, 60));
  async function send(action, id) {
    const p = raw(id);
    if (p) { if (action === "posted" || action === "unposted") p.posted = action === "posted"; else p.skipped = action === "skip"; }
    const y = window.scrollY; rerender().then(() => window.scrollTo(0, y));
    // one at a time, so two quick taps can't overwrite each other on the server
    X.queue = (X.queue || Promise.resolve()).catch(() => {}).then(() => post({ action, id }));
    try { const r = await X.queue; if (r.status !== "ok") throw new Error(r.status); X.data.mix = r.mix; const el = document.querySelector(".xmix"); if (el) el.outerHTML = mixPanel(); }
    catch { toast("Couldn't save that. Try again in a moment."); if (p) { if (/posted/.test(action)) p.posted = action !== "posted"; else p.skipped = action !== "skip"; rerender(); } }
  }
  const clip = (t, msg) => (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => toast(msg || "Copied", 1800)).catch(() => toast("Couldn't copy. Select the text and copy it by hand."));
  function onClick(t) {
    if (t.dataset.xtype !== undefined) { const v = t.dataset.xtype; if (!v) X.types.clear(); else X.types.has(v) ? X.types.delete(v) : X.types.add(v); X.steer = document.getElementById("xSteer")?.value ?? X.steer; const y = window.scrollY; rerender().then(() => window.scrollTo(0, y)); return true; }
    if (t.dataset.xgo) { const id = t.dataset.xgo; const go = () => { const el = document.getElementById("post-" + id); if (el) { el.scrollIntoView({ behavior: "smooth", block: "center" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); } }; if (location.hash === "#/x") go(); else { location.hash = "#/x"; setTimeout(go, 350); } return true; }
    if (t.dataset.fmtfilter) { viewFormats.filter = t.dataset.fmtfilter; rerender(); return true; }
    if (t.dataset.fmt) { viewFormats.filter = "all"; const n = t.dataset.fmt; location.hash = "#/x/formats"; setTimeout(() => { const el = document.getElementById("fmt-" + n); el?.scrollIntoView({ block: "center" }); el?.classList.add("flash"); setTimeout(() => el?.classList.remove("flash"), 1600); }, 300); return true; }
    const a = t.dataset.xa, id = t.dataset.id; if (!a) return false;
    const p = id && find(id), still = () => { const y = window.scrollY; rerender().then(() => window.scrollTo(0, y)); };
    if (a === "lock") { lockNow(); return true; }
    if (a === "refresh") { X.steer = document.getElementById("xSteer")?.value || ""; refresh(); }
    else if (a === "filldue") refresh(t.dataset.types.split(","));
    else if (a === "copy" && p) clip(tweetsOf(p).join("\n\n"));
    else if (a === "copy1" && p) clip(tweetsOf(p)[Number(t.dataset.i)], `Copied part ${Number(t.dataset.i) + 1}`);
    else if (a === "edit") { X.edit = id; still(); }
    else if (a === "canceledit") { X.edit = null; still(); }
    else if (a === "resetedit") { delete X.edits[id]; LS.set("xedits", X.edits); X.edit = null; still(); }
    else if (a === "saveedit") {
      const v = [...document.querySelectorAll(`#post-${CSS.escape(id)} [data-xedit]`)].map((x) => x.value.trim()).filter(Boolean);
      if (v.length) { X.edits[id] = { text: v[0], thread: v.slice(1), at: Date.now() }; const keep = Object.entries(X.edits).sort((q, r) => (r[1].at || 0) - (q[1].at || 0)).slice(0, 80); X.edits = Object.fromEntries(keep); LS.set("xedits", X.edits); }
      X.edit = null; still(); toast("Saved your version", 1500);
    }
    else if (a === "save" && p) { X.shelf.unshift({ ...p, savedAt: Date.now(), ds: p.graphic?.kind === "chart" ? datasets().filter((d) => d.id === p.graphic.datasetId) : undefined }); keepShelf(); still(); toast("Kept under Saved", 1500); }
    else if (a === "unsave") { X.shelf = X.shelf.filter((s) => s.id !== id); keepShelf(); still(); }
    else if (a === "voice") { post({ action: "voice", text: document.getElementById("xVoice").value }).then(() => { X.data.voice = document.getElementById("xVoice").value; toast("Saved. The next batch will use it.", 2500); }).catch(() => toast("Couldn't save that.")); }
    else if (["posted", "unposted", "skip", "unskip"].includes(a)) send(a, id);
    return true;
  }
  document.addEventListener("submit", (e) => { if (e.target.id === "pinForm") { e.preventDefault(); tryPin(); } });
  document.addEventListener("input", (e) => { if (e.target.id === "pinInput") { e.target.value = e.target.value.replace(/\D/g, "").slice(0, 4); paintPin(); if (e.target.value.length === 4) tryPin(); } });
  ["focusin", "focusout"].forEach((n) => document.addEventListener(n, (e) => { if (e.target.id === "pinInput") setTimeout(paintPin, 0); }));
  // Using the page keeps it open; leaving it alone locks it.
  ["click", "keydown", "scroll"].forEach((n) => document.addEventListener(n, () => { if (inStudio() && X.data?.private && !X.data.locked && Date.now() - (X.touched || 0) > 30000) { X.touched = Date.now(); if (Pass.get()) Pass.touch(); else lockNow(); } }, { passive: true }));
  setInterval(() => { if (X.data?.private && !X.data.locked && !Pass.get()) { const seen = inStudio(); stop(); Pass.clear(); X.data = { storage: X.data.storage, locked: true, ready: true }; if (seen || document.getElementById("xTeaser")) rerender(); } }, 20000);
  document.addEventListener("input", (e) => { if (e.target.matches?.("[data-xedit]")) { const n = count(e.target.value), c = e.target.parentElement.querySelector(".xcount"); if (c) { c.textContent = `${n}/280`; c.classList.toggle("over", n > 280); } } });
  document.addEventListener("change", (e) => { if (e.target.id === "xTypeSel") location.hash = e.target.value ? "#/x/" + e.target.value : "#/x"; });

  async function paint() {
    const canvases = [...document.querySelectorAll("canvas[data-graphic]")];
    if (!canvases.length) return;
    try { await document.fonts.ready; } catch {}
    for (const c of canvases) { const p = find(c.dataset.graphic); if (p?.graphic) try { drawGraphic(c, p.graphic, { datasets: p.ds || datasets(), handle: S.prefs.handle, date: fmtDate(X.data?.batches?.[p.batch]?.at || p.savedAt || Date.now(), { weekday: undefined }) }); } catch (e) { console.warn("graphic", e); c.closest(".xgraphic")?.remove(); } }
  }
  return { load, view, teaser, onClick, paint, state: X };
}
