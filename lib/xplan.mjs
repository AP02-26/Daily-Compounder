// The X Studio planner. Code, not AI, decides which posts get written, so a batch can't circle one story:
//   - every draft gets its own topic: a news story, an idea from the topic bank (xseeds.mjs), a dataset, or a fresh
//     idea from the daily "scout" (an AI that reads today's news and what he has already covered)
//   - it remembers what was written, posted and disliked, and fills the gaps
import { SEEDS } from "./xseeds.mjs";
import { DATASETS } from "./xdatasets.mjs";
import { notForX } from "./xdata.mjs";
import { nextLearn, LEARN } from "./xlist.mjs";

export const TYPES = {
  learn: { label: "Learning list" },
  breakdown: { label: "How it works" },
  news: { label: "Behind the news" },
  concept: { label: "Concept" },
  read: { label: "From my reading" },
  clip: { label: "Podcast clip" },
  numbers: { label: "Numbers" },
  list: { label: "List" },
  quiz: { label: "Interview question" },
  howto: { label: "AI and tools" },
  take: { label: "Thinking out loud" },
};
// What the morning writes, in separate runs so one slow model can't sink the day. The first one finds ideas and clips.
export const MORNING = [
  { scout: 1, clip: 5 },
  { learn: 3, news: 3, breakdown: 2, concept: 2, read: 1, howto: 1 },
  { learn: 3, breakdown: 2, news: 2, concept: 2, list: 1, take: 1, quiz: 1 },
  { learn: 2, breakdown: 3, news: 2, concept: 1, numbers: 1, read: 1, take: 1, quiz: 1 },
];
// "12 more", when he doesn't pick types. The last few are whatever he has posted least.
const REFRESH = { learn: 3, breakdown: 2, news: 2, concept: 1, read: 1, clip: 2 };
export const REFRESH_SIZE = 12;

// Older versions used other names for the types.
const OLD = { secondorder: "news", opinion: "take", explainer: "concept", consulting: "concept", company: "breakdown", casestudy: "breakdown", everyday: "take", ai: "howto", data: "numbers", engagement: "quiz", humor: "take", journey: "take", resources: "list" };
export const typeOf = (h) => (TYPES[h.type] ? h.type : TYPES[h.cat] ? h.cat : OLD[h.cat] || "take");

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
const daysAgo = (day, today) => Math.round((new Date(today) - new Date(day)) / 864e5);
export const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

// ---- are two headlines about the same thing? ----
const COMMON = new Set("india indian indias crore billion million lakh rupee raises raised raise funding fund funds round stake shares share stock market markets government centre company companies firm firms deal deals year years quarter month week today after over with from into this that than their more will says said plans plan launch launches launched list listing investors investor investment capital group limited business percent growth sales profit loss revenue india's global bank banks sector amid first second three why how what when your does".split(" "));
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
    if (!x?.headline || !x.link || notForX(`${x.headline} ${x.originalTitle || ""}`)) return;
    const s = { key: "s:" + x.link, id: x.id, sec, title: x.headline, summary: x.summary || "", why: x.why || "", watch: x.watch || "", importance: x.importance || 3, link: x.link, source: x.source, originalTitle: x.originalTitle || x.headline, ai: x.ai !== false };
    if (seen.some((o) => o.key === s.key || sameTopic(o.title, s.title))) return;
    seen.push(s);
  };
  const lists = [["business", ed.business], ["policy", ed.policy], ["global", ed.global], ["vc", ed.vc?.stories], ["pe", ed.pe?.stories], ["ai", ed.ai]];
  // interleave sections so the pool isn't all policy or all startups
  const max = Math.max(0, ...lists.map(([, l]) => l?.length || 0));
  for (let i = 0; i < max; i++) for (const [sec, l] of lists) add(l?.[i], sec);
  return seen;
}

// Ideas on his learning lists are written from there, with their own rotation, so the older topic bank leaves them alone.
const LISTED = new Set(LEARN.map((t) => t.wiki[0].toLowerCase()));

// ---- what's been done lately: used by the planner and shown on the page ----
export function mixReport(history, today) {
  const rows = Object.fromEntries(Object.keys(TYPES).map((k) => [k, { posted: 0, skipped: 0, last: null }]));
  for (const h of history || []) {
    if (!h.posted && !h.skipped) continue;
    const r = rows[typeOf(h)]; if (!r || daysAgo(h.pd || h.day, today) > 14) continue;
    if (h.posted) { r.posted++; const d = h.pd || h.day; if (!r.last || d > r.last) r.last = d; }
    if (h.skipped) r.skipped++;
  }
  const total = Object.values(rows).reduce((a, r) => a + r.posted, 0);
  // "Due next": not posted in the last 14 days first, then the least posted.
  const due = Object.keys(TYPES).sort((a, b) => rows[a].posted - rows[b].posted || (rows[a].last || "").localeCompare(rows[b].last || ""));
  return { rows, total, due };
}
/** What he turned down lately and why, in plain words for the writer. */
export const WHY = { basic: "too basic", topic: "not a topic I'd post about", ai: "sounds like AI", long: "too long", image: "bad image", wrong: "got something wrong" };
export function dislikes(history, today, n = 8) {
  return (history || []).filter((h) => h.skipped && daysAgo(h.pd || h.day, today) <= 30).slice(-n).map((h) => `"${h.title}" (${TYPES[typeOf(h)].label}): ${WHY[h.why] || "didn't like it"}`);
}

/** How many of each type a refresh writes. */
export function refreshMix(types, history, today, size = REFRESH_SIZE) {
  const mix = {};
  if (types?.length) { for (let i = 0; i < size; i++) { const t = types[i % types.length]; if (t === "clip" && (mix.clip || 0) >= 4) continue; mix[t] = (mix[t] || 0) + 1; } return mix; }
  Object.assign(mix, REFRESH);
  const m = mixReport(history, today), off = (t) => m.rows[t].skipped >= 4 && !m.rows[t].posted;
  for (const t of Object.keys(mix)) if (off(t)) delete mix[t];
  const rest = m.due.filter((t) => !REFRESH[t] && !off(t));
  let left = size - Object.values(mix).reduce((a, b) => a + b, 0);
  for (let i = 0; left > 0; i++, left--) { const t = rest[i % Math.max(1, rest.length)] || "breakdown"; mix[t] = (mix[t] || 0) + 1; }
  return mix;
}

// A story the scout didn't write a brief for still gets a proper question.
const NEWS_ANGLE = "Go one level below the headline: who pays for this, who gains, what everyone else in the industry now has to do, and the one thing to watch next.";

/**
 * planSlots({ mix, ed, history, briefs, today, salt }) -> [{ key, type, topic }]
 *   mix:    { breakdown: 3, news: 2, ... }            briefs: ideas from the scout, freshest first
 *   topic:  { key, title, angle, wiki, news, photo, shows, find, story?, dataset?, book? }
 */
export function planSlots({ mix, ed, history = [], briefs = [], today, salt = "", library = [], covered = {}, skip = [] }) {
  const last = {}, postedOn = {}, recent = [];
  for (const h of history) {
    if (!last[h.topic] || h.day > last[h.topic]) last[h.topic] = h.day;
    if (h.posted) postedOn[h.topic] = h.pd || h.day;
    if (daysAgo(h.day, today) <= (h.topic?.startsWith("s:") ? 3 : 45)) recent.push(h.title);
  }
  // The article a post is mainly based on is the surest sign that two topics are really one.
  const pagesDone = new Set([...history.filter((h) => h.pg && daysAgo(h.day, today) <= 45).map((h) => h.pg), ...library]), pageOf = (b) => (b.wiki?.[0] || "").toLowerCase();
  const taken = new Set(), titles = [];
  const clash = (t, own) => titles.some((x) => sameTopic(x, t)) || (!own && recent.some((x) => sameTopic(x, t)));
  const pool = storyPool(ed || {}), byLink = Object.fromEntries(pool.map((s) => [s.key, s]));
  const story = (s, b) => ({ key: s.key, title: b?.title || s.title, angle: b?.angle || NEWS_ANGLE, how: b?.how || "", wiki: b?.wiki || [], news: b?.news || "", photo: b?.photo || [], shows: b?.shows || "", find: s.title + " " + s.summary, story: s });

  const next = (type) => {
    if (type === "learn") return nextLearn({ history, today, salt, taken, covered, skip, clash: (t) => titles.some((x) => sameTopic(x, t)) });
    const free = (k) => !taken.has(k) && !(postedOn[k] && daysAgo(postedOn[k], today) < 150);
    if (type === "news" || type === "take") {
      const b = briefs.find((x) => x.type === type && x.story && byLink[x.story] && free(x.story) && !last[x.story] && !clash(byLink[x.story].title));
      if (b) return story(byLink[b.story], b);
      const s = pool.filter((x) => x.ai && free(x.key) && !last[x.key] && !clash(x.title)).sort((a, c) => c.importance - a.importance)[0];
      if (s) return story(s, null);
    }
    if (type === "numbers") {
      const d = DATASETS.filter((x) => free(x.key)).sort((a, c) => (last[a.key] || "").localeCompare(last[c.key] || "") || hash(today + salt + a.key) - hash(today + salt + c.key))[0];
      return d ? { key: d.key, title: d.title, angle: d.angle, wiki: d.wiki, dataset: d, photo: [], find: d.title } : null;
    }
    const b = briefs.find((x) => x.type === type && !x.story && free("b:" + slug(x.title)) && !last["b:" + slug(x.title)] && !clash(x.title) && !(pageOf(x) && pagesDone.has(pageOf(x))));
    const seed = SEEDS.filter((x) => x.type === type && !(["concept", "breakdown"].includes(type) && LISTED.has(pageOf(x))) && free(x.key) && !clash(x.title, true) && !(type !== "list" && !last[x.key] && pageOf(x) && pagesDone.has(pageOf(x)))).sort((a, c) => (last[a.key] || "").localeCompare(last[c.key] || "") || hash(today + salt + a.key) - hash(today + salt + c.key))[0];
    // Alternate between the scout's fresh ideas and the bank, so neither dries up. Seeds never used come first.
    const useBrief = b && (!seed || last[seed.key] || hash(today + salt + type + taken.size) % 2);
    if (useBrief) return { ...b, story: null, key: "b:" + slug(b.title), find: b.title };
    if (seed) return { ...seed, find: seed.title };
    return b ? { ...b, story: null, key: "b:" + slug(b.title), find: b.title } : null;
  };

  const slots = [];
  for (const [type, n] of Object.entries(mix)) {
    if (type === "clip" || !TYPES[type]) continue;
    for (let i = 0; i < n; i++) {
      const topic = next(type);
      if (!topic) break;
      taken.add(topic.key); titles.push(topic.title); if (pageOf(topic) && !topic.story) pagesDone.add(pageOf(topic));
      slots.push({ key: "", type, topic });
    }
  }
  // Shuffle so neighbouring drafts are different types, then name the slots.
  const by = {}; slots.forEach((s) => (by[s.type] ||= []).push(s));
  const lists = Object.values(by).sort((a, b) => b.length - a.length || hash(salt + a[0].type) - hash(salt + b[0].type)), out = [];
  for (let i = 0; out.length < slots.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  out.forEach((s, i) => (s.key = "P" + (i + 1)));
  return out;
}
