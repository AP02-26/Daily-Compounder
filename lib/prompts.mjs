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

// A short consulting-style case built on one of the day's stories (Consult Desk).
const CASE = {
  type: "OBJECT", description: "A mini consulting case based on ONE of today's stories",
  properties: {
    id: { type: "STRING", description: "id of the story used" },
    type: { type: "STRING", description: "Profitability | Market entry | Pricing | Growth | M&A | Operations | Policy impact" },
    title: { type: "STRING", description: "Max 8 words" },
    prompt: { type: "STRING", description: "2-3 sentences: who the client is (a company affected by the story), what happened, and one clear question to answer" },
    clarify: { type: "ARRAY", items: STR, description: "3 good clarifying questions to ask first" },
    structure: { type: "ARRAY", items: STR, description: "3-4 branches, each: the area, then what to check. One line each" },
    answer: { type: "STRING", description: "A sensible recommendation in 3-4 plain sentences, saying what it depends on. No invented figures" },
  },
  required: ["id", "type", "title", "prompt", "clarify", "structure", "answer"],
};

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
      ...(deep ? { caseOfDay: CASE } : {}),
    },
    required: ["brief", "business", "policy", "global", ...(deep ? ["caseOfDay"] : [])],
  };
}
export const newsPrompt = (n, deep, block) => `Today's candidates (business = b*, policy & politics = p*, global = g*).

Pick and rewrite:
- business: exactly ${n.business}, the most important Indian business, markets and economy stories.
- policy: up to ${n.policy} government, regulatory, court or political stories that materially affect businesses, markets, prices or the whole country. Score impact 1-5 and include ONLY impact >= 3. Party politics, rallies, statements and allegations do not qualify unless a policy changes.
- global: exactly ${n.global}, the world stories that matter most for Indian markets or business.
- brief: the 3 must-know stories of the day (ids can repeat from the lists above).${deep ? `
- caseOfDay: turn one story with a real business decision in it into a short practice case for a consulting interview. The client is a company or public body facing a choice, never an investor deciding on a share.` : ""}
Order every list by importance.

CANDIDATES:
${block}`;

// Second ask when a model answered with far fewer stories than requested.
export const topUpSchema = (need) => ({ type: "OBJECT", properties: Object.fromEntries(Object.keys(need).map((k) => [k, k === "vc" || k === "pe" ? LIST({ kind: STR }, ["kind"]) : LIST()])), required: Object.keys(need) });
const TOPUP = { business: "Indian business, markets and economy stories", global: "world stories that matter for Indian markets or business", vc: "startup, venture and startup M&A stories (kind: Funding | M&A | Fund | IPO/Exit | Policy | Trend | Layoffs/Shutdown)", pe: "private equity stories (kind: Buyout | Minority growth | Exit | Fundraise | Secondaries | Private credit | Policy | Trend)" };
export const topUpPrompt = (need, blocks) => `These sections of today's edition are too short. Pick the most important remaining candidates and rewrite them.

${Object.entries(need).map(([k, n]) => `- ${k}: ${n} more ${TOPUP[k]}.`).join("\n")}
Give the full number for each section unless there truly aren't enough stories with real consequences.

${Object.keys(need).map((k) => `CANDIDATES FOR ${k}:\n${blocks[k]}`).join("\n\n")}`;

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
