// The X Studio planner. Code, not AI, decides WHAT each draft is about, so a batch can't circle one story:
//   - every draft gets its own topic (a different news story, or an evergreen topic from xtopics.mjs)
//   - it remembers what was written, posted and disliked, and fills the gaps
//   - it rotates post formats, lengths and image types
import { TOPICS } from "./xtopics.mjs";
import { FORMATS } from "../public/content/xformats.js";

// Post types. mix = how many in the morning batch, split into timely (from today's news) and evergreen.
export const TYPES = {
  news:        { label: "Current affairs", timely: 2, evergreen: 0, formats: [0, 0, 9, 3], shapes: ["short", "one", "question"] },
  secondorder: { label: "Second-order effects", timely: 2, evergreen: 0, formats: [0, 0, 6], shapes: ["chain", "short", "chainthread"] },
  opinion:     { label: "Takes", timely: 1, evergreen: 1, formats: [0, 25, 10, 12, 31], shapes: ["short", "one", "lines"] },
  explainer:   { label: "Finance concept", timely: 0, evergreen: 2, formats: [0, 0, 14, 38, 35], shapes: ["short", "math", "thread"], image: "explainer" },
  consulting:  { label: "Consulting & strategy", timely: 0, evergreen: 2, formats: [0, 0, 38, 40, 10], shapes: ["short", "list", "math"], image: "explainer" },
  company:     { label: "How a business works", timely: 1, evergreen: 1, formats: [0, 0, 29, 30, 21], shapes: ["short", "lines", "question"] },
  casestudy:   { label: "Business stories", timely: 0, evergreen: 2, formats: [0, 23, 20, 2], shapes: ["thread", "short"] },
  everyday:    { label: "Everyday economics", timely: 0, evergreen: 2, formats: [0], shapes: ["short", "one", "lines"] },
  ai:          { label: "AI at work", timely: 1, evergreen: 1, formats: [0, 1, 22, 41], shapes: ["short", "list", "one"] },
  data:        { label: "Numbers & charts", timely: 1, evergreen: 0, formats: [37], shapes: ["short"], image: "chart" },
  engagement:  { label: "Polls & debates", timely: 0, evergreen: 2, formats: [0, 16, 18, 30], shapes: ["poll", "question", "quiz"] },
  humor:       { label: "Humour", timely: 0, evergreen: 2, formats: [0, 0, 7, 33, 4], shapes: ["one", "lines"] },
  journey:     { label: "My learning log", timely: 0, evergreen: 1, formats: [0, 42, 17], shapes: ["short", "lines"] },
  resources:   { label: "Useful resources", timely: 0, evergreen: 1, formats: [0, 19, 11], shapes: ["list", "short"] },
};
const FORMAT_IMAGE = { 3: "headline", 33: "grid", 13: "grid", 4: "meme", 40: "ladder", 6: "ladder", 37: "chart" };

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const daysAgo = (day, today) => Math.round((new Date(today) - new Date(day)) / 864e5);

// ---- are two headlines about the same thing? ----
const COMMON = new Set("india indian indias crore billion million lakh rupee raises raised raise funding fund funds round stake shares share stock market markets government centre company companies firm firms deal deals year years quarter month week today after over with from into this that than their more will says said plans plan launch launches launched list listing investors investor investment capital group limited business percent growth sales profit loss revenue india's global bank banks sector amid first second three".split(" "));
export function topicTokens(s) {
  return new Set(String(s || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((w) => w.length >= 3 && !COMMON.has(w) && !/^\d+$/.test(w)));
}
const lead = (s) => (String(s || "").toLowerCase().match(/[a-z][a-z0-9&-]{2,}/) || [""])[0];
export function sameTopic(a, b) {
  const A = topicTokens(a), B = topicTokens(b);
  let n = 0; for (const w of A) if (B.has(w)) n++;
  if (n >= 2) return true;
  const la = lead(a), lb = lead(b);
  return la.length > 3 && la === lb && !COMMON.has(la);
}

// ---- today's stories, one entry per distinct topic ----
export function storyPool(ed) {
  const seen = [];
  const add = (x, sec) => {
    if (!x?.headline || !x.link) return;
    const s = { key: "s:" + x.link, id: x.id, sec, title: x.headline, summary: x.summary || "", why: x.why || "", watch: x.watch || "", importance: x.importance || 3, link: x.link, source: x.source, originalTitle: x.originalTitle || x.headline, ai: x.ai !== false };
    if (seen.some((o) => o.key === s.key || sameTopic(o.title, s.title))) return;
    seen.push(s);
  };
  const lists = [["policy", ed.policy], ["business", ed.business], ["global", ed.global], ["vc", ed.vc?.stories], ["pe", ed.pe?.stories], ["ai", ed.ai]];
  // interleave sections so the pool isn't all policy or all startups
  const max = Math.max(0, ...lists.map(([, l]) => l?.length || 0));
  for (let i = 0; i < max; i++) for (const [sec, l] of lists) add(l?.[i], sec);
  return seen;
}
const STORY_SECTIONS = {
  news: ["policy", "global", "business"], secondorder: ["policy", "global", "business", "vc"], opinion: ["vc", "business", "pe", "policy"],
  company: ["business", "pe", "vc"], ai: ["ai"], engagement: ["business", "vc"],
};

// ---- what's been done lately: used by the planner and shown on the page ----
export function mixReport(history, today) {
  const rows = Object.fromEntries(Object.keys(TYPES).map((k) => [k, { posted: 0, skipped: 0, last: null }]));
  for (const h of history || []) {
    if (!rows[h.cat] || daysAgo(h.day, today) > 14) continue;
    if (h.posted) { rows[h.cat].posted++; if (!rows[h.cat].last || h.day > rows[h.cat].last) rows[h.cat].last = h.day; }
    if (h.skipped) rows[h.cat].skipped++;
  }
  const total = Object.values(rows).reduce((a, r) => a + r.posted, 0);
  // "Due next": not posted in the last 14 days first, then the least posted.
  const due = Object.keys(TYPES).sort((a, b) => rows[a].posted - rows[b].posted || (rows[a].last || "").localeCompare(rows[b].last || ""));
  return { rows, total, due };
}

/**
 * planBatch({ ed, history, datasets, today, types, size, steer, salt })
 *   types: ids to write (a manual refresh), or null for the full morning mix / best gaps to fill
 * Returns [{ key, cat, kind: timely|evergreen, topic, shape, format, image, dataset }]
 */
export function planBatch({ ed, history = [], datasets = [], today, types = null, size = 0, steer = "", salt = "" }) {
  const pool = storyPool(ed || {});
  const lastSeen = {}, postedOn = {};
  const usedTitles = [];
  for (const h of history) {
    if (!lastSeen[h.topic] || h.day > lastSeen[h.topic]) lastSeen[h.topic] = h.day;
    if (h.posted) postedOn[h.topic] = h.day;
    if (h.topic.startsWith("s:") && daysAgo(h.day, today) <= 2) usedTitles.push(h.title);
  }
  const taken = new Set();
  const slots = [];

  const freeStory = (cat) => {
    const secs = STORY_SECTIONS[cat] || ["business"];
    const ok = (s) => !taken.has(s.key) && !lastSeen[s.key] && s.ai && !usedTitles.some((t) => sameTopic(t, s.title));
    const cands = pool.filter((s) => secs.includes(s.sec) && ok(s));
    cands.sort((a, b) => b.importance - a.importance || secs.indexOf(a.sec) - secs.indexOf(b.sec));
    return cands[0] || null;
  };
  const freeTopic = (cat) => {
    const cands = TOPICS.filter((t) => t.cat === cat && !taken.has(t.key) && !(postedOn[t.key] && daysAgo(postedOn[t.key], today) < 120));
    // least recently written first, then shuffled so the order isn't predictable
    // the first engagement slot of a batch is always one that works as a poll
    if (cat === "engagement" && !slots.some((s) => s.cat === cat)) { const pollable = cands.filter((t) => !/^(Quiz|Worst|Which|What an MBA)/i.test(t.title)); if (pollable.length) cands.splice(0, cands.length, ...pollable); }
    cands.sort((a, b) => (lastSeen[a.key] || "").localeCompare(lastSeen[b.key] || "") || hash(today + salt + a.key) - hash(today + salt + b.key));
    return cands[0] || null;
  };
  // rotate formats, shapes: least used in the last 7 days, then not the one used just before
  const count = (field, cat, v) => history.filter((h) => h.cat === cat && h[field] === v && daysAgo(h.day, today) <= 7).length + slots.filter((s) => s.cat === cat && s[field] === v).length * 5;
  const pickLeast = (field, cat, options) => [...new Set(options)].map((v) => ({ v, n: count(field, cat, v) / options.filter((o) => o === v).length, r: hash(today + salt + cat + field + v + slots.length) })).sort((a, b) => a.n - b.n || a.r - b.r)[0].v;

  const push = (cat, kind) => {
    const T = TYPES[cat];
    let topic = null, dataset = null;
    if (cat === "data") {
      const ds = [...datasets].sort((a, b) => (lastSeen["d:" + a.id] || "").localeCompare(lastSeen["d:" + b.id] || "") || hash(today + salt + a.id) - hash(today + salt + b.id)).find((d) => !taken.has("d:" + d.id));
      if (!ds) return false;
      dataset = ds; topic = { key: "d:" + ds.id, title: ds.title };
    } else {
      topic = kind === "timely" ? freeStory(cat) : freeTopic(cat);
      // swap to the other kind rather than leaving a hole
      if (!topic && kind === "timely" && TOPICS.some((t) => t.cat === cat)) { topic = freeTopic(cat); kind = "evergreen"; }
      if (!topic) return false;
    }
    taken.add(topic.key);
    let shape = pickLeast("shape", cat, T.shapes);
    const format = pickLeast("format", cat, T.formats);
    if (cat === "engagement") shape = /^Quiz/i.test(topic.title) ? "quiz" : /^(Worst|Which|What an MBA)/i.test(topic.title) ? "question" : "poll";
    if ([33, 13].includes(format)) shape = "one";
    if ([40, 38, 14].includes(format)) shape = "list";
    let image = cat === "data" ? "chart" : FORMAT_IMAGE[format] || null;
    // concept posts get a picture about half the time; the rest read better as plain text
    if (!image && T.image && slots.filter((s) => s.cat === cat).length % 2 === 0) image = T.image;
    if (shape === "poll" || shape === "quiz") image = null;
    slots.push({ key: "", cat, kind, topic, shape, format, image, dataset });
    return true;
  };

  if (types?.length || size) {
    // Manual refresh. Chosen types, or the ones he hasn't posted lately, skipping what he keeps rejecting.
    const mix = mixReport(history, today);
    const writtenToday = (c) => history.filter((h) => h.cat === c && h.day === today && !h.posted && !h.skipped).length;
    const list = types?.length ? types.filter((t) => TYPES[t])
      : Object.keys(TYPES).filter((c) => c !== "journey" && !(mix.rows[c].skipped >= 4 && mix.rows[c].posted === 0))
        .sort((a, b) => mix.rows[a].posted + mix.rows[a].skipped - mix.rows[b].posted - mix.rows[b].skipped || writtenToday(a) - writtenToday(b) || hash(today + salt + a) - hash(today + salt + b));
    const n = size || 10;
    for (let i = 0, miss = 0; slots.length < n && miss < list.length * 2 && list.length; i++) {
      const cat = list[i % list.length], T = TYPES[cat];
      const canBoth = T.timely > 0 && T.evergreen > 0;
      const kind = canBoth ? (slots.filter((s) => s.cat === cat && s.kind === "timely").length <= slots.filter((s) => s.cat === cat && s.kind === "evergreen").length ? "timely" : "evergreen") : T.timely > 0 ? "timely" : "evergreen";
      if (push(cat, kind)) miss = 0; else miss++;
    }
  } else {
    for (const [cat, T] of Object.entries(TYPES)) { for (let i = 0; i < T.timely; i++) push(cat, "timely"); for (let i = 0; i < T.evergreen; i++) push(cat, "evergreen"); }
  }

  // Shuffle so neighbouring drafts are different types, then name the slots.
  const byCat = {};
  slots.forEach((s) => (byCat[s.cat] ||= []).push(s));
  const order = Object.values(byCat).sort((a, b) => hash(today + salt + a[0].cat) - hash(today + salt + b[0].cat));
  const out = [];
  for (let i = 0; out.length < slots.length; i++) for (const l of order) if (l[i]) out.push(l[i]);
  out.forEach((s, i) => { s.key = "P" + (i + 1); if (steer) s.steer = steer; });
  return out;
}
export const formatById = (n) => FORMATS.find((f) => f.n === n) || null;
