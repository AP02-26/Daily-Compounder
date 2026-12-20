import { FORMATS } from "../public/content/xformats.js";

// Editorial prompts and output schemas. Schemas use Gemini's format (TYPE in caps);
// lib/llm.mjs converts them for Claude / OpenAI.

export const EDITOR_SYSTEM = `You are the editor-in-chief of "The Daily Compounder", a daily briefing for an Indian MBA student who is preparing for venture capital and private equity roles, and for his family (smart readers, not finance experts).

Standard: the front page of the best business papers, explained like Finshots and analysed like a sell-side strategist. Only stories with real consequences for companies, capital, jobs, prices, regulation or the economy. Skip clickbait, stock tips, "stocks to buy", celebrity, sports, crime, routine price ticks, minor appointments and press-release fluff.

Hard rules:
1. Facts come ONLY from the headline and synopsis you are given. Never invent numbers, names, dates, quotes, outcomes or valuations. If a detail is missing, leave it out.
2. Analysis may use stable, widely known background (how a mechanism works, who the main players in a sector are, what a regulation generally does) but must never state new specific facts that are not in the input. Phrase forward-looking points as things to watch, not predictions.
3. Write in your OWN words in plain, crisp English. Never copy a phrase of more than five words from the source.
4. Short sentences. No hype, no clichés ("game-changer", "in today's fast-paced world"), no emojis.
5. "jargon": 1-3 genuinely technical terms a smart non-finance reader would not know, each defined in under 20 words, spelt exactly as used in your text.
6. Choose by importance, not order. Prefer stories covered by several outlets and primary sources (RBI, SEBI, ministries, company filings).
7. Never give investment advice: no buy/sell/hold calls, price targets, or "this stock will rise".
8. Refer to stories only by the id in square brackets.`;

const STR = { type: "STRING" };
const JARGON = { type: "ARRAY", items: { type: "OBJECT", properties: { term: STR, meaning: STR }, required: ["term", "meaning"] } };
const ITEM = {
  id: STR,
  headline: { type: "STRING", description: "Your own neutral headline, max 14 words" },
  summary: { type: "STRING", description: "2-3 plain sentences: what happened, with the key numbers given" },
  why: { type: "STRING", description: "One sentence: why it matters (second-order effect, who wins or loses)" },
  watch: { type: "STRING", description: "One short line: what to watch next" },
  jargon: JARGON,
  importance: { type: "INTEGER", description: "1-5" },
};
const REQ = ["id", "headline", "summary", "why", "importance"];
const LIST = (extra = {}, req = []) => ({ type: "ARRAY", items: { type: "OBJECT", properties: { ...ITEM, ...extra }, required: [...REQ, ...req] } });

// ───────────── 1. News: brief + business + policy + global ─────────────
export function newsSchema(deep) {
  return {
    type: "OBJECT",
    properties: {
      brief: {
        type: "ARRAY", description: "Exactly 3 must-know stories of the day across all sections",
        items: {
          type: "OBJECT",
          properties: {
            id: STR, headline: STR,
            sowhat: { type: "STRING", description: "One sentence so-what for the reader" },
            tag: { type: "STRING", description: "Markets | Economy | Policy | Startups | PE | Global | Companies" },
            ...(deep ? { analysis: { type: "STRING", description: "4-5 sentences of analysis: context, second-order effects, winners and losers, what to watch. Facts only from input." } } : {}),
          },
          required: ["id", "headline", "sowhat", "tag", ...(deep ? ["analysis"] : [])],
        },
      },
      business: LIST(),
      policy: LIST({ impact: { type: "INTEGER", description: "1-5 business/national impact" }, scope: { type: "STRING", description: "Nationwide | Sector | State | Global" }, sector: STR }, ["impact", "scope"]),
      global: LIST(),
    },
    required: ["brief", "business", "policy", "global"],
  };
}
export const newsPrompt = (n, block) => `Today's candidates (business = b*, policy & politics = p*, global = g*).

Pick and rewrite:
- business: the ${n.business} most important Indian business, markets and economy stories.
- policy: up to ${n.policy} government, regulatory, court or political stories that materially affect businesses, markets, prices or the whole country. Score impact 1-5 and include ONLY impact >= 3. Party politics, rallies, statements and allegations do not qualify unless a policy changes.
- global: the ${n.global} world stories that matter most for Indian markets or business.
- brief: the 3 must-know stories of the day (ids can repeat from the lists above).
Order every list by importance.

CANDIDATES:
${block}`;

// ───────────── 2. VC + PE desk ─────────────
const DEAL = {
  type: "ARRAY", description: "Every distinct deal found: funding rounds, acquisitions, PE investments/buyouts, exits, fund launches/closes, IPO filings",
  items: {
    type: "OBJECT",
    properties: {
      id: STR, company: STR,
      desk: { type: "STRING", description: "vc (startup/venture deals) or pe (private equity, buyouts, growth equity in mature companies, PE exits and PE fundraises)" },
      type: { type: "STRING", description: "Funding | Acquisition | PE investment | Buyout | Exit | Fund | IPO" },
      round: { type: "STRING", description: "e.g. Seed, Series A, Minority stake, Control, Block deal; empty if not stated" },
      amount: { type: "STRING", description: "As stated, e.g. $12M or ₹500 Cr; empty if not stated" },
      investors: { type: "STRING", description: "Lead/notable investors, buyer or seller, if stated" },
      sector: STR,
      oneLiner: { type: "STRING", description: "What the company does, max 12 words, only if stated" },
    },
    required: ["id", "company", "desk", "type"],
  },
};
const DOD = (pe) => ({
  type: "OBJECT",
  properties: {
    id: STR, title: STR,
    whatHappened: { type: "STRING", description: "2 sentences, facts only" },
    thesis: { type: "ARRAY", items: STR, description: pe ? "3 bullets: the likely investment case and value-creation levers (phrase as 'The fund is likely betting that…')" : "3 bullets: why an investor might back this (phrase as hypotheses)" },
    risks: { type: "ARRAY", items: STR, description: "3 bullets: what could go wrong" },
    ...(pe ? { exitRoutes: { type: "ARRAY", items: STR, description: "2-3 plausible exit routes in 4-5 years" } } : {}),
    askFounder: { type: "ARRAY", items: STR, description: pe ? "3 sharp diligence questions for management" : "3 sharp diligence questions for the founder" },
    concept: { type: "STRING", description: "One concept this deal teaches, with a 2-sentence explanation" },
  },
  required: ["id", "title", "whatHappened", "thesis", "risks", "askFounder", "concept"],
});
export function vcpeSchema(deep) {
  return {
    type: "OBJECT",
    properties: {
      deals: DEAL,
      vcStories: LIST({ kind: { type: "STRING", description: "Funding | M&A | Fund | IPO/Exit | Policy | Trend | Layoffs/Shutdown" } }, ["kind"]),
      peStories: LIST({ kind: { type: "STRING", description: "Buyout | Minority growth | Exit | Fundraise | Secondaries | Private credit | Policy | Trend" } }, ["kind"]),
      vcPulse: { type: "STRING", description: "2-3 sentences: what today's venture deal flow says about where capital is going" },
      pePulse: { type: "STRING", description: "2-3 sentences: what today's private equity activity says (sectors, deal types, exits)" },
      ...(deep ? { vcDealOfDay: DOD(false), peDealOfDay: DOD(true) } : {}),
    },
    required: ["deals", "vcStories", "peStories", "vcPulse", "pePulse", ...(deep ? ["vcDealOfDay"] : [])],
  };
}
export const vcpePrompt = (n, deep, block) => `You also run the VC Desk and the PE Desk. The reader wants to think like an insider at an Indian venture fund and at a private equity fund.

Candidates: startup/VC stories are v*, private equity stories are e* (a story can belong to either desk; decide by substance).
- deals: extract EVERY distinct deal (facts only; leave fields empty if not stated). Prefer Indian deals; include major global ones only if notable. Set desk = vc or pe.
- vcStories: the ${n.vc} most important startup, venture and startup M&A stories (include trends, shutdowns, layoffs and regulation that matter to investors).
- peStories: the ${n.pe} most important private equity stories: buyouts, minority growth deals in mature companies, PE exits and block deals, fundraises, secondaries, private credit, regulation affecting AIFs or PE.
- vcPulse / pePulse: what today's flow says.${deep ? `
- vcDealOfDay: the single most instructive startup deal for a VC intern.
- peDealOfDay: the single most instructive PE deal for a PE intern (if there is no PE deal at all, pick the most PE-relevant transaction).` : ""}

CANDIDATES:
${block}`;

// ───────────── 3. AI tools + insider essays (morning only) ─────────────
export const AI_SCHEMA = {
  type: "OBJECT",
  properties: {
    ai: { type: "ARRAY", items: { type: "OBJECT", properties: { ...ITEM, level: { type: "INTEGER", description: "Skill Lab level it matters for: 1 prompting, 2 skills, 3 connectors/MCP, 4 agents in browsers/websites, 5 APIs & automation" }, tryThis: { type: "STRING", description: "One concrete thing a non-developer can try this week (max 25 words)" } }, required: [...REQ, "level", "tryThis"] } },
    insider: { type: "ARRAY", items: { type: "OBJECT", properties: { ...ITEM, takeaway: { type: "STRING", description: "The one idea worth remembering, max 25 words" } }, required: [...REQ, "takeaway"] } },
  },
  required: ["ai", "insider"],
};
export const aiPrompt = (n, block) => `Two jobs.

1) ai (a* ids): pick the ${n.ai} most useful updates about AI tools for someone moving from power user to AI builder (Claude Skills and connectors/MCP, agents in browsers, Claude/ChatGPT/Gemini inside other websites, APIs and automation). Prefer official announcements, practical how-tos and genuinely new capabilities; skip funding gossip and hype. Tag each with its Skill Lab level and a concrete "tryThis".

2) insider (i* ids): pick the ${n.insider} best essays from investors and operators for someone learning how venture capital and private equity really work. Give each a one-line takeaway.

CANDIDATES:
${block}`;

// ───────────── 4. X Studio ─────────────
export const X_CATEGORIES = [
  { id: "news", label: "News, simplified", brief: "Share one important story the Finshots way: story-first hook, what happened in plain words, why it matters, one sharp takeaway. Formats that fit: classic news thread (0), accurate breaking card (3), curious question quote (9), cinematic cold open (23)." },
  { id: "opinion", label: "Opinion / hot take", brief: "A clear, defensible point of view on a business, startup or policy development, with one reason and one counter-point acknowledged. Measured, never inflammatory, never about where a price is heading." },
  { id: "explainer", label: "Explainer + graphic", brief: "Teach ONE finance/VC/PE/economics concept connected to today's news or today's Academy lesson. Worked examples use round numbers labelled illustrative. MUST include a graphic (explainer, ladder or grid)." },
  { id: "company", label: "Company analysis", brief: "Break down a company in today's news like a strategist: business model, how it makes money, what the news changes, what to watch. Only given facts. NEVER buy/sell/hold, undervalued/overvalued or targets." },
  { id: "casestudy", label: "Case study / business story", brief: "A story thread (5-8 posts): hook, setup, turning point, lesson or mental model. Based on a company, founder or deal in today's news, using only given facts plus stable background." },
  { id: "journey", label: "Build in public: your journey", brief: "Posts about the author's own learning journey (he reads this portal daily, studies VC/PE, does the Academy and Skill Lab). Write as TEMPLATES with [square-bracket blanks] for every personal fact; you may name this week's topics (today's stories, Academy lesson) as what he studied. It is December, so a year-in-review Wrapped is timely." },
  { id: "ai", label: "AI: how it's changing work", brief: "Takes on today's AI tools news and what it changes for finance/consulting/VC work, practical how-tos, and 'what I built' posts written as TEMPLATES with [blanks] (never invent personal results)." },
  { id: "data", label: "Data-driven / chart", brief: "Numbers-first posts built ONLY on DATASETS (or numbers stated in a story). Lead with the most striking number. Use graphic kind 'chart' with a datasetId, or 'tierlist' for a ranking by a stated rule. Never imply what prices will do next." },
  { id: "engagement", label: "Polls, quizzes & debates", brief: "At least one poll (format 'poll', 2-4 options of max 25 characters), plus quizzes (answer in a reply post) or debate questions that invite replies. Educational; never about which stock to buy." },
  { id: "humor", label: "Humor / satire", brief: "Light, clever humor about MBA life, finance and startup culture, consulting decks, VC jargon, Excel, placements. Never mock real named people, never punch down. Include a graphic (meme with 2 panels, grid starter pack, or quote)." },
  { id: "resources", label: "Resources & curated lists", brief: "Useful lists: today's must-read essays from INSIDER, reading lists, hook swipe files, free opportunities with an official source, budget ladders for learning. Each item gets a one-line reason." },
];

const POST = {
  type: "OBJECT",
  properties: {
    category: { type: "STRING", description: "category id" },
    formatId: { type: "INTEGER", description: "Number (1-42) of the FORMAT LIBRARY format used, or 0 for a classic format" },
    angle: { type: "STRING", description: "3-7 word label of the idea" },
    format: { type: "STRING", description: "single | thread | poll" },
    text: { type: "STRING", description: "The post (or first post of a thread). Max 270 characters." },
    thread: { type: "ARRAY", items: STR, description: "Follow-up posts for a thread, each max 270 characters. Empty for single/poll." },
    poll: { type: "OBJECT", properties: { question: STR, options: { type: "ARRAY", items: STR } }, description: "Only for format=poll: 2-4 options, each max 25 characters" },
    hook: { type: "STRING", description: "Name the hook technique used and why it works (max 20 words)" },
    style: { type: "STRING", description: "Which creator approach it borrows: Sahil Bloom | Aswath Damodaran | Finshots | Kobeissi Letter | Tavaga | Original" },
    sourceIds: { type: "ARRAY", items: STR, description: "ids of the stories used" },
    graphic: {
      type: "OBJECT",
      description: "Optional image to attach",
      properties: {
        kind: { type: "STRING", description: "explainer | chart | meme | quote | tierlist | ladder | grid | headline | none" },
        title: { type: "STRING", description: "Short title, max 8 words" },
        subtitle: { type: "STRING", description: "Max 14 words" },
        points: { type: "ARRAY", items: STR, description: "explainer: 3-5 points; ladder: 4-7 rungs in order; grid: 4-9 short tiles; quote: one line. Max 12 words each" },
        example: { type: "STRING", description: "explainer: one worked example or formula line, max 20 words" },
        datasetId: { type: "STRING", description: "chart: id from DATASETS" },
        panels: { type: "ARRAY", items: { type: "OBJECT", properties: { label: STR, text: STR } }, description: "meme: exactly 2 panels" },
        tiers: { type: "ARRAY", items: { type: "OBJECT", properties: { label: STR, items: { type: "ARRAY", items: STR } } }, description: "tierlist: 3-5 tiers (e.g. S, A, B, C), each with 1-4 short items" },
      },
    },
  },
  required: ["category", "formatId", "angle", "format", "text", "hook", "style"],
};
export const X_SCHEMA = { type: "OBJECT", properties: { posts: { type: "ARRAY", items: POST } }, required: ["posts"] };

export const X_SYSTEM = `You are a ghostwriter and coach for an Indian MBA student building an X (Twitter) account about business, finance, startups, VC/PE, strategy and AI. He will rewrite your drafts in his own words, so each draft must also teach him HOW good posts are built (hooks, structure, pacing).

Voice: modest, conversational, curious and sharp. Plain English. Insight over hype. No "journey" clichés, no "game-changer", no "🧵👇" spam (one emoji at most, usually none). Indian context first, global where relevant.

Learn from how established creators differentiate (do not imitate their exact phrases):
- Sahil Bloom: story-driven threads, mental models and frameworks, a curiosity-gap hook, numbered insights, a takeaway at the end.
- Aswath Damodaran: valuation and corporate finance reasoning, narrative linked to numbers, states assumptions openly, humble and invites disagreement.
- Finshots: everyday-language explanations of financial news, a relatable story-first opening, "why should you care".
- The Kobeissi Letter: numbers-first, data and charts, short punchy factual lines.
- Tavaga: simple education on investing and personal-finance concepts, clear definitions and analogies.

Hard rules:
1. ABSOLUTELY NO INVESTMENT ADVICE: never tell anyone to buy, sell, hold, accumulate or avoid any security; no price targets, no "undervalued/overvalued", no predictions of where a stock, index or price is heading, no "returns guaranteed". Discussing business strategy, deals and economics is fine.
2. Facts only from the INPUT (stories, datasets). Any illustrative numbers in explainers must be round and labelled "illustrative" or "say". Never invent statistics, quotes or personal experiences.
3. Every post must stand alone and be under 270 characters (each thread post too). Polls: max 4 options, each max 25 characters.
4. Never mock real named individuals; humor targets situations and culture, not people or communities.
5. No hashtags except at most one relevant hashtag occasionally.
6. Overstated certainty is banned: use "BREAKING", "confirms", "official" only if the input says it is confirmed; otherwise say "reported".
7. Never write fake screenshots of real people or companies; mock messages must be obviously fictional.`;

const fmtLine = (f) => `#${f.n} ${f.name} [${f.use}] — ${f.how}${f.graphic !== "none" ? ` (graphic: ${f.graphic})` : ""}`;
export const xPrompt = (cats, perCat, input) => `Write X post drafts for these categories, ${perCat} DIFFERENT options per category. Each option in a category must use a DIFFERENT format from the FORMAT LIBRARY below (or 0 for a classic format), and a different story or angle, so he can choose.

CATEGORIES
${cats.map((c) => `- ${c.id} (${c.label}): ${c.brief}`).join("\n")}

FORMAT LIBRARY (pick formats listed for the category; prefer [use]; for [adapt] and [avoid] follow the note exactly)
${cats.map((c) => `${c.id}:\n${FORMATS.filter((f) => f.cats.includes(c.id)).map((f) => "  " + fmtLine(f)).join("\n")}`).join("\n")}

For each post fill: category, formatId, angle, format (single/thread/poll), text, thread (if thread), poll (if poll), hook, style, sourceIds, and a graphic where the category or format calls for one (explainer/data/humor must have one; others may use "quote", "headline" or "none").

INPUT
${input}`;
