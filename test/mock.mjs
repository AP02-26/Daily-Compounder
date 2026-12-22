// Offline simulation of everything the site talks to: news feeds, article pages, Yahoo Finance,
// Gemini (with switchable failure modes) and Vercel Blob (in-memory). Used by tests and the dev server.
// All companies and stories here are fictional test data.
import { FEEDS } from "../config/feeds.mjs";

export const sim = { gemini: "ok", feeds: "ok", calls: [], delayMs: 0 };
globalThis.__DC_MEMSTORE = globalThis.__DC_MEMSTORE || new Map();

const H = (h) => new Date(Date.now() - h * 36e5).toUTCString();
const STORIES = {
  business: [
    ["Steelmakers raise hot-rolled coil prices for third month as safeguard duty curbs imports", "Domestic steel producers raised prices again as cheaper imports slowed after a safeguard duty, improving mill margins while raising costs for auto and capital-goods makers."],
    ["Large conglomerate unveils Rs 30,000 crore green hydrogen capex plan over five years", "The group will build electrolyser capacity and a hydrogen hub in phases, with the first phase due in two years."],
    ["Foreign portfolio investors turn net buyers of Indian equities in December", "Overseas investors bought more shares than they sold this month after several months of selling, led by banks and IT."],
    ["Private bank's unsecured loan growth slows as it tightens credit standards", "The lender reported slower growth in personal loans and cards after raising approval thresholds."],
    ["Two-wheeler sales rise 9% in November on rural demand and new launches", "Dispatches rose on festive restocking and rural recovery; electric models gained share."],
    ["IT services major wins $1.2 billion multi-year deal from European bank", "The contract covers cloud migration and operations over seven years."],
    ["Cement makers announce Rs 500 per tonne price hike in south India", "Producers cited higher fuel costs; dealers expect partial absorption."],
    ["India's GDP grew 7.1% in the July-September quarter, data shows", "Growth was led by manufacturing and services; private consumption picked up."],
    ["Rupee weakens past 92 per dollar as oil importers step up purchases", "The currency slipped on importer demand; the central bank was seen smoothing volatility."],
    ["Pharma exporter gets US FDA approval for generic version of diabetes drug", "The approval allows launch in the US market for a product with large annual sales."],
  ],
  policy: [
    ["RBI keeps repo rate unchanged at 5.25%, retains neutral stance", "The Monetary Policy Committee voted to hold rates and said inflation is expected within the target band."],
    ["Cabinet approves rules to operationalise labour codes; states to notify", "The rules cover wages, social security and industrial relations; states must issue notifications."],
    ["SEBI tightens disclosure norms for SME IPOs, raises minimum application size", "The regulator acted after concerns about speculative trading in small listings."],
    ["GST Council to review rates on health insurance and EV components", "The Council's next meeting will consider lowering rates on certain insurance products and EV parts."],
    ["Government notifies new PLI tranche for electronics components", "The scheme offers incentives on incremental sales for component makers over six years."],
    ["Political party holds rally in capital ahead of state polls", "Leaders addressed supporters."],
  ],
  global: [
    ["US Federal Reserve holds rates, signals one more cut next year", "Policymakers left rates unchanged and projected a single cut if inflation keeps easing."],
    ["Oil slips as major producers signal higher output next quarter", "Brent fell after producer nations indicated a possible supply increase."],
    ["China's exports beat estimates as shipments to Southeast Asia surge", "Exports rose faster than expected, offsetting weaker demand from the US."],
    ["Chipmaker shares fall after export curbs on advanced AI processors widen", "New restrictions cover additional countries and products."],
    ["European Central Bank keeps rates steady, says inflation near target", "The ECB held its key rate and kept its outlook broadly unchanged."],
  ],
  vc: [
    ["Fintech startup Acme Credit raises $25 Mn Series B led by Growth Fund", "Bengaluru-based Acme Credit, which offers working-capital loans to small merchants, raised $25 million in a Series B led by Growth Fund with existing investors participating."],
    ["Healthtech platform CareLoop raises $12 Mn in Series A", "CareLoop, which runs remote monitoring for chronic patients, will use the money to expand to 15 cities."],
    ["D2C snack brand Munchy acquired by listed FMCG company in cash-and-stock deal", "The acquirer will buy a majority stake in the brand, which sells baked snacks online and in modern trade."],
    ["Seedwell Ventures announces Rs 400 crore first close of Fund II", "The seed fund raised commitments from family offices and domestic institutions and plans 30 investments."],
    ["Quick-commerce firm QuickBasket files DRHP for Rs 4,000 crore IPO", "The issue includes a fresh issue and an offer for sale by early investors."],
    ["EV fleet startup VoltFleet raises $28 Mn Series B from climate fund", "VoltFleet leases electric three-wheelers to delivery companies."],
    ["Edtech unicorn lays off 300 employees to extend runway", "The company cut jobs in sales and content teams and targets profitability in 18 months."],
    ["SaaS startup LedgerLoop raises $6 Mn seed round to build AI accounting tools", "The startup sells AI bookkeeping software to small accounting firms."],
    ["Agritech startup FarmLink shuts down after failing to raise new funding", "The company informed employees it would wind down operations."],
    ["Startup funding in India rises 12% in November with large late-stage rounds", "A handful of growth rounds drove the increase while seed deal counts fell."],
  ],
  pe: [
    ["Global PE firm acquires controlling stake in hospital chain for Rs 6,500 crore", "The fund will buy a majority stake from the founding family and existing investors in a deal valuing the chain at an EV of about Rs 9,000 crore."],
    ["Domestic PE fund invests Rs 800 crore in specialty chemicals maker for minority stake", "The growth investment will fund capacity expansion; the promoter family retains control."],
    ["PE firm exits listed NBFC via Rs 2,100 crore block deal", "The fund sold its remaining stake through a block trade on the exchanges, completing its exit."],
    ["India-focused PE fund closes $1.2 billion fund, its largest ever", "The fund raised capital from global pension funds and sovereign investors for mid-market buyouts."],
    ["Private credit fund lends Rs 1,000 crore to real estate developer for project completion", "The structured loan will fund last-mile construction of two residential projects."],
    ["Sovereign fund co-invests with PE firm in renewable energy platform", "The platform will acquire operating solar and wind assets."],
    ["PE-backed diagnostics chain files for IPO with large offer for sale", "Existing investors plan to sell shares through the offer for sale."],
    ["PE firm agrees to take US software company private in $3 billion deal", "The buyout will be financed with equity and private credit."],
  ],
  ai: [
    ["How to package a repeat workflow as a Claude Skill", "A walkthrough of writing a SKILL.md file, adding examples and uploading it."],
    ["Gemini in Chrome can now act across multiple tabs", "The update lets the assistant compare and summarise information across open tabs."],
    ["What remote MCP servers mean for connecting AI to business apps", "An explainer on connectors and the Model Context Protocol."],
    ["ChatGPT agent adds scheduled tasks for recurring research", "Users can schedule recurring research and summary tasks."],
    ["Building a small automation with an LLM API and a scheduler", "A step-by-step guide to calling a model API on a timetable."],
  ],
  insider: [
    ["Why seed funds need more shots on goal than they think", "Portfolio maths and the power law explained."],
    ["What makes a great board member at Series A", "How the best investors help without micromanaging."],
    ["The real sources of private equity returns in the 2020s", "Operating improvements matter more as multiple expansion fades."],
    ["Founders, stop optimising for valuation", "A higher price today can make the next round harder."],
  ],
};

function rss(items, feed) {
  const g = feed.url.includes("news.google.com");
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>${feed.name}</title>${items.map(([t, d], i) => `<item><title><![CDATA[${t}${g ? " - " + feed.name : ""}]]></title><link>https://example.com/${feed.section}/${encodeURIComponent(t.slice(0, 40).replace(/\s+/g, "-").toLowerCase())}</link><pubDate>${H(1 + i * 1.5)}</pubDate>${g ? `<source url="https://example.com">${feed.name}</source>` : `<description><![CDATA[${/bing\.com/.test(feed.url) ? d.slice(0, 45) + "…" : d.split(".")[0] + "."}]]></description>`}</item>`).join("")}</channel></rss>`;
}
const feedItems = (feed) => {
  const all = STORIES[feed.section] || [];
  const idx = FEEDS.filter((f) => f.section === feed.section).indexOf(feed);
  return all.filter((_, i) => (i + idx) % 2 === 0 || idx === 0);
};
const findSnippet = (url) => { for (const list of Object.values(STORIES)) for (const [t, d] of list) if (url.includes(encodeURIComponent(t.slice(0, 40).replace(/\s+/g, "-").toLowerCase()))) return d; return null; };

function quote(sym, price, prev, n = 22) {
  const spark = Array.from({ length: n }, (_, i) => +(prev * (0.97 + 0.03 * (i / n)) + Math.sin(i) * prev * 0.004).toFixed(2));
  spark.push(price);
  return { chart: { result: [{ meta: { regularMarketPrice: price, chartPreviousClose: prev, regularMarketTime: Date.now() / 1000 }, indicators: { quote: [{ close: spark }] } }] } };
}
const MK = { "^NSEI": [25728.5, 25666.9], "^BSESN": [83654.4, 83537.2], "^NSEBANK": [63909.6, 63248.2], "^INDIAVIX": [13.39, 14.58], "INR=X": [92.3, 92.29], "GC=F": [3677.9, 3734.6], "SI=F": [44.1, 44.6], "BZ=F": [61.2, 62.0], "^GSPC": [6702, 6688], "^IXIC": [22811, 22702], "BTC-USD": [88120, 89400] };

// ---------- fake Gemini ----------
function ids(p) { return [...p.matchAll(/^\[(\w+)\]/gm)].map((m) => m[1]); }
function titleFor(p, id) { const m = p.match(new RegExp(`^\\[${id}\\] \\([^)]*\\) ([^\\n]*?)(?: :: |$)`, "m")); return m ? m[1].trim() : id; }
function snipFor(p, id) { const m = p.match(new RegExp(`^\\[${id}\\] [^\\n]* :: ([^\\n]*)$`, "m")); return m ? m[1].trim() : ""; }
const item = (p, id, extra = {}) => ({ id, headline: titleFor(p, id).replace(/ Mn\b/, " million").slice(0, 90), summary: snipFor(p, id) || "Plain-English summary of the story.", why: "Shows where capital and policy are moving, and who gains or loses from it.", watch: "Next quarter's numbers and any follow-on announcements.", jargon: /repo/i.test(titleFor(p, id)) ? [{ term: "repo rate", meaning: "The rate at which the RBI lends short-term money to banks." }] : /DRHP/.test(titleFor(p, id)) ? [{ term: "DRHP", meaning: "Draft Red Herring Prospectus: the first IPO filing with SEBI." }] : [], importance: 4, ...extra });

// Simulated writer. First pass plants the faults a real model makes; the editor pass returns clean text.
const CLEAN = [
  "Somebody at a packaging company is having a very good week and nobody will write about it.", "If your bill can be paid in 90 days, congratulations, you're also a lender.", "No idea how the parking guy knows exactly which car is about to leave. Best demand forecasting in the city.",
  "Half of running a hostel mess is knowing that attendance drops on paneer day two.", "I'd ask the warehouse supervisor before I'd ask the dashboard.", "Honestly the plan was fine. It was the eleven other plans that killed it.", "Price went up, pack got smaller, and we all just looked at the wrapper and moved on.",
  "My guess is the small transporters feel this before the big ones do. They've got no cushion.", "Still not sure why this works, but shops that give you a basket sell more than shops that don't.", "The spreadsheet was right. We'd asked it the wrong thing.",
];
export const FAULTS = { P1: "The deal isn't about growth, it's about survival — and here's why that matters for the landscape.", P2: "This stock is undervalued, buy the dip before everyone else does.", P3: "Margins fell by 47.3% last quarter at 219 of the stores we looked at.", P4: "Last week I met a founder in Bengaluru who told me the real secret.", P5: "Starter pack for a case competition team at 3 am:" };
function fakeX(p) {
  const edit = p.startsWith("Some drafts sounded");
  const blocks = p.split(/^### /m).slice(1);
  if (edit) sim.edits = (sim.edits || 0) + 1;
  return { posts: blocks.map((b, i) => {
    const key = b.match(/^(P\d+)/)[1], n = Number(key.slice(1)), len = (b.match(/Length: (.*)/) || [])[1] || "";
    const journey = /My learning log/.test(b), img = (b.match(/kind "(\w+)"/) || [])[1];
    let text = `${CLEAN[(n + (edit ? 3 : 0)) % CLEAN.length]} ${["", "Odd one.", "Anyway.", "Might be wrong."][n % 4]}`.trim();
    if (journey) text = "This week I finally understood [concept]. It took [number] tries and one very patient [person].";
    if (!edit && FAULTS[key] && !journey) text = FAULTS[key];
    if (sim.stubborn && FAULTS[key]) text = FAULTS[key];
    return { key, text, thread: /^thread/.test(len) ? ["Then it got worse.", "They kept the old machine running for another year.", "Nobody asked why."] : /^the puzzle/.test(len) ? ["Shop B. It sells the same shelf six times over."] : [], poll: /^a one-line question/.test(len) ? { options: ["Sales", "Product", "Anyone who'll do both", "Nobody yet"] } : undefined, angle: "Small observation " + n, hook: "People will want to add their own example", graphic: img ? { kind: img, title: "One idea, drawn", points: ["Cash comes in first", "Supplier waits", "You use the gap", "Slows down, it bites"], example: "Say you sell for 100 today and pay 70 in 60 days", panels: [{ label: "The plan", text: "Finish by 9 pm" }, { label: "The plan at 2 am", text: "who has the latest version" }] } : undefined };
  }) };
}

function fakeGemini(body, model) {
  const p = body.contents[0].parts[0].text;
  const props = body.generationConfig.responseSchema?.properties || {};
  const all = ids(p);
  let json;
  if (props.posts) { json = fakeX(p); (sim.xPrompts ||= []).push(p); }
  else if (/sections of today's edition are too short/.test(p)) {
    json = {}; sim.topUps = (sim.topUps || 0) + 1;
    for (const [k, c] of [["business", "b"], ["global", "g"], ["vc", "v"], ["pe", "e"]]) if (props[k]) json[k] = sim.gemini === "lazy-twice" ? [] : all.filter((i) => i[0] === c).slice(0, 10).map((id) => item(p, id, k === "vc" || k === "pe" ? { kind: "Trend" } : {}));
  }
  else if (props.brief || /business = b\*/.test(p)) {
    const b = all.filter((i) => i[0] === "b"), pol = all.filter((i) => i[0] === "p"), g = all.filter((i) => i[0] === "g");
    json = {
      brief: [pol[0], all.find((i) => i[0] === "b"), g[0]].filter(Boolean).map((id, k) => ({ id, headline: titleFor(p, id), sowhat: ["Loans won't get cheaper yet, but the door to a cut is open; banks and NBFCs react first.", "Better margins for steelmakers, higher input costs for carmakers and builders.", "Lower US rates tend to pull foreign money into markets like India."][k], tag: ["Policy", "Companies", "Global"][k], analysis: props.brief?.items?.properties?.analysis ? "The decision keeps borrowing costs steady for now. The signal matters more than the hold: a cut becomes possible if inflation stays low, which would help rate-sensitive sectors first. Watch bank deposit and lending rates over the next two quarters." : undefined })),
      business: b.slice(0, /^lazy/.test(sim.gemini) ? 3 : 10).map((id) => item(p, id)),
      policy: pol.filter((id) => !/rally/i.test(titleFor(p, id))).slice(0, 5).map((id, k) => item(p, id, { impact: [5, 4, 4, 3, 3][k], scope: ["Nationwide", "Nationwide", "Sector", "Sector", "Sector"][k], sector: ["Banking", "", "Capital markets", "Insurance, EV", "Electronics"][k] })),
      global: g.slice(0, 5).map((id) => item(p, id)),
      caseOfDay: props.caseOfDay ? { id: b[0], type: "Pricing", title: "Can carmakers pass on the steel bill?", prompt: "Your client makes small cars. Steel prices have risen for three months in a row. Should it raise prices, and by how much?", clarify: ["How much of a car's cost is steel?", "Have rivals raised prices?", "Are supply contracts fixed?"], structure: ["Size of the hit: steel cost per car", "Customers: how sensitive are buyers of small cars", "Rivals: who moves first", "Other options: lighter design, longer contracts"], answer: "Raise a little on the models with waiting lists and hold on the entry model. It depends on whether rivals follow." } : undefined,
    };
  } else if (props.deals || /VC Desk/.test(p)) {
    const v = all.filter((i) => i[0] === "v"), e = all.filter((i) => i[0] === "e");
    const meta = (t) => {
      const amt = (t.match(/(\$[\d.]+ (Mn|billion)|Rs [\d,]+ crore)/i) || [])[0] || "";
      return amt.replace(" Mn", "M").replace(" billion", "B").replace(/Rs ([\d,]+) crore/, "₹$1 Cr");
    };
    json = {
      deals: [...v, ...e].filter((id) => /raises|acquire|close|IPO|DRHP|stake|invests|block deal|exits|lends|buy|private/i.test(titleFor(p, id))).map((id) => {
        const t = titleFor(p, id), pe = id[0] === "e";
        return { id, company: (t.match(/^([A-Z][\w-]*(?: [A-Z][\w-]*){0,2})/) || [, "Company"])[1].replace(/^(Global|Domestic|India-focused|Private|Sovereign|PE)\b.*/, pe ? (t.includes("hospital") ? "Hospital chain" : t.includes("chemicals") ? "Specialty chem maker" : t.includes("NBFC") ? "Listed NBFC" : t.includes("renewable") ? "Renewables platform" : t.includes("diagnostics") ? "Diagnostics chain" : t.includes("software") ? "US software co" : t.includes("developer") ? "Real estate developer" : "PE fund") : "$&"), desk: pe ? "pe" : "vc", type: /acquir|take .* private|controlling/i.test(t) ? (pe ? "Buyout" : "Acquisition") : /close|Fund/i.test(t) && !/raises \$/i.test(t) ? "Fund" : /IPO|DRHP/i.test(t) ? "IPO" : /exit|block deal/i.test(t) ? "Exit" : pe ? "PE investment" : "Funding", round: (t.match(/Series [A-C]|seed|first close|controlling stake|minority stake|block deal/i) || [""])[0], amount: meta(t), investors: pe ? "" : (t.match(/led by ([\w ]+)|from ([\w ]+)/) || [, ""])[1] || "", sector: /hospital|health|diagnostic/i.test(t) ? "Healthcare" : /fintech|credit|NBFC|lend/i.test(t) ? "Financial services" : /EV|renewable/i.test(t) ? "Climate & energy" : /SaaS|software/i.test(t) ? "Software" : /snack|commerce/i.test(t) ? "Consumer" : /chemical/i.test(t) ? "Chemicals" : /real estate/i.test(t) ? "Real estate" : "Multi-sector" };
      }),
      vcStories: v.slice(0, 10).map((id) => item(p, id, { kind: /raises/.test(titleFor(p, id)) ? "Funding" : /acquired/.test(titleFor(p, id)) ? "M&A" : /close/.test(titleFor(p, id)) ? "Fund" : /IPO|DRHP/.test(titleFor(p, id)) ? "IPO/Exit" : /lays off|shuts/.test(titleFor(p, id)) ? "Layoffs/Shutdown" : "Trend" })),
      peStories: e.slice(0, 8).map((id) => item(p, id, { kind: /controlling|private/.test(titleFor(p, id)) ? "Buyout" : /minority/.test(titleFor(p, id)) ? "Minority growth" : /exit|IPO/.test(titleFor(p, id)) ? "Exit" : /closes/.test(titleFor(p, id)) ? "Fundraise" : /credit/.test(titleFor(p, id)) ? "Private credit" : "Trend" })),
      vcPulse: "Capital is flowing to fintech infrastructure, healthtech and climate, while consumer internet sees smaller rounds and one shutdown. Domestic LPs are increasingly visible in fund closes.",
      pePulse: "Control deals in healthcare and a large fund close show PE firms leaning into Indian mid-market buyouts, while exits keep coming through block deals and IPO offers for sale.",
    };
    if (props.vcDealOfDay) {
      json.vcDealOfDay = { id: v[0], title: "Acme Credit's $25M Series B", whatHappened: "Acme Credit, a lender to small merchants, raised $25M led by Growth Fund. Existing investors also participated.", thesis: ["Investors are likely betting that order data lets it underwrite shops banks can't.", "A huge base of underserved small merchants.", "Repeat borrowing could make customer acquisition cheap over time."], risks: ["Defaults rising as it enters new cities.", "Competition from banks and payment apps lending to the same shops.", "Regulatory changes for digital lending."], askFounder: ["What are 90-day default rates by city cohort?", "What share of loans are repeat borrowers?", "How does CAC compare with lifetime interest margin?"], concept: "Unit economics after credit losses: for lenders, profit per customer must subtract expected defaults, not just acquisition and servicing costs." };
      json.peDealOfDay = { id: e[0], title: "Controlling stake in a hospital chain", whatHappened: "A global PE firm is buying a majority stake in a hospital chain from the founding family. The deal values the chain at about ₹9,000 crore enterprise value.", thesis: ["The fund is likely betting that adding beds and new cities can grow EBITDA fast.", "Professionalising management and procurement can lift margins.", "Bolt-on acquisitions of smaller hospitals at lower multiples (buy-and-build)."], risks: ["Doctor attrition after the founders step back.", "Price caps or regulation on healthcare charges.", "Paying a full multiple leaves little room for error."], exitRoutes: ["IPO on Indian exchanges", "Sale to a larger hospital group", "Secondary sale to another PE fund"], askFounder: ["How much of revenue depends on the top 20 doctors?", "What is EBITDA per bed for mature vs new hospitals?", "What capex is needed per new bed?"], concept: "Control premium: buyers pay more than minority prices because control lets them change strategy, management and capital structure." };
    }
  } else {
    const a = all.filter((i) => i[0] === "a"), ins = all.filter((i) => i[0] === "i");
    json = { ai: a.slice(0, 6).map((id, k) => item(p, id, { level: [2, 4, 3, 4, 5, 1][k] || 3, tryThis: ["Write a SKILL.md for your case-notes format.", "Compare five fund websites in one prompt.", "Connect Google Drive in Claude.", "Schedule a weekly sector-news summary.", "Call an API from a short script.", "Ask for a critique of your last answer."][k] })), insider: ins.slice(0, 4).map((id) => item(p, id, { takeaway: "Ownership in the rare outlier matters more than avoiding losers." })) };
  }
  return json;
}

const realFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  if (/api\.(anthropic|openai)\.com/.test(String(url))) { sim.paidCalls = (sim.paidCalls || 0) + 1; return new Response("{}", { status: 401 }); }
  url = String(url);
  if (sim.delayMs) await new Promise((r) => setTimeout(r, sim.delayMs));
  const feed = FEEDS.find((f) => f.url === url);
  if (feed) {
    if (sim.feeds === "down") return new Response("blocked", { status: 403 });
    if (/moneycontrol|vccircle/.test(url)) return new Response("forbidden", { status: 403 }); // realistic: some feeds fail
    return new Response(rss(feedItems(feed), feed), { headers: { "content-type": "application/rss+xml" } });
  }
  if (url.startsWith("https://example.com/")) {
    const d = findSnippet(url);
    return new Response(`<html><head><meta property="og:description" content="${(d || "A short description of this story that is long enough.").replace(/"/g, "")}"></head><body></body></html>`, { headers: { "content-type": "text/html" } });
  }
  if (url.includes("finance.yahoo.com")) {
    const sym = decodeURIComponent(url.split("/chart/")[1].split("?")[0]);
    const [p, pr] = MK[sym] || [100, 99];
    return new Response(JSON.stringify(quote(sym, p, pr)));
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    if (url.includes("/models?")) return new Response(JSON.stringify({ models: ["gemini-4-hydrogen", "gemini-4-neon", "gemini-4-carbon", "gemini-3.8-flash", "gemini-3.9-flash-preview", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash-image"].map((n) => ({ name: "models/" + n, supportedGenerationMethods: ["generateContent"] })) }));
    const model = url.split("/models/")[1].split(":")[0];
    sim.calls.push(model);
    sim.keys = sim.keys || []; sim.keys.push((url.match(/key=([^&]+)/) || [])[1] + ":" + model);
    if (/neon|carbon|argon/.test(model) && !/key=paid/.test(url)) return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, per day" } }), { status: 429 });
    if (sim.gemini === "hang") return new Promise((_, rej) => opts.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "TimeoutError" }))));
    if (sim.gemini === "flash-quota" && !/lite/.test(model)) return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, per day" } }), { status: 429 });
    if (sim.gemini === "rpm-once" && !sim._rpmHit) { sim._rpmHit = true; return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 5", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }, { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "6s" }] } }), { status: 429 }); }
    if (sim.gemini === "all-quota") return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded: requests per day" } }), { status: 429 });
    const body = JSON.parse(opts.body);
    const json = fakeGemini(body, model);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "…", thought: true }, { text: JSON.stringify(json) }] } }] }));
  }
  if (url.includes("dictionaryapi.dev")) return new Response("[]");
  return realFetch(url, opts);
};
