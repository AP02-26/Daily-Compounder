// Finds moments in recent podcasts worth posting: which episode, the exact start and end, who says what, and the post.
//   1. YouTube's public feeds list each show's recent episodes, with the chapter times most shows put in the description
//   2. a fast model picks the most promising chapters
//   3. Gemini listens to just that chapter (YouTube links are free to analyse) and returns the exact seconds and words
//   4. the writer turns each moment into a finished post
// The video itself is never downloaded: he records the clip himself from the link.
import { XMLParser } from "fast-xml-parser";
import { PODCASTS } from "../config/podcasts.mjs";
import { generateJSON } from "./llm.mjs";
import { cleanText } from "./feeds.mjs";
import { adviceFlags } from "./xdata.mjs";
import { SYSTEM, examplesFor, postsFrom, tidy, review, tells } from "./xwrite.mjs";
import { digest, habits, hisWords } from "./xlearn.mjs";
import { xlen } from "../public/xlen.js";

const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
export const secs = (t) => String(t).split(":").map(Number).reduce((a, b) => a * 60 + b, 0);
export const clock = (s) => { s = Math.round(s); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
export const MAX_CLIP = 138; // X allows 2 min 20 s on a free account

// "12:47 What a VC really does" lines from a video description
export function chapters(desc) {
  const out = [];
  for (const line of String(desc || "").split("\n")) {
    const m = line.match(/^\W*\(?((?:\d{1,2}:)?\d{1,2}:\d{2})\)?\s*(?:[-–—:|]\s*(?:(?:\d{1,2}:)?\d{1,2}:\d{2})?)?\s*(.{3,120})$/); if (!m) continue;
    const at = secs(m[1]); if (out.length && at <= out.at(-1).at) continue;
    out.push({ at, title: cleanText(m[2], 100) });
  }
  return out.length >= 3 ? out.map((c, i) => ({ ...c, end: out[i + 1]?.at || c.at + 480 })) : [];
}
// The part of a description that says who is talking, without links and adverts.
export const peopleOf = (d) => String(d || "").split("\n").filter((l) => l.trim().length > 3 && !/https?:|@\w|subscribe|follow|sponsor|\b\d{1,2}:\d{2}\b|disclaimer|#\w/i.test(l)).join("\n").slice(0, 1100);
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", processEntities: true, htmlEntities: false });
export async function episodes(show) {
  try {
    const r = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${show.id}`, { headers: { "user-agent": BROWSER }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) return [];
    const list = [].concat(parser.parse(await r.text())?.feed?.entry || []);
    return list.map((e) => { const g = e["media:group"] || {}; return { v: String(e["yt:videoId"] || ""), title: cleanText(String(e.title || ""), 160), link: e.link?.["@href"] || "", day: String(e.published || "").slice(0, 10), views: Number(g["media:community"]?.["media:statistics"]?.["@views"] || 0), desc: String(g["media:description"] || ""), show: show.name, group: show.group }; })
      .filter((e) => /^[\w-]{11}$/.test(e.v) && !/\/shorts\//.test(e.link) && !/#shorts|\btrailer\b|\bteaser\b|\blive\b.*\btrading\b|promo\b/i.test(e.title));
  } catch { return []; }
}
const OFF = /\b(stocks? to (?:buy|watch)|multibagger|intraday|trading (?:setup|strategy)|market (?:wrap|outlook)|nifty (?:prediction|levels)|astrolog|murder|crime|ghost|horror|porn|sex(?:ual)?|weight loss|testosterone|gurudev|spiritual)\b/i;

// Said out loud in the clip itself: health claims and where to put your money aren't his to pass on.
const NOT_HIS = /\b(?:diabet\w+|cancer|cholesterol|insulin|blood (?:sugar|pressure)|hormon\w+|supplements?|fasting|depress(?:ion|ed)|therap(?:y|ist)|remission|symptoms?|dosage|asset allocation|mutual funds?|home bias|(?:your|personal|retail) portfolio|(?:stock|equity|indian|us|american|chinese|korean|japanese|emerging) markets? (?:was|were|is|are|has|have|rose|fell|gained|returned|delivered|went)\b[^.?!]{0,40}\d+(?:\.\d+)?\s?%)/i;
export const offTopic = (t) => NOT_HIS.test(t) || adviceFlags(t).length > 0;
/** Recent, unused episodes with chapters, spread over many shows. */
export async function findEpisodes({ used = new Set(), today, salt = "", shows = 15, maxAge = 60 }) {
  const rank = [...PODCASTS].sort((a, b) => hash(today + salt + a.id) - hash(today + salt + b.id));
  const pick = [...rank.filter((s) => s.group === "india").slice(0, Math.ceil(shows * 0.45)), ...rank.filter((s) => s.group !== "india").slice(0, Math.floor(shows * 0.55))];
  const got = (await Promise.all(pick.map(episodes))).flat();
  const old = new Date(new Date(today) - maxAge * 864e5).toISOString().slice(0, 10);
  const list = got.map((e) => ({ ...e, ch: chapters(e.desc) })).filter((e) => e.ch.length && e.day >= old && !used.has(e.v) && !OFF.test(e.title));
  const per = {};
  return list.sort((a, b) => b.day.localeCompare(a.day)).filter((e) => (per[e.show] = (per[e.show] || 0) + 1) <= 3);
}

const INT = { type: "INTEGER" }, STR = { type: "STRING" };
async function pickChapters(eps, n, { usage, deadline, steer, avoid }) {
  const prompt = `Pick the ${n} chapters most likely to contain a short, surprising, useful moment for someone curious about business, startups, investing as a craft, economics, strategy or how companies are built.

Avoid: politics, religion, health, celebrity gossip, stock tips, intros, sponsor reads and general chit-chat. Use each episode once and spread across shows. Prefer at least one Indian show if there is a good one.${steer ? ` He'd like something on: "${steer}".` : ""}${avoid?.length ? `\nTopics he already has: ${avoid.join("; ")}` : ""}

${eps.map((e, i) => `E${i + 1} [${e.show}] ${e.title} (${e.day})\n${e.ch.slice(0, 26).map((c, k) => `  ${k + 1}. ${clock(c.at)} ${c.title}`).join("\n")}`).join("\n")}`;
  const r = await generateJSON({ tier: "fast", freeOnly: true, usage, deadline, maxTokens: 3000, temperature: 0.5, system: "You cut clips for a thoughtful business account. You know which chapters turn into a good 60-second clip.", prompt,
    schema: { type: "OBJECT", properties: { picks: { type: "ARRAY", items: { type: "OBJECT", properties: { episode: INT, chapter: INT, why: STR }, required: ["episode", "chapter"] } } }, required: ["picks"] } });
  const seen = new Set(), out = [];
  for (const p of r.json.picks || []) { const e = eps[p.episode - 1], c = e?.ch[p.chapter - 1]; if (!c || seen.has(e.v)) continue; seen.add(e.v); out.push({ e, c }); }
  return out;
}
/** Listens to part of a public YouTube video and returns the best moment in it, or null. */
export async function listen({ v, from, to, about = "", people = "", usage, deadline }) {
  from = Math.max(0, Math.floor(from)); to = Math.ceil(to);
  const r = await generateJSON({
    tier: "listen", freeOnly: true, wide: true, usage, deadline, maxTokens: 6000, temperature: 0.2, lowRes: true, stepMs: 100000,
    system: "You are a careful podcast editor. Times and words must be exact, because someone will cut the clip from them.",
    parts: [{ file_data: { file_uri: `https://www.youtube.com/watch?v=${v}` }, video_metadata: { start_offset: `${from}s`, end_offset: `${to}s`, fps: 0.1 } },
      { text: `This is ${clock(from)} to ${clock(to)} of a longer video${about ? ` (${about})` : ""}.${people ? ` From its description, for names only:\n"""\n${people}\n"""\n` : ""} Find the ONE stretch of 30 to 130 seconds that would make the best clip on its own. It needs a claim AND the reason or story behind it: someone explains how something really works, tells what happened and what it cost, or disagrees with common advice and says why. Clean start and end, never mid-sentence. It must make sense to someone who hasn't heard the rest.
Not good enough: anything about health or medicine, where to invest or how a market did, only a question, compliments, someone describing their feelings or pride, definitions everyone knows, jokes, plans.
Give start and end as times in the full video (between ${clock(from)} and ${clock(to)}), as H:MM:SS or M:SS. quote: the strongest 1-3 sentences from inside that stretch, word for word but without "um", "uh" and repeated words. speaker: a full name only if it is said, shown on screen, or in the title or description, and add who they are; if you are not sure who is talking, write "the guest" or "the host". Never guess a name. gist: the claim, the reasoning, and every example, number and name they give, in 3-5 plain sentences, only from what is said. score 1-10: how likely a smart stranger is to stop scrolling and learn something (most stretches are a 4; 8 or more is rare). Set good to false if nothing is worth posting, or if it is an advert, a stock tip or politics.` }],
    schema: { type: "OBJECT", properties: { good: { type: "BOOLEAN" }, score: INT, start: STR, end: STR, speaker: STR, quote: STR, gist: STR }, required: ["good", "score", "start", "end", "speaker", "quote", "gist"] },
  });
  const j = r.json, a = secs(j.start), b = secs(j.end);
  // Some answers count from the start of the segment instead of the whole video.
  const [s, e] = a >= from - 2 && b <= to + 2 ? [a, b] : a + from >= from && b + from <= to + 2 ? [a + from, b + from] : [NaN, NaN];
  if (!j.good || !Number.isFinite(s) || e - s < 15 || e - s > 175 || String(j.quote).length < 25) return null;
  // A name nobody mentioned is a guess: don't put words in a real person's mouth.
  const said = `${about} ${people}`.toLowerCase(), names = String(j.speaker).match(/\b[A-Z][a-z]{2,}\b/g) || [];
  if (said.trim() && names.length && !/^the (?:guest|host)/i.test(j.speaker) && !names.some((w) => said.includes(w.toLowerCase()))) j.speaker = "the guest";
  return { start: Math.max(0, Math.floor(s) - 1), end: Math.min(Math.ceil(e) + 1, Math.floor(s) + MAX_CLIP), speaker: cleanText(j.speaker, 90), quote: cleanText(j.quote, 460), gist: cleanText(j.gist, 1100), score: Number(j.score) || 5 };
}

const CLIP_JOB = `Each brief is a moment from a podcast. The clip will be attached to part 1, so part 1 has to make people press play.
- Part 1, under 265 characters. First line: the idea itself, said plainly and a little surprising, as his own sentence. Then who said it and where ("Peyush Bansal of Lenskart, on Raj Shamani's show") and the strongest words in quotation marks. Quotes stay exact, but you may cut filler and use only part.
- Part 2, for most of them: what he does with the idea. A small worked example with round numbers, where he sees it in India, or an honest doubt. Something the clip doesn't already say.
- Never start with "In this clip", "X talks about", "X explains" or the speaker's name. No "must watch", "gold", "so true". Don't add claims the speaker didn't make.`;
async function writeClips(moments, { usage, deadline, ctx, log }) {
  const slots = moments.map((m, i) => ({ key: "P" + (i + 1), type: "clip", topic: { key: `c:${m.v}`, title: m.title, angle: m.gist }, lines: [`Show: ${m.show}`, `Episode: ${m.title}`, `Speaker: ${m.speaker}`, `Exact words: "${m.quote}"`, `What is argued: ${m.gist}`], raw: [m.show, m.title, m.speaker, m.quote, m.gist, m.chapter].join("\n"), sources: [] }));
  const ex = [...ctx.shelf.filter((p) => p.type === "clip").slice(0, 3), ...examplesFor(["read"], ctx.shelf, ctx.salt, 2)].slice(0, 4);
  const his = ctx.learn ? { his: hisWords(ctx.learn), emojiMax: habits(ctx.learn).emojiMax } : {}, taste = ctx.learn ? digest(ctx.learn, ["clip"]) : "";
  const prompt = (list, extra = "") => `Write one finished X post for each podcast moment below (${list.length} posts, keys ${list.map((s) => s.key).join(", ")}).\n\n${CLIP_JOB}\n\nHow his posts sound (other topics; "~" separates parts). The ones marked [Podcast clip] are the shape to follow:\n${ex.map((p) => `[${p.type === "clip" ? "Podcast clip" : "Post"}]\n${p.parts.join("\n~\n")}`).join("\n\n")}\n${taste ? `\n${taste}` : ""}${ctx.voice ? `\nMore of his own writing (style sample):\n"""\n${ctx.voice}\n"""\n` : ""}\n${list.map((s) => `### ${s.key}\n${s.lines.join("\n")}${extra ? "\n" + extra(s) : ""}`).join("\n\n")}`;
  const schema = { type: "OBJECT", properties: { posts: { type: "ARRAY", items: { type: "OBJECT", properties: { key: STR, title: { type: "STRING", description: "3-7 word label" }, parts: { type: "ARRAY", items: STR }, hooks: { type: "ARRAY", items: STR, description: "2 other first lines" } }, required: ["key", "title", "parts", "hooks"] } } }, required: ["posts"] };
  const ask = (p, start) => generateJSON({ tier: "deep", freeOnly: true, wide: true, strong: true, start, stepMs: 80000, thinkingLevel: "medium", system: SYSTEM, schema, prompt: p, usage, deadline, maxTokens: 14000, temperature: 1 }).then((r) => ({ list: postsFrom(r.json), model: r.model }));
  const best = {};
  const look = (list) => { for (const s of slots) { const raw = list.find((x) => x.key === s.key); if (!raw) continue; const p = tidy(raw); p.parts = p.parts.slice(0, 2); if (!p.parts.length) continue; const r = review(s, p, his); if (xlen(p.parts[0]) > 280) r.hard.push("part 1 is too long"); const n = r.hard.length * 10 + r.soft.length; if (!best[s.key] || n < best[s.key].n) best[s.key] = { p, r, n }; } };
  const first = await ask(prompt(slots), 0); look(first.list);
  const weak = slots.filter((s) => !best[s.key] || best[s.key].n > 0);
  if (weak.length && deadline - Date.now() > 30000) await ask(prompt(weak, (s) => (best[s.key] ? `Last draft: ${best[s.key].p.parts.join(" ~ ")}\nFix: ${[...best[s.key].r.hard, ...best[s.key].r.soft].join("; ")}` : "")), 2).then((r) => look(r.list)).catch((e) => log("clip editor: " + e.message));
  return { model: first.model, posts: slots.map((s, i) => { const b = best[s.key], m = moments[i]; if (!b || b.r.hard.length || b.p.parts.some((t) => tells(t, his.his).length > 1) || offTopic(b.p.parts.join(" "))) return null;
    return { type: "clip", topic: s.topic.key, title: b.p.title || m.title, about: m.title, parts: b.p.parts, hooks: b.p.hooks, image: null, clip: { v: m.v, show: m.show, title: m.title, day: m.day, start: m.start, end: m.end, speaker: m.speaker, quote: m.quote, score: m.score }, sources: [{ title: m.title, url: `https://www.youtube.com/watch?v=${m.v}&t=${m.start}s`, site: m.show }], facts: [`Exact words: "${m.quote}"`, m.gist], grade: 11 }; }).filter(Boolean) };
}

/** -> { posts, models, notes, stats } */
export async function makeClips({ n = 5, ready = [], used, today, usage, deadline, ctx, steer = "", avoid = [], log = () => {} }) {
  const notes = [], models = [];
  let good = steer ? [] : ready.filter((m) => m?.v && !used.has(m.v)); // heard earlier, when the writer was overloaded
  try {
    if (good.length >= 3) { const w = await writeClips(good.slice(0, n), { usage, deadline, ctx, log }); return { posts: w.posts, models: [w.model], notes, moments: [], stats: { planned: n, heard: 0, kept: w.posts.length } }; }
    const eps = await findEpisodes({ used, today, salt: ctx.salt, shows: 16 });
    if (!eps.length) return { posts: [], models, notes: ["Clips: no new episodes with chapters found"], stats: { planned: n, kept: 0 } };
    const picks = await pickChapters(eps.slice(0, 28), n + 5, { usage, deadline: Math.min(deadline - 120000, Date.now() + 70000), steer, avoid });
    // Listen to a few more than needed: some chapters have nothing worth posting.
    const heard = await Promise.all(picks.slice(0, n + 4).map(({ e, c }) => listen({ v: e.v, from: c.at, to: Math.min(c.end, c.at + 600), about: `${e.show}: ${e.title}. Chapter: ${c.title}`, people: peopleOf(e.desc), usage, deadline: deadline - 60000 })
      .then((m) => m && { ...m, v: e.v, show: e.show, title: e.title, day: e.day, chapter: c.title }).catch((err) => { notes.push(`Clip ${e.show}: ${err.message.slice(0, 120)}`); return null; })));
    good = heard.filter(Boolean).filter((m) => m.score >= 5 && !offTopic(`${m.quote} ${m.gist}`)).sort((a, b) => b.score - a.score).slice(0, n);
    if (!good.length) return { posts: [], models, notes: [...notes, "Clips: nothing worth posting in the chapters it heard"], stats: { planned: n, kept: 0 } };
    const w = await writeClips(good, { usage, deadline, ctx, log });
    return { posts: w.posts, models: [w.model], notes, moments: [], stats: { planned: n, episodes: eps.length, heard: picks.length, kept: w.posts.length } };
  } catch (e) { log("clips: " + e.message); return { posts: [], models, notes: [...notes, "Clips: " + e.message.slice(0, 200)], ...(good.length ? { moments: good } : {}), stats: { planned: n, kept: 0 } }; }
}
