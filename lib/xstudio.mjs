// X Studio's engine: when to write, what is remembered, and what the page gets. Separate from the news edition.
//   xstudio/state.json         memory: what was written, posted and turned down, today's progress, his voice
//   xstudio/day/<day>/<id>.json  the posts of one run; never changes once written
import { readJSON, writeJSON, updateJSON, removeFiles, storeMode, tally, tight, PATHS } from "./store.mjs";
import { editionDay } from "./day.mjs";
import { aiConfigured, makeUsage, usageForSave, generateJSON, writersLeft, topLeft, pacificDay } from "./llm.mjs";
import { gather, readPage, safeLink, wikiExists, wikiSearch, numbersIn } from "./research.mjs";
import { loadDataset } from "./xdatasets.mjs";
import { findPhotos, choosePhotos, isGraphic } from "./photos.mjs";
import { planSlots, refreshMix, mixReport, dislikes, topicTokens, typeOf, slug, storyPool, TYPES, MORNING, WHY } from "./xplan.mjs";
import { scout } from "./xscout.mjs";
import { writePosts, shapeSlots, withHeading, finish, review, tidy, postsFrom, SYSTEM, examplesFor } from "./xwrite.mjs";
import { makeClips, listen, clock } from "./clips.mjs";
import { shelf } from "./shelf.mjs";
import { lockOn } from "./lock.mjs";
import { findStory, readStories } from "./story.mjs";
import { writeStory, cleanAngle } from "./xstory.mjs";
import { learnProgress, learnTopic, learnLog, withAngle } from "./xlist.mjs";
import { readLearn, emptyLearn, saveFinals, learnNow, editRule, publicLearn, habits, hisWords, digest, tuneMix, weekOf, parseX, matchDrafts, splitLike } from "./xlearn.mjs";

const STATE = "xstudio/state.json";
export const XPATHS = { state: STATE, file: (day, id) => `xstudio/day/${day}/${id}.json` };
export const XRULES = {
  refreshPerDay: Number(process.env.X_REFRESH_DAILY_CAP || 8), asksPerDay: 15, reworksPerDay: 40, // all free; the caps protect the daily allowance
  coolMin: 1, lockMin: 6, retryMin: 8, stepTries: 2, busyTries: 6, patientHours: 11, overloadMin: 25, historyDays: 200, historyMax: 1500, keepDays: 14, libraryPerDay: 12, libraryOnDryDays: 24,
};
const minutesSince = (iso) => (iso ? (Date.now() - new Date(iso)) / 60000 : Infinity);
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const dayBefore = (day, n) => new Date(new Date(day) - n * 864e5).toISOString().slice(0, 10);

// ───────────── state ─────────────
export const emptyState = () => ({ v: 5, day: null, step: 0, tries: {}, run: null, batches: [], days: {}, refreshes: 0, asks: 0, briefs: [], clips: [], history: [], usage: null, voice: "", ops: null, lastRun: null });
export function upgrade(s) {
  if (!s) return emptyState();
  if (s.v === 5) return { ...emptyState(), ...s };
  // from the older version: keep what was posted, what was turned down and his voice
  return { ...emptyState(), voice: s.voice || "", usage: s.usage || null, history: (s.history || []).map((h) => ({ id: h.id, day: h.day, topic: h.topic, title: h.title, type: typeOf(h), open: h.open, ...(h.posted ? { posted: 1 } : {}), ...(h.skipped ? { skipped: 1 } : {}) })) };
}
// Whole batches taken back because a weaker model wrote them. The day gets one more run in their place.
const PULLED = new Set(["1223-j5yc6xk"]);
const pull = (s) => (s.batches.some((b) => PULLED.has(b.id)) ? { ...s, batches: s.batches.filter((b) => !PULLED.has(b.id)), step: Math.min(s.step, MORNING.length - 1), tries: { ...s.tries, [MORNING.length - 1]: 0 } } : s);
/** Moves to a new day: yesterday's files stay readable for two weeks, counters start again. */
export function rollover(s0, today) {
  const s = pull(s0);
  if (s.day === today) return s;
  const days = { ...s.days }; if (s.day && s.batches.length) days[s.day] = s.batches.map((b) => b.id);
  const cut = dayBefore(today, XRULES.keepDays), old = Object.entries(days).filter(([d]) => d < cut);
  return { ...s, day: today, step: 0, tries: {}, hold: null, batches: [], refreshes: 0, asks: 0, briefs: [], days: Object.fromEntries(Object.entries(days).filter(([d]) => d >= cut)), expired: old.flatMap(([d, ids]) => ids.map((i) => XPATHS.file(d, i))) };
}
// Posts already known to be on X when the learning was added count as posted, once.
function seedPosted(s) {
  const l = shelf().learn; if (!l || (s.learnSeed || 0) >= l.v) return s;
  const history = [...s.history]; for (const p of l.pairs || []) { const i = history.findIndex((h) => h.id === p.id); if (i >= 0) { if (!history[i].posted) history[i] = { ...history[i], posted: 1, pd: p.day }; } else history.push({ id: p.id, day: p.day, topic: p.id, title: p.title, type: p.type, posted: 1, pd: p.day, open: "" }); }
  return { ...s, history, learnSeed: l.v };
}
export const readState = async (opts) => seedPosted(upgrade(await readJSON(STATE, opts)));
export const running = (s) => !!s.run?.since && !s.run.doneAt && minutesSince(s.run.since) < XRULES.lockMin;
async function change(fn) {
  let old = [];
  const r = await updateJSON(STATE, (cur) => { const out = fn(seedPosted(upgrade(cur))); if (out === undefined) { old = []; return undefined; } const { expired = [], ...keep } = out; old = expired; return { ...keep, ops: tally(keep.ops) }; });
  if (old.length) await removeFiles(old); // files older than two weeks
  return r;
}

function trimHistory(h, today) {
  const keep = h.filter((x) => x.day >= dayBefore(today, x.posted ? XRULES.historyDays : 75));
  if (keep.length <= XRULES.historyMax) return keep;
  const posted = keep.filter((x) => x.posted), rest = keep.filter((x) => !x.posted); // posted topics matter longest
  return [...posted, ...rest.slice(-(XRULES.historyMax - posted.length))].sort((a, b) => a.day.localeCompare(b.day));
}
const remember = (posts, today) => posts.map((p) => ({ id: p.id, day: today, topic: p.topic, title: p.title, type: p.type, ...(p.pg ? { pg: p.pg } : {}), ...(Number.isInteger(p.a) ? { a: p.a } : {}), open: p.parts[0].split(/\s+/).slice(0, 5).join(" ") }));

/** Is there a morning run left to do? They follow the morning edition, one after another. */
export function morningDue(state, ed) {
  const today = editionDay(), s = rollover(state, today);
  if (!ed || (ed.day || ed.istDay) !== today || !aiConfigured() || s.step >= MORNING.length || waiting(s)) return false;
  if (s.hold === pacificDay()) return false; // the best writers are used up: the rest is written after 1:30 pm, not by a weaker one
  return !(s.run?.mode === "morning" && (s.run.ok === false || s.run.partial) && minutesSince(s.run.doneAt) < (s.run.busy ? XRULES.overloadMin : XRULES.retryMin));
}

// ───────────── one post's material ─────────────
export async function material(s, log = () => {}) {
  const t = s.topic;
  if (t.dataset) {
    const d = await loadDataset(t.dataset).catch(() => null);
    if (!d) { log(`no data for ${t.key}`); return null; }
    const g = await gather({ title: t.title, angle: t.angle, wiki: t.wiki || [], notes: d.lines, noteSource: d.source });
    return { ...s, ...g, chart: d.chart, raw: g.raw + "\n" + JSON.stringify(d.chart) };
  }
  let wiki = t.wiki || [];
  if (t.story && !wiki.length) { const tk = topicTokens(t.story.title); wiki = (await wikiSearch(t.story.title, 3).catch(() => [])).filter((n) => [...topicTokens(n)].some((w) => tk.has(w))).slice(0, 2); }
  const news = t.news || (s.type === "breakdown" ? wiki[0] || "" : s.type === "news" ? [...topicTokens(t.story?.title || t.title)].slice(0, 4).join(" ") : "");
  // Look the subject up on a few good blogs too: the company or the idea itself, not the clever title.
  const essays = ["breakdown", "concept", "read"].includes(s.type) && (t.search || wiki[0]) ? { type: s.type, query: t.search || wiki[0] } : null;
  const g = await gather({ title: t.title, angle: t.angle, wiki, news, story: t.story || null, link: t.link || "", find: t.find || "", essays, notes: t.notes || [], noteSource: t.noteSource });
  // Real-company posts need enough real facts. Questions, how-tos and worked examples can stand on reasoning.
  const facts = g.lines.filter((l) => !/\] Headline, /.test(l)), chars = facts.join(" ").length;
  if (["breakdown", "read", "list", "news"].includes(s.type) && (facts.length < 5 || chars < 750)) { log(`too little material for "${t.title}" (${facts.length} facts)`); return null; }
  return { ...s, ...g };
}
async function photosFor(slots, { usage, deadline, log }) {
  const need = slots.filter((s) => s.image === "photo" && s.topic.photo?.length);
  if (!need.length) return {};
  const sets = await Promise.all(need.map(async (s) => ({ key: s.key, about: s.topic.title, shows: s.topic.shows, cands: await findPhotos(s.topic.photo, { max: 6, pages: s.topic.wiki || [], about: `${s.topic.shows || ""} ${s.topic.title}` }).catch(() => []) })));
  const got = {};
  await Promise.all([0, 5].filter((i) => i < sets.length).map(async (i) => Object.assign(got, await choosePhotos(sets.slice(i, i + 5), { usage, deadline, log }))));
  return Object.fromEntries(need.map((s) => [s.key, got[s.key]?.length ? { k: "photo", opts: got[s.key].slice(0, 3) } : s.topic.story?.link ? { k: "shot", t: "Screenshot the headline and first lines of this article.", url: s.topic.story.link } : named(s.topic) ? { k: "find", t: s.topic.shows || s.topic.photo[0], q: s.topic.photo[0] } : null]).filter(([, v]) => v));
}
// "a Blockbuster store" is worth searching for, "office building exterior" isn't.
export const named = (t) => { const q = `${t.shows || ""} | ${t.photo?.[0] || ""}`, first = String(t.photo?.[0] || "").split(/\s+/)[0]; return /[a-z0-9,'] [A-Z][a-z]+|\d{4}/.test(q) || (/^[A-Z]/.test(first) && first.length > 3 && (t.wiki || []).some((w) => w.includes(first))); };
/** Is the post about the thing in the picture? A barber's chair doesn't belong under a post about professors. */
export function pictureFits(topic, post) {
  const text = " " + [post.title, ...post.parts].join(" ").toLowerCase().replace(/[^a-z0-9₹-]+/g, " ") + " ", has = (w) => text.includes(" " + w.toLowerCase().replace(/(ies|es|s)$/, ""));
  const words = [...new Set(`${topic.shows || ""} ${(topic.photo || []).join(" ")}`.split(/[^A-Za-z0-9-]+/).filter((w) => w.length > 2 && !/^(the|and|with|from|old|new|its|for|photo|image|picture|interior|exterior|building|people|india|indian|american|usa|store|shop|office|factory|city|street|company)$/i.test(w)))];
  if (!words.length) return true;
  return words.some((w) => /^[A-Z]/.test(w) && has(w)) || words.filter(has).length / words.length >= 0.6;
}
// Articles the library is already built on, so new posts pick something else.
const libraryPages = () => shelf().posts.flatMap((p) => p.sources || []).filter((s) => /wikipedia\.org\/wiki\//.test(s.url)).map((s) => decodeURIComponent(s.url.split("/wiki/")[1]).replace(/_/g, " ").toLowerCase());
// Ideas from his lists the library already has a finished post on: { "l:gresham": [1] }
const coveredAngles = () => { const o = {}; for (const p of shelf().posts) if (p.learn && Number.isInteger(p.a)) (o[p.learn] ||= []).push(p.a); return o; };
const ctxOf = (state, today, salt, steer = "", learn = null) => ({ learn, shelf: shelf().posts, own: shelf().own, voice: state.voice, disliked: dislikes(state.history, today), openings: state.history.slice(-16).map((h) => h.open).filter(Boolean), steer, salt });

/** On Sundays: a list of what he posted about this week, in his own words. Nothing in it is made up, because it only uses his posts. */
export function recapSlot(L, today, history = []) {
  const w = weekOf(L, today), key = "recap:" + today;
  if (new Date(today).getUTCDay() !== 0 || w.length < 4 || history.some((h) => h.topic === key)) return null;
  const lines = w.slice(0, 9).map((p) => `[1] He posted about "${p.title}": ${p.after.join(" ").replace(/\s+/g, " ")}`.slice(0, 620));
  return { type: "list", topic: { key, title: "What I learned this week", angle: "Four to six things he posted about this week, one plain line each, saying the thing itself and not just its name. The opening line says these are things he learned this week, in his own way. Use only these posts, no new facts.", find: "", photo: [] }, lines, raw: lines.join("\n"), sources: [] };
}
/** The next number of a series he started himself ("... Day 1/n"), for the first post of that kind today. */
export function seriesFor(L, state, today) {
  const s = habits(L).series; if (!s || (new Date(today) - new Date(s.day)) / 864e5 > 21 || state.history.some((h) => h.day === today && h.type === s.type)) return null;
  return { type: s.type, text: `${s.head}:\n${s.word} ${s.n + 1}${s.of}` };
}

/** Has the free allowance already been reset since this edition's day began? */
export const lateRun = (today, now = new Date()) => pacificDay(now) >= today;

// ───────────── a writing run ─────────────
async function runX({ mode, since, step = 0, types = null, steer = "", state, log, budgetMs = 272000 }) {
  const deadline = Date.now() + budgetMs, today = editionDay(), notes = [];
  const say = (m) => { notes.push(m); log(m); };
  try {
    const ed = await readJSON(PATHS.latest, { maxAge: 60000 });
    if (!ed) throw new Error("No news edition saved yet");
    const usage = makeUsage(state.usage);
    makeUsage(ed.usage).exhausted.forEach((m) => usage.exhausted.add(m)); // share one view of the free allowance with the news builds
    // One day's free allowance (about 20 calls per model) runs from 1:30 pm to 1:30 pm. Refreshes, and daily posts written
    // after the reset, leave enough of it for the next morning, so new posts arrive both early and after lunch.
    usage.cap = mode !== "morning" ? 13 : lateRun(today) ? 12 : 19;
    const L = await readLearn({ maxAge: 5000 }).catch(() => emptyLearn());
    const salt = today + since, mix = mode === "morning" ? tuneMix({ ...MORNING[step] }, state.history, today) : refreshMix(types, state.history, today);
    // New edits since the last time? Work out what they mean while this run gets going. The next run uses it.
    const study = L.fresh > 0 ? learnNow({ usage, deadline: Date.now() + 80000, log: say }).catch(() => null) : null;
    const nClips = mix.clip || 0, onlyScout = !!mix.scout; delete mix.clip; delete mix.scout;
    const nPosts = Object.values(mix).reduce((a, b) => a + b, 0);
    // The daily posts wait for the best writers. Only from late afternoon (Indian time) does a weaker model get a go.
    const patient = mode === "morning" && nPosts > 0 && (Date.now() - new Date(today)) / 36e5 < XRULES.patientHours;
    const outOfBest = async () => { // -> how to end the run if the best writers have nothing left today, or null
      if (!patient || (await topLeft(usage, usage.cap).catch(() => true))) return null;
      return (await writersLeft(usage).catch(() => true)) ? { hold: true, error: lateRun(today) ? HELD : HOLD } : { dry: true, error: DRY };
    };
    const over = await outOfBest(); if (over) { await finishRun({ since, mode, step, ok: false, ...over, usage }); return { ok: false, error: over.error }; }

    const none = { posts: [], models: [], notes: [], stats: { planned: 0, kept: 0 } };
    const look = (want, tier) => scout({ ed, history: state.history, library: shelf().posts.map((p) => p.title), want, steer, disliked: dislikes(state.history, today), usage, deadline: Math.min(deadline - 60000, Date.now() + 120000), tier, log: say }).catch((e) => { say("scout: " + e.message.slice(0, 160)); return { briefs: [] }; });
    const writing = onlyScout && state.briefs.length >= 15 ? Promise.resolve(none) : onlyScout ? look({ news: 12, breakdown: 10, concept: 6, read: 5, take: 4, list: 2 }, "deep").then((r) => ({ ...none, fresh: r.briefs, models: r.model ? [r.model] : [] })) : !nPosts ? Promise.resolve(none) : (async () => {
      let briefs = state.briefs, fresh = [];
      if (steer || (mode !== "morning" && briefs.length < 6)) {
        const want = Object.fromEntries(Object.entries(mix).filter(([t]) => ["news", "breakdown", "concept", "read", "take", "list"].includes(t)).map(([t, n]) => [t, n + 2]));
        if (Object.keys(want).length) fresh = (await look(want, steer ? "deep" : "fast")).briefs;
      }
      briefs = [...fresh, ...briefs];
      // Plan a couple more than needed, because some topics turn out to have too little behind them.
      const plus = { ...mix }; ["breakdown", "news", "concept"].forEach((t) => { if (plus[t] >= 2) plus[t]++; });
      const planned = planSlots({ mix: plus, ed, history: state.history, briefs: steer ? fresh : briefs, today, salt, library: libraryPages(), covered: coveredAngles(), skip: libraryPicks(state.history, today).map((id) => shelf().posts.find((p) => p.id === id)?.learn).filter(Boolean) });
      if (!planned.length) throw new Error("Nothing new to write about for those types right now. Try other types.");
      const full = (await Promise.all(planned.map((s) => material(s, say).catch((e) => { say(`${s.topic.title}: ${e.message}`); return null; })))).filter(Boolean);
      const left = { ...mix }, slots = full.filter((s) => left[s.type]-- > 0);
      slots.forEach((s, i) => (s.key = "P" + (i + 1)));
      if (!slots.length) throw new Error("Couldn't find enough reliable material for those topics. Try again in a minute.");
      const recap = mode === "morning" && step === 1 ? recapSlot(L, today, state.history) : null; if (recap) { recap.key = "P" + (slots.length + 1); slots.push(recap); }
      shapeSlots(slots, salt, L);
      const series = seriesFor(L, state, today); if (series) slots.filter((s) => s.type === series.type).forEach((s) => (s.room = 1));
      const [w, pics] = await Promise.all([
        writePosts({ slots, usage, deadline: deadline - 6000, ctx: ctxOf(state, today, salt, steer, L), log: say, patient }),
        photosFor(slots, { usage, deadline: deadline - 40000, log: say }).catch((e) => { say("photos: " + e.message); return {}; }),
      ]);
      const byTopic = Object.fromEntries(slots.map((s) => [s.topic.key, s.key]));
      w.posts.forEach((p) => { const k = byTopic[p.topic], pic = pics[k]; if (pic && !p.image && (pic.k === "shot" || p.type === "breakdown" || pictureFits(slots.find((s) => s.key === k).topic, p))) p.image = pic; });
      withHeading(w.posts, series);
      return { ...w, fresh };
    })();
    const clipping = !nClips ? null : makeClips({ n: nClips, ready: state.moments || [], used: new Set([...state.clips, ...shelf().posts.filter((p) => p.clip).map((p) => p.clip.v)]), today, usage, deadline: deadline - 6000, ctx: ctxOf(state, today, salt, steer, L), steer, avoid: state.history.filter((h) => h.type === "clip").slice(-20).map((h) => h.title), log: say });

    const [w, c] = await Promise.all([Promise.all([writing, study]).then(([x]) => x).catch((e) => { if (!nClips) throw e; say(e.message); return { posts: [], models: [], notes: [], stats: { planned: nPosts, kept: 0 } }; }), clipping]);
    // Mix clips in between the written posts, best posts first within each run.
    const posts = w.posts.sort((a, b) => b.grade - a.grade); (c?.posts || []).forEach((p, i) => posts.splice(Math.min(posts.length, 1 + i * 3), 0, p));
    const allNotes = [...w.notes, ...(c?.notes || [])]; if (usage.trail?.length) notes.push(...new Set(usage.trail));
    const meta = { at: new Date().toISOString(), mode, step, models: [...new Set([...w.models, ...(c?.models || [])])], notes: [...allNotes, ...notes].slice(0, 14), ...w.stats, clips: c?.stats };
    const moments = c?.moments;
    if (!posts.length && !(await writersLeft(usage).catch(() => true))) { // the ideas are kept; the writing waits for the reset
      await finishRun({ since, mode, step, ok: false, dry: true, error: DRY, usage, meta, fresh: w.fresh || [] });
      return { ok: false, error: DRY };
    }
    // No clips because the models were overloaded: keep the ideas and come back for the clips.
    if (!posts.length && onlyScout && (c?.notes || []).some(isBusy)) { await finishRun({ since, mode, step, ok: false, busy: true, error: BUSY, usage, meta, fresh: w.fresh || [], moments }); return { ok: false, error: "busy" }; }
    if (!posts.length && onlyScout) { await finishRun({ since, mode, step, ok: true, usage, meta: { ...meta, ideas: w.fresh?.length || 0 }, fresh: w.fresh || [] }); return { ok: true, count: 0 }; }
    if (!posts.length) {
      const end = await outOfBest(); if (end) { await finishRun({ since, mode, step, ok: false, ...end, usage, meta }); return { ok: false, error: end.error }; }
      const why = allNotes.some(isBusy) ? BUSY : allNotes.length ? `The free AI models didn't answer (${allNotes[0].slice(0, 160)})` : "None of the drafts passed the quality check";
      await finishRun({ since, mode, step, ok: false, busy: allNotes.some(isBusy), patient, error: why, usage, meta });
      return { ok: false, error: why };
    }
    const batch = await saveBatch({ posts, mode, types, steer, today });
    // Half a run because the writer was overloaded: what came back is kept, and the step gets another go.
    const partial = patient && posts.length < nPosts / 2 && allNotes.some(isBusy);
    await finishRun({ since, mode, step, ok: true, partial, busy: partial, patient, usage, meta, batch, posts, fresh: w.fresh || [], clips: (c?.posts || []).map((p) => p.clip.v), moments });
    return { ok: true, count: posts.length };
  } catch (e) {
    const error = String(e.message || e).slice(0, 300);
    await finishRun({ since, mode, step, ok: false, error }).catch(() => {});
    return { ok: false, error };
  }
}
async function saveBatch({ posts, mode, types, steer, today }) {
  const id = today.slice(5).replace("-", "") + "-" + (Date.now() % 864e5).toString(36) + Math.floor(Math.random() * 1296).toString(36).padStart(2, "0");
  posts.forEach((p, i) => (p.id = `${id}-${i + 1}`));
  const batch = { id, at: new Date().toISOString(), mode, n: posts.length, ...(types?.length ? { types } : {}), ...(steer ? { steer } : {}) };
  await writeJSON(XPATHS.file(today, id), { ...batch, posts }, { fixed: true });
  return batch;
}
const DRY = "Today's free AI allowance is used up. It resets at 1:30 pm.";
const HOLD = "The best free AI model is used up for now. The rest of today's posts are written after 1:30 pm.";
const HELD = "Today's share of the best free AI model is used up. The next new posts come tomorrow morning.";
const BUSY = "The best free AI model is overloaded right now. It tries again by itself every hour.";
/** True while the best free models are used up for the day (their day ends at 1:30 pm Indian time). */
export const waiting = (s) => !!s.run?.dry && s.run.dry === pacificDay();
const isBusy = (n) => /server error|too long to reply|per-minute limit|out of time|leave time/i.test(n);
async function finishRun({ since, mode, step, ok, error, dry = false, busy = false, hold = false, partial = false, patient = false, moments, usage, meta, batch, posts = [], fresh = [], clips = [] }) {
  await change((cur) => {
    const today = editionDay(), s = rollover(cur, today);
    if (usage) s.usage = usageForSave(usage);
    if (meta) s.lastRun = meta;
    s.run = { since, mode, step, doneAt: new Date().toISOString(), ok, ...(error ? { error } : {}), ...(dry ? { dry: pacificDay() } : {}), ...(partial ? { partial: 1 } : {}), ...(busy ? { busy: 1 } : {}) };
    if (hold) s.hold = pacificDay();
    if (moments) s.moments = moments.slice(0, 7); // podcast moments already heard but not written up yet
    if (batch) { s.batches = [batch, ...s.batches]; s.history = trimHistory([...s.history, ...remember(posts, today)], today); }
    if (mode === "morning" && (dry || hold || busy) && s.batches.reduce((a, b) => a + b.n, 0) < 12) s.more = today;
    if (mode === "morning") {
      const tries = (s.tries[step] || 0) + (dry || hold || (busy && patient) ? 0 : 1); s.tries = { ...s.tries, [step]: tries }; // no allowance left isn't a failed try: the rest is written after the reset
      if ((ok && !partial) || tries >= (busy ? XRULES.busyTries : XRULES.stepTries)) s.step = Math.max(s.step, step + 1); // never stuck on one step
    }
    if (mode === "refresh" && ok) s.refreshes++;
    // Ideas not used yet stay for the day's next runs.
    const used = new Set(s.history.map((h) => h.topic)), ideas = [...fresh, ...s.briefs].filter((b) => !used.has(b.story || "b:" + slug(b.title)));
    s.briefs = [...new Map(ideas.map((b) => [b.id, b])).values()].slice(0, 45);
    s.clips = [...new Set([...s.clips, ...clips])].slice(-400);
    return s;
  });
}

/** Start a run if allowed. mode: "morning" (automatic) or "refresh" (the button). */
export async function startX({ mode, types = null, steer = "", state, ed, waitUntil, background = true, chain = null, log = () => {} }) {
  if (storeMode() === "none") return { status: "no-storage" };
  if (!aiConfigured()) return { status: "no-ai" };
  if (mode === "morning") { ed ||= await readJSON(PATHS.latest, { maxAge: 20000 }); state ||= await readState(); if (running(state)) return { status: "running", mode: state.run.mode }; if (!morningDue(state, ed)) return { status: "fresh" }; }
  const since = new Date().toISOString();
  let out = null;
  const { value } = await change((cur) => {
    const today = editionDay(), s = rollover(cur, today);
    if (running(s)) { out = { status: "running", mode: s.run.mode, since: s.run.since }; return undefined; }
    if (mode === "morning") { if (!morningDue(s, ed)) { out = { status: "fresh" }; return undefined; } }
    else {
      const cap = refreshCap(s);
      if (waiting(s)) { out = { status: "waiting", error: DRY }; return undefined; }
      if (s.refreshes >= cap) { out = { status: "limit", limit: cap }; return undefined; }
      if (s.run?.mode === "refresh" && s.run.ok && minutesSince(s.run.doneAt) < XRULES.coolMin) { out = { status: "too-soon", wait: 1 }; return undefined; }
    }
    out = null; s.run = { since, mode, ...(mode === "morning" ? { step: s.step } : {}) };
    return s;
  });
  if (out) return out;
  const job = runX({ mode, since, step: value.run.step, types, steer, state: value, log }).then(async (r) => { if (chain && mode === "morning") await chain().catch(() => {}); return r; });
  if (background && waitUntil) { waitUntil(job); return { status: "started", mode, since }; }
  const r = await job;
  return { status: r.ok ? "built" : "failed", mode, error: r.error, count: r.count };
}
export const refreshCap = (s) => (tight(s.ops) ? Math.min(2, XRULES.refreshPerDay) : XRULES.refreshPerDay);

// ───────────── "write about this" ─────────────
const PLAN = { type: "OBJECT", propertyOrdering: ["how", "title", "angle", "type", "wiki", "news", "search", "photo", "shows"], properties: { how: { type: "STRING", description: "Think first. The real explanation in 3-6 plain steps, from what you know about how this works: who gains, who pays, what the obvious answer misses. Say what you are unsure of. Max 110 words" }, title: { type: "STRING", description: "4-8 word label" }, angle: { type: "STRING", description: "what the post should explain, compare and end on, in 1-2 sentences, keeping his point of view" }, type: { type: "STRING", description: "breakdown | news | concept | read | list | howto | take" }, wiki: { type: "ARRAY", items: { type: "STRING" }, description: "2-5 exact English Wikipedia titles that hold facts on the steps of that explanation. Specific articles (a company, a concept, a law, an event), not broad ones" }, news: { type: "STRING", description: "2-4 word news search, empty if not needed" }, search: { type: "STRING", description: "1-3 words to look this up on business and economics blogs: the company or the idea itself, e.g. 'bank branches'" }, photo: { type: "ARRAY", items: { type: "STRING" }, description: "1-2 short searches for a real photo of a thing or place, e.g. 'bank branch India'" }, shows: { type: "STRING", description: "what that photo should show, e.g. 'a busy bank branch'" } }, required: ["how", "title", "angle", "type", "wiki", "news", "photo"] };
export async function askX({ topic, key = "", image = true, log = () => {}, budgetMs = 200000 }) {
  if (!aiConfigured()) return { status: "no-ai" };
  const text = String(topic || "").replace(/"""/g, '"').trim().slice(0, 900);
  if (text.length < 4) return { status: "empty" };
  const deadline = Date.now() + budgetMs, today = editionDay(), notes = [], say = (m) => { notes.push(m); log(m); };
  let over = false;
  const { value: state } = await change((cur) => { const s = rollover(cur, today); if (s.asks >= XRULES.asksPerDay) { over = true; return undefined; } s.asks++; return s; });
  if (over) return { status: "limit", limit: XRULES.asksPerDay };
  const usage = makeUsage(state.usage); usage.cap = 15;
  try {
    const ed = await readJSON(PATHS.latest, { maxAge: 300000 }).catch(() => null);
    makeUsage(ed?.usage).exhausted.forEach((m) => usage.exhausted.add(m));
    const url = (text.match(/https?:\/\/\S+/) || [])[0], yt = url && (url.match(/(?:youtu\.be\/|[?&]v=|\/live\/|\/embed\/)([\w-]{11})/) || [])[1];
    const salt = today + text;
    if (yt) { // a video link: find the moment in it worth clipping
      const at = (url.match(/[?&]t=(\d+)/) || [])[1], from = at ? Math.max(0, at - 60) : 0;
      const m = await listen({ v: yt, from, to: from + (at ? 600 : 2400), about: text.replace(url, "").trim().slice(0, 200), usage, deadline: deadline - 60000 });
      if (!m) return await refund({ status: "failed", error: `Nothing in ${clock(from)} to ${clock(from + (at ? 600 : 2400))} stood out as a clip. Try a link with a start time (Share, then "Start at").`, usage });
      const p = await askClip({ m: { ...m, v: yt }, text, state, usage, deadline, salt });
      return await keepAsk({ posts: [p], text, usage, today, notes });
    }
    // Something from his learning list: the pages and the next unused angle are already known.
    const listed = learnTopic(key), pick = listed && withAngle(listed, learnLog(state.history)[listed.key], coveredAngles()[listed.key]);
    const [plan, page] = await Promise.all([
      pick ? { title: pick.title, angle: pick.angle, type: "learn", wiki: pick.wiki, news: "", photo: pick.photo, shows: pick.shows } : generateJSON({ tier: "judge", freeOnly: true, wide: true, usage, deadline: deadline - 110000, stepMs: 40000, maxTokens: 4000, temperature: 0.6, system: "You plan posts for the X account of a curious MBA student in India who shares what he reads about business, money and how people behave. No investment advice.", prompt: `He wants a post about this:\n"""\n${text}\n"""\nIf he gave an opinion or an example, keep it: it is his post.`, schema: PLAN }).then((r) => r.json).catch((e) => { say("plan: " + e.message.slice(0, 120)); return null; }),
      url ? readPage(url) : null,
    ]);
    const t = plan || { title: text.slice(0, 60), angle: text, type: "breakdown", wiki: [], news: "", photo: [] };
    const ok = await wikiExists((t.wiki || []).slice(0, 5)).catch(() => ({}));
    let wiki = [...new Set((t.wiki || []).map((w) => ok[w]?.title).filter(Boolean))];
    if (!wiki.length && !page) wiki = (await wikiSearch(t.title, 3).catch(() => [])).slice(0, 2);
    const type = TYPES[t.type] && !["clip", "numbers", "quiz"].includes(t.type) ? t.type : "breakdown";
    const base = { type, topic: { key: "a:" + slug(t.title), title: t.title, angle: `${t.angle}\nHis own words: "${text}"`, how: String(t.how || "").slice(0, 900), photo: t.photo || [], shows: t.shows || "" }, own: text };
    const g = await gather({ title: t.title, angle: t.angle + " " + text, wiki, news: t.news || "", link: url && page ? url : "", find: text, essays: { type, query: t.search || t.news || t.wiki?.[0] || t.title, sites: 6, n: 2 } });
    const slots = [{ ...base, ...g, key: "P1", n: 1, open: "It stands alone: take only the strongest fact and the reason behind it, and leave the rest for P2. Don't squeeze the whole argument in." }, { ...base, ...g, key: "P2", n: 3, open: "Open differently from P1." }];
    slots.forEach((s) => { s.emoji = false; s.image = !image ? "none" : (t.photo || []).length ? "photo" : "sketch"; });
    const L = await readLearn({ maxAge: 5000 }).catch(() => emptyLearn()), ctx = ctxOf(state, today, salt, "", L);
    if (pick) slots.forEach((s) => { s.own = undefined; s.topic = { ...s.topic, key: pick.key, list: pick.list, a: pick.a, care: pick.care, before: pick.before, angle: pick.angle }; });
    const [w, pics] = await Promise.all([
      writePosts({ slots, usage, deadline, ctx, log: say, strict: false, size: 2 }),
      image && (t.photo || []).length ? photosFor([slots[0]], { usage, deadline: deadline - 15000, log: say }).catch(() => ({})) : {},
    ]);
    if (!w.posts.length && !(await writersLeft(usage).catch(() => true))) return await refund({ status: "waiting", error: DRY, usage });
    if (!w.posts.length) return await refund({ status: "failed", error: w.notes.length ? "The free AI models are busy. Try again in a few minutes." : "It couldn't write a good version of that. Add a line on what interests you about it.", usage });
    w.posts.forEach((p) => { if (!image) p.image = null; else if (pics.P1) p.image = pics.P1.k === "photo" || !p.image ? pics.P1 : p.image; p.about = text.slice(0, 160); p.asked = 1; });
    return await keepAsk({ posts: w.posts, text, usage, today, notes: [...w.notes, ...notes], models: w.models });
  } catch (e) { return await refund({ status: "failed", error: String(e.message || e).slice(0, 200), usage }); }
}
// ───────────── a news story, argued ─────────────
/** size: "short" (one post and a two-part version) or "long" (a thread of 5 to 7). angle: one of the angles an earlier try came back with. */
export async function storyX({ day, link, size = "short", take = "", angle = null, log = () => {}, budgetMs = 270000 }) {
  if (!aiConfigured()) return { status: "no-ai" };
  const s = await findStory(day, link).catch(() => null); if (!s) return { status: "unknown" };
  size = size === "long" ? "long" : "short"; take = String(take || "").replace(/["\n\r]/g, " ").trim().slice(0, 300);
  const deadline = Date.now() + budgetMs, today = editionDay(), picked = angle ? cleanAngle(angle) : null;
  let over = false;
  const { value: state } = await change((cur) => { const c = rollover(cur, today); if (c.asks >= XRULES.asksPerDay) { over = true; return undefined; } c.asks++; return c; });
  if (over) return { status: "limit", limit: XRULES.asksPerDay };
  const usage = makeUsage(state.usage); usage.cap = 17;
  try {
    const ed = await readJSON(PATHS.latest, { maxAge: 300000 }).catch(() => null); makeUsage(ed?.usage).exhausted.forEach((m) => usage.exhausted.add(m));
    const [L, file] = await Promise.all([readLearn({ maxAge: 5000 }).catch(() => emptyLearn()), readStories(day, { maxAge: 20000 }).catch(() => null)]);
    const w = await writeStory({ s, explained: file?.items?.[link], size, take, angle: picked, usage, deadline, ctx: ctxOf(state, today, today + link + size + (picked?.title || ""), "", L), log });
    if (!w.posts.length) return await refund({ status: (await writersLeft(usage).catch(() => true)) ? "failed" : "waiting", error: (await writersLeft(usage).catch(() => true)) ? "The free AI models are busy. Try again in a few minutes." : DRY, usage });
    const slot = w.posts.map((p) => p.slot).find((x) => x.image === "photo"), pics = slot && deadline - Date.now() > 12000 ? await photosFor([slot], { usage, deadline: deadline - 2000, log }).catch(() => ({})) : {};
    w.posts.forEach((p) => { if (p.slot === slot && pics[slot?.key]) p.image = pics[slot.key]; delete p.slot; p.about = s.headline; p.asked = 1; p.claim = w.angle.claim; p.an = w.angle.title; });
    if (w.angles) w.posts[0].angles = w.angles;
    return { ...(await keepAsk({ posts: w.posts, text: s.headline, usage, today, notes: w.notes })), scores: w.scores };
  } catch (e) {
    const dry = !(await writersLeft(usage).catch(() => true));
    log(`story: ${e.message}`); return await refund({ status: dry ? "waiting" : "failed", error: dry ? DRY : "The free AI models are busy. Try again in a few minutes.", usage });
  }
}
async function askClip({ m, text, state, usage, deadline, salt }) {
  const ex = examplesFor(["read"], shelf().posts, salt, 2), lines = [`Speaker: ${m.speaker}`, `Exact words: "${m.quote}"`, `What is argued: ${m.gist}`, `His note: ${text}`];
  const slot = { key: "P1", type: "clip", topic: { key: "c:" + m.v, title: "Clip", angle: m.gist }, lines, raw: lines.join("\n"), sources: [], own: text };
  const r = await generateJSON({ tier: "deep", freeOnly: true, wide: true, stepMs: 60000, system: SYSTEM, usage, deadline, maxTokens: 4000, temperature: 1, schema: { type: "OBJECT", properties: { posts: { type: "ARRAY", items: { type: "OBJECT", properties: { key: { type: "STRING" }, title: { type: "STRING" }, parts: { type: "ARRAY", items: { type: "STRING" } }, hooks: { type: "ARRAY", items: { type: "STRING" } } }, required: ["key", "title", "parts", "hooks"] } } }, required: ["posts"] },
    prompt: `Write one X post (key P1) to go with a video clip. Part 1, under 250 characters: who is talking and the idea that makes you press play; you may use the exact words in quotation marks. Part 2, optional: his own thought about it.\n\n${lines.join("\n")}\n\nHow his posts sound ("~" separates parts):\n${ex.map((p) => p.parts.join("\n~\n")).join("\n\n")}\n\n${digest(await readLearn({ maxAge: 60000 }).catch(() => emptyLearn()), ["clip"])}` });
  const p = tidy(postsFrom(r.json)[0] || { parts: [] }); if (!p.parts.length) throw new Error("No post came back");
  const rv = review(slot, p);
  return { type: "clip", topic: slot.topic.key, title: p.title || "Your clip", about: text.slice(0, 160), parts: p.parts.slice(0, 2), hooks: p.hooks, image: null, clip: { v: m.v, show: "", title: "", start: m.start, end: m.end, speaker: m.speaker, quote: m.quote }, sources: [{ title: "The video", url: `https://www.youtube.com/watch?v=${m.v}&t=${m.start}s`, site: "YouTube" }], facts: lines.slice(1, 3), flags: [...rv.hard, ...rv.soft].slice(0, 3), asked: 1, grade: 10 };
}
async function keepAsk({ posts, text, usage, today, notes, models = [] }) {
  const batch = await saveBatch({ posts, mode: "asked", steer: text.slice(0, 160), today });
  await change((cur) => { const s = rollover(cur, today); mergeUsage(s, usage); s.batches = [batch, ...s.batches]; s.history = trimHistory([...s.history, ...remember(posts.slice(0, 1), today)], today); return s; });
  return { status: "ok", batch: { ...batch, posts }, models, notes: notes.slice(0, 5) };
}
// A failed try doesn't count against the day's limit, but the AI calls it made do.
async function refund({ usage, ...r }) { await change((cur) => { const s = rollover(cur, editionDay()); s.asks = Math.max(0, s.asks - 1); mergeUsage(s, usage); return s; }).catch(() => {}); return r; }
// A topic can be written while a refresh is running, so counts are merged, not replaced.
function mergeUsage(s, usage) {
  const u = usageForSave(usage), c = s.usage;
  if (!c || c.day !== u.day) { s.usage = u; return; }
  const counts = { ...c.counts }; for (const [m, n] of Object.entries(u.counts)) counts[m] = Math.max(counts[m] || 0, n);
  s.usage = { day: u.day, counts, exhausted: [...new Set([...(c.exhausted || []), ...u.exhausted])] };
}

// ───────────── change one post ─────────────
const HOW = {
  shorter: "Cut it to ONE part under 265 characters. Keep the most surprising fact and the reason behind it.",
  hook: "Keep the body almost as it is and write a much stronger first line: a specific fact, number or contradiction that makes you need the next line.",
  example: "Make it easier to feel: add one small worked example with round numbers (starting with \"Say\"), or one real comparison from the facts. Up to 4 parts.",
  simpler: "Explain it so a 16-year-old with no business background gets it on first read. No jargon left unexplained.",
  deeper: "Go one level deeper: add what others lose by not having this, or what changes next. Up to 4 parts. Only facts from the list; mark guesses.",
};
let reworks = { day: "", n: 0 };
export async function reworkX({ post, how, note = "" }) {
  const today = editionDay(); if (reworks.day !== today) reworks = { day: today, n: 0 };
  if (reworks.n >= XRULES.reworksPerDay) return { status: "limit", limit: XRULES.reworksPerDay };
  const parts = (Array.isArray(post?.parts) ? post.parts : []).map((x) => String(x).slice(0, 700)).slice(0, 5); if (!parts.length) return { status: "bad-request" };
  const job = HOW[how] || (note.trim() ? `He asks: "${note.replace(/["\n]/g, " ").slice(0, 220)}"` : null); if (!job) return { status: "bad-request" };
  reworks.n++;
  const state = await readState({ maxAge: 60000 }), usage = makeUsage(state.usage); usage.cap = 16;
  const facts = (Array.isArray(post.facts) ? post.facts : []).map((x) => String(x).slice(0, 450)).slice(0, 14);
  const type = TYPES[post.type] ? post.type : "breakdown";
  const slot = { key: "P1", type, topic: { key: "r", title: String(post.title || "").slice(0, 90), angle: "" }, lines: facts, raw: [...facts, ...parts].join("\n"), sources: [], own: parts.join("\n"), n: 3 };
  const L = await readLearn({ maxAge: 60000 }).catch(() => emptyLearn()), ctx = ctxOf(state, today, today + how + parts[0].length, "", L), his = { his: hisWords(L), emojiMax: habits(L).emojiMax };
  const prompt = (more = "") => `Rewrite this X post. ${job}\n\nCURRENT POST ("~" separates parts):\n${parts.join("\n~\n")}\n\nFACTS (the only real figures you may use, besides those already in the post):\n${facts.map((f, i) => `${i + 1}. ${f}`).join("\n") || "(none)"}\n\nHow his posts sound (other topics):\n${examplesFor([type], ctx.shelf, ctx.salt, 3).map((p) => p.parts.join("\n~\n")).join("\n\n")}\n\n${digest(L, [type])}\n${more}\nReturn one post with key P1.`;
  const ask = (p) => generateJSON({ tier: "deep", freeOnly: true, wide: true, start: reworks.n, stepMs: 60000, system: SYSTEM, schema: { type: "OBJECT", properties: { posts: { type: "ARRAY", items: { type: "OBJECT", properties: { key: { type: "STRING" }, parts: { type: "ARRAY", items: { type: "STRING" } }, hooks: { type: "ARRAY", items: { type: "STRING" } }, calc: { type: "ARRAY", items: { type: "OBJECT", properties: { sum: { type: "STRING" }, is: { type: "NUMBER" } }, required: ["sum", "is"] } } }, required: ["key", "parts", "hooks"] } } }, required: ["posts"] }, prompt: p, usage, deadline: Date.now() + 110000, maxTokens: 6000, temperature: 1 }).then((r) => tidy(postsFrom(r.json)[0] || { parts: [] }));
  try {
    let p = await ask(prompt()), rv = review(slot, p, his);
    if (rv.hard.length || rv.soft.length > 1) { const q = await ask(prompt(`\nYour last version had problems: ${[...rv.hard, ...rv.soft].slice(0, 5).join("; ")}\n`)).catch(() => null); if (q?.parts.length) { const r2 = review(slot, q, his); if (r2.hard.length * 10 + r2.soft.length < rv.hard.length * 10 + rv.soft.length) { p = q; rv = r2; } } }
    if (!p.parts.length) return { status: "failed", error: "Nothing usable came back. Try again." };
    return { status: "ok", parts: p.parts, hooks: p.hooks, flags: [...rv.hard, ...rv.soft].slice(0, 4) };
  } catch (e) { return { status: "failed", error: /daily free limit|No AI model available/i.test(e.message) ? DRY : "The free AI models are busy. Try again in a minute." }; }
}

// ───────────── what he did with a post ─────────────
/** marks: [{ id, action: posted|unposted|skip|unskip, why?, title?, type?, topic?, before?, after? }] saved together in one write */
export async function feedback(marks) {
  const list = (Array.isArray(marks) ? marks : [marks]).filter((m) => m && /^(posted|unposted|skip|unskip)$/.test(m.action) && /^(lib:[a-z0-9-]{1,40}|\d{4}-[a-z0-9]{1,9}(?:-\d{1,3})?)$/.test(String(m.id))).slice(0, 40);
  if (!list.length) return { status: "bad-request" };
  const today = editionDay();
  const { value } = await change((s) => {
    for (const m of list) {
      let h = s.history.find((x) => x.id === m.id);
      if (!h) {
        if (!/^(posted|skip)$/.test(m.action)) continue;
        const l = m.id.startsWith("lib:") && shelf().posts.find((p) => p.id === m.id.slice(4));
        h = { id: m.id, day: today, ...(l?.learn ? { learn: l.learn, ...(Number.isInteger(l.a) ? { a: l.a } : {}) } : {}), topic: l ? m.id : String(m.topic || m.id).slice(0, 200), title: String(l?.title || m.title || "").slice(0, 90), type: l?.type || (TYPES[m.type] ? m.type : "take"), open: "" };
        s.history = [...s.history, h];
      }
      if (m.action === "posted") { h.posted = 1; h.pd = today; delete h.skipped; }
      else if (m.action === "unposted") { delete h.posted; delete h.pd; }
      else if (m.action === "skip") { h.skipped = 1; h.pd = today; if (WHY[m.why]) h.why = m.why; }
      else { delete h.skipped; delete h.why; }
    }
    return s;
  });
  // Edits he made on the page before posting are the clearest lesson there is.
  const items = list.filter((m) => m.action === "posted" && Array.isArray(m.after) && Array.isArray(m.before)).map((m) => ({ id: m.id, day: today, type: TYPES[m.type] ? m.type : "take", title: m.title, before: m.before, after: m.after, src: "page" }));
  const learned = items.length ? (await saveFinals({ items })).learn : null;
  return { status: "ok", mix: mixReport(value.history, today), ...(learned ? { learn: publicLearn(learned), study: learned.fresh > 0 } : {}) };
}
/** Runs the learning step by itself and keeps count of the AI calls it made. */
export async function studyX({ log = () => {} } = {}) {
  const state = await readState({ maxAge: 5000 }), usage = makeUsage(state.usage), r = await learnNow({ usage, deadline: Date.now() + 75000, log });
  await change((s) => { mergeUsage(s, usage); return s; }).catch(() => {});
  return r;
}
/** After posting: "I posted it as it is", or his version pasted in. */
export async function mineX({ id, type, title, topic, before, text = "", asIs = false }) {
  const b = (Array.isArray(before) ? before : []).map(String).filter(Boolean).slice(0, 5); if (!b.length || (!asIs && String(text).trim().length < 15)) return { status: "bad-request" };
  const after = asIs ? b : splitLike(String(text).slice(0, 6000), b), marked = await feedback([{ id, action: "posted", type, title, topic }]); if (marked.status !== "ok") return marked;
  // Only the first part of a longer thread pasted? Then the rest wasn't cut, it just isn't here.
  const only = !asIs && b.length > 2 && after.length === 1 && matchDrafts([{ text: after[0], day: editionDay() }], [{ id, parts: b }]).found[0]?.partial;
  const r = await saveFinals({ items: [{ id, day: editionDay(), type: TYPES[type] ? type : "take", title, before: only ? b.slice(0, 1) : b, after, src: asIs ? "page" : "x", ...(only ? { partial: 1 } : {}) }] }), s = r.edited ? await studyX() : null;
  return { status: "ok", mix: marked.mix, ch: r.fresh[0]?.ch ?? null, learn: publicLearn(s?.learn || r.learn), added: s?.added || [] };
}
/** His X page, copied in one go: finds each post's draft, marks it as posted and learns from the difference. */
let imports = { day: "", n: 0 };
export async function importX({ text, handle = "" }) {
  const today = editionDay(); if (imports.day !== today) imports = { day: today, n: 0 }; if (++imports.n > 25) return { status: "limit" };
  const { posts, me } = parseX(String(text || "").slice(0, 200000), handle), recent = posts.filter((p) => (new Date(today) - new Date(p.day)) / 864e5 <= 14); if (!posts.length) return { status: "empty" };
  const state = await readState({ maxAge: 5000 }), s = rollover(state, today), oldest = recent.map((p) => p.day).sort()[0] || today;
  const days = [[s.day, s.batches.map((b) => b.id)], ...Object.entries(s.days)].filter(([d]) => (new Date(oldest) - new Date(d)) / 864e5 <= 3).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 10);
  const drafts = [...(await Promise.all(days.map(([d, ids]) => loadBatches(d, ids)))).flat().flatMap((b) => b.posts), ...shelf().posts.map((p) => ({ ...p, id: "lib:" + p.id }))];
  const m = matchDrafts(recent, drafts), known = Object.fromEntries(drafts.map((d) => [d.id, d]));
  const r = await saveFinals({ items: m.found.map((f) => ({ ...f, src: "x" })), own: m.own, imported: { at: new Date().toISOString(), posts: recent.length, matched: m.found.length } });
  let marked = 0;
  const { value } = await change((cur) => {
    const st = rollover(cur, today); marked = 0;
    for (const f of m.found) {
      let h = st.history.find((x) => x.id === f.id); const d = known[f.id];
      if (!h) { h = { id: f.id, day: f.day, ...(d.learn ? { learn: d.learn, ...(Number.isInteger(d.a) ? { a: d.a } : {}) } : {}), topic: f.id.startsWith("lib:") ? f.id : d.topic || f.id, title: String(d.title || "").slice(0, 90), type: d.type, open: "" }; st.history = [...st.history, h]; }
      if (!h.posted) { h.posted = 1; h.pd = f.day; delete h.skipped; marked++; }
    }
    return st;
  });
  const st = r.edited || (r.learn.fresh > 0 && r.learn.pairs.length) ? await studyX() : null;
  return { status: "ok", me, posts: recent.length, matched: m.found.length, marked, fresh: r.added, edited: r.edited, own: m.own.length, added: st?.added || [], learned: st?.status || "nothing", learn: publicLearn(st?.learn || r.learn), mix: mixReport(value.history, today), flags: flagsOf(value.history) };
}
export async function ruleX(b) { const l = await editRule(b); return l ? { status: "ok", learn: publicLearn(l) } : { status: "bad-request" }; }
export async function saveVoice(text) {
  await change((s) => { s.voice = String(text || "").replace(/"""/g, '"').slice(0, 3000).trim(); return s; });
  return { status: "ok" };
}

// ───────────── what the page gets ─────────────
/** A few library posts for today: not posted, not turned down, mixed types, different every day. */
export function libraryPicks(history, today, n = XRULES.libraryPerDay) {
  const gone = new Set(history.filter((h) => h.id?.startsWith("lib:") && (h.posted || h.skipped) && h.pd !== today).map((h) => h.id.slice(4)));
  // One fixed order with every type spread evenly through it, walked through a few posts a day, so nothing comes back
  // until the whole library has been shown and any stretch of it is a mix.
  const types = {}; [...shelf().posts].sort((a, b) => hash("L" + a.id) - hash("L" + b.id)).forEach((p) => (types[p.type] ||= []).push(p));
  const order = Object.entries(types).flatMap(([t, l]) => l.map((p, i) => ({ id: p.id, at: (i + (hash("T" + t) % 97) / 97) / l.length }))).sort((a, b) => a.at - b.at).map((o) => o.id);
  // Walk through a list a few posts a day. To fill up, borrow from the far side, not from tomorrow's posts.
  const walk = (ids, step, want) => {
    const size = ids.length, start = (Math.floor(new Date(today) / 864e5) * step) % (size || 1), out = [];
    for (let i = 0; i < Math.min(step, size) && out.length < want; i++) { const id = ids[(start + i) % size]; if (!gone.has(id)) out.push(id); }
    for (let i = 0; i < size && out.length < want; i++) { const id = ids[(start + Math.floor(size / 2) + i) % size]; if (!gone.has(id) && !out.includes(id)) out.push(id); }
    return out;
  };
  // Three of them always come from his learning list, for as long as there are any left.
  const isLearn = new Set((types.learn || []).map((p) => p.id)), mine = walk(order.filter((id) => isLearn.has(id)), 3, 3), rest = walk(order.filter((id) => !isLearn.has(id)), XRULES.libraryPerDay - 3, n - mine.length), out = [...rest];
  mine.forEach((id, i) => out.splice(Math.min(out.length, i * 4), 0, id));
  return out;
}
const flagsOf = (history) => { const m = {}; for (const h of history) if (h.posted || h.skipped) m[h.id] = { ...(h.posted ? { posted: 1 } : {}), ...(h.skipped ? { skipped: 1 } : {}), ...(h.pd ? { pd: h.pd } : {}) }; return m; };
// Posts found to be wrong after they were saved: one tied a 1952 profit to a much later change, one predicted oil prices.
// On 23 December: two clips (one about investing abroad, one medical), a story about war bets, one about a live share buyback and one that was mostly jargon.
const WITHDRAWN = new Set(["1222-1ff3iobo-1", "1222-1ff3iobo-7", "1223-j2uzdl2-3", "1223-j2uzdl2-4", "1223-jbl9e91-6", "1223-jdswouw-8", "1223-jscmrcb-10"]);
// Pictures that say nothing about the post: a vague search hint, or a diagram somebody uploaded.
const dullPicture = (p) => (p.image?.k === "find" && !/[a-z0-9,'] [A-Z][a-z]+|\d{4}/.test(`${p.image.t} | ${p.image.q}`)) || (p.image?.k === "photo" && isGraphic(p.image.opts?.[0]));
async function loadBatches(day, ids) {
  const got = await Promise.all(ids.map((id) => readJSON(XPATHS.file(day, id), { fixed: true }).catch(() => null)));
  return got.filter(Boolean).map((b) => ({ ...b, posts: (b.posts || []).filter((p) => !WITHDRAWN.has(p.id)).map((p) => (dullPicture(p) ? { ...p, image: null } : p)) }));
}
export function statusOf(state) {
  const s = rollover(state, editionDay()), on = running(s), cap = refreshCap(s);
  return {
    writing: on, writingMode: on ? s.run.mode : null, writingSince: on ? s.run.since : null, step: s.step, steps: MORNING.length,
    waiting: waiting(s) || undefined, late: lateRun(s.day) || undefined, held: s.hold === pacificDay() || undefined, paused: (s.step < MORNING.length && !on && (s.hold === pacificDay() || ((s.run?.ok === false || s.run?.partial) && s.run.mode === "morning"))) || undefined, lastError: s.run?.ok === false && !waiting(s) && minutesSince(s.run.doneAt) < 120 ? s.run.error : null, batches: s.batches.map((b) => b.id),
    refreshesLeft: Math.max(0, cap - s.refreshes), refreshPerDay: cap, asksLeft: Math.max(0, XRULES.asksPerDay - s.asks), asksPerDay: XRULES.asksPerDay,
  };
}
/** Everything the page needs (no raw memory, no usage). lib: include the whole library. */
export async function publicState(state, { lib = false } = {}) {
  const today = editionDay(), s = rollover(state, today);
  const [batches, L] = await Promise.all([loadBatches(today, s.batches.map((b) => b.id)), readLearn({ maxAge: 4000 }).catch(() => emptyLearn())]);
  return {
    learn: lockOn() ? publicLearn(L) : undefined, lists: learnProgress(s.history),
    day: today, ...statusOf(state), posts: batches.flatMap((b) => b.posts.map((p) => ({ ...p, at: b.at, mode: b.mode, batch: b.id }))), flags: flagsOf(s.history),
    runs: batches.map((b) => ({ id: b.id, at: b.at, mode: b.mode, n: b.posts.length, types: b.types, steer: b.steer })),
    picks: libraryPicks(s.history, today, s.more === today ? XRULES.libraryOnDryDays : XRULES.libraryPerDay).map((id) => "lib:" + id), ...(lib ? { lib: shelf().posts.map((p) => ({ ...p, id: "lib:" + p.id, topic: "lib:" + p.id, lib: 1 })) } : {}),
    days: Object.keys(s.days).filter((d) => d < today).sort().reverse(), mix: mixReport(s.history, today), types: Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v.label])),
    lastRun: s.lastRun, private: lockOn(), voice: lockOn() ? s.voice : undefined, tight: tight(s.ops) || undefined,
  };
}
export async function dayPosts(state, day) {
  const s = rollover(state, editionDay()), ids = s.days[day]; if (!ids) return null;
  return { day, posts: (await loadBatches(day, ids)).flatMap((b) => b.posts.map((p) => ({ ...p, at: b.at, mode: b.mode, batch: b.id }))) };
}
export const editionToday = editionDay;
export { storyPool, numbersIn, safeLink, finish };
