// How X Studio learns from him. It never guesses: everything here comes from comparing a draft with what he really posted.
//   1. collect: his final wording, from edits made on the page, from "paste my version", or from his X page copied in one go
//   2. compare: what he cut, what he added, how much of the draft survived
//   3. learn:   a free model turns the differences into short rules (each one tied to the posts it was seen in), and code
//               counts the habits that can be counted (emoji, how part 1 ends, which kinds of post he picks)
//   4. use:     the writer gets the rules, his latest before-and-after pairs and his own posts as the standard; the second
//               reader checks new drafts against the same rules
// He sees every rule on the page and can switch it off or add his own.
import { readJSON, updateJSON } from "./store.mjs";
import { generateJSON } from "./llm.mjs";
import { adviceFlags } from "./xdata.mjs";
import { emojiCount } from "../public/xlen.js";
import { shelf } from "./shelf.mjs";

const FILE = "xstudio/learn.json";
const MAX = { pairs: 90, own: 40, rules: 12 };
export const emptyLearn = () => ({ v: 1, pairs: [], own: [], rules: [], seeded: 0, fresh: 0, learnedAt: null, imported: null });
const clean = (t) => String(t || "").replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / 864e5);

/** What was already known when this was built (kept in the encrypted library, never in this public repo). */
export function withSeed(l0) {
  const l = { ...emptyLearn(), ...(l0 || {}) }, s = shelf().learn;
  if (!s || l.seeded >= s.v) return l;
  let out = l;
  for (const p of s.pairs || []) if (!out.pairs.some((x) => x.id === p.id)) out = addPair(out, p);
  out = { ...out, own: [...out.own, ...(s.own || []).filter((o) => !out.own.some((x) => same(x.t, o.t)))], rules: [...(s.rules || []).filter((r) => !out.rules.some((x) => alike(x.t, r.t))), ...out.rules].slice(0, MAX.rules), seeded: s.v, fresh: l.fresh, learnedAt: out.learnedAt || s.at || null };
  return out;
}
export const readLearn = async (opts) => withSeed(await readJSON(FILE, opts).catch(() => null));
const change = (fn) => updateJSON(FILE, (cur) => { const out = fn(withSeed(cur)); return out === undefined ? undefined : out; }).then((r) => withSeed(r.value));

// ───────────── comparing ─────────────
const words = (t) => String(t || "").toLowerCase().replace(/[“”"'’]/g, "").match(/[\p{L}\p{N}₹$%.]+/gu)?.map((w) => w.replace(/\.+$/, "")).filter(Boolean) || [];
const pairsOf = (w) => new Set(w.slice(0, -1).map((x, i) => x + " " + w[i + 1]));
/** How much of the shorter text is in the longer one, 0 to 1. */
export function overlap(a, b) {
  const A = pairsOf(words(a)), B = pairsOf(words(b)), [s, l] = A.size <= B.size ? [A, B] : [B, A];
  if (s.size < 4) return 0;
  let n = 0; for (const x of s) if (l.has(x)) n++;
  return n / s.size;
}
const same = (a, b) => words(a).join(" ") === words(b).join(" ");
const alike = (a, b) => { const A = new Set(words(a).filter((w) => w.length > 3)), B = new Set(words(b).filter((w) => w.length > 3)); let n = 0; for (const w of A) if (B.has(w)) n++; return n / Math.max(1, Math.min(A.size, B.size)) >= 0.6; };
const bare = (parts) => parts.join("\n").replace(/[\s.,]+/g, " ").trim();
/** Share of the words he changed, 0 (posted as written) to 1 (nothing left). A swapped emoji or word still counts as a change. */
export const changed = (before, after) => (bare(before) === bare(after) ? 0 : Math.max(0.03, wordChange(before, after)));
function wordChange(before, after) {
  const a = words(before.join(" ")).slice(0, 400), b = words(after.join(" ")).slice(0, 400); if (!a.length || !b.length) return 1;
  let prev = new Uint16Array(b.length + 1);
  for (const x of a) { const row = new Uint16Array(b.length + 1); for (let j = 0; j < b.length; j++) row[j + 1] = x === b[j] ? prev[j] + 1 : Math.max(prev[j + 1], row[j]); prev = row; }
  return Math.round((1 - (2 * prev[b.length]) / (a.length + b.length)) * 100) / 100;
}
const lines = (parts) => parts.flatMap((p) => p.split(/\n+|(?<=[.!?])\s+(?=[\p{Lu}₹$"“\d])/u)).map((s) => s.trim()).filter((s) => words(s).length);
const near = (s, list) => { const A = new Set(words(s)); return Math.max(0, ...list.map((t) => { const B = new Set(words(t)); let n = 0; for (const w of A) if (B.has(w)) n++; return n / A.size; })); };
/** Sentences he took out and lines he put in. */
export function difference(before, after) {
  const a = lines(before), b = lines(after);
  return { cut: a.filter((s) => near(s, b) < 0.5).slice(0, 8), added: b.filter((s) => near(s, a) < 0.6).slice(0, 8) };
}

function addPair(l, p) {
  const before = (p.before || []).map(clean).filter(Boolean), after = (p.after || []).map(clean).filter(Boolean); if (!before.length || !after.length) return l;
  const old = l.pairs.find((x) => x.id === p.id);
  if (old && old.src === "x" && p.src === "page") return l; // what is really on X beats what was typed here
  if (old && old.after.length > after.length && p.partial) return l; // X hides the middle of long threads
  if (old && old.after.length === after.length && old.after.every((t, i) => same(t, after[i]))) return l;
  const ch = changed(before, after), pair = { id: p.id, day: p.day, type: p.type, title: String(p.title || "").slice(0, 90), before, after, ch, src: p.src || "x", ...(p.partial ? { partial: 1 } : {}) };
  return { ...l, pairs: [pair, ...l.pairs.filter((x) => x.id !== p.id)].sort((a, b) => b.day.localeCompare(a.day)).slice(0, MAX.pairs), fresh: (l.fresh || 0) + (ch > 0.02 ? 1 : 0) };
}

// ───────────── reading a copied X page ─────────────
const MONTH = "Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec";
const WHEN = new RegExp(`^(?:now|\\d{1,2}\\s?[smhd]|(?:${MONTH})[a-z]* \\d{1,2}(?:, \\d{4})?|\\d{1,2} (?:${MONTH})[a-z]*(?: \\d{4})?)$`);
const STAMP = new RegExp(`^\\d{1,2}:\\d{2}(?:\\s?[AP]M)? · (.+?)(?: · .*)?$`);
const END = /^(?:who to follow|you might like|what.s happening|trending now|terms(?: of service)?|discover more|relevant people|show (?:more|this thread)|see .+ full profile|show replies|post your reply|©)/i;
/** Which day "9h", "Dec 22" or "Dec 22, 2025" means, in India. */
export function dayOf(t, now = Date.now()) {
  const ist = (ms) => new Date(ms + 5.5 * 36e5).toISOString().slice(0, 10), m = String(t).match(/^(\d+)\s?([smhd])$/);
  if (m) return ist(now - Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2]]);
  const d = String(t).match(new RegExp(`(?:(${MONTH})[a-z]* (\\d{1,2})|(\\d{1,2}) (${MONTH})[a-z]*)(?:,? (\\d{4}))?`)); if (!d) return ist(now);
  const mon = String(MONTH.split("|").indexOf(d[1] || d[4]) + 1).padStart(2, "0"), dd = String(d[2] || d[3]).padStart(2, "0"), today = ist(now), y = d[5] || (`${today.slice(0, 4)}-${mon}-${dd}` > today ? String(Number(today.slice(0, 4)) - 1) : today.slice(0, 4));
  return `${y}-${mon}-${dd}`;
}
/** Everything selected and copied from an X page -> his posts in the order they appear: [{ text, day }]. */
export function parseX(raw, handle = "", now = Date.now()) {
  const L = String(raw || "").replace(/\r/g, "").replace(/\u00a0/g, " ").split("\n").map((s) => s.trim()), at = [];
  for (let i = 0; i < L.length; i++) {
    const h = L[i].match(/^@(\w{1,15})(?:\s*·\s*(.+))?$/); if (!h) continue;
    let k = i + 1, when = h[2] && WHEN.test(h[2]) ? h[2] : ""; while (k < L.length && k <= i + 3 && !when && (L[k] === "" || L[k] === "·")) k++;
    if (!when && WHEN.test(L[k] || "")) { when = L[k]; k++; }
    let name = i - 1; while (name > 0 && L[name] === "") name--;
    let up = name - 1; while (up > 0 && L[up] === "") up--;
    at.push({ h: h[1].toLowerCase(), from: when ? k : i + 1, start: name, when, pinned: /^pinned$/i.test(L[up] || "") });
  }
  const want = String(handle || "").replace(/^@/, "").toLowerCase(), tally = {}; at.filter((x) => x.when).forEach((x) => (tally[x.h] = (tally[x.h] || 0) + 1));
  const me = want && at.some((x) => x.h === want) ? want : Object.entries(tally).sort((a, b) => b[1] - a[1])[0]?.[0] || at[0]?.h, out = [];
  at.forEach((x, n) => {
    if (x.h !== me || x.pinned) return;
    const stop = at[n + 1]?.start ?? L.length, body = []; let when = x.when;
    for (let i = x.from; i < stop; i++) { const st = L[i].match(STAMP); if (st) { when ||= st[1]; break; } if (END.test(L[i])) break; body.push(L[i]); }
    if (!when) return; // the profile header, not a post
    while (body.length && (body.at(-1) === "" || /^[\d.,]+[KM]?$/.test(body.at(-1)) || /^(?:pinned|views?|replying to.*|quote|.{1,40} reposted)$/i.test(body.at(-1)))) body.pop();
    const text = clean(body.join("\n")); if (text && !/^replying to\b/i.test(text)) out.push({ text, day: dayOf(when, now) });
  });
  return { me, posts: out };
}
/** Puts each pasted post next to the draft it came from. drafts: [{ id, type, title, parts, day }] */
export function matchDrafts(posts, drafts) {
  const hit = posts.map((p) => { let best = null; for (const d of drafts) d.parts.forEach((t, i) => { const s = overlap(p.text, t); if (s >= 0.34 && (!best || s > best.s)) best = { d, i, s }; }); return best; });
  const by = new Map(), own = [];
  posts.forEach((p, n) => {
    const h = hit[n], before = hit.slice(0, n).findLast((x) => x), after = hit.slice(n + 1).find((x) => x);
    const d = h?.d || (before && after && before.d === after.d && before.i < after.i ? before.d : null); // a part he added in the middle of a thread
    if (!d) { own.push(p); return; }
    if (!by.has(d.id)) by.set(d.id, { d, parts: [] }); const g = by.get(d.id); if (!g.parts.some((x) => same(x.text, p.text))) g.parts.push({ ...p, i: h ? h.i : before.i + 0.5 });
  });
  const found = [...by.values()].map(({ d, parts }) => {
    parts.sort((a, b) => a.i - b.i); const after = parts.map((x) => x.text), last = Math.max(...parts.map((x) => Math.floor(x.i)));
    // A later part with no trace at all may simply be hidden by X, so it isn't counted as something he cut.
    let end = last; d.parts.forEach((t, i) => { if (i > last && Math.max(...after.map((a) => near(t, [a]))) >= 0.45) end = i; });
    const missing = end < d.parts.length - 1;
    return { id: d.id, type: d.type, title: d.title, day: parts.map((x) => x.day).sort()[0], before: d.parts.slice(0, missing ? end + 1 : undefined), after, ...(missing ? { partial: 1 } : {}) };
  });
  return { found, own: own.filter((p) => words(p.text).length >= 9) };
}
/** One post pasted by hand for a known draft: put the paragraphs back into parts. */
export function splitLike(text, before) {
  const t = clean(text), x = parseX(t); if (x.posts.length) return x.posts.map((p) => p.text);
  const cut = t.split(/\n\s*~\s*\n/).map(clean).filter(Boolean); if (cut.length > 1 || before.length === 1) return cut;
  const out = [[]]; let cur = 0;
  for (const p of t.split(/\n{2,}/)) { let best = cur, s0 = 0; for (let i = cur; i < before.length; i++) { const s = near(p, before[i].split(/\n{2,}/)); if (s > s0 + 0.05 && s >= 0.5) { s0 = s; best = i; } } if (best > cur) { cur = best; out.push([]); } out.at(-1).push(p); }
  return out.map((l) => l.join("\n\n")).filter(Boolean);
}

// ───────────── saving what he posted ─────────────
const okParts = (a) => (Array.isArray(a) ? a : []).map((x) => clean(String(x).slice(0, 1200))).filter(Boolean).slice(0, 8);
/** items: [{ id, day, type, title, before, after, src, partial }], own: [{ text, day }] -> the updated file */
export async function saveFinals({ items = [], own = [], imported = null }) {
  let added = 0, edited = 0, fresh = [];
  const l = await change((cur) => {
    added = 0; edited = 0; fresh = []; let l = cur;
    for (const x of items) { const n = addPair(l, { ...x, before: okParts(x.before), after: okParts(x.after) }); if (n !== l) { added++; const p = n.pairs.find((y) => y.id === x.id); if (p.ch > 0.02) edited++; fresh.push(p); } l = n; }
    const mine = own.filter((o) => !l.own.some((x) => overlap(x.t, o.text) > 0.7 || same(x.t, o.text)) && !l.pairs.some((p) => p.after.some((t) => overlap(t, o.text) > 0.7))).map((o) => ({ t: clean(o.text).slice(0, 700), day: o.day }));
    if (mine.length) l = { ...l, own: [...mine, ...l.own].sort((a, b) => (b.day || "").localeCompare(a.day || "")).slice(0, MAX.own), fresh: (l.fresh || 0) + (mine.length > 1 ? 1 : 0) };
    if (imported) l = { ...l, imported };
    return l === cur ? undefined : l;
  });
  return { learn: l, added, edited, fresh };
}
export async function editRule({ op, id, text }) {
  const t = clean(text).replace(/\n+/g, " ").slice(0, 200);
  if (op === "add" && (t.length < 8 || adviceFlags(t).length)) return null;
  return change((l) => {
    if (op === "add") return { ...l, rules: [{ id: "r" + Date.now().toString(36), t, by: "him", seen: [], at: new Date().toISOString() }, ...l.rules].slice(0, MAX.rules + 4) };
    if (!l.rules.some((r) => r.id === id)) return undefined;
    if (op === "remove") return { ...l, rules: l.rules.filter((r) => r.id !== id) };
    return { ...l, rules: l.rules.map((r) => (r.id === id ? { ...r, off: op === "off" ? 1 : undefined } : r)) };
  });
}

// ───────────── what the numbers say ─────────────
const bridge = (t) => { const s = String(t || "").trim().split("\n").filter(Boolean).at(-1) || ""; return /[:?]\s*\p{Extended_Pictographic}?$/u.test(s) ? s : ""; };
/** Habits that can simply be counted. Pulled towards a middle value while there are few posts to go on. */
export function habits(l) {
  const own = l.own.filter((o) => (o.day || "") >= "2026"), posts = [...l.pairs.map((p) => p.after), ...own.map((o) => [o.t])].slice(0, 40), threads = l.pairs.filter((p) => p.after.length > 1 && p.type !== "quiz").slice(0, 25);
  const mix = (k, n, base, w = 8) => (k + base * w) / (n + w), emoji = posts.map((p) => emojiCount(p.join(" "))), recent = l.pairs.slice(0, 5), older = l.pairs.slice(5, 20), avg = (a) => (a.length ? a.reduce((s, p) => s + p.ch, 0) / a.length : null);
  const series = l.pairs.map((p) => { const m = p.after[0].match(/^(.{6,70}?):?\s*\n?\s*(Day|Part|Lesson|Week|#)\s*(\d{1,3})\s*(\/\s*\w+)?\s*(?:\n|$)/i); return m && { head: m[1].trim(), word: m[2], n: Number(m[3]), of: (m[4] || "").replace(/\s/g, ""), type: p.type, day: p.day }; }).filter(Boolean).sort((a, b) => b.n - a.n)[0] || null;
  return {
    n: l.pairs.length, emoji: mix(emoji.filter(Boolean).length, emoji.length, 0.17, 12), emojiMax: Math.min(3, Math.max(1, ...emoji.slice(0, 15))),
    bridge: threads.length ? mix(threads.filter((p) => bridge(p.after[0])).length, threads.length, 0.3, 3) : 0.3, bridges: threads.map((p) => bridge(p.after[0])).filter(Boolean).slice(0, 5),
    change: avg(l.pairs.slice(0, 20)), recent: avg(recent), older: older.length >= 3 ? avg(older) : null, asIs: l.pairs.filter((p) => p.ch <= 0.02).length, series,
  };
}
/** What he wrote himself: used to allow phrases the style checks would otherwise flag. */
export const hisWords = (l) => [...l.pairs.flatMap((p) => (p.ch > 0.02 ? difference(p.before, p.after).added : [])), ...l.own.map((o) => o.t)].join("\n");

/** Which kinds of post he picks, next to how many he was offered. Used to lean the daily mix towards them. */
export function tuneMix(mix, history, today, floor = { learn: 2, news: 1, breakdown: 1 }) {
  const seen = {}, got = {}; let total = 0;
  for (const h of history) { const age = daysBetween(h.pd || h.day, today); if (age > 30 || age < 0) continue; if (!h.id?.startsWith("lib:")) seen[h.type] = (seen[h.type] || 0) + 1; if (h.posted) { got[h.type] = (got[h.type] || 0) + 1; total++; } }
  if (total < 6) return mix;
  const rate = (t) => ((got[t] || 0) + 1) / ((seen[t] || 0) + 9), out = { ...mix }, types = Object.keys(mix).filter((t) => !["scout", "clip"].includes(t));
  for (let i = 0; i < (total >= 15 ? 2 : 1); i++) { // gently at first: a few posts aren't a pattern yet
    const from = types.filter((t) => out[t] > (floor[t] ?? 0) && (seen[t] || 0) >= 10).sort((a, b) => rate(a) - rate(b))[0], to = types.filter((t) => !["news", "numbers", "take"].includes(t) && out[t] < 5).sort((a, b) => rate(b) - rate(a))[0];
    if (!from || !to || from === to || rate(to) < rate(from) * 1.6) break;
    out[from]--; out[to]++; if (!out[from]) delete out[from];
  }
  return out;
}

// ───────────── turning differences into rules ─────────────
const RULES = { type: "OBJECT", properties: { rules: { type: "ARRAY", items: { type: "OBJECT", properties: { rule: { type: "STRING", description: "One instruction to a writer, max 28 words, in plain words. About style and structure, never about one topic" }, seen: { type: "ARRAY", items: { type: "STRING" }, description: "keys of the posts that show it, e.g. E1, E4" }, from: { type: "STRING", description: "the key of the old rule this one continues, e.g. R2, or empty if it's new" }, example: { type: "STRING", description: "words he added that show it, copied from WHAT HE POSTED, max 12 words, or empty" } }, required: ["rule", "seen", "from"] } }, drop: { type: "ARRAY", items: { type: "STRING" }, description: "keys of old rules that newer posts clearly contradict, usually empty" } }, required: ["rules"] };
const showPair = (p, k) => { const d = difference(p.before, p.after); return `### ${k} (${p.type}${p.partial ? ", the end of the thread isn't visible, so don't conclude anything from its ending" : ""})\nDRAFT:\n${p.before.join("\n~\n")}\n\nWHAT HE POSTED:\n${p.after.join("\n~\n")}\n${d.cut.length ? `\nCUT: ${d.cut.map((x) => `"${x}"`).join(" | ")}` : ""}${d.added.length ? `\nADDED: ${d.added.map((x) => `"${x}"`).join(" | ")}` : ""}`; };
/** Reads the latest edits and rewrites the rules. Light models are enough, so this costs none of the good allowance. */
export async function learnNow({ usage, deadline = Date.now() + 90000, log = () => {} }) {
  const l = await readLearn(), edited = l.pairs.filter((p) => p.ch > 0.02).slice(0, 12); if (!edited.length) return { status: "nothing" };
  const mine = l.rules.filter((r) => r.by === "him"), off = l.rules.filter((r) => r.off), cur = l.rules.filter((r) => r.by !== "him" && !r.off), key = Object.fromEntries(edited.map((p, i) => ["E" + (i + 1), p.id])), back = Object.fromEntries(Object.entries(key).map(([k, v]) => [v, k]));
  const prompt = `A writer drafts X posts for someone. He edits them before he posts. Work out what he keeps changing, so the next drafts need no edits.

${edited.map((p, i) => showPair(p, "E" + (i + 1))).join("\n\n")}
${l.own.length ? `\nPOSTS HE WROTE WITHOUT A DRAFT, for his natural style:\n${l.own.slice(0, 6).map((o) => `"""${o.t}"""`).join("\n")}\n` : ""}
RULES SO FAR
${cur.map((r, i) => `R${i + 1}. ${r.t} (seen in ${r.seen.map((id) => back[id]).filter(Boolean).join(", ") || "older posts"})`).join("\n") || "(none)"}
${mine.length ? `\nHE WROTE THESE RULES HIMSELF, don't repeat them:\n${mine.map((r) => "- " + r.t).join("\n")}\n` : ""}${off.length ? `\nHE SWITCHED THESE OFF, never bring them back in any form:\n${off.map((r) => "- " + r.t).join("\n")}\n` : ""}
Return the rules as they should be now, most useful first, at most 9:
- For a rule that still holds, return it with its key in "from" and every post that shows it in "seen". Change the wording only if a new post shows it more clearly. If the posts clearly contradict an old rule, put its key in "drop".
- Before you add a rule, check that no old one already says the same thing in other words.
- Add a rule only for something he did himself (cut, added, moved, reworded), best if it shows in two or more posts.
- Say what to do, not what he is like. "End part 1 on an unfinished line that leads into part 2" is a rule. "He is engaging" isn't.
- Never turn a typing slip, a missing full stop or a spelling mistake into a rule. Nothing about topics, facts or one company.`;
  const r = await generateJSON({ tier: "judge", freeOnly: true, wide: true, usage, deadline, stepMs: 45000, maxTokens: 4000, temperature: 0.3, system: "You study how one person edits text. You are precise, and you only claim what the examples show.", prompt, schema: RULES }).catch((e) => { log("learning: " + e.message); return null; });
  if (!r) return { status: "failed" };
  const now = new Date().toISOString(), next = [], posted = edited.map((p) => p.after.join("\n").toLowerCase()), ruleOf = (k) => cur[Number(String(k || "").match(/^R(\d+)/i)?.[1]) - 1], drop = new Set((r.json.drop || []).map(ruleOf).filter(Boolean).map((y) => y.id));
  for (const x of r.json.rules || []) {
    const t = clean(x.rule).replace(/\n+/g, " ").replace(/\s*[—–]\s*/g, ", ").slice(0, 220), seen = [...new Set((x.seen || []).map((k) => key[String(k).toUpperCase().match(/E\d+/)?.[0]]).filter(Boolean))];
    if (t.length < 15 || !seen.length || adviceFlags(t).length || next.some((y) => alike(y.t, t)) || [...mine, ...off].some((y) => alike(y.t, t))) continue;
    const old = ruleOf(x.from) || cur.find((y) => alike(y.t, t)), eg = clean(x.example).split("\n")[0].slice(0, 90); if (old && (next.some((y) => y.id === old.id) || drop.has(old.id))) continue;
    // Same rule, no new proof: the wording stays, so the list on the page doesn't keep changing for no reason.
    const same0 = old && !seen.some((id) => !old.seen.includes(id)), words0 = same0 ? { t: old.t, ...(old.eg ? { eg: old.eg } : {}) } : { t, ...(eg.length > 3 && posted.some((q) => q.includes(eg.toLowerCase())) ? { eg } : old?.eg ? { eg: old.eg } : {}) };
    next.push({ id: old?.id || "r" + Date.now().toString(36) + next.length, ...words0, by: "ai", seen: [...new Set([...seen, ...(old?.seen || [])])].slice(0, 12), at: old?.at || now });
  }
  // What it didn't mention stays. Only a clear contradiction removes a rule.
  if (!next.length && cur.length) return { status: "failed" };
  next.push(...cur.filter((y) => !drop.has(y.id) && !next.some((z) => z.id === y.id)));
  let fresh = [];
  const out = await change((c) => { const known = c.rules.filter((y) => y.by === "him" || y.off); fresh = next.filter((y) => !c.rules.some((z) => z.id === y.id || alike(z.t, y.t))); return { ...c, rules: [...known, ...next.slice(0, 10)].slice(0, MAX.rules + 4), fresh: 0, learnedAt: now }; });
  return { status: "ok", learn: out, added: fresh.map((y) => y.t), model: r.model };
}

// ───────────── what the writer is told ─────────────
export const activeRules = (l) => l.rules.filter((r) => !r.off).sort((a, b) => (b.by === "him") - (a.by === "him") || b.seen.length - a.seen.length);
/** Text for the writer's prompt. types: the kinds of post in this batch, so the closest examples are shown. */
export function digest(l, types = []) {
  const rules = activeRules(l); if (!rules.length && !l.pairs.length) return "";
  const edited = l.pairs.filter((p) => p.ch > 0.02), pick = [...edited.filter((p) => types.includes(p.type)), ...edited].filter((p, i, a) => a.findIndex((x) => x.id === p.id) === i).slice(0, 3), own = l.own.filter((o) => (o.day || "") >= "2026").slice(0, 4), asIs = l.pairs.filter((p) => p.ch <= 0.02).slice(0, 2);
  return `HOW HE EDITS DRAFTS BEFORE HE POSTS THEM. Learned from what he really posted. Where this differs from the general notes, this wins. Write the version he'd post without touching it.
${rules.map((r) => `- ${r.t}${r.eg ? ` (his words: "${r.eg}")` : ""}`).join("\n")}
Apply what fits each post. Don't put every rule into every post, never reuse his exact lines, and don't copy his typing slips.
${pick.length ? `\nBEFORE AND AFTER ("~" separates parts):\n${pick.map((p) => `[draft]\n${p.before.join("\n~\n")}\n[what he posted]\n${p.after.join("\n~\n")}`).join("\n\n")}\n` : ""}${asIs.length ? `\nPOSTED EXACTLY AS WRITTEN, so this is right already:\n${asIs.map((p) => p.after.join("\n~\n")).join("\n\n")}\n` : ""}${own.length ? `\nPOSTS HE PUT UP WITHOUT ONE OF THESE DRAFTS:\n${own.map((o) => o.t).join("\n\n")}\n` : ""}`;
}
/** For the page. */
export function publicLearn(l) {
  const h = habits(l);
  return { n: l.pairs.length, asIs: h.asIs, change: h.change, recent: h.recent, older: h.older, learnedAt: l.learnedAt, imported: l.imported, fresh: l.fresh || 0, rules: [...activeRules(l), ...l.rules.filter((r) => r.off)].map((r) => ({ id: r.id, t: r.t, n: r.seen.length, by: r.by, eg: r.eg, off: r.off })), pairs: l.pairs.slice(0, 8).map((p) => ({ id: p.id, day: p.day, title: p.title, ch: p.ch, before: p.before, after: p.after, ...(p.partial ? { partial: 1 } : {}) })) };
}
/** His own posts from the past week, as material for a "what I learned this week" list. */
export const weekOf = (l, today) => l.pairs.filter((p) => { const d = daysBetween(p.day, today); return d >= 0 && d <= 7 && p.type !== "take"; });
