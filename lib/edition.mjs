import { FEEDS, SECTION_RULES } from "../config/feeds.mjs";
import { fetchAll, enrich } from "./feeds.mjs";
import { rankCandidates, makeId } from "./rank.mjs";
import { generateJSON, makeUsage, usageForSave, aiConfigured } from "./llm.mjs";
import * as P from "./prompts.mjs";
import { getMarkets } from "./markets.mjs";
import { editionDay } from "./day.mjs";
import { buildDatasets } from "./xdata.mjs";
import { planBatch } from "./xplan.mjs";
import { writePosts } from "./xwrite.mjs";

// mode "deep": the morning edition — everything, best available model, X Studio drafts.
// mode "news": a refresh during the day — news, VC and PE desks only (fast model);
//              AI tools, insider reads, deals of the day and X Studio are kept from the morning.

// X Studio drafts are written separately, see xstudio.mjs.
export { editionDay };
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

// withX: also write X drafts in this run. Only used when there is no storage ("basic mode").
export async function buildEdition({ mode = "deep", prev = null, deadline = Date.now() + 270000, items: injected, log = () => {}, forceTier, withX = false } = {}) {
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
    ai: [], insider: [], caseOfDay: null, xstudio: { posts: [], datasets: [] },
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
      newsCands.length ? call("News", { system: P.EDITOR_SYSTEM, schema: P.newsSchema(deep), prompt: P.newsPrompt(OUT, deep, block(newsCands, now)), maxTokens: deep ? 15000 : 9000 }) : null,
      vcpeCands.length ? call("VC/PE desk", { system: P.EDITOR_SYSTEM, schema: P.vcpeSchema(deep), prompt: P.vcpePrompt(OUT, deep, block(vcpeCands, now)), maxTokens: deep ? 16000 : 10000 }) : null,
      deep && aiCands.length ? call("AI tools & insider", { system: P.EDITOR_SYSTEM, schema: P.AI_SCHEMA, prompt: P.aiPrompt(OUT, block(aiCands, now)), maxTokens: 9000 }) : null,
    ]);
    if (news) {
      ed.brief = (news.brief || []).slice(0, 3).filter((b) => map[b.id]).map((b) => ({ ...b, link: map[b.id].link, source: map[b.id].source, section: map[b.id].section }));
      ed.business = uniq((news.business || []).map((x) => merge(map, x))).slice(0, OUT.business);
      ed.policy = uniq((news.policy || []).filter((x) => (x.impact ?? 3) >= 3).map((x) => merge(map, x, { impact: x.impact, scope: x.scope, sector: x.sector }))).slice(0, OUT.policy);
      ed.global = uniq((news.global || []).map((x) => merge(map, x))).slice(0, OUT.global);
      const k = news.caseOfDay;
      if (k && map[k.id] && k.prompt && k.structure?.length >= 2 && k.answer) ed.caseOfDay = { ...k, link: map[k.id].link, source: map[k.id].source, storyTitle: map[k.id].title };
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
    ed.ai = sameDayPrev.ai || []; ed.insider = sameDayPrev.insider || []; ed.caseOfDay = sameDayPrev.caseOfDay || null;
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

  // 6) Basic mode only: X drafts in the same run
  if (withX && ai) {
    const datasets = buildDatasets(ed);
    const slots = planBatch({ ed, datasets, today, size: 10, salt: today });
    const r = await writePosts({ slots, usage, deadline, log }).catch((e) => ({ posts: [], models: [], notes: [e.message] }));
    ed.xstudio = { posts: r.posts.map((p, i) => ({ id: `${today.slice(5).replace("-", "")}-${i + 1}`, ...p })), datasets };
    ed.models.push(...r.models);
  }

  ed.models = [...new Set(ed.models)];
  ed.model = ed.models[0] || null;
  ed.aiUsed = ed.models.length > 0;
  ed.usage = usageForSave(usage);
  ed.buildSeconds = Math.round((Date.now() - started) / 100) / 10;
  ed.counts = { fetched: items.length, candidates: Object.fromEntries(Object.entries(cands).map(([k, v]) => [k, v.length])) };
  return ed;
}
