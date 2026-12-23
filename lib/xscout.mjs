// The scout: once a day (and when a refresh needs fresh ideas) an AI reads today's stories and the list of what has
// been covered, and proposes topics with a real question in each. It only proposes: every page it names is checked,
// and the facts come from the researcher.
import { generateJSON } from "./llm.mjs";
import { wikiExists, wikiSearch, readPage } from "./research.mjs";
import { TYPES, storyPool, slug, topicTokens } from "./xplan.mjs";

const STR = { type: "STRING" }, LIST = { type: "ARRAY", items: STR };
const SCHEMA = { type: "OBJECT", properties: { briefs: { type: "ARRAY", items: { type: "OBJECT", properties: {
  type: { type: "STRING", description: "breakdown | news | concept | read | list | take" }, story: { type: "STRING", description: "S-number if it starts from a story, else empty" },
  title: { type: "STRING", description: "4-9 words, plain" }, angle: { type: "STRING", description: "1-2 sentences: the question, what to explain, what to compare, where it goes next" },
  how: { type: "STRING", description: "max 45 words: your best explanation, as a chain of causes in plain words. Say what you are unsure of" },
  wiki: { type: "ARRAY", items: STR, description: "1-3 exact titles of English Wikipedia articles that hold the facts" }, news: { type: "STRING", description: "2-4 word news search, only if recent developments matter" },
  photo: { type: "ARRAY", items: STR, description: "1-2 short searches for a real photo (a shop, factory, product, place, person). Empty if no photo would help" }, shows: STR, book: { type: "STRING", description: "for type read: title and author" },
}, required: ["type", "story", "title", "angle", "how", "wiki", "photo"] } } }, required: ["briefs"] };

export async function scout({ ed, history = [], library = [], want, steer = "", disliked = [], usage, deadline, tier = "deep", log = () => {} }) {
  // Which stories have a readable article behind them? A post needs more than a headline.
  const all = storyPool(ed || {}).slice(0, 30), pages = await Promise.all(all.map((s) => readPage(s.link, { ms: 6000 }).catch(() => null)));
  const pool = all.map((s, i) => ({ ...s, full: (pages[i]?.text || "").length > 900 })).sort((a, b) => b.full - a.full), done = [...new Set([...library, ...history.slice(-150).map((h) => h.title)])].slice(-210);
  const ask = Object.entries(want).filter(([t, n]) => n > 0 && TYPES[t]).map(([t, n]) => `${n} ${t}`).join(", ");
  const prompt = `Find topics for the X account of a curious MBA student in India who shares what he reads about business, money, strategy, startups, investing as a craft (never tips), economics, AI at work and how people decide.

Propose: ${ask}.
- news: starts from one of today's stories and goes one level below it. Pick stories with a mechanism worth explaining, not announcements, and leave out the ones marked "headline only" unless a Wikipedia article covers the subject.
- take: a small puzzling detail in a story.
- breakdown: how one company, product, market or system really works, and why others can't copy it. Mix India and the world, old and new, famous and little known.
- concept: one idea from finance (CFA, valuation, accounting), economics, statistics, strategy or psychology, tied to a concrete situation.
- read: one idea, story or experiment from a well-known book, shareholder letter or paper.
- list: a list worth saving, where every item is a checkable fact.

A good angle is a question with a surprising, checkable answer: why does this work, who pays, what do others lose, what happens next. Bad angles: "the importance of", "the rise of", "lessons from", anything about college life, food stalls, motivation, politics between parties, religion, crime, scandals, allegations, anyone's private life, or whether to buy something.
wiki must be real English Wikipedia article titles that contain the figures and the story. Think about which article would have them.${steer ? `\nThis time he wants things related to: "${steer}". At least two thirds should be.` : ""}

TODAY'S STORIES
${pool.map((s, i) => `S${i + 1} (${s.sec}${s.full ? "" : ", headline only"}) ${s.title}. ${s.summary.slice(0, 170)}`).join("\n") || "(none)"}

ALREADY COVERED, don't repeat or come close:
${done.join("; ") || "(nothing yet)"}${disliked.length ? `\n\nHE TURNED THESE DOWN:\n${disliked.map((d) => "- " + d).join("\n")}` : ""}`;
  const r = await generateJSON({ tier, freeOnly: true, wide: true, start: 1, stepMs: 85000, usage, deadline, maxTokens: 15000, temperature: 1, prompt, schema: SCHEMA, system: "You are the most well-read person in the room and a sharp commissioning editor. You propose specific topics, never themes." });
  const raw = (r.json.briefs || []).filter((b) => b && TYPES[b.type] && b.title && b.angle);
  const ok = await wikiExists([...new Set(raw.flatMap((b) => b.wiki || []))].slice(0, 100)).catch(() => ({}));
  const out = [];
  for (const b of raw) {
    const st = pool[Number(String(b.story || "").replace(/\D/g, "")) - 1];
    if ((b.type === "news" || b.type === "take") && !st) continue;
    let wiki = [...new Set((b.wiki || []).map((w) => (ok[w] ? ok[w].title : null)).filter(Boolean))];
    if (!wiki.length) { const near = await wikiSearch(b.title, 2).catch(() => []), tk = topicTokens(b.title); wiki = near.filter((n) => [...topicTokens(n)].some((w) => tk.has(w))); }
    if (st && !st.full && !wiki.length) { log(`scout: only a headline for "${b.title}"`); continue; }
    if (!wiki.length && !st) { log(`scout: no source for "${b.title}"`); continue; }
    out.push({ type: b.type, story: st?.key || "", title: String(b.title).slice(0, 90), angle: String(b.angle).slice(0, 420), how: String(b.how || "").slice(0, 420), wiki: wiki.slice(0, 3), news: String(b.news || "").slice(0, 60), photo: (b.photo || []).map((x) => String(x).slice(0, 60)).filter(Boolean).slice(0, 2), shows: String(b.shows || "").slice(0, 90), ...(b.type === "read" && b.book ? { book: String(b.book).slice(0, 90) } : {}), id: slug(b.title) });
  }
  return { briefs: out, model: r.model };
}
