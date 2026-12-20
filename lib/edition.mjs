import { FEEDS, SECTION_RULES } from "../config/feeds.mjs";
import { fetchAll, enrich } from "./feeds.mjs";
import { rankCandidates, makeId } from "./rank.mjs";
import { generateJSON, makeUsage, usageForSave, aiConfigured } from "./llm.mjs";
import * as P from "./prompts.mjs";
import { getMarkets } from "./markets.mjs";
import { buildDatasets, adviceFlags, claimFlags } from "./xdata.mjs";
import { FORMATS } from "../public/content/xformats.js";
import { LESSONS } from "../public/content/academy.js";

// mode "deep": the morning edition — everything, best available model, X Studio drafts.
// mode "news": a refresh during the day — news, VC and PE desks only (fast model);
//              AI tools, insider reads, deals of the day and X Studio are kept from the morning.

// An "edition day" runs from 5:30 am IST to 5:29 am IST the next day (= one UTC day), so a
// late-night visit refreshes the news instead of starting tomorrow's morning edition at 1 am.
export const editionDay = (d = new Date()) => new Date(d).toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LIMITS = {
  deep: { business: 45, policy: 30, global: 20, vc: 40, pe: 30, ai: 30, insider: 20 },
  news: { business: 32, policy: 22, global: 12, vc: 30, pe: 22 },
};
const OUT = { business: 10, policy: 6, global: 5, vc: 10, pe: 8, ai: 8, insider: 5 };

function assignIds(cands) {
  const map = {};
  for (const list of Object.values(cands)) list.forEach((it, i) => { it.id = makeId(it, i); map[it.id] = it; });
  return map;
}
function block(list, now) {
  return list.map((it) => {
    const age = it.published ? Math.max(0, Math.round((now - new Date(it.published)) / 36e5)) + "h ago" : "time n/a";
    const cov = it.coverage > 1 ? `, covered by ${it.coverage} outlets` : "";
    return `[${it.id}] (${it.source}, ${age}${cov}) ${it.title}${it.snippet ? " :: " + it.snippet.slice(0, 320) : ""}`;
  }).join("\n");
}
function merge(map, x, extra = {}) {
  const src = map[x?.id];
  if (!src) return null;
  return {
    id: x.id, headline: (x.headline || src.title).trim(), summary: (x.summary || "").trim(), why: (x.why || "").trim(), watch: (x.watch || "").trim(),
    jargon: (x.jargon || []).filter((j) => j?.term && j?.meaning).slice(0, 4), importance: x.importance ?? 3,
    originalTitle: src.title, link: src.link, source: src.source, alsoIn: src.alsoIn || [], published: src.published, section: src.section, ai: true, ...extra,
  };
}
const plain = (it) => ({ id: it.id, headline: it.title, summary: it.snippet ? it.snippet.slice(0, 280) : "", why: "", watch: "", jargon: [], importance: 3, originalTitle: it.title, link: it.link, source: it.source, alsoIn: it.alsoIn || [], published: it.published, section: it.section, ai: false });
const uniq = (arr) => { const s = new Set(); return arr.filter((x) => x && !s.has(x.link) && s.add(x.link)); };
const compact = (x) => `[${x.id}] ${x.headline} — ${x.summary}${x.why ? " Why: " + x.why : ""}`;

// xstudio: "auto" writes X Studio in the same run only if enough time is left (else it is left for a
// separate run, see buildXPhase); "inline" always tries in the same run (used without storage).
export async function buildEdition({ mode = "deep", prev = null, deadline = Date.now() + 270000, items: injected, log = () => {}, forceTier, xstudio: xMode = "auto" } = {}) {
  const started = Date.now(), now = started;
  const today = editionDay();
  const tier = forceTier || (mode === "deep" ? "deep" : "fast");
  const usage = makeUsage(prev?.usage);
  const sameDayPrev = prev && (prev.day || prev.istDay) === today ? prev : null;

  const ed = {
    generatedAt: new Date(now).toISOString(), day: today, istDay: today, mode, models: [], aiUsed: false, notes: [],
    brief: [], business: [], policy: [], global: [],
    vc: { deals: [], stories: [], dealOfDay: null, pulse: "" },
    pe: { deals: [], stories: [], dealOfDay: null, pulse: "" },
    ai: [], insider: [], xstudio: { posts: [], datasets: [], generatedAt: null, model: null },
    markets: null, feedHealth: [], deepAt: mode === "deep" ? new Date(now).toISOString() : sameDayPrev?.deepAt || null,
  };

  const marketsP = getMarkets().then((m) => (ed.markets = m)).catch((e) => ed.notes.push("Markets: " + e.message));

  // 1) Fetch + rank
  const feeds = mode === "deep" ? FEEDS : FEEDS.filter((f) => !["ai", "insider"].includes(f.section));
  let items;
  if (injected) { items = injected; } else { const r = await fetchAll(feeds, { timeoutMs: 8000 }); items = r.items; ed.feedHealth = r.health; }
  const cands = rankCandidates(items, { rules: SECTION_RULES, limits: LIMITS[mode], now });
  const map = assignIds(cands);
  log(`fetched ${items.length}; candidates ${JSON.stringify(Object.fromEntries(Object.entries(cands).map(([k, v]) => [k, v.length])))}`);

  // 2) Read synopses of the top stories (bounded to ~9 s)
  const top = ["business:14", "policy:10", "vc:14", "pe:12", "global:6"].flatMap((s) => { const [k, n] = s.split(":"); return (cands[k] || []).slice(0, +n); });
  if (!injected) ed.enriched = await Promise.race([enrich(top, { max: 56, timeoutMs: 5000 }), sleep(9000).then(() => -1)]);

  const call = (name, args) => generateJSON({ tier, usage, deadline, ...args })
    .then((r) => { ed.models.push(r.model); return r.json; })
    .catch((e) => { ed.notes.push(`${name}: ${e.message}`); log(`${name} failed: ${e.message}`); return null; });

  const ai = aiConfigured();
  if (!ai) ed.notes.push("No AI key configured: showing headlines ranked by rules.");

  // 3) Wave 1: news, VC/PE desks, (morning) AI tools + insider
  if (ai) {
    const deep = mode === "deep";
    const newsCands = [...(cands.business || []), ...(cands.policy || []), ...(cands.global || [])];
    const vcpeCands = [...(cands.vc || []), ...(cands.pe || [])];
    const aiCands = [...(cands.ai || []), ...(cands.insider || [])];
    const [news, vcpe, aiRes] = await Promise.all([
      newsCands.length ? call("News", { system: P.EDITOR_SYSTEM, schema: P.newsSchema(deep), prompt: P.newsPrompt(OUT, block(newsCands, now)), maxTokens: deep ? 14000 : 9000 }) : null,
      vcpeCands.length ? call("VC/PE desk", { system: P.EDITOR_SYSTEM, schema: P.vcpeSchema(deep), prompt: P.vcpePrompt(OUT, deep, block(vcpeCands, now)), maxTokens: deep ? 16000 : 10000 }) : null,
      deep && aiCands.length ? call("AI tools & insider", { system: P.EDITOR_SYSTEM, schema: P.AI_SCHEMA, prompt: P.aiPrompt(OUT, block(aiCands, now)), maxTokens: 9000 }) : null,
    ]);
    if (news) {
      ed.brief = (news.brief || []).slice(0, 3).filter((b) => map[b.id]).map((b) => ({ ...b, link: map[b.id].link, source: map[b.id].source, section: map[b.id].section }));
      ed.business = uniq((news.business || []).map((x) => merge(map, x))).slice(0, OUT.business);
      ed.policy = uniq((news.policy || []).filter((x) => (x.impact ?? 3) >= 3).map((x) => merge(map, x, { impact: x.impact, scope: x.scope, sector: x.sector }))).slice(0, OUT.policy);
      ed.global = uniq((news.global || []).map((x) => merge(map, x))).slice(0, OUT.global);
    }
    if (vcpe) {
      const deals = (vcpe.deals || []).filter((d) => map[d.id]).map((d) => ({ ...d, link: map[d.id].link, source: map[d.id].source, published: map[d.id].published }));
      ed.vc.deals = deals.filter((d) => d.desk !== "pe");
      ed.pe.deals = deals.filter((d) => d.desk === "pe");
      ed.vc.stories = uniq((vcpe.vcStories || []).map((x) => merge(map, x, { kind: x.kind, section: "vc" }))).slice(0, OUT.vc);
      ed.pe.stories = uniq((vcpe.peStories || []).map((x) => merge(map, x, { kind: x.kind, section: "pe" }))).slice(0, OUT.pe);
      ed.vc.pulse = vcpe.vcPulse || ""; ed.pe.pulse = vcpe.pePulse || "";
      for (const [k, desk] of [["vcDealOfDay", "vc"], ["peDealOfDay", "pe"]]) {
        const d = vcpe[k];
        if (d && map[d.id]) ed[desk].dealOfDay = { ...d, link: map[d.id].link, source: map[d.id].source };
      }
    }
    if (aiRes) {
      ed.ai = uniq((aiRes.ai || []).map((x) => merge(map, x, { level: x.level, tryThis: x.tryThis }))).slice(0, OUT.ai);
      ed.insider = uniq((aiRes.insider || []).map((x) => merge(map, x, { takeaway: x.takeaway }))).slice(0, OUT.insider);
    }
  }
  await marketsP;

  // 4) Fallbacks: anything the AI didn't fill gets rule-ranked headlines
  const fill = (sec, n) => (cands[sec] || []).slice(0, n).map(plain);
  if (!ed.business.length) ed.business = fill("business", OUT.business);
  if (!ed.policy.length) ed.policy = fill("policy", 4);
  if (!ed.global.length) ed.global = fill("global", OUT.global);
  if (!ed.vc.stories.length) ed.vc.stories = fill("vc", OUT.vc);
  if (!ed.pe.stories.length) ed.pe.stories = fill("pe", OUT.pe);

  // 5) Carry over the morning's deeper pieces during the day
  if (mode !== "deep" && sameDayPrev) {
    ed.ai = sameDayPrev.ai || []; ed.insider = sameDayPrev.insider || []; ed.xstudio = sameDayPrev.xstudio || ed.xstudio;
    if (!ed.vc.dealOfDay) ed.vc.dealOfDay = sameDayPrev.vc?.dealOfDay || null;
    if (!ed.pe.dealOfDay) ed.pe.dealOfDay = sameDayPrev.pe?.dealOfDay || null;
    const prevBrief = Object.fromEntries((sameDayPrev.brief || []).map((b) => [b.link, b.analysis]));
    ed.brief.forEach((b) => { if (!b.analysis && prevBrief[b.link]) b.analysis = prevBrief[b.link]; });
  }
  if (!ed.ai.length && mode === "deep") ed.ai = fill("ai", OUT.ai);
  if (!ed.insider.length && mode === "deep") ed.insider = fill("insider", OUT.insider);
  if (!ed.brief.length) {
    ed.brief = [ed.business[0], ed.vc.stories[0], ed.pe.stories[0] || ed.policy[0]].filter(Boolean).map((x) => ({
      id: x.id, headline: x.headline, sowhat: x.why || x.summary.slice(0, 160), tag: { business: "Companies", vc: "Startups", pe: "PE", policy: "Policy" }[x.section] || "Top", link: x.link, source: x.source, section: x.section,
    }));
  }

  // 6) X Studio (morning only)
  if (mode === "deep") {
    ed.xstudio.datasets = buildDatasets(ed);
    // X Studio needs about 2-3 minutes on a slow model; if less is left, a separate run writes it.
    if (ai && (xMode === "inline" || deadline - Date.now() > X_MIN_MS)) await buildXStudio(ed, { map, cands, call, now });
    else if (ai) { ed.xstudio.pending = true; ed.notes.push("X Studio: being written in a separate run to stay within time limits."); }
  }

  ed.models = [...new Set(ed.models)];
  ed.model = ed.models[0] || null;
  ed.aiUsed = ed.models.length > 0;
  ed.usage = usageForSave(usage);
  ed.buildSeconds = Math.round((Date.now() - started) / 100) / 10;
  ed.counts = { fetched: items.length, candidates: Object.fromEntries(Object.entries(cands).map(([k, v]) => [k, v.length])) };
  return ed;
}

export const X_MIN_MS = 170000;

// Separate run that writes X Studio for an already-saved morning edition (own time budget).
export async function buildXPhase({ latest, deadline = Date.now() + 275000, log = () => {} }) {
  const ed = structuredClone(latest);
  delete ed._meta;
  const usage = makeUsage(latest.usage);
  const map = {};
  for (const x of [...(ed.business || []), ...(ed.policy || []), ...(ed.global || []), ...(ed.vc?.stories || []), ...(ed.pe?.stories || []), ...(ed.ai || []), ...(ed.insider || [])])
    if (x?.id) map[x.id] = { title: x.originalTitle || x.headline, link: x.link, source: x.source };
  for (const d of [...(ed.vc?.deals || []), ...(ed.pe?.deals || [])]) if (d?.id && !map[d.id]) map[d.id] = { title: `${d.company} ${d.type || ""}`.trim(), link: d.link, source: d.source };
  const models = [];
  const notes = [];
  const call = (name, args) => generateJSON({ tier: "deep", usage, deadline, ...args })
    .then((r) => { models.push(r.model); return r.json; })
    .catch((e) => { notes.push(`${name}: ${e.message}`); log(`${name} failed: ${e.message}`); return null; });
  ed.xstudio = { ...(ed.xstudio || {}), posts: [], datasets: buildDatasets(ed) };
  ed.notes = (ed.notes || []).filter((n) => !/^X Studio/.test(n));
  await buildXStudio(ed, { map, call, now: Date.now() });
  ed.xstudio.attempts = (latest.xstudio?.attempts || 0) + 1;
  ed.xstudio.models = [...new Set(models)];
  ed.xstudio.pending = !ed.xstudio.posts.length;
  ed.notes.push(...notes);
  ed.usage = usageForSave(usage);
  return ed;
}

async function buildXStudio(ed, { map, call, now }) {
  const li = ((Math.floor((new Date(ed.day) - new Date("2026-01-01")) / 864e5) % LESSONS.length) + LESSONS.length) % LESSONS.length;
  const lesson = LESSONS[li];
  const sect = (t, arr, n) => arr.length ? `${t}\n${arr.slice(0, n).map(compact).join("\n")}` : "";
  const deals = [...ed.vc.deals, ...ed.pe.deals].slice(0, 18).map((d) => `[${d.id}] ${d.company} | ${d.type} ${d.round || ""} | ${d.amount || "undisclosed"} | ${d.investors || ""} | ${d.sector || ""}`).join("\n");
  const input = [
    sect("MUST-KNOWS", ed.brief.map((b) => ({ id: b.id, headline: b.headline, summary: b.analysis || b.sowhat, why: "" })), 3),
    sect("BUSINESS", ed.business, 7), sect("POLICY", ed.policy, 4), sect("GLOBAL", ed.global, 4),
    sect("STARTUPS & VC", ed.vc.stories, 7), sect("PRIVATE EQUITY", ed.pe.stories, 6),
    deals ? `DEALS\n${deals}` : "",
    sect("AI TOOLS NEWS", ed.ai, 6),
    ed.insider.length ? `INSIDER ESSAYS\n${ed.insider.slice(0, 5).map((x) => `[${x.id}] ${x.headline} (${x.source}) — ${x.takeaway || x.summary}`).join("\n")}` : "",
    `TODAY'S ACADEMY LESSON: ${lesson.title} — ${lesson.summary} Key terms: ${lesson.terms.join(", ")}`,
    `DATASETS (only these numbers may be charted)\n${JSON.stringify(ed.xstudio.datasets)}`,
  ].filter(Boolean).join("\n\n");

  const ids = (list) => P.X_CATEGORIES.filter((c) => list.includes(c.id));
  // Three smaller calls (12 + 12 + 9 drafts) so each one finishes well inside the per-call timeout, even on slower models.
  const groups = [ids(["news", "opinion", "explainer", "company"]), ids(["casestudy", "journey", "ai", "data"]), ids(["engagement", "humor", "resources"])];
  const results = await Promise.all(groups.map((cats, i) => call(`X Studio ${i + 1}`, { system: P.X_SYSTEM, schema: P.X_SCHEMA, prompt: P.xPrompt(cats, 3, input), maxTokens: 16000, temperature: 0.7 })));
  const dsIds = new Set(ed.xstudio.datasets.map((d) => d.id));
  const KINDS = new Set(["explainer", "chart", "meme", "quote", "tierlist", "ladder", "grid", "headline"]);
  const cut = (s, n) => (s || "").trim().slice(0, n);
  const posts = [];
  results.forEach((r) => (r?.posts || []).forEach((p) => {
    if (!p?.text || !P.X_CATEGORIES.some((c) => c.id === p.category)) return;
    let g = p.graphic && KINDS.has(p.graphic.kind) ? { ...p.graphic } : null;
    if (g?.kind === "chart" && !dsIds.has(g.datasetId)) g = null;
    if (g?.kind === "tierlist" && !(g.tiers || []).some((t) => t?.items?.length)) g = null;
    if (g && ["ladder", "grid", "explainer"].includes(g.kind) && !(g.points || []).length) g = null;
    if (g?.kind === "meme" && !(g.panels || []).length) g = null;
    const fmt = FORMATS.find((f) => f.n === Number(p.formatId));
    const thread = (p.thread || []).map((t) => cut(t, 300)).filter(Boolean);
    const poll = p.format === "poll" && p.poll?.options?.length >= 2 ? { question: cut(p.poll.question, 260), options: p.poll.options.slice(0, 4).map((o) => cut(o, 25)) } : null;
    const all = [p.text, ...thread, poll?.question, ...(poll?.options || [])].join(" ");
    posts.push({
      id: `${p.category}-${posts.filter((x) => x.category === p.category).length + 1}`,
      category: p.category, angle: cut(p.angle, 60), format: poll ? "poll" : thread.length ? "thread" : "single",
      text: cut(p.text, 300), thread, poll, hook: cut(p.hook, 160), style: cut(p.style, 40),
      graphic: g,
      formatId: fmt ? fmt.n : 0,
      sources: (p.sourceIds || []).map((id) => map[id]).filter(Boolean).slice(0, 3).map((s) => ({ title: s.title, link: s.link, source: s.source })),
      flags: adviceFlags(all),
      verify: claimFlags(all),
      blanks: /\[[^\]]{1,40}\]/.test(all),
    });
  }));
  ed.xstudio.posts = posts;
  ed.xstudio.generatedAt = new Date().toISOString();
  ed.xstudio.lesson = { id: lesson.id, title: lesson.title };
  ed.xstudio.pending = !posts.length;
  if (!posts.length) ed.notes.push("X Studio: no drafts yet (AI unavailable or too slow); they will be retried shortly.");
}
