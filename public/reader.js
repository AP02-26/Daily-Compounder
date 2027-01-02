// The story panel: click any headline and it opens with what happened, what changed and who it affects.
// The link to the original article is always there. Ctrl/Cmd-click or a middle click still opens the article directly.
export function createReader({ S, esc, highlight, ago, find, hidePop, onRead, onSave, post = () => "", onDraw = () => {} }) {
  const days = {};            // { day: { link: explainer } }
  const asked = new Map();    // stories being written right now
  let el = null, cur = null, order = [], from = null, pushed = false;

  const plainClick = (e) => !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || e.button > 0);
  async function load(day) {
    if (!day) return;
    try { const r = await fetch(`/api/story?day=${day}`, { signal: AbortSignal.timeout(20000) }); if (!r.ok) return; const d = await r.json(); days[day] = { ...days[day], ...d.items }; if (cur && !cur.item && days[day][cur.it.link]) { cur.item = days[day][cur.it.link]; draw(); } } catch {}
  }
  function fetchOne(day, link) {
    const k = day + link; if (asked.has(k)) return asked.get(k);
    const p = fetch("/api/story", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ day, link }), signal: AbortSignal.timeout(90000) })
      .then((r) => r.json()).then((d) => { if (!d.item) throw new Error(d.error || "failed"); (days[day] ||= {})[link] = d.item; return d.item; }).finally(() => asked.delete(k));
    asked.set(k, p); return p;
  }

  const NAME = { business: "Business", policy: "Policy", vc: "Startups", pe: "Private equity", global: "Global", ai: "AI tools", insider: "Insider read" };
  const site = (it) => esc(it.source || "the source");
  function change(x, essay) {
    if (!x.before || !x.now) return "";
    const a = essay ? "What most people assume" : "Earlier", b = essay ? "What the author argues" : "Now";
    return `<section class="rd-s"><h3>${essay ? "The shift in thinking" : "What changed"}</h3><div class="rd-ch"><div class="rd-was"><b>${a}</b><p>${highlight(x.before, x.jargon)}</p></div><div class="rd-now"><b>${b}</b><p>${highlight(x.now, x.jargon)}</p></div></div>${x.basis === "general" ? `<p class="rd-note">The "earlier" part is general background, not from this article.</p>` : ""}</section>`;
  }
  function body() {
    const { it, item: x, error } = cur, essay = it.section === "insider";
    if (x) return `<section class="rd-s"><h3>${essay ? "The argument" : "What happened"}</h3><p class="rd-lead">${highlight(x.what, x.jargon)}</p>${x.context ? `<p class="rd-lead">${highlight(x.context, x.jargon)}</p>` : ""}</section>
      ${change(x, essay)}
      <section class="rd-s"><h3>The impact</h3>${x.impact.length ? `<dl class="rd-im">${x.impact.map((i) => `<div><dt>${esc(i.who)}</dt><dd>${highlight(i.effect, x.jargon)}</dd></div>`).join("")}</dl>` : ""}
        ${x.sowhat ? `<p class="rd-so"><b>So what:</b> ${highlight(x.sowhat, x.jargon)}</p>` : ""}${x.watch ? `<p class="rd-w"><b>Watch next:</b> ${esc(x.watch)}</p>` : ""}</section>`;
    const short = `${it.summary ? `<section class="rd-s"><h3>In short</h3><p class="rd-lead">${highlight(it.summary, it.jargon)}</p></section>` : ""}${it.why ? `<section class="rd-s"><p class="rd-so"><b>So what:</b> ${highlight(it.why, it.jargon)}</p></section>` : ""}`;
    return error ? `${short}<div class="rd-wait">The detailed version couldn't be written just now. <button class="rd-retry" data-rd="retry">Try again</button></div>`
      : `${short}<div class="rd-wait" role="status"><span class="spin dark"></span>Reading the article and writing the detailed version. This usually takes under 20 seconds.</div>`;
  }
  const basis = (x, it) => (!x ? "" : x.from === "article" ? `Explained by AI from the ${site(it)} article.` : x.from === "coverage" ? `Explained by AI from a report of the same news by ${esc(x.via || "another outlet")}, because the ${site(it)} page couldn't be read.` : "Explained by AI from the headline and short synopses only, because the full article couldn't be read.");
  function draw({ top = false } = {}) {
    const { it, item } = cur, i = order.indexOf(it.link), next = i >= 0 ? find(order[i + 1]) : null, prev = i > 0 ? find(order[i - 1]) : null, saved = !!S.saved[it.link];
    el.innerHTML = `<div class="rd-box" role="dialog" aria-modal="true" aria-labelledby="rdTitle" tabindex="-1">
      <div class="rd-bar"><button data-rd="close" class="rd-x" aria-label="Close">←<span> Back</span></button><span class="rd-acts">${it.noSave ? "" : `<button data-rd="save" class="btn ghost${saved ? " on" : ""}">${saved ? "★ Saved" : "☆ Save"}</button>`}<a class="btn" href="${esc(it.link)}" target="_blank" rel="noopener">Read full article ↗</a></span></div>
      <div class="rd-in"><div class="src">${NAME[it.section] ? `<span class="kind">${NAME[it.section]}</span>` : ""}<b>${esc(it.source || "")}</b>${it.published ? `<span>· ${ago(it.published)}</span>` : ""}</div>
        <h2 id="rdTitle">${esc(it.headline)}</h2>
        ${body()}
        ${item || cur.error ? post(it, cur.day) : ""}
        <p class="rd-note rd-src">${basis(item, it)} <a href="${esc(it.link)}" target="_blank" rel="noopener">Read the original at ${site(it)} ↗</a></p>
        ${next || prev ? `<nav class="rd-nav">${prev ? `<button data-rd="go" data-l="${esc(prev.link)}"><small>← Previous</small>${esc(prev.headline)}</button>` : "<span></span>"}${next ? `<button data-rd="go" data-l="${esc(next.link)}" class="n"><small>Next →</small>${esc(next.headline)}</button>` : ""}</nav>` : ""}
      </div></div>`;
    const seen = new Set(); // underline an explained term only the first time
    el.querySelectorAll(".term").forEach((t) => { const k = t.dataset.term.toLowerCase(); seen.has(k) ? t.replaceWith(...t.childNodes) : seen.add(k); });
    onDraw();
    if (top) { const b = el.querySelector(".rd-box"); b.scrollTop = 0; b.focus({ preventScroll: true }); }
  }
  async function show(link, day) {
    const it = find(link); if (!it) return false;
    day = it._day || day;
    const me = (cur = { it, day, item: days[day]?.[link] || null });
    draw({ top: true }); onRead(link);
    if (me.item) return true;
    try { me.item = await fetchOne(day, link); } catch { me.error = true; }
    if (cur === me && el && !el.hidden) { const b = el.querySelector(".rd-box"), y = b.scrollTop, f = b.contains(document.activeElement); draw(); const n = el.querySelector(".rd-box"); n.scrollTop = y; if (f) n.focus({ preventScroll: true }); }
    return true;
  }
  function open(link, day, src) {
    if (!find(link)) return false;
    if (!el) { el = document.createElement("div"); el.className = "rd"; el.hidden = true; document.body.appendChild(el); el.addEventListener("click", onClick); }
    from = src || null;
    order = [...new Set([...document.querySelectorAll("#app [data-story]")].map((a) => a.dataset.story))];
    const gap = window.innerWidth - document.documentElement.clientWidth;
    document.documentElement.classList.add("rd-open"); document.body.style.paddingRight = gap ? gap + "px" : "";
    el.hidden = false; el.classList.add("in"); setTimeout(() => el.classList.remove("in"), 220);
    if (!pushed) { history.pushState({ reader: 1 }, ""); pushed = true; } // the phone's back button closes the panel
    show(link, day); return true;
  }
  function hide() {
    if (!el || el.hidden) return;
    el.hidden = true; el.innerHTML = ""; cur = null; pushed = false; hidePop();
    document.documentElement.classList.remove("rd-open"); document.body.style.paddingRight = "";
    if (from?.isConnected) from.focus({ preventScroll: true });
  }
  const close = () => { if (pushed && history.state?.reader) history.back(); else hide(); };
  window.addEventListener("popstate", hide);
  window.addEventListener("hashchange", hide);
  if (history.state?.reader) history.replaceState(null, "");
  function onClick(e) {
    if (e.target === el) return close();
    const t = e.target.closest("[data-rd]"); if (!t) return;
    if (t.dataset.rd === "close") close();
    else if (t.dataset.rd === "retry") show(cur.it.link, cur.day);
    else if (t.dataset.rd === "go") { hidePop(); show(t.dataset.l, cur.day); }
    else if (t.dataset.rd === "save") { onSave(cur.it, cur.day); const on = !!S.saved[cur.it.link]; t.classList.toggle("on", on); t.textContent = on ? "★ Saved" : "☆ Save"; }
  }
  document.addEventListener("keydown", (e) => {
    if (!el || el.hidden) return;
    if (e.key === "Escape") { if (!document.querySelector("#pop").hidden || /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName)) return; // leaving a box he is typing in shouldn't lose it
      e.preventDefault(); close(); }
    if (e.key === "Tab") { const f = [...el.querySelectorAll("button,a[href],input,textarea,summary,[tabindex='0']")], a = document.activeElement; if (!f.length) return; if (e.shiftKey && (a === f[0] || a.classList.contains("rd-box"))) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && a === f[f.length - 1]) { e.preventDefault(); f[0].focus(); } }
  }, true);
  return { open, load, plainClick };
}
