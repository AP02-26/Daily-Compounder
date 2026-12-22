// Consult Desk page: a case to solve, a concept, a real-world story and three keywords every day, plus the full library.
import { CONCEPTS, GROUPS, KEYWORDS, STORIES } from "./content/consult.js";
import { CASES, CASE_ORDER, TYPES, BOOKS, BOOK_NAMES } from "./content/cases.js";

export function createConsult(ctx) {
  const { S, LS, esc, dayIndex, rerender, toast } = ctx;
  const D = { cases: LS.get("cases", {}), concepts: LS.get("concepts", {}), books: LS.get("casebook", {}), notes: LS.get("casenotes", {}), filter: "all" };
  const at = (arr, off = 0) => arr[(((dayIndex() + off) % arr.length) + arr.length) % arr.length];
  const today = () => { const i = dayIndex() * 3; return { kase: at(CASE_ORDER), concept: at(CONCEPTS), story: at(STORIES), words: [0, 1, 2].map((k) => KEYWORDS[(((i + k) % KEYWORDS.length) + KEYWORDS.length) % KEYWORDS.length]) }; };
  // A matching case from his own casebooks: same type, not done yet, a different one each day.
  function bookMatch(type) {
    const l = BOOKS.filter((b) => b.type === type), k = dayIndex() % l.length, r = [...l.slice(k), ...l.slice(0, k)];
    return r.find((b) => !D.books[b.id]) || r[0];
  }
  const done = (o, id) => !!o[id];
  const li = (a, tag = "ul") => `<${tag}>${a.map((x) => `<li>${esc(x)}</li>`).join("")}</${tag}>`;

  function caseHTML(c, { full = false } = {}) {
    const m = bookMatch(c.type), ok = done(D.cases, c.id);
    return `<section class="card cd-case"><div class="card-h"><h3><i style="background:var(--rust)"></i>${full ? "Case" : "Case of the day"}</h3><span class="meta">${esc(TYPES[c.type])} · ${esc(c.sector)} · ${c.level}</span></div>
      <h4 class="cd-title">${esc(c.title)}</h4><p class="cd-prompt">${esc(c.prompt)}</p>
      <div class="cd-step"><b>1. Ask the interviewer.</b> <span class="small muted">Think of your questions first, then open the ones you'd ask.</span>
        <div class="cd-qs">${c.facts.map(([q, a]) => `<details class="cd-q"><summary>${esc(q)}</summary><div>${esc(a)}</div></details>`).join("")}</div></div>
      <div class="cd-step"><b>2. Work it out.</b><textarea class="cd-notes" data-casenote="${c.id}" rows="3" placeholder="Your structure and numbers (saved in this browser)">${esc(D.notes[c.id] || "")}</textarea></div>
      <details class="cd-sol"><summary>3. See the solution</summary>
        <h5>How to get there</h5>${li(c.steps, "ol")}<div class="callout"><b>Answer:</b> ${esc(c.answer)}</div>
        <h5>What you'd recommend</h5>${li(c.reco)}<div class="callout teal"><b>Remember:</b> ${esc(c.learn)}</div></details>
      <div class="cd-foot"><button class="btn ${ok ? "ghost" : "rust"}" data-cd="case" data-id="${c.id}">${ok ? "✓ Solved (undo)" : "Mark as solved"}</button>
        <div class="cd-book"><span class="small">Want a full interview transcript on the same type? Open your copy of <b>${esc(BOOK_NAMES[m.book])}</b>, <b>page ${m.page}</b>: ${esc(m.title)}${m.level ? ` (${m.level.toLowerCase()})` : ""}.</span> <button class="linkbtn" data-cd="book" data-id="${m.id}">${D.books[m.id] ? "✓ done" : "Mark done"}</button></div></div></section>`;
  }
  function conceptHTML(c, { full = false } = {}) {
    const ok = done(D.concepts, c.id);
    return `<section class="card cd-con"><div class="card-h"><h3><i style="background:var(--rust)"></i>${full ? esc(GROUPS[c.group]) : "Concept of the day"}</h3><span class="meta">${full ? "3 min" : esc(GROUPS[c.group]) + " · 3 min"}</span></div>
      <h4 class="cd-title">${esc(c.title)}</h4><p class="cd-line">${esc(c.line)}</p><p>${esc(c.what)}</p>
      <div class="cd-real"><b>In real life</b><p>${esc(c.example)}</p></div>
      <h5>How to use it</h5>${li(c.how, "ol")}
      <p><b>Common mistake:</b> ${esc(c.trap)}</p>
      <details class="cd-q"><summary>Quick check: ${esc(c.check)}</summary><div>${esc(c.answer)}</div></details>
      <div class="row-btns" style="margin-top:12px"><button class="btn ${ok ? "ghost" : "rust"}" data-cd="concept" data-id="${c.id}">${ok ? "✓ Learned (undo)" : "Got it"}</button></div></section>`;
  }
  function storyHTML(s, { full = false } = {}) {
    return `<section class="card cd-story"><div class="card-h"><h3><i style="background:var(--rust)"></i>Real-world case</h3><span class="meta">${esc(s.kind)} · 1 min</span></div>
      <h4 class="cd-title">${esc(s.title)}</h4><p>${esc(s.setup)}</p><p class="cd-line">${esc(s.question)}</p>
      <details class="cd-sol"><summary>What happened</summary><p>${esc(s.happened)}</p><div class="callout teal"><b>What to take from it:</b> ${esc(s.lesson)}</div></details>
      <a class="small" target="_blank" rel="noopener" href="https://www.google.com/search?q=${encodeURIComponent(s.title + " case study")}">Read more about this ↗</a></section>`;
  }
  function newsCase(ed) {
    const k = ed?.caseOfDay; if (!k) return "";
    return `<section class="card cd-news"><div class="card-h"><h3><i style="background:var(--sat)"></i>Today's headline as a case</h3><span class="meta">${esc(k.type || "")}</span></div>
      <h4 class="cd-title">${esc(k.title)}</h4><p class="cd-prompt">${esc(k.prompt)}</p>
      <details class="cd-q"><summary>Questions worth asking first</summary><div>${li(k.clarify || [])}</div></details>
      <details class="cd-q"><summary>A way to structure it</summary><div>${li(k.structure || [], "ol")}</div></details>
      <details class="cd-q"><summary>A reasonable answer</summary><div>${esc(k.answer)}</div></details>
      <div class="small muted" style="margin-top:8px">Written by AI from <a href="${esc(k.link)}" target="_blank" rel="noopener">this story (${esc(k.source)}) ↗</a></div></section>`;
  }
  function view(a, ed) {
    if (a === "library") return library();
    if (a === "casebooks") return books();
    const [kind, ...rest] = (a || "").split("-"), id = rest.join("-");
    const back = `<div><a class="more" href="#/consult">← Consult Desk</a> &nbsp; <a class="more" href="#/consult/library">Library</a></div>`;
    if (kind === "c" && id) { const c = CONCEPTS.find((x) => x.id === id); if (c) return `${back}<div class="cd-read">${conceptHTML(c, { full: true })}</div>`; }
    if (kind === "k" && id) { const c = CASES.find((x) => x.id === id); if (c) return `${back}<div class="cd-read">${caseHTML(c, { full: true })}</div>`; }
    if (kind === "s" && id) { const s = STORIES.find((x) => x.id === id); if (s) return `${back}<div class="cd-read">${storyHTML(s, { full: true })}</div>`; }
    const t = today(), nc = CASES.filter((c) => D.cases[c.id]).length, nk = CONCEPTS.filter((c) => D.concepts[c.id]).length, nb = BOOKS.filter((b) => D.books[b.id]).length;
    return `<div class="grid g-2-1" style="align-items:end"><div><h2 class="section-title">Consult Desk</h2><p class="section-sub">One case to solve, one concept, one real story and three keywords. New every day, about 15 minutes.</p></div>
        <div class="cd-stats"><a href="#/consult/library"><b>${nc}</b>/${CASES.length} cases</a><a href="#/consult/library"><b>${nk}</b>/${CONCEPTS.length} concepts</a><a href="#/consult/casebooks"><b>${nb}</b>/${BOOKS.length} from your casebooks</a></div></div>
      <div class="grid g-2-1 cd-main"><div class="grid" style="align-content:start">${caseHTML(t.kase)}</div>
        <div class="grid" style="align-content:start">${conceptHTML(t.concept)}</div></div>
      ${newsCase(ed)}
      <div class="grid g-2">${storyHTML(t.story)}<section class="card"><div class="card-h"><h3><i style="background:var(--rust)"></i>Three keywords</h3></div>${t.words.map(([w, d]) => `<div class="cd-word"><b>${esc(w)}</b><span>${esc(d)}</span></div>`).join("")}<div style="margin-top:12px"><a class="more" href="#/consult/library">All keywords, concepts and cases →</a></div></section></div>`;
  }
  function library() {
    const f = D.filter;
    return `<div class="grid g-2-1" style="align-items:end"><div><h2 class="section-title">Consult library</h2><p class="section-sub">Everything from the daily desk, to read in any order.</p></div><div style="text-align:right"><a class="more" href="#/consult">← Today</a></div></div>
      <section class="card"><div class="card-h"><h3>Cases</h3><span class="meta">${CASES.length} with full solutions</span></div><div class="chips">${[["all", "All"], ...Object.entries(TYPES)].map(([k, l]) => `<button class="chip ${f === k ? "on" : ""}" data-cd="filter" data-id="${k}">${esc(l)}</button>`).join("")}</div>
        <div class="cd-list">${CASES.filter((c) => f === "all" || c.type === f).map((c) => `<a class="cd-item ${D.cases[c.id] ? "done" : ""}" href="#/consult/k-${c.id}"><span class="check">✓</span><span><b>${esc(c.title)}</b><br><span class="small muted">${esc(TYPES[c.type])} · ${esc(c.sector)} · ${c.level}</span></span></a>`).join("")}</div>
        <div style="margin-top:12px"><a class="more" href="#/consult/casebooks">Your two casebooks, as a checklist →</a></div></section>
      ${Object.entries(GROUPS).map(([g, l]) => `<section class="card"><div class="card-h"><h3>${esc(l)}</h3><span class="meta">concepts</span></div><div class="cd-list">${CONCEPTS.filter((c) => c.group === g).map((c) => `<a class="cd-item ${D.concepts[c.id] ? "done" : ""}" href="#/consult/c-${c.id}"><span class="check">✓</span><span><b>${esc(c.title)}</b><br><span class="small muted">${esc(c.line)}</span></span></a>`).join("")}</div></section>`).join("")}
      <section class="card"><div class="card-h"><h3>Real-world cases</h3><span class="meta">${STORIES.length}</span></div><div class="cd-list">${STORIES.map((s) => `<a class="cd-item" href="#/consult/s-${s.id}"><span><b>${esc(s.title)}</b><br><span class="small muted">${esc(s.kind)}</span></span></a>`).join("")}</div></section>
      <section class="card"><div class="card-h"><h3>Keywords</h3><span class="meta">${KEYWORDS.length}</span></div><div class="cd-words">${KEYWORDS.map(([w, d]) => `<div class="cd-word"><b>${esc(w)}</b><span>${esc(d)}</span></div>`).join("")}</div></section>`;
  }
  function books() {
    return `<div class="grid g-2-1" style="align-items:end"><div><h2 class="section-title">Your casebooks</h2><p class="section-sub">A checklist of ${BOOKS.length} cases in your own PDFs, by type and page. The books belong to the consulting clubs that wrote them, so the text stays in your copy and only the page numbers are here.</p></div><div style="text-align:right"><a class="more" href="#/consult">← Today</a></div></div>
      ${Object.entries(TYPES).map(([t, l]) => `<section class="card"><div class="card-h"><h3>${esc(l)}</h3><span class="meta">${BOOKS.filter((b) => b.type === t && D.books[b.id]).length}/${BOOKS.filter((b) => b.type === t).length} done</span></div><div class="cd-list">${BOOKS.filter((b) => b.type === t).map((b) => `<button class="cd-item ${D.books[b.id] ? "done" : ""}" data-cd="book" data-id="${b.id}"><span class="check">✓</span><span><b>${esc(b.title)}</b><br><span class="small muted">${b.book === "A" ? "IIMA 2023-24" : "IIML 2025"} · page ${b.page}${b.level ? " · " + b.level : ""}</span></span></button>`).join("")}</div></section>`).join("")}`;
  }
  // Two small cards for the Today page.
  function teaser() {
    const t = today();
    return `<div class="grid g-2"><section class="card x cd-t"><div class="k">Consult Desk · case of the day</div><h4>${esc(t.kase.title)}</h4><p>${esc(t.kase.prompt)}</p><div class="row-btns"><a class="btn rust" href="#/consult">${D.cases[t.kase.id] ? "✓ Solved" : "Solve it"} · 10 min</a></div></section>
      <section class="card x cd-t"><div class="k">Consult Desk · concept</div><h4>${esc(t.concept.title)}</h4><p>${esc(t.concept.line)} ${esc(t.concept.what)}</p><div class="row-btns"><a class="btn rust" href="#/consult/c-${t.concept.id}">Read · 3 min</a></div></section></div>`;
  }
  function onClick(t) {
    const a = t.dataset.cd, id = t.dataset.id; if (!a) return false;
    if (a === "filter") D.filter = id;
    else { const o = { case: D.cases, concept: D.concepts, book: D.books }[a]; if (o[id]) delete o[id]; else o[id] = Date.now(); LS.set({ case: "cases", concept: "concepts", book: "casebook" }[a], o); if (o[id] && a === "case") toast("Solved. Nice.", 1500); }
    // keep the solution open and the place on the page
    const open = [...document.querySelectorAll("#app details")].map((d) => d.open), y = window.scrollY;
    rerender().then(() => { if (a !== "filter") [...document.querySelectorAll("#app details")].forEach((d, i) => { d.open = !!open[i]; }); window.scrollTo(0, y); });
    return true;
  }
  document.addEventListener("input", (e) => { const id = e.target.dataset?.casenote; if (id) { const v = e.target.value; if (v) D.notes[id] = v; else delete D.notes[id]; LS.set("casenotes", D.notes); } });
  return { view, teaser, onClick };
}
