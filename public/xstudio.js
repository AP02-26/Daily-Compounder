// X Studio: finished posts to copy, a box to ask for one on any topic, and a record of what has been posted.
import { PLAYBOOK, HOOKS, CHECKLIST, CATEGORY_INFO } from "./content/xplaybook.js";
import { FORMATS } from "./content/xformats.js";
import { drawArt, artRatio } from "./postart.js";
import { xlen, LIMIT } from "./xlen.js";

const TYPE = {
  learn: ["Learning list", "Ideas from your five lists, a few every day. Each one comes back later with an angle you haven't used."],
  breakdown: ["How it works", "A business or system taken apart: why it works, what others lose, what happens next."],
  news: ["Behind the news", "One level below a headline from today."],
  concept: ["Concepts", "Finance, economics and strategy ideas with a small worked example."],
  read: ["From my reading", "One idea from a book, letter or paper."],
  clip: ["Podcast clips", "What to post, which video, and the exact times to cut."],
  numbers: ["Numbers", "A clean chart from World Bank data and the one thing it shows."],
  list: ["Lists", "Lists people save."],
  quiz: ["Interview questions", "Question first, answer in part 2."],
  howto: ["AI and tools", "Things worth copying tonight."],
  take: ["Thinking out loud", "Short thoughts and questions."],
};
const REASONS = { basic: "Too basic", topic: "Not my topic", ai: "Sounds like AI", long: "Too long", image: "Bad image", wrong: "Something's wrong in it" };
const REWORK = { shorter: "Shorter", hook: "Stronger opening", example: "Add an example", simpler: "Simpler", deeper: "Go deeper" };

export function createStudio(ctx) {
  const { S, LS, esc, toast, getJSON, fmtTime, fmtDate, rerender } = ctx;
  const X = {
    data: null, lib: null, days: {}, error: null, timer: null, edit: null, open: new Set(), all: LS.get("xopenall", false), types: new Set(), steer: "", topic: "", img: LS.get("xaskimg", true),
    asking: null, after: {}, learnMsg: "", studying: false, paste: "", allRules: false, busy: {}, step: {}, photo: {}, boxes: {}, limit: 14, edits: loadEdits(), saved: loadSaved(), marks: [],
  };
  // Posts edited or saved in the previous version had a different shape.
  function loadEdits() { const e = LS.get("xedits", {}); return Object.fromEntries(Object.entries(e).filter(([, v]) => v).map(([k, v]) => [k, v.parts ? v : { parts: [v.text, ...(v.thread || [])].filter(Boolean), at: v.at || 0 }])); }
  function loadSaved() { return LS.get("xshelf", []).map((p) => (p.parts ? p : { id: p.id, type: "take", title: p.topicTitle || p.angle || "Saved post", parts: [p.text, ...(p.thread || [])].filter(Boolean), hooks: [], image: null, sources: (p.sources || []).map((s) => ({ title: s.title, url: s.link, site: s.source })), facts: [], old: 1 })); }

  // The pass lives in this tab only: closing the tab, 20 idle minutes or "Lock" ends it. The code itself is never stored.
  const IDLE = 20 * 60000;
  const Pass = {
    get() { try { const p = JSON.parse(sessionStorage.getItem("dc:pass") || "null"); if (p && Date.now() - p.at < IDLE) return p.v; sessionStorage.removeItem("dc:pass"); } catch {} return ""; },
    set(v) { try { sessionStorage.setItem("dc:pass", JSON.stringify({ v, at: Date.now() })); } catch {} },
    touch() { const v = Pass.get(); if (v) Pass.set(v); },
    clear() { try { sessionStorage.removeItem("dc:pass"); } catch {} },
  };
  const headers = () => { const p = Pass.get(); return p ? { "x-studio-pass": p } : {}; };
  const inStudio = () => location.hash.split("/")[1] === "x";
  const locked = () => { X.data = { storage: X.data?.storage, locked: true, ready: X.data?.ready !== false }; X.lib = null; X.days = {}; X.edit = null; };
  function lockNow() { stop(); Pass.clear(); locked(); rerender(); }
  const api = async (body, ms = 30000) => {
    try { return await getJSON("/api/xstudio", ms, { method: "POST", headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify(body) }); }
    catch (e) { if (/^HTTP 401/.test(e.message)) lockNow(); throw e; }
  };

  // ───────────── data ─────────────
  async function load() {
    try {
      const d = await getJSON(`/api/xstudio${X.lib ? "" : "?lib=1"}`, 30000, { headers: headers() });
      if (d.lib) { X.lib = d.lib; delete d.lib; }
      X.data = d; X.error = null;
    } catch (e) { X.error = e.message; }
    if (!X.data?.locked && pending()) startPolling();
    if (X.data && !X.data.locked && todays().length < THIN) fetchDay(lastDay());
    return X.data;
  }
  const pending = () => X.data?.writing || (X.data?.step > 0 && X.data.step < X.data.steps && !X.data.waiting && !X.data.paused);
  function startPolling() {
    if (X.timer) return;
    const t0 = X.data?.writingSince ? Math.min(Date.now(), new Date(X.data.writingSince).getTime()) : Date.now(); X.since = t0;
    let busy = false, ticks = 0;
    X.timer = setInterval(async () => {
      const c = document.querySelector("[data-clock]"); if (c) c.textContent = clock();
      ticks++;
      if (busy || ticks % 10 || Date.now() - X.since < 40000) return; // a run never finishes sooner, so don't ask
      busy = true;
      try {
        const p = await getJSON("/api/xstudio?poll=1", 30000, { headers: headers() });
        if (p.locked) { lockNow(); return; }
        const fresh = (p.batches || []).filter((b) => !(X.data.batches || []).includes(b)).length, ended = X.data.writing && !p.writing;
        if (fresh || ended || p.step !== X.data.step) { const before = (X.data.posts || []).length; stop(); await load(); const n = (X.data.posts || []).length - before; toast(n > 0 ? `${n} new posts are ready` : X.data.lastError ? "No new posts this time. The reason is on the page." : "Done", 4000); soft(); }
        else if (p.writingSince && new Date(p.writingSince).getTime() !== t0 && p.writing && !X.data.writing) { Object.assign(X.data, p); stop(); startPolling(); soft(); }
      } catch {}
      busy = false;
      if (Date.now() - X.since > 8 * 60000) { stop(); soft(); }
    }, 1000);
  }
  const stop = () => { clearInterval(X.timer); X.timer = null; };
  const clock = () => { const s = Math.max(0, Math.round((Date.now() - (X.since || Date.now())) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
  // Redraw without losing the reader's place or what he was typing.
  function soft() {
    if (!inStudio()) { if (document.getElementById("xTeaser")) rerender(); return; }
    const y = window.scrollY, a = document.activeElement, id = a?.id, sel = id && "selectionStart" in a ? [a.selectionStart, a.selectionEnd] : null;
    Promise.resolve(rerender()).then(() => { window.scrollTo(0, y); const n = id && document.getElementById(id); if (n) { n.focus({ preventScroll: true }); if (sel) try { n.setSelectionRange(...sel); } catch {} } });
  }

  const wide = () => matchMedia("(min-width:861px)").matches;
  const flag = (id) => X.data?.flags?.[id] || {};
  const todays = () => X.data?.posts || [];
  const picks = () => (X.data?.picks || []).map((id) => (X.lib || []).find((p) => p.id === id)).filter(Boolean);
  // Until today's posts are in, yesterday's better unused ones stay in view. Good posts shouldn't vanish at 5:30 am.
  const THIN = 12, lastDay = () => (X.data?.days || [])[0];
  const spare = () => { const y = lastDay(); return y && todays().length < THIN ? (X.days[y]?.posts || []).filter((p) => live(p) && (p.asked || (p.grade || 0) > 9)).sort((a, b) => (b.grade || 0) - (a.grade || 0)) : []; };
  function fetchDay(day) { if (!day || X.days[day]) return; X.days[day] = { wait: 1 }; getJSON(`/api/xstudio?day=${day}`, 30000, { headers: headers() }).then((r) => { X.days[day] = r; soft(); }).catch(() => { X.days[day] = { posts: [] }; soft(); }); }
  const find = (id) => todays().find((p) => p.id === id) || (X.lib || []).find((p) => p.id === id) || X.saved.find((p) => p.id === id) || Object.values(X.days).flatMap((d) => d.posts || []).find((p) => p.id === id);
  const partsOf = (p) => X.edits[p.id]?.parts || p.parts;
  const hooksOf = (p) => X.edits[p.id]?.hooks || p.hooks || [];
  const live = (p) => !flag(p.id).posted && !flag(p.id).skipped;
  const listName = (id) => (X.data?.lists || []).find((l) => l.id === id)?.name || "";
  const joined = (a) => (a || []).map((t) => t.trim()).join("\n~\n");
  // The version he saw before he changed anything by hand (a rewrite he asked for counts as a draft).
  const draftOf = (p) => X.edits[p.id]?.base || p.parts;

  // Today's feed: his own topics and new batches first, then this morning's posts with a few library ones mixed in.
  function sections() {
    const byRun = new Map(); todays().forEach((p) => { const k = p.mode === "morning" ? "morning" : p.batch; if (!byRun.has(k)) byRun.set(k, []); byRun.get(k).push(p); });
    const out = [];
    for (const [k, posts] of byRun) if (k !== "morning") { const r = (X.data.runs || []).find((x) => x.id === k); out.push({ title: r?.mode === "asked" ? `You asked: ${r.steer || ""}` : `${posts.length} more${r?.steer ? `, leaning towards "${r.steer}"` : ""}`, at: r?.at, posts }); }
    const m = [...(byRun.get("morning") || [])], lib = picks(), mixed = [];
    // Best written ones first, never two of the same type in a row if it can be helped.
    m.sort((a, b) => (b.grade || 0) - (a.grade || 0));
    while (m.length) { const last = mixed.at(-1)?.type, i = Math.max(0, m.findIndex((p) => p.type !== last)); mixed.push(...m.splice(i, 1)); }
    const every = Math.max(2, Math.floor((mixed.length + lib.length) / (lib.length || 1)));
    lib.forEach((p, i) => mixed.splice(Math.min(mixed.length, 1 + i * every), 0, p));
    const old = spare();
    if (mixed.length) out.push({ title: "Today", at: (X.data.runs || []).filter((r) => r.mode === "morning").at(-1)?.at, posts: mixed });
    if (old.length) out.push({ title: `Written ${fmtDate(lastDay(), { weekday: "long", year: undefined, month: undefined, day: undefined })}, not used yet`, posts: old });
    return out;
  }
  // One while it's fresh, one that lasts, one of a kind he hasn't posted lately.
  function three() {
    const due = X.data?.mix?.due || [], all = [...todays(), ...picks(), ...spare()].filter(live), out = [];
    const take = (why, f, rank) => { const p = all.filter((x) => f(x) && !out.some((o) => o.p.id === x.id || o.p.type === x.type)).sort((a, b) => (rank ? rank(a) - rank(b) : 0) || (b.grade || 12) - (a.grade || 12))[0]; if (p) out.push({ why, p }); };
    take("While it's in the news", (p) => p.type === "news" || p.today);
    take("Works any day", (p) => ["breakdown", "concept"].includes(p.type), (p) => (p.lib ? 0 : 1));
    take("You haven't posted one lately", () => true, (p) => due.indexOf(p.type));
    return out;
  }
  function teaser() {
    if (X.data?.locked) return `<div class="muted small">🔒 Locked. <a href="#/x">Open X Studio and enter the code →</a></div>`;
    const l = three();
    if (!l.length) return `<div class="muted small">${X.data?.writing ? "Today's posts are being written right now." : "Posts are written after the morning edition."}</div>`;
    return `<div class="xt-grid three">${l.map(({ why, p }) => mini(why, p)).join("")}</div>`;
  }
  const mini = (why, p) => { const t = partsOf(p)[0]; return `<a class="xt" href="#/x" data-x="go" data-id="${esc(p.id)}"><span class="k">${why} · ${esc(TYPE[p.type]?.[0] || "")}</span><span class="xt-text">${esc(t.slice(0, 190))}${t.length > 190 ? "…" : ""}</span></a>`; };

  // ───────────── pictures ─────────────
  const secs = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
  const long = (s) => (s >= 60 ? `${Math.floor(s / 60)} min ${s % 60 ? `${s % 60} s` : ""}`.trim() : `${s} s`);
  function picture(p) {
    const im = p.image, id = esc(p.id);
    if (p.clip) {
      const c = p.clip, url = `https://www.youtube.com/watch?v=${c.v}&t=${c.start}s`;
      return `<div class="xclip"><a class="xclip-v" href="${url}" target="_blank" rel="noopener"><img src="https://i.ytimg.com/vi/${esc(c.v)}/hqdefault.jpg" alt="" loading="lazy" /><i>▶</i><b>${secs(c.start)} to ${secs(c.end)}</b></a>
        <div class="xclip-t"><b>Attach this clip</b><div class="xclip-time">${secs(c.start)} <span>to</span> ${secs(c.end)} <em>${long(c.end - c.start)}</em></div>${c.title ? `<div class="small">${esc(c.show)}: ${esc(c.title)}</div>` : ""}<div class="small muted">${esc(c.speaker)}: “${esc(c.quote.slice(0, 170))}${c.quote.length > 170 ? "…" : ""}”</div>
        <a class="btn ghost" href="${url}" target="_blank" rel="noopener">Open at ${secs(c.start)} ↗</a></div></div>
        <details class="xd"><summary>How to cut it in two minutes</summary><ol class="small"><li>Open the link. It starts at the right second. Pause and make the video full width.</li><li>Record the screen: <b>Windows</b> Win + Shift + R (Snipping Tool, drag over the video) · <b>Mac</b> Cmd + Shift + 5 (check that sound is recorded) · <b>phone</b> the built-in screen recorder.</li><li>Stop at ${secs(c.end)}. X allows 2 min 20 s on a free account.</li><li>Attach it to part 1 and tag the show, so people can find the full episode.</li></ol></details>`;
    }
    if (!im) return "";
    if (im.k === "chart" || im.k === "sketch") return `<div class="xpic"><canvas data-art="${id}" style="aspect-ratio:1/${artRatio(im).toFixed(4)}"></canvas>${picBar(id)}</div>`;
    if (im.k === "photo" && im.opts?.length) { const n = (X.photo[p.id] || 0) % im.opts.length, o = im.opts[n]; return `<div class="xpic"><img data-photo="${id}" src="${esc(o.img)}" alt="${esc(o.title)}" loading="lazy" referrerpolicy="no-referrer" /><div class="xpic-c small muted">Photo: ${esc(o.credit)} · <a href="${esc(o.page)}" target="_blank" rel="noopener">original ↗</a>${o.free ? "" : ` · <button class="linkbtn" data-x="credit" data-id="${id}">copy credit</button>`}</div>${picBar(id, im.opts.length > 1)}</div>`; }
    const hint = (t, l) => `<div class="xhint"><span>📎</span><div><b>Attach:</b> ${t}${l ? ` ${l}` : ""}</div></div>`;
    if (im.k === "page") return hint(esc(im.t));
    if (im.k === "shot") return hint(esc(im.t), `<a href="${esc(im.url)}" target="_blank" rel="noopener">Open the page ↗</a>`);
    if (im.k === "find") return hint(`${esc(im.t)}.`, `<a href="https://www.google.com/search?udm=2&q=${encodeURIComponent(im.q)}" target="_blank" rel="noopener">Search images ↗</a>`);
    return "";
  }
  const picBar = (id, next) => `<div class="xpic-b"><button class="linkbtn" data-x="copyimg" data-id="${id}">Copy image</button><button class="linkbtn" data-x="saveimg" data-id="${id}">Download</button>${next ? `<button class="linkbtn" data-x="nextimg" data-id="${id}">Another photo</button>` : ""}<button class="linkbtn" data-x="noimg" data-id="${id}">Post without it</button></div>`;

  // ───────────── one post ─────────────
  const counter = (t) => { const n = xlen(t); return `<span class="xc ${n > LIMIT ? "over" : ""}">${n}/${LIMIT}</span>`; };
  const menu = (label, items, cls = "") => `<details class="xm ${cls}"><summary class="btn ghost">${label}</summary><div class="xm-l">${items}</div></details>`;
  function card(p) {
    const id = esc(p.id), f = flag(p.id), parts = partsOf(p), editing = X.edit === p.id, name = S.prefs.name || "You", handle = S.prefs.handle || "@yourhandle", n = parts.length;
    if (f.skipped) return `<article class="xp gone" id="post-${id}"><span class="small muted">Hidden. The next batch will avoid that.</span><button class="linkbtn" data-x="unskip" data-id="${id}">Undo</button></article>`;
    const open = editing || X.all || X.open.has(p.id) || n < 2, step = (X.step[p.id] || 0) % n, saved = X.saved.some((s) => s.id === p.id), hooks = hooksOf(p), noImg = X.edits[p.id]?.noImg, busy = X.busy[p.id];
    const notes = [p.check, ...(p.flags?.length ? [`Check this first: ${p.flags.join("; ")}.`] : []), ...parts.map((t, i) => (xlen(t) > LIMIT ? `Part ${i + 1} is ${xlen(t) - LIMIT} characters too long for a free account.` : "")).filter(Boolean)].filter(Boolean);
    const body = (t, i) => editing ? `<div class="xp-part"><textarea class="xp-edit" id="ed-${id}-${i}" data-part="${i}" rows="${Math.max(3, Math.ceil(t.length / 52) + (t.match(/\n/g) || []).length)}">${esc(t)}</textarea>${counter(t)}</div>`
      : `<div class="xp-part ${i ? "next" : ""}"><div class="xtext">${esc(t)}</div>${n > 1 && open ? `<div class="xp-pf">${i + 1} of ${n} ${counter(t)}<button class="linkbtn" data-x="copy1" data-i="${i}" data-id="${id}">copy</button></div>` : ""}</div>`;
    const src = (p.sources || []).filter((s) => s.url), facts = p.facts || [];
    return `<article class="xp ${f.posted ? "done" : ""} ${busy ? "busy" : ""}" id="post-${id}">
      <span class="xp-av">${esc(name[0].toUpperCase())}</span>
      <div class="xp-m"><div class="xp-h"><b>${esc(name)}</b><span class="muted">${esc(handle)}</span><a class="xp-k k-${esc(p.type)}" href="#/x/${esc(p.type)}">${esc(TYPE[p.type]?.[0] || "Post")}</a>${p.list && listName(p.list) ? `<span class="xp-k lib">${esc(listName(p.list))}</span>` : ""}${p.today ? `<span class="xp-k now">Today's news</span>` : ""}${p.lib ? `<span class="xp-k lib" title="Written and fact-checked by hand">Library</span>` : ""}</div>
        ${body(parts[0], 0)}
        ${noImg ? "" : picture(p)}
        ${open ? parts.slice(1).map((t, i) => body(t, i + 1)).join("") : `<button class="xp-open" data-x="open" data-id="${id}">Show ${n === 2 ? "part 2" : `parts 2 to ${n}`}</button>`}
        ${notes.map((t) => `<div class="xnote">${esc(t)}</div>`).join("")}
        ${busy ? `<div class="xnote info"><span class="spin dark"></span> ${esc(busy)}</div>` : ""}
        ${afterRow(p)}
        <div class="xp-a">${editing ? `<button class="btn" data-x="saveedit" data-id="${id}">Save</button><button class="btn ghost" data-x="canceledit" data-id="${id}">Cancel</button><button class="linkbtn" data-x="addpart" data-id="${id}">+ add a part</button>`
          : `<button class="btn" data-x="copy" data-id="${id}">${n > 1 ? `Copy part ${step + 1}` : "Copy"}</button><a class="btn ghost" target="_blank" rel="noopener" href="https://x.com/intent/post?text=${encodeURIComponent(parts[0])}">Open in X ↗</a>
          <button class="btn ghost ${f.posted ? "on" : ""}" data-x="${f.posted ? "unposted" : "posted"}" data-id="${id}">${f.posted ? "✓ Posted" : "Mark posted"}</button>
          <button class="btn ghost" data-x="edit" data-id="${id}">✎ Edit</button>
          ${menu("Change it", `${Object.entries(REWORK).map(([k, l]) => `<button data-x="rework" data-how="${k}" data-id="${id}">${l}</button>`).join("")}${X.edits[p.id] ? `<button data-x="resetedit" data-id="${id}">Back to the original</button>` : ""}`)}
          <button class="btn ghost" data-x="${saved ? "unsave" : "save"}" data-id="${id}" title="Keep it for another day">${saved ? "★ Saved" : "☆ Save"}</button>
          ${f.posted ? "" : menu("Not for me", Object.entries(REASONS).map(([k, l]) => `<button data-x="skip" data-why="${k}" data-id="${id}">${l}</button>`).join(""), "right")}`}</div>
        ${editing ? "" : `${hooks.length ? `<details class="xd"><summary>Other openings</summary>${hooks.map((h, i) => `<div class="xhook"><span>${esc(h)}</span><button class="linkbtn" data-x="hook" data-i="${i}" data-id="${id}">use this</button></div>`).join("")}</details>` : ""}
        ${src.length || facts.length || p.note ? `<details class="xd"><summary>Read before you post${src.length ? ` · ${src.length} source${src.length > 1 ? "s" : ""}` : ""}</summary>${src.map((s) => `<div class="small"><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)} ↗</a> <span class="muted">${esc(s.site || "")}</span></div>`).join("")}${p.note ? `<div class="small xnote-in">${esc(p.note)}</div>` : ""}${facts.length ? `<ul class="small xfacts">${facts.map((x) => `<li>${esc(x.replace(/^\[\d+\]\s*/, ""))}</li>`).join("")}</ul>` : ""}</details>` : ""}`}
      </div></article>`;
  }
  const feed = (list) => list.map(card).join("");
  // Right after "Mark posted": what did he really post? That is what the next drafts learn from.
  function afterRow(p) {
    const a = X.after[p.id], id = esc(p.id); if (!a || !X.data?.learn) return "";
    if (a.done) return `<div class="xafter ok">✓ ${esc(a.done)}</div>`;
    if (a.paste) return `<div class="xafter"><b>Paste what you posted</b><textarea id="mine-${id}" rows="6" placeholder="Paste it here. For a thread, paste the parts one after another.">${esc(a.text || "")}</textarea><div class="xafter-b"><button class="btn" data-x="mine" data-id="${id}" ${a.busy ? "disabled" : ""}>${a.busy ? `<span class="spin"></span> Comparing` : "Learn from it"}</button><button class="linkbtn" data-x="aftercancel" data-id="${id}">Not now</button></div></div>`;
    return `<div class="xafter"><span>Did you change it before posting?</span><div class="xafter-b"><button class="btn ghost" data-x="asis" data-id="${id}">No, posted as it was</button><button class="btn ghost" data-x="pastemine" data-id="${id}">Yes, paste my version</button></div></div>`;
  }

  // ───────────── side boxes ─────────────
  function askBox() {
    const d = X.data, a = X.asking;
    return `<details class="card xask" ${wide() || a || X.topic || X.boxes.ask ? "open" : ""} data-box="ask"><summary>✍️ Write about this</summary>
      <textarea id="xTopic" rows="4" maxlength="900" placeholder="Anything on your mind, or paste an article or YouTube link. For example: why do banks open branches near each other?" ${a ? "disabled" : ""}>${esc(X.topic)}</textarea>
      <label class="xck"><input type="checkbox" id="xAskImg" ${X.img ? "checked" : ""} ${a ? "disabled" : ""} /> Find an image for it</label>
      <button class="btn big" data-x="ask" ${a || !d.asksLeft ? "disabled" : ""}>${a ? `<span class="spin"></span> <span data-ask>${askStage()}</span>` : "Write it"}</button>
      <div class="small muted">${a ? "Two versions, a short one and a fuller one. Usually about a minute. You can keep reading." : `It reads up first, then gives you two versions with sources. ${d.asksLeft} of ${d.asksPerDay} left today.`}</div></details>`;
  }
  const askStage = () => { const s = Math.round((Date.now() - X.asking) / 1000); return `${s < 14 ? "Reading up on it" : s < 50 ? "Writing two versions" : "Checking the facts"} · ${s}s`; };
  function moreBox() {
    const d = X.data, left = d.refreshesLeft ?? 0;
    if (d.writing) return `<section class="card xmore"><h3><span class="spin dark"></span> Writing ${d.writingMode === "morning" ? "today's posts" : "more posts"} · <span data-clock>${clock()}</span></h3><p class="small muted">It researches each topic, writes, then a second reader throws out the weak ones. Usually 2 to 4 minutes${d.writingMode === "morning" ? `, run ${Math.min((d.step || 0) + 1, d.steps)} of ${d.steps}` : ""}. New posts appear by themselves.</p></section>`;
    return `<details class="card xmore" ${wide() || X.types.size || X.steer || X.boxes.more ? "open" : ""} data-box="more"><summary>↻ Want more?</summary><div class="chips">${Object.entries(TYPE).map(([k, [l]]) => `<button class="chip ${X.types.has(k) ? "on" : ""}" data-x="type" data-t="${k}">${l}</button>`).join("")}</div>
      ${d.private ? `<input id="xSteer" maxlength="160" value="${esc(X.steer)}" placeholder="Optional: lean towards, e.g. pricing" />` : ""}
      <button class="btn big" data-x="refresh" ${left && !d.waiting ? "" : "disabled"}>↻ Write 12 more</button>
      <div class="small muted">${X.types.size ? "Only the types you picked." : "Pick types, or leave it and it fills the gaps in what you've posted."} ${left} of ${d.refreshPerDay} left today.${d.waiting || (d.held && d.late) ? "" : d.step > 0 && d.step < d.steps ? " More of today's posts are still on their way." : ""}</div>
      ${d.waiting ? `<div class="xnote">The free AI allowance is used up for now. It resets at 1:30 pm${d.late ? " tomorrow" : d.step < d.steps ? ", and the rest of today's posts are written then" : ""}. The library and everything already here still work.</div>` : ""}
      ${d.lastError ? `<div class="xnote">${esc(d.lastError)}</div>` : ""}</details>`;
  }
  function mixBox() {
    const m = X.data?.mix; if (!m) return "";
    const max = Math.max(3, ...Object.values(m.rows).map((r) => r.posted)), due = m.due.filter((c) => !m.rows[c]?.posted).slice(0, 3);
    return `<section class="card xmix"><div class="card-h"><h3>What you've posted</h3><span class="meta">14 days · ${m.total}</span></div>
      ${Object.entries(TYPE).map(([c, [l]]) => { const r = m.rows[c] || { posted: 0 }; return `<a class="mixrow" href="#/x/${c}"><span>${l}</span><i><b style="width:${(r.posted / max) * 100}%"></b></i><em>${r.posted}</em></a>`; }).join("")}
      ${m.total && due.length ? `<div class="small" style="margin-top:10px">Missing lately: <b>${due.map((c) => TYPE[c][0]).join(", ")}</b></div><button class="btn ghost" data-x="filldue" data-types="${due.join(",")}">Write some of these</button>` : `<div class="small muted" style="margin-top:10px">Tap <b>Mark posted</b> after posting. That topic won't come back for five months, and the next batch fills the gaps.</div>`}</section>`;
  }
  const pct = (x) => `${Math.round(x * 100)}%`, myHandle = () => { const h = String(S.prefs.handle || LS.get("xhandle", "")).replace(/^@/, ""); return /^\w{1,15}$/.test(h) && !/^yourhandle$/i.test(h) ? h : LS.get("xhandle", ""); };
  function learnBox() {
    const L = X.data?.learn; if (!L) return "";
    const on = L.rules.filter((r) => !r.off), off = L.rules.filter((r) => r.off), shown = X.allRules ? on : on.slice(0, 5), h = myHandle(), at = (x) => `https://x.com/${h ? h + x : "home"}`;
    const rule = (r) => `<li class="${r.off ? "off" : ""}"><div>${esc(r.t)}<span class="small muted">${r.by === "him" ? "your rule" : `seen in ${r.n} post${r.n === 1 ? "" : "s"}`}</span></div><button class="linkbtn" data-x="rule" data-op="${r.by === "him" ? "remove" : r.off ? "on" : "off"}" data-rule="${esc(r.id)}" title="${r.off ? "Use this rule again" : "Stop using this rule"}">${r.off ? "turn on" : "✕"}</button></li>`;
    const side = (t, parts) => `<div><b class="small">${t}</b><div class="xba-t">${esc(parts.join("\n\n"))}</div></div>`;
    return `<section class="card xlearn"><div class="card-h"><h3>What it has learned from you</h3><span class="meta">${L.n} post${L.n === 1 ? "" : "s"}</span></div>
      <p class="small">${L.n ? `In your last ${Math.min(5, L.n)} posts you changed about <b>${pct(L.recent ?? 0)}</b> of the draft${L.older != null ? ` (before that, ${pct(L.older)})` : ""}. The aim is to get that close to zero.` : "Nothing yet. Post something, then tell it what you changed."}</p>
      ${X.learnMsg ? `<div class="xnote info">${esc(X.learnMsg)}</div>` : ""}
      ${on.length ? `<ul class="xrules">${shown.map(rule).join("")}</ul>${on.length > 5 ? `<button class="linkbtn" data-x="allrules">${X.allRules ? "Show fewer" : `Show all ${on.length} rules`}</button>` : ""}` : ""}
      <details class="xd" data-box="catch" ${X.boxes.catch || X.paste ? "open" : ""}><summary><b>Catch up from X</b></summary><ol class="small"><li>On a computer, open <a href="${at("")}" target="_blank" rel="noopener">your X page ↗</a> and scroll down a little.</li><li>Press Ctrl + A, then Ctrl + C (Cmd on a Mac).</li><li>Paste it here. It finds your posts, ticks them off, and learns from what you changed.</li></ol><textarea id="xPaste" rows="3" placeholder="Paste your whole X page here" ${X.studying ? "disabled" : ""}>${esc(X.paste.slice(0, 4000))}</textarea><button class="btn" data-x="import" ${X.studying ? "disabled" : ""}>${X.studying ? `<span class="spin"></span> Reading your posts` : "Learn from my posts"}</button><p class="small muted">For full threads, do the same with your <a href="${at("/with_replies")}" target="_blank" rel="noopener">Replies tab ↗</a>. X hides the later parts on the main page.</p></details>
      ${L.pairs.length ? `<details class="xd" data-box="ba" ${X.boxes.ba ? "open" : ""}><summary><b>Before and after</b></summary>${L.pairs.map((p) => `<details class="xba"><summary>${esc(p.title)} <span class="small muted">${p.ch ? `${pct(p.ch)} changed` : "posted as it was"}</span></summary>${p.ch ? `<div class="xba-g">${side("Draft", p.before)}${side("What you posted", p.after)}</div>` : ""}</details>`).join("")}</details>` : ""}
      <details class="xd" data-box="own" ${X.boxes.own ? "open" : ""}><summary><b>Add your own rule or writing</b></summary><div class="xadd"><input id="xRule" maxlength="200" placeholder="e.g. never use the word moat" /><button class="btn" data-x="addrule">Add</button></div>
        ${off.length ? `<ul class="xrules">${off.map(rule).join("")}</ul>` : ""}<p class="small muted">Or paste a few things you wrote, so it hears how you sound. Private, used in every batch.</p><textarea id="xVoice" rows="5" maxlength="3000">${esc(X.data.voice || "")}</textarea><button class="btn ghost" data-x="voice">Save</button></details></section>`;
  }
  // The five lists: what's been covered, and a tap to have any of them written now.
  function listsBox() {
    const l = X.data?.lists || []; if (!l.length) return "";
    return `<section class="card xlists"><p class="small muted">Eight of these are written every day, from all five lists. Nothing is ever finished: a topic comes back after about two weeks with a new angle. Tap one to have it written now (${X.data.asksLeft} left today).</p>${l.map((s) => { const done = s.topics.filter((t) => t.posted).length; return `<details data-box="l-${s.id}" ${X.boxes["l-" + s.id] ? "open" : ""}><summary><b>${esc(s.name)}</b><span class="xl-bar"><i style="width:${(done / s.topics.length) * 100}%"></i></span><em>${done} of ${s.topics.length} posted</em></summary><div class="chips">${s.topics.map((t) => `<button class="chip ${t.posted ? "on" : t.n ? "seen" : ""}" data-x="topic" data-key="l:${esc(t.id)}" data-name="${esc(t.name)}" title="${t.posted ? `Posted ${t.posted} time${t.posted > 1 ? "s" : ""}, last on ${fmtDate(t.last, { weekday: undefined, year: undefined, month: "short" })}` : t.n ? "Written, not posted yet" : "Not written yet"}" ${X.asking || !X.data.asksLeft ? "disabled" : ""}>${esc(t.name)}${t.posted > 1 ? ` ×${t.posted}` : ""}</button>`).join("")}</div></details>`; }).join("")}</section>`;
  }
  const voiceBox = () => (X.data?.learn ? "" : (X.data?.private ? `<section class="card"><details><summary class="xs-sum">Teach it your voice</summary><p class="small muted">Paste a few posts or messages you wrote, or rules like "never use the word moat". Private, used in every batch.</p><textarea id="xVoice" rows="7" maxlength="3000">${esc(X.data.voice || "")}</textarea><button class="btn" data-x="voice">Save</button></details></section>` : ""));

  // ───────────── the lock ─────────────
  // Placeholder cards only. The real posts aren't on this page until the code is accepted.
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
      if (r.status === "ok") { Pass.set(r.pass); await load(); X.trying = false; if (!X.data?.locked) { if (X.want) { const w = X.want; X.want = null; drawStory(); story(w); } else rerender(); return; } text = "Couldn't open it. Try again."; }
      else text = r.status === "wrong" ? `Wrong code. ${r.left ? `${r.left} ${r.left === 1 ? "try" : "tries"} left.` : "Try again in 15 minutes."}` : r.status === "blocked" ? `Too many wrong tries. Wait ${r.minutes} min.` : "No code has been set yet.";
    } catch { text = "Couldn't reach the server. Check your connection."; }
    X.trying = false; i.disabled = false; i.value = ""; msg.textContent = text; paintPin(); i.focus();
    const box = document.querySelector(".lk-box"); box?.classList.add("shake"); setTimeout(() => box?.classList.remove("shake"), 450);
  }

  // ───────────── the page ─────────────
  function view(sub, arg) {
    if (!X.data && !X.error) return `<div class="loading">Opening X Studio…</div>`;
    if (!X.data) return `<div class="empty">Couldn't load X Studio (${esc(X.error)}). <button class="btn ghost" data-x="reload">Try again</button></div>`;
    if (X.data.storage === "none") return `<div class="empty">X Studio needs storage connected. See <a href="#/status">Sources & status</a>.</div>`;
    if (X.data.private && !Pass.get()) { stop(); locked(); }
    if (X.data.locked) { setTimeout(() => { document.getElementById("pinInput")?.focus({ preventScroll: true }); paintPin(); }, 30); return lockScreen(); }
    if (sub === "formats") return viewFormats();
    const tab = ["library", "saved", "posted", "day"].includes(sub) ? sub : TYPE[sub] ? sub : "today", lib = X.lib || [], all = [...todays(), ...picks(), ...spare()], n = (l) => l.filter(live).length;
    const count = (t) => n(all.filter((p) => p.type === t)) + n(lib.filter((p) => p.type === t && !(X.data.picks || []).includes(p.id)));
    const link = (k, l, c) => `<a class="${tab === k ? "on" : ""}" href="#/x${k === "today" ? "" : "/" + k}">${l}${c === undefined ? "" : `<em>${c}</em>`}</a>`;
    const nav = `<nav class="xs-nav"><div>${link("today", "Today", n(all))}${link("library", "Library", n(lib))}${link("saved", "Saved", X.saved.length)}${link("posted", "Posted", Object.values(X.data.flags || {}).filter((f) => f.posted).length)}${X.data.days?.length ? link("day", "Earlier days") : ""}</div><div class="xs-types">${Object.entries(TYPE).map(([k, [l]]) => link(k, l, count(k))).join("")}</div></nav>`;
    let main = "", more = false;
    const paged = (list) => { more = list.length > X.limit; return feed(list.slice(0, X.limit)); };
    if (tab === "today") {
      const t = three(), sec = sections(); let room = X.limit;
      main = (t.length === 3 ? `<section class="card xpicks"><div class="card-h"><h3>If you only post three today</h3></div><div class="xt-grid three">${t.map(({ why, p }) => mini(why, p)).join("")}</div></section>` : "")
        + sec.map((s) => { const l = s.posts.slice(0, Math.max(0, room)); if (s.posts.length > room) more = true; room -= s.posts.length; return l.length ? `<div class="batch-h">${esc(s.title)}${s.at ? `<span>${fmtTime(s.at)}</span>` : ""}</div>${feed(l)}` : ""; }).join("")
        + (sec.length ? "" : `<div class="empty">${X.data.writing ? "<b>Today's posts are being written.</b><br>The first ones appear in about 3 minutes." : "<b>Nothing written yet today.</b><br>Posts are written after the morning edition, around 6 am. The library has finished ones."}</div>`);
    } else if (tab === "library") main = `<p class="xs-intro">${lib.length} finished posts, fact-checked one by one. A few go into Today each morning.</p>` + (lib.length ? paged([...lib].sort((a, b) => (live(b) ? 1 : 0) - (live(a) ? 1 : 0))) : `<div class="empty">The library couldn't be opened. SHELF_KEY may be missing in Vercel.</div>`);
    else if (tab === "saved") main = X.saved.length ? paged(X.saved) : `<div class="empty">Nothing saved. Tap <b>☆ Save</b> on a post to keep it for another day.</div>`;
    else if (tab === "posted") main = postedList();
    else if (tab === "day") {
      const days = X.data.days || [], day = days.includes(arg) ? arg : days[0], d = X.days[day];
      fetchDay(day);
      main = `<div class="chips">${days.map((x) => `<a class="chip ${x === day ? "on" : ""}" href="#/x/day/${x}">${fmtDate(x, { weekday: "short", year: undefined, month: "short" })}</a>`).join("")}</div>` + (!d || d.wait ? `<div class="loading">Loading…</div>` : d.posts?.length ? paged(d.posts) : `<div class="empty">Nothing saved from that day.</div>`);
    } else {
      const seen = new Set(), l = [...all, ...lib].filter((p) => p.type === tab && !seen.has(p.id) && seen.add(p.id));
      main = `<p class="xs-intro"><b>${TYPE[tab][0]}.</b> ${TYPE[tab][1]}</p>` + (tab === "learn" ? listsBox() : "") + (l.length ? paged(l.sort((a, b) => (live(b) ? 1 : 0) - (live(a) ? 1 : 0))) : `<div class="empty">None right now. Pick this type under <b>Want more?</b> and write 12 more.</div>`);
    }
    return `<div class="xs-top"><div><h2 class="section-title">X Studio</h2><p class="section-sub">Finished posts. Copy, attach the picture, post.</p></div><div class="xs-top-b"><button class="btn ghost" data-x="all">${X.all ? "Close threads" : "Open threads"}</button>${X.data.private ? `<button class="btn ghost" data-x="lock">🔒 Lock</button>` : ""}</div></div>
      <div class="xs">${nav}<div class="xs-feed">${main}${more ? `<button class="btn ghost xs-more" data-x="showmore">Show more</button>` : ""}</div><div class="xs-right"><div class="xs-do">${askBox()}${moreBox()}</div><aside class="xs-side">${learnBox()}${mixBox()}${voiceBox()}
        <section class="card small"><b>Always true here.</b> No investment advice, no invented events, and every figure comes from the sources under the post. They're written with AI, so read the source before you post.<br><br><a href="#/x/formats">Format library</a></section></aside></div></div>`;
  }
  function postedList() {
    const f = Object.entries(X.data.flags || {}).filter(([, v]) => v.posted).sort((a, b) => (b[1].pd || "").localeCompare(a[1].pd || ""));
    if (!f.length) return `<div class="empty">Nothing marked as posted yet. Tap <b>Mark posted</b> after you post something.</div>`;
    return `<section class="card"><table class="tbl"><tbody>${f.slice(0, 80).map(([id, v]) => { const p = find(id); return `<tr><td>${esc(p?.title || v.t || "Older post")}<div class="small muted">${esc(TYPE[p?.type || v.k]?.[0] || "")}</div></td><td class="small muted">${v.pd ? fmtDate(v.pd, { weekday: undefined, year: undefined, month: "short" }) : ""}</td><td>${p ? `<button class="linkbtn" data-x="go" data-id="${esc(id)}">see it</button> ` : ""}<button class="linkbtn" data-x="unposted" data-id="${esc(id)}">undo</button></td></tr>`; }).join("")}</tbody></table></section>`;
  }
  function viewFormats() {
    const filt = viewFormats.filter || "all", tags = { use: "✓ Use as is", adapt: "⚠ Adapt", avoid: "✗ Study only" };
    return `<div class="xs-top"><div><h2 class="section-title">Format library</h2><p class="section-sub">42 post formats that travel well on X, how strong finance accounts write, and a checklist.</p></div><a class="more" href="#/x">← Back to posts</a></div>
      <div class="chips">${[["all", `All (${FORMATS.length})`], ["use", "✓ Use"], ["adapt", "⚠ Adapt"], ["avoid", "✗ Study only"]].map(([k, l]) => `<button class="chip ${filt === k ? "on" : ""}" data-x="fmt" data-f="${k}">${l}</button>`).join("")}</div>
      <div class="fmt-grid">${FORMATS.filter((f) => filt === "all" || f.use === filt).map((f) => `<article class="fmt ${f.use}" id="fmt-${f.n}"><div class="fmt-h"><span class="fmt-n">#${f.n}</span><span class="fmt-tag ${f.use}">${tags[f.use]}</span></div><h4>${esc(f.name)}</h4><p><b>Why it works:</b> ${esc(f.why)}</p><p><b>How to use it here:</b> ${esc(f.how)}</p><div class="fmt-ex">${esc(f.example)}</div><div class="fmt-f"><span class="small muted">${f.cats.map((c) => CATEGORY_INFO[c]?.short || c).join(" · ")}</span></div></article>`).join("")}</div>
      <section class="card"><div class="pb-grid">${PLAYBOOK.map((c) => `<div class="pb"><h4>${esc(c.name)}</h4><div class="small muted">${esc(c.lane)}</div><ul>${c.moves.map((m) => `<li>${esc(m)}</li>`).join("")}</ul><div class="small"><b>Borrow:</b> ${esc(c.borrow)}</div></div>`).join("")}</div>
        <h4 style="margin:18px 0 8px">Hook library</h4><div class="hooks">${HOOKS.map((h) => `<div class="hook"><b>${esc(h.name)}</b><div class="small">${esc(h.how)}</div><div class="small muted">e.g. ${esc(h.example)}</div></div>`).join("")}</div>
        <h4 style="margin:18px 0 8px">Before you post</h4><ul class="checklist">${CHECKLIST.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></section>`;
  }

  // ───────────── actions ─────────────
  const clip = (t, msg) => (navigator.clipboard?.writeText(t) || Promise.reject()).then(() => toast(msg || "Copied", 2200)).catch(() => toast("Couldn't copy. Select the text and copy it by hand."));
  const swapCard = (id) => { const el = document.getElementById("post-" + id), p = find(id); if (!el || !p) return soft(); el.outerHTML = card(p); paint(); };
  function keepEdit(id, v) { X.edits[id] = { ...X.edits[id], ...v, at: Date.now() }; X.edits = Object.fromEntries(Object.entries(X.edits).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 120)); LS.set("xedits", X.edits); }
  // Marks are sent together a moment later, which also saves on the free storage allowance.
  function mark(id, action, why) {
    const p = find(id), f = (X.data.flags[id] = { ...(X.data.flags[id] || {}) }), m = X.data.mix?.rows?.[p?.type || f.k];
    if (action === "posted") { if (!f.posted && m) { m.posted++; X.data.mix.total++; } f.posted = 1; delete f.skipped; } else if (action === "unposted") { if (f.posted && m && m.posted) { m.posted--; X.data.mix.total--; } delete f.posted; } else if (action === "skip") f.skipped = 1; else delete f.skipped;
    const mine = action === "posted" && p && joined(partsOf(p)) !== joined(draftOf(p)) ? { before: draftOf(p), after: partsOf(p) } : null;
    if (action === "posted" && p && !p.old) X.after[id] = mine ? { done: "Noted what you changed. The next drafts learn from it." } : { ask: 1 }; else delete X.after[id];
    X.marks = X.marks.filter((x) => x.id !== id); X.marks.push({ id, action, ...(why ? { why } : {}), ...(p ? { title: p.title, type: p.type, topic: p.topic } : {}), ...(mine || {}) });
    clearTimeout(X.markT); X.markT = setTimeout(sendMarks, 2500);
    swapCard(id); const b = document.querySelector(".xmix"); if (b) b.outerHTML = mixBox();
  }
  async function sendMarks() {
    const marks = X.marks; if (!marks.length) return; X.marks = []; clearTimeout(X.markT);
    try { const r = await api({ action: "marks", marks }); if (r.status !== "ok") throw new Error(r.status); if (r.learn) { X.data.learn = r.learn; side(); } if (!X.marks.length) { X.data.mix = r.mix; const b = document.querySelector(".xmix"); if (b) b.outerHTML = mixBox(); } }
    catch { if (!X.data?.locked) { X.marks = [...marks.filter((m) => !X.marks.some((n) => n.id === m.id)), ...X.marks]; toast("Couldn't save that yet. Trying again."); X.markT = setTimeout(sendMarks, 15000); } }
  }
  addEventListener("pagehide", () => { if (X.marks.length && Pass.get()) { fetch("/api/xstudio", { method: "POST", keepalive: true, headers: { "content-type": "application/json", ...headers() }, body: JSON.stringify({ action: "marks", marks: X.marks }) }).catch(() => {}); X.marks = []; } });

  async function refresh(types) {
    if (X.data?.writing) { toast("Already writing. Give it a minute."); return; }
    try {
      const r = await api({ action: "refresh", types: types || [...X.types], steer: X.steer });
      if (r.status === "started" || r.status === "running") { X.data = { ...X.data, writing: true, writingMode: r.mode, writingSince: r.since || new Date().toISOString(), lastError: null }; stop(); startPolling(); X.since = Date.now(); soft(); return; }
      toast({ limit: `That's all ${r.limit} for today. They reset at 5:30 am.`, "too-soon": "Just finished one. Try again in a minute.", "no-storage": "This needs storage connected.", "no-ai": "No free AI key is set.", waiting: "The free AI allowance is used up. It resets at 1:30 pm." }[r.status] || "Couldn't start: " + (r.error || r.status), 4500);
    } catch (e) { toast(/401/.test(e.message) ? "Locked. Enter the code again." : "Couldn't reach the server.", 4000); }
  }
  // His own version of a post he has just marked as posted.
  async function sendMine(id, asIs) {
    const p = find(id), a = X.after[id]; if (!p || !a || a.busy) return;
    const text = asIs ? "" : (document.getElementById("mine-" + id)?.value || "").trim(); if (!asIs && text.length < 15) { toast("Paste the post first."); return; }
    if (asIs) X.after[id] = { done: "Good to know. That one was right already." }; else Object.assign(a, { busy: 1, text }); swapCard(id);
    try {
      const r = await api({ action: "mine", id, type: p.type, title: p.title, topic: p.topic, before: partsOf(p), ...(asIs ? { asIs: true } : { text }) }, 110000); if (r.status !== "ok") throw new Error(r.status);
      X.data.learn = r.learn; X.data.mix = r.mix; if (!asIs) X.after[id] = { done: r.ch ? `You changed about ${pct(r.ch)} of it.${r.added.length ? ` New rule: ${r.added[0]}` : " The next drafts learn from it."}` : "That's the same as the draft. Noted." };
    } catch { if (!X.data?.locked) { X.after[id] = { ...a, busy: 0, paste: asIs ? 0 : 1, text }; toast("Couldn't save that. Try again."); } }
    swapCard(id); side(); // only this card and the boxes next to it, so nothing jumps
  }
  function side() { for (const [sel, draw] of [[".xlearn", learnBox], [".xmix", mixBox]]) { const e = document.querySelector(sel); if (e && !e.contains(document.activeElement)) e.outerHTML = draw(); } }
  async function importPage() {
    const t = document.getElementById("xPaste")?.value || ""; if (t.trim().length < 40) { toast("Paste your X page first."); return; }
    X.studying = true; X.learnMsg = ""; X.boxes.catch = true; X.paste = t; soft();
    try {
      const r = await api({ action: "import", text: t, handle: myHandle() }, 130000);
      if (r.status === "ok") {
        X.data.learn = r.learn; X.data.mix = r.mix; X.data.flags = { ...X.data.flags, ...r.flags }; X.paste = ""; if (r.me) LS.set("xhandle", r.me);
        X.learnMsg = `Read ${r.posts} post${r.posts === 1 ? "" : "s"}, found the draft behind ${r.matched}${r.marked ? ` and ticked off ${r.marked}` : ""}.${r.added.length ? ` New: ${r.added.join(" ")}` : r.fresh ? " The rules are up to date." : " Nothing new since last time."}`;
      } else X.learnMsg = r.status === "empty" ? "Couldn't find any posts in that. Copy your whole X page with Ctrl + A, not just one post." : "That didn't work. Try again in a minute.";
    } catch (e) { if (!X.data?.locked) X.learnMsg = "Couldn't reach the server. Your text is still here, so try again."; }
    X.studying = false; soft();
  }
  async function rule(body) {
    try { const r = await api({ action: "rule", ...body }); if (r.status !== "ok") { toast("Write it as an instruction, at least a few words."); return; } X.data.learn = r.learn; toast({ add: "Added. The next batch follows it.", off: "Off. It won't come back.", on: "On again.", remove: "Removed." }[body.op], 2500); soft(); }
    catch { if (!X.data?.locked) toast("Couldn't save that."); }
  }
  async function ask(name = "", key = "") {
    const t = name || document.getElementById("xTopic")?.value.trim() || ""; if (!name) X.topic = t;
    if (t.length < 4) { toast("Type a topic first."); document.getElementById("xTopic")?.focus(); return; }
    X.asking = Date.now(); soft();
    const tick = setInterval(() => { const e = document.querySelector("[data-ask]"); if (e) e.textContent = askStage(); }, 1000);
    try {
      const r = await api({ action: "ask", topic: t, ...(key ? { key } : {}), image: X.img }, 230000);
      if (r.status === "ok") {
        const b = r.batch; X.data.posts = [...b.posts.map((p) => ({ ...p, at: b.at, mode: b.mode, batch: b.id })), ...X.data.posts]; X.data.runs = [{ id: b.id, at: b.at, mode: b.mode, n: b.posts.length, steer: b.steer }, ...(X.data.runs || [])]; X.data.batches = [b.id, ...(X.data.batches || [])]; X.data.asksLeft = Math.max(0, X.data.asksLeft - 1);
        if (!key) X.topic = ""; b.posts.forEach((p) => X.open.add(p.id)); toast("Written. It's at the top of Today.", 3500); X.asking = null;
        if (location.hash !== "#/x") location.hash = "#/x"; else await rerender(); setTimeout(() => goTo(b.posts[0].id), 250);
      } else toast({ limit: `That's all ${r.limit} for today. They reset at 5:30 am.`, empty: "Type a topic first.", "no-ai": "No free AI key is set." }[r.status] || r.error || "That didn't work. Try again.", 6000);
    } catch (e) { if (!X.data?.locked) toast(/timed? ?out|abort/i.test(e.message) ? "It's taking long. It may still finish: reload in a minute." : "Couldn't reach the server. Try again.", 5000); }
    clearInterval(tick); if (X.asking) { X.asking = null; soft(); }
  }
  async function rework(id, how) {
    const p = find(id); if (!p || X.busy[id]) return;
    X.busy[id] = `${REWORK[how]}: rewriting. About 20 seconds.`; swapCard(id);
    try {
      const r = await api({ action: "rework", how, post: { type: p.type, title: p.title, parts: partsOf(p), facts: p.facts?.length ? p.facts : [] } }, 150000);
      delete X.busy[id];
      if (r.status === "ok") { keepEdit(id, { parts: r.parts, base: r.parts, hooks: r.hooks?.length ? r.hooks : hooksOf(p) }); X.open.add(id); X.step[id] = 0; toast(r.flags?.length ? `Rewritten. Check: ${r.flags[0]}` : "Rewritten. The original is under Change it.", 4000); }
      else toast(r.status === "limit" ? "That's enough rewrites for today." : r.error || "That didn't work.", 4500);
    } catch { delete X.busy[id]; if (!X.data?.locked) toast("Couldn't reach the server."); }
    swapCard(id);
  }
  // ───────────── a post from a news story (inside the story panel) ─────────────
  const SIZES = { short: ["Short post", "1 post, plus a 2-part version"], long: ["Longer thread", "5 to 7 parts"] };
  const ST = { at: null, day: null, busy: {}, err: {}, take: {}, tab: {} }; // by story link
  const mine = (link) => (X.data?.locked ? [] : [...todays(), ...Object.values(X.days).flatMap((d) => d.posts || [])].filter((p) => p.src === link));
  const storyStage = (t0) => { const n = Math.round((Date.now() - t0) / 1000); return `${n < 10 ? "Reading the article" : n < 50 ? "Looking for the angle others miss" : n < 75 ? "A sceptic is attacking each angle" : n < 90 ? "Looking up earlier cases" : n < 150 ? "Writing" : "Checking every sentence"} · ${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };
  function storyBox(it, day) {
    const link = it.link, d = X.data, busy = ST.busy[link], posts = mine(link), batch = posts[0]?.batch, now = posts.filter((p) => p.batch === batch), lead = now.find((p) => p.angles) || posts.find((p) => p.angles), angles = lead?.angles || ST.angles?.[link] || [], used = now[0]?.an;
    if (!d || d.storage === "none") return "";
    const sizes = Object.entries(SIZES).map(([k, [l, t]]) => `<button class="sx-size" data-x="story" data-size="${k}"><b>${l}</b><span>${t}</span></button>`).join("");
    const pin = X.want?.link === link ? `<form id="pinForm" class="sx-pin" autocomplete="off"><label for="pinInput">Enter your X Studio code</label><span class="lk-pin"><input id="pinInput" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" autocomplete="off" data-1p-ignore data-lpignore="true" aria-label="4-digit code" /><span></span><span></span><span></span><span></span></span><div class="lk-msg" id="pinMsg" role="alert"></div></form>` : "";
    const chips = angles.length > 1 || (angles.length && !now.length) ? `<div class="sx-angles"><b>Other angles</b>${angles.map((a, i) => (a.title === used ? "" : `<button data-x="storyangle" data-i="${i}"><b>${esc(a.title)}</b><span>${esc(a.claim)}</span></button>`)).join("")}</div>` : "";
    const many = now.length > 1, tab = many ? Math.min(ST.tab[link] || 0, now.length - 1) : 0, shownPost = now[tab];
    return `<section class="rd-s sx" id="xStory" data-link="${esc(link)}"><h3>${now.length ? "Your X post" : "Post this on X"}</h3>
      ${busy ? `<div class="rd-wait" role="status"><span class="spin dark"></span><span><span data-story-clock>${storyStage(busy.at)}</span><br><span class="muted">Two to four minutes. You can keep reading or close this, it carries on.</span></span></div>`
        : pin || `${now.length ? "" : `<p class="sx-p">An argument about what happens next, not a summary. Written from the article and checked against it.</p>${d.lightOnly && !d.locked ? `<div class="xnote">The better free models are used up until 1:30 pm. A lighter one can write it now, but the post will be better after that.</div>` : ""}`}${ST.err[link] ? `<div class="xnote">${esc(ST.err[link])}</div>` : ""}${now.length ? "" : `<div class="sx-sizes">${sizes}</div><input class="sx-take" id="xTake" maxlength="280" value="${esc(ST.take[link] || "")}" placeholder="Optional: your own take, in a few words" />`}`}
      ${shownPost ? `${shownPost.claim ? `<p class="sx-p"><b>The argument:</b> ${esc(shownPost.claim)}</p>` : ""}${many ? `<div class="sx-tabs" role="tablist">${now.map((p, i) => `<button role="tab" aria-selected="${i === tab}" class="${i === tab ? "on" : ""}" data-x="storytab" data-i="${i}">${p.parts.length === 1 ? "1 post" : `${p.parts.length} parts`}</button>`).join("")}</div>` : ""}
        ${shownPost.light ? `<div class="xnote">The better free models didn't answer, so a lighter one wrote this. Read it closely, or try again after 1:30 pm.</div>` : ""}${(shownPost.unsure || []).length ? `<div class="xnote"><b>Not in the sources, so check or cut:</b> ${shownPost.unsure.map((u) => `“${esc(u)}”`).join(" ")}</div>` : ""}
        <div class="sx-card">${card(shownPost)}</div>${shownPost.doubt ? `<p class="sx-p small"><b>If someone pushes back:</b> ${esc(shownPost.doubt)}</p>` : ""}` : ""}
      ${busy || pin ? "" : `${chips}${now.length ? `<div class="sx-again"><b>Write it again as</b>${Object.entries(SIZES).map(([k, [l]]) => `<button class="btn ghost" data-x="story" data-size="${k}">${l}</button>`).join("")}<input class="sx-take" id="xTake" maxlength="280" value="${esc(ST.take[link] || "")}" placeholder="Optional: your own take, in a few words" /></div>` : ""}`}</section>`;
  }
  function drawStory() { const e = document.getElementById("xStory"); if (!e || !ST.it || e.dataset.link !== ST.it.link) return; e.outerHTML = storyBox(ST.it, ST.day); paint(); const i = document.getElementById("pinInput"); if (i) { i.focus({ preventScroll: true }); paintPin(); } }
  /** The panel calls this each time it draws a story. */
  function storyPart(it, day) { ST.it = it; ST.day = day; if (X.want && X.want.link !== it.link) X.want = null; return storyBox(it, day); }
  async function story({ link, day, size, angle = null }) {
    if (ST.busy[link]) return;
    if (X.data?.locked || (X.data?.private && !Pass.get())) { if (X.data?.ready === false) { toast("Set a code for X Studio first."); return; } locked(); X.want = { link, day, size, angle }; drawStory(); return; }
    Pass.touch(); const take = (ST.take[link] || "").trim(), head = ST.it?.link === link ? ST.it.headline : ""; delete ST.err[link]; ST.busy[link] = { at: Date.now() }; drawStory();
    const t0 = Date.now(), have = new Set(mine(link).map((p) => p.id)), tick = setInterval(() => { Pass.touch(); const e = document.querySelector(`#xStory [data-story-clock]`); if (e && ST.it?.link === link) e.textContent = storyStage(t0); }, 1000);
    const done = () => { ST.tab[link] = 0; mine(link).forEach((p) => X.open.add(p.id)); };
    try {
      const r = await api({ action: "story", day, link, size, take, angle }, 295000);
      if (r.status === "ok") {
        const b = r.batch, old = mine(link).find((p) => p.angles)?.angles; if (old && !b.posts[0].angles) b.posts[0].angles = old;
        X.data.posts = [...b.posts.map((p) => ({ ...p, at: b.at, mode: b.mode, batch: b.id })), ...X.data.posts]; X.data.runs = [{ id: b.id, at: b.at, mode: b.mode, n: b.posts.length, steer: b.steer }, ...(X.data.runs || [])]; X.data.batches = [b.id, ...(X.data.batches || [])]; X.data.asksLeft = Math.max(0, (X.data.asksLeft || 1) - 1); done();
      } else ST.err[link] = { limit: `That's all ${r.limit} for today. They reset at 5:30 am.`, unknown: "This story is no longer in today's edition. Open it from the Archive and try again.", "no-ai": "No free AI key is set." }[r.status] || r.error || "That didn't work. Try again.";
    } catch (e) {
      // A phone that went to sleep loses the connection, not the post: it's saved on the server.
      if (!X.data?.locked) { for (let i = 0; i < 6 && !mine(link).some((p) => !have.has(p.id)); i++) { await new Promise((ok) => setTimeout(ok, i ? 20000 : 3000)); await load().catch(() => {}); if (Date.now() - t0 > 330000) break; } if (mine(link).some((p) => !have.has(p.id))) done(); else ST.err[link] = "The connection dropped before it finished. Try again."; }
    }
    clearInterval(tick); delete ST.busy[link];
    if (ST.it?.link === link && document.getElementById("xStory")) drawStory(); else if (!ST.err[link]) toast(`Your X post is ready${head ? `: ${head.slice(0, 60)}` : ""}. Open that story, or X Studio.`, 6000);
  }
  function goTo(id) {
    let el = document.getElementById("post-" + id);
    if (!el) { X.limit = 200; X.open.add(id); const p = find(id), here = todays().some((x) => x.id === id) || (X.data?.picks || []).includes(id); const h = here ? "#/x" : p?.lib ? "#/x/library" : "#/x/saved"; if (location.hash !== h) { location.hash = h; setTimeout(() => goTo2(id), 350); return; } rerender(); setTimeout(() => goTo2(id), 80); return; }
    goTo2(id);
  }
  function goTo2(id) { const el = document.getElementById("post-" + id); if (!el) return; el.scrollIntoView({ behavior: "smooth", block: "start" }); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); }

  async function imageBlob(id) { // PNG of the picture on a card
    const c = document.querySelector(`canvas[data-art="${CSS.escape(id)}"]`);
    if (c) { if (!c.dataset.done) await drawArt(c, find(id).image); return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("empty"))), "image/png")); }
    const p = find(id), o = p.image.opts[(X.photo[id] || 0) % p.image.opts.length], r = await fetch(o.img, { mode: "cors", referrerPolicy: "no-referrer" }); if (!r.ok) throw new Error("HTTP " + r.status);
    const bmp = await createImageBitmap(await r.blob()), k = document.createElement("canvas"); k.width = bmp.width; k.height = bmp.height; k.getContext("2d").drawImage(bmp, 0, 0);
    return new Promise((ok, no) => k.toBlob((b) => (b ? ok(b) : no(new Error("empty"))), "image/png"));
  }
  const openPhoto = (id) => { const p = find(id), o = p?.image?.opts?.[(X.photo[id] || 0) % p.image.opts.length]; if (o) window.open(o.img, "_blank", "noopener"); toast("Couldn't do that here, so the photo opened in a new tab. Right-click or hold it to save.", 5000); };
  async function copyImage(id) {
    try { if (!window.ClipboardItem || !navigator.clipboard?.write) throw new Error("no clipboard"); await navigator.clipboard.write([new ClipboardItem({ "image/png": imageBlob(id) })]); toast("Image copied. Paste it into the post.", 2500); }
    catch { saveImage(id); }
  }
  async function saveImage(id) { try { const b = await imageBlob(id), a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${(find(id)?.title || "post").replace(/[^\w]+/g, "-").toLowerCase().slice(0, 50)}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); toast("Image downloaded", 2000); } catch { openPhoto(id); } }

  function act(t) {
    const a = t.dataset.x, id = t.dataset.id, p = id && find(id);
    if (a === "go") { const go = () => goTo(id); if (location.hash.startsWith("#/x")) go(); else { location.hash = "#/x"; setTimeout(go, 400); } }
    else if (a === "reload") { X.error = null; load().then(() => rerender()); rerender(); }
    else if (a === "lock") lockNow();
    else if (a === "all") { X.all = !X.all; LS.set("xopenall", X.all); soft(); }
    else if (a === "showmore") { X.limit += 16; soft(); }
    else if (a === "type") { const k = t.dataset.t; X.types.has(k) ? X.types.delete(k) : X.types.add(k); soft(); }
    else if (a === "refresh") refresh();
    else if (a === "filldue") refresh(t.dataset.types.split(","));
    else if (a === "ask") ask();
    else if (a === "story" && ST.it) story({ link: ST.it.link, day: ST.day, size: t.dataset.size });
    else if (a === "storytab" && ST.it) { ST.tab[ST.it.link] = Number(t.dataset.i); drawStory(); }
    else if (a === "storyangle" && ST.it) { const link = ST.it.link, was = mine(link), list = was.find((p) => p.angles)?.angles || []; story({ link, day: ST.day, size: was[0]?.size || "short", angle: list[Number(t.dataset.i)] }); }
    else if (a === "topic") { if (!X.asking) { toast(`Writing about ${t.dataset.name}. About a minute.`, 3500); ask(t.dataset.name, t.dataset.key); } }
    else if (a === "import") importPage();
    else if (a === "allrules") { X.allRules = !X.allRules; soft(); }
    else if (a === "rule") rule({ op: t.dataset.op, id: t.dataset.rule });
    else if (a === "addrule") { const v = document.getElementById("xRule")?.value.trim() || ""; X.boxes.own = true; if (v) rule({ op: "add", text: v }); }
    else if (a === "fmt") { viewFormats.filter = t.dataset.f; rerender(); }
    else if (a === "voice") api({ action: "voice", text: document.getElementById("xVoice").value }).then(() => { X.data.voice = document.getElementById("xVoice")?.value ?? X.data.voice; toast("Saved. The next batch will use it.", 2500); }).catch(() => toast("Couldn't save that."));
    else if (["posted", "unposted", "skip", "unskip"].includes(a)) { if (a === "posted") X.step[id] = 0; mark(id, a, t.dataset.why); }
    else if (!p) return;
    else if (a === "open") { X.open.add(id); swapCard(id); }
    else if (a === "asis") sendMine(id, true);
    else if (a === "mine") sendMine(id, false);
    else if (a === "pastemine") { X.after[id] = { paste: 1 }; swapCard(id); document.getElementById("mine-" + id)?.focus(); }
    else if (a === "aftercancel") { delete X.after[id]; swapCard(id); }
    else if (a === "copy") { const parts = partsOf(p), i = (X.step[id] || 0) % parts.length; if (parts.length > 1) X.open.add(id); clip(parts[i], parts.length === 1 ? "Copied" : i + 1 < parts.length ? `Part ${i + 1} copied. Post it, then tap again for part ${i + 2}.` : "Last part copied"); X.step[id] = (i + 1) % parts.length; swapCard(id); }
    else if (a === "copy1") clip(partsOf(p)[Number(t.dataset.i)], `Part ${Number(t.dataset.i) + 1} copied`);
    else if (a === "credit") { const o = p.image.opts[(X.photo[id] || 0) % p.image.opts.length]; clip(`Photo: ${o.credit}`, "Credit copied. Add it as the image description or in a reply."); }
    else if (a === "hook") { const parts = [...partsOf(p)], hs = [...hooksOf(p)], i = Number(t.dataset.i), ps = parts[0].split("\n\n"), old = ps[0]; ps[0] = hs[i]; hs[i] = old.replace(/\n/g, " "); parts[0] = ps.join("\n\n"); keepEdit(id, { parts, hooks: hs }); swapCard(id); toast("Opening swapped", 1500); }
    else if (a === "rework") rework(id, t.dataset.how);
    else if (a === "edit") { X.edit = id; swapCard(id); }
    else if (a === "canceledit") { X.edit = null; swapCard(id); }
    else if (a === "addpart") { const v = [...document.querySelectorAll(`#post-${CSS.escape(id)} [data-part]`)].map((x) => x.value); keepEdit(id, { parts: [...v, ""] }); swapCard(id); }
    else if (a === "saveedit") { const v = [...document.querySelectorAll(`#post-${CSS.escape(id)} [data-part]`)].map((x) => x.value.trim()).filter(Boolean); if (v.length) keepEdit(id, { parts: v }); X.edit = null; X.step[id] = 0; swapCard(id); toast("Saved your version", 1500); }
    else if (a === "resetedit") { delete X.edits[id]; LS.set("xedits", X.edits); X.edit = null; swapCard(id); }
    else if (a === "save") { X.saved.unshift({ ...p, savedAt: Date.now() }); LS.set("xshelf", X.saved.slice(0, 80)); swapCard(id); toast("Kept under Saved", 1500); }
    else if (a === "unsave") { X.saved = X.saved.filter((s) => s.id !== id); LS.set("xshelf", X.saved); location.hash === "#/x/saved" ? soft() : swapCard(id); }
    else if (a === "copyimg") copyImage(id);
    else if (a === "saveimg") saveImage(id);
    else if (a === "nextimg") { X.photo[id] = (X.photo[id] || 0) + 1; swapCard(id); }
    else if (a === "noimg") { keepEdit(id, { parts: partsOf(p), noImg: 1 }); swapCard(id); toast("Image removed. \"Back to the original\" under Change it brings it back.", 3000); }
  }
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-x]"), open = document.querySelectorAll("details.xm[open]");
    open.forEach((d) => { if (!d.contains(e.target) || (t && t.closest(".xm-l"))) d.open = false; });
    if (!t || t.disabled) return; e.preventDefault(); act(t);
  });
  document.addEventListener("toggle", (e) => { const k = e.target.dataset?.box; if (k) X.boxes[k] = e.target.open; }, true);
  document.addEventListener("submit", (e) => { if (e.target.id === "pinForm") { e.preventDefault(); tryPin(); } });
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "pinInput") { t.value = t.value.replace(/\D/g, "").slice(0, 4); paintPin(); if (t.value.length === 4) tryPin(); }
    else if (t.id === "xTopic") X.topic = t.value; else if (t.id === "xPaste") X.paste = t.value; else if (t.id === "xSteer") X.steer = t.value; else if (t.id === "xTake" && ST.it) ST.take[ST.it.link] = t.value;
    else if (t.matches?.("[data-part]")) { const c = t.parentElement.querySelector(".xc"); if (c) c.outerHTML = counter(t.value); }
  });
  document.addEventListener("change", (e) => { if (e.target.id === "xAskImg") { X.img = e.target.checked; LS.set("xaskimg", X.img); } });
  document.addEventListener("keydown", (e) => { if (e.target.id === "xTopic" && e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!X.asking) ask(); } });
  // A photo that no longer loads shouldn't leave a broken box.
  document.addEventListener("error", (e) => { const id = e.target?.dataset?.photo; if (!id) return; const p = find(id), left = p?.image?.opts?.length > 1; if (left) { p.image.opts.splice((X.photo[id] || 0) % p.image.opts.length, 1); X.photo[id] = 0; swapCard(id); } else e.target.closest(".xpic")?.remove(); }, true);
  ["focusin", "focusout"].forEach((n) => document.addEventListener(n, (e) => { if (e.target.id === "pinInput") setTimeout(paintPin, 0); }));
  // Using the page keeps it open; leaving it alone locks it.
  ["click", "keydown", "scroll"].forEach((n) => document.addEventListener(n, () => { if (inStudio() && X.data?.private && !X.data.locked && Date.now() - (X.touched || 0) > 30000) { X.touched = Date.now(); if (Pass.get()) Pass.touch(); else lockNow(); } }, { passive: true }));
  setInterval(() => { if (X.data?.private && !X.data.locked && !Pass.get()) { const seen = inStudio(); stop(); Pass.clear(); locked(); if (seen || document.getElementById("xTeaser")) rerender(); } }, 20000);

  let seer = null;
  function paint() {
    seer?.disconnect();
    const draw = async (c) => { if (c.dataset.done) return; c.dataset.done = 1; const p = find(c.dataset.art); if (!p || !(await drawArt(c, p.image))) c.closest(".xpic")?.remove(); };
    seer = "IntersectionObserver" in window ? new IntersectionObserver((l) => l.forEach((e) => { if (e.isIntersecting) { seer.unobserve(e.target); draw(e.target); } }), { rootMargin: "600px" }) : null;
    document.querySelectorAll("canvas[data-art]").forEach((c) => (seer ? seer.observe(c) : draw(c)));
  }
  return { load, teaser, view, paint, storyPart };
}
