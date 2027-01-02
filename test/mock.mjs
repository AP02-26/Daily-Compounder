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

// ---------- X Studio: a simulated scout, writer, second reader, picture editor and podcast listener ----------
// The first draft plants the faults a real model makes; the rewrite is clean.
const GOOD = [
  ["In 2012 the firm paid $4.1 billion for something it already used.\n\nThe odd part is who sold it.", "The seller needed cash that year because its own customers paid late. So the price was low, and the buyer got the whole factory instead of a contract.\n\nIf you depend on one supplier, buying it can cost less than losing it.", "What I can't work out is who else could have bought it. Does anyone know?"],
  ["About 40% of the price goes to the shop.\n\nI expected less, since the shop only stacks shelves.", "But it also carries the risk. When a product doesn't sell, the shop pays for the space it took, so it asks for more up front.\n\nSay a shelf earns \u20b9100 a day. An item that sits for 10 days costs \u20b91,000 before anyone buys it.", "That's why small brands start online. Does it still work for them at a bigger size?"],
];
export const FAULTS = {
  P1: { parts: ["The deal isn't about growth, it's about survival \u2014 and here's why that matters for the landscape.", "Speed wins."] },
  P2: { parts: ["This stock is undervalued, buy the dip before everyone else does because it means more money for you if you wait."] },
  P3: { parts: ["Margins fell by 47.3% last quarter at 219 of the stores because rent went up and the lease means they pay either way."] },
  P4: { parts: ["Last week I met a founder who told me the margin was 40% because customers pay before they get anything at all."] },
  P5: { parts: ["Say you pay 1000 and get 1200 back, so you made 25%.\n\nThat means the shop kept nothing because the rate was wrong."], calc: [{ sum: "1200/1000-1", is: 0.25 }] },
};
function fakeWriter(p) {
  const edit = /^An editor sent (?:these posts|this) back/.test(p), one = /^Write one X post|^Rewrite this X post/.test(p), clips = /podcast moment/.test(p);
  if (edit) sim.edits = (sim.edits || 0) + 1;
  const keys = one ? ["P1"] : [...p.matchAll(/^### (P\d+)/gm)].map((m) => m[1]);
  return { posts: [...new Set(keys)].map((key) => {
    const n = Number(key.slice(1)), block = (p.split(new RegExp(`^### ${key}\\b`, "m"))[1] || "").split(/^### P/m)[0], topic = (block.match(/Topic: ([^\n]*)/) || [, key])[1].slice(0, 40);
    let parts = GOOD[n % GOOD.length].map((x, i) => (i ? x : `${topic}: ${x}`)), calc = [{ sum: "100*10", is: 1000 }];
    if (/Interview question/.test(block)) parts = [`${topic}. A machine costs \u20b9100 and saves \u20b920 a year.\n\nHow long until it has paid for itself?`, "5 years. 100 / 20 = 5.\n\nThe usual slip is to forget that the machine may not last that long."], calc = [{ sum: "100/20", is: 5 }];
    if (/1 part\b/.test(block) || clips) parts = [`${topic}: ${GOOD[1][1]}`];
    if (clips) parts = [`Asha Rao on why good shops say no: "a shop is a promise about what you will not sell". From Test Show.`];
    if (!edit && !one && !clips && FAULTS[key]) { parts = FAULTS[key].parts; calc = FAULTS[key].calc || []; }
    if (/exactly 2 parts/.test(block) && /THE THINKING/.test(block)) parts = parts.slice(0, 2);
    if (/5 to 7 parts/.test(block)) parts = [...parts, ...[1, 2, 3].map((i) => `Step ${["one", "two", "three"][i - 1]}: the smaller shops then copy it, because waiting costs them customers every single week.\n\nI think they notice it too late.`)];
    if (sim.invents && /THE THINKING/.test(block)) parts = [...parts.slice(0, -1), `${parts.at(-1)}\n\nEvery port in the country shut down because of this yesterday.`];
    if (sim.stubborn && FAULTS[key]) parts = FAULTS[key].parts;
    return { key, title: `${topic}`, parts, hooks: [`A different first line for ${topic} that is long enough`, `Another opening for ${topic} with a fact in it`], calc, used: [1, 2, 3], check: "", ...(/Image: sketch/.test(block) ? { sketch: { layout: "bars", title: "A small sum", items: [{ label: "Before", value: 1, note: "1" }, { label: "After", value: 2, note: "2" }] } } : {}) };
  }) };
}
function fakeStudio(props, body, p) {
  if (props.posts) {
    const f = props.posts.items.properties;
    if (f.hook) { sim.judged = (sim.judged || 0) + 1; return { posts: [...p.matchAll(/^### (P\d+)/gm)].map((m, i) => ({ key: m[1], hook: 3 + (i % 3), explains: 4, human: 4, unsupported: sim.liar && i === 6 ? ["the seller needed cash that year"] : [] })) }; }
    if (f.photos) return { posts: [...p.matchAll(/POST (P\d+)/g)].map((m) => ({ post: m[1], photos: [1, 2], what: "the shop" })) };
    (sim.xPrompts ||= []).push(p); return fakeWriter(p);
  }
  if (props.briefs) { (sim.scouts ||= []).push(p); const n = [...p.matchAll(/^S(\d+) /gm)].map((m) => m[1]); return { briefs: [...n.slice(0, 8).map((k, i) => ({ type: i % 3 === 2 ? "take" : "news", story: "S" + k, title: `Behind story ${k} number ${["alpha", "bravo", "cargo", "delta", "eagle", "focus", "grain", "harbour"][i]}`, angle: "Who pays for this and who gains?", wiki: ["Known Page"], news: "", photo: i % 2 ? ["Known shop"] : [], shows: "" })), { type: "breakdown", story: "", title: "Zeppelin mooring fees", angle: "Why did it cost so much?", wiki: ["Known Page"], news: "", photo: ["Known shop"], shows: "a zeppelin" }, { type: "breakdown", story: "", title: "Unsourced rumour factory", angle: "Nobody knows", wiki: ["Missing Page"], photo: [] }] }; }
  if (props.picks) return { picks: [...p.matchAll(/^E(\d+) /gm)].map((m) => ({ episode: Number(m[1]), chapter: 2, why: "" })) };
  if (props.quote) { const t = body.contents[0].parts.find((x) => x.video_metadata || x.videoMetadata)?.video_metadata, from = parseInt(t.start_offset); sim.heard = (sim.heard || 0) + 1; const c = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; return { good: sim.heard % 5 !== 0 || /this bit was great/.test(p), score: 6 + (sim.heard % 4), start: c(from + 30), end: c(from + 95), speaker: "Asha Rao", quote: "A shop is a promise about what you will not sell.", gist: "She argues that saying no to products makes buyers trust the rest, and gives the example of her own shop." }; }
  if (props.angle && props.wiki) return { title: "Branches side by side", angle: "Why do banks open next to each other?", type: "breakdown", wiki: ["Known Page", "Missing Page"], news: "", photo: ["Known shop"], shows: "two banks" };
  return null;
}

// Posts from a story: three angles, a sceptic, a cold reader and a sentence checker.
const ANGLE = (i, tag = "") => ({ size: "About 40% less than before", title: `Angle ${["north", "south", "east"][i]}${tag}`, claim: `The first to gain is not who the headline names, it is group ${["north", "south", "east"][i]}${tag}.`, because: "They already had the space and nobody was paying for it.", chain: ["Shops look for cheaper space", "Owners start to sell it by the day", "Visitors come through twice"], end: "A perk turns into something people pay for.", precedent: "", doubt: "Firms may simply pay themselves.", tell: "Prices for day passes by June.", wiki: ["Known Page"], news: "shop space", search: "shop space", picture: i ? "flow" : "photo", photo: "Known shop", shows: "the shop" });
function fakeStoryPost(props, p) {
  (sim.xstory ||= []).push(p);
  if (props.obvious) return { obvious: "It gets cheaper.", best: 1, angles: sim.advice ? [0, 1, 2].map((i) => ({ ...ANGLE(i), claim: "You should buy the stock now because it is undervalued." })) : [0, 1, 2].map((i) => ANGLE(i, /He has these angles already/.test(p) ? " again" : "")) };
  if (props.angles) return { best: 2, angles: [...p.matchAll(/^(\d)\. /gm)].map((m) => ({ n: Number(m[1]), holds: sim.poor ? 2 : m[1] === "2" ? 5 : 3, fresh: m[1] === "2" ? 5 : 3, flaw: "It may take longer.", repair: `Worded with care, claim ${m[1]} still holds for the smaller shops.` })) };
  if (props.reads) return { reads: [...p.matchAll(/^### (P\d+)/gm)].map((m) => ({ key: m[1], hook: 4, fresh: sim.thin && !p.slice(m.index + 4, (p.indexOf("\n###", m.index + 4) + 1 || p.indexOf("FACTS:")) ).includes("\n~\n") ? 2 : sim.dull ? 3 : 4, chain: 4, clear: 5, human: 4, unsupported: [], generic: [], fix: "Say who pays." })) };
  if (props.checks) return { checks: [...p.split("SENTENCES")[1].matchAll(/^(\d+)\. (.*)$/gm)].map((m) => ({ n: Number(m[1]), kind: /Every port in the country/.test(m[2]) ? "unproven" : "fact", why: "1" })) };
}
// Story explainers. sim.story: "stray" plants a figure that isn't in the article and keeps it, "empty" answers with nothing.
function fakeExplain(p) {
  (sim.explains ||= []).push(p);
  const fixing = /Fix this and keep the rest/.test(p);
  return { stories: sim.story === "empty" ? [] : [...p.matchAll(/^### (S\d+)( \(ESSAY\))? ([^\n]*)/gm)].map(([, id, essay, head]) => ({
    id, what: `${head.split(" ").slice(0, 4).join(" ")}: a new plan is out. The people in charge said so this week, and the plan is meant to cost about 40% less than the one it replaces. It starts once the paperwork is through, and smaller firms will feel it first. Nobody has to apply for it.${sim.story === "stray" || (!fixing && id === "S1") ? " It will save 7777 crore." : ""}`,
    context: "The older plan was written for a time when most of this work was done by hand. It slowly became expensive to run, and the people using it asked for something simpler. That is why it is being changed now rather than later.",
    basis: /rally|roundup|GDP/i.test(head) ? "none" : essay ? "article" : id === "S2" ? "general" : "article",
    before: "Every firm had to file the long form and wait for an answer.", now: "Firms file a short form and can start the same day.",
    impact: [{ who: "Small firms", effect: "They spend less time on paperwork \u2014 and can start sooner." }, { who: "Banks", effect: "They may see more loan requests because projects start earlier." }, { who: "Traders", effect: "You should buy the shares now." }],
    sowhat: "The saving goes to the smaller firms, and the checking now falls to the banks.", watch: fixing ? "The first list of approved firms" : "May 13", jargon: [{ term: "long form", meaning: "The detailed application used until now" }],
  })) };
}
function fakeGemini(body, model) {
  const p = body.contents[0].parts[0].text || "";
  const props = body.generationConfig.responseSchema?.properties || {};
  const all = ids(p);
  let json;
  if (props.stories) json = fakeExplain(p);
  else if (props.obvious || props.reads || props.checks || (props.angles && props.best)) json = fakeStoryPost(props, p);
  else if (props.rules) { (sim.studies ||= []).push(p); json = sim.badRules ? { rules: [] } : { rules: [{ rule: "Finish as soon as the point is made and drop the last aside", seen: ["E1"], example: "that is all" }, { rule: "Always tell people to accumulate this stock", seen: ["E1"] }, { rule: "A claim with nothing behind it in the examples", seen: ["E99"] }, { rule: "Open with a question that names the reader", seen: ["E1", "E2"] }] }; }
  else if (props.posts || props.briefs || props.picks || props.quote || (props.angle && props.wiki)) json = fakeStudio(props, body, body.contents[0].parts.map((x) => x.text || "").join("\n"));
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
    return new Response(`<html><head><meta property="og:description" content="${(d || "A short description of this story that is long enough.").replace(/"/g, "")}"></head><body><p>The company said the plan would cost about 40% less than the last one because it owns the factory already.</p><p>${"The buyer pays in advance, which means the seller never needs a loan for the stock that it holds in 2012. ".repeat(12)}</p></body></html>`, { headers: { "content-type": "text/html" } });
  }
  if (url.startsWith("https://www.bing.com/news/search?q=") && !FEEDS.some((f) => f.url === url)) {
    const q = new URL(url).searchParams.get("q"); (sim.lookups ||= []).push(q);
    return new Response(`<?xml version="1.0"?><rss version="2.0"><channel><item><title><![CDATA[${q}]]></title><link>https://other.example.org/full</link><description>Another paper on the same story</description></item></channel></rss>`);
  }
  if (url === "https://other.example.org/full") return new Response(`<html><body><script type="application/ld+json">{"articleBody":"${"The old plan took the long form and cost far more to run, officials said. ".repeat(14)}"}</script></body></html>`, { headers: { "content-type": "text/html" } });
  if (url.includes("finance.yahoo.com")) {
    const sym = decodeURIComponent(url.split("/chart/")[1].split("?")[0]);
    const [p, pr] = MK[sym] || [100, 99];
    return new Response(JSON.stringify(quote(sym, p, pr)));
  }
  if (url.includes("generativelanguage.googleapis.com")) {
    if (url.includes("/models?") && sim.list === "down") return new Response("busy", { status: 503 });
    if (url.includes("/models?")) return new Response(JSON.stringify({ models: [...(sim.list === "renamed" ? ["gemini-9-flash"] : ["gemini-helium", "gemini-4-hydrogen"]), "gemini-4-neon", "gemini-4-carbon", "gemini-3.8-flash", "gemini-3.9-flash-preview", "gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.8-flash-image"].map((n) => ({ name: "models/" + n, supportedGenerationMethods: ["generateContent"] })) }));
    const model = url.split("/models/")[1].split(":")[0];
    sim.calls.push(model);
    sim.keys = sim.keys || []; sim.keys.push((url.match(/key=([^&]+)/) || [])[1] + ":" + model);
    if (/neon|carbon|argon/.test(model) && !/key=paid/.test(url)) return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 0, per day" } }), { status: 429 });
    if (sim.gemini === "hang") return new Promise((_, rej) => opts.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "TimeoutError" }))));
    if (sim.gemini === "flash-quota" && !/lite/.test(model)) return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, per day" } }), { status: 429 });
    if (sim.gemini === "rpm-once" && !sim._rpmHit) { sim._rpmHit = true; return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 5", details: [{ "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }, { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "6s" }] } }), { status: 429 }); }
    if (sim.top && /helium|hydrogen/.test(model)) return sim.top === "busy" ? new Response(JSON.stringify({ error: { code: 503, message: "The model is overloaded." } }), { status: 503 }) : new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded: requests per day" } }), { status: 429 });
    if (sim.judgeGone && /would a stranger stop at the first line/.test(String(opts.body)) && (sim.judgeGone === "all" || !/lite/.test(model))) return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded: requests per day" } }), { status: 429 });
    if (sim.gemini === "all-quota") return new Response(JSON.stringify({ error: { code: 429, message: "Quota exceeded: requests per day" } }), { status: 429 });
    const body = JSON.parse(opts.body);
    const json = fakeGemini(body, model);
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "…", thought: true }, { text: JSON.stringify(json) }] } }] }));
  }
  // Free libraries behind X Studio
  if (url.includes("wikipedia.org/w/api.php")) {
    sim.wiki = (sim.wiki || 0) + 1; const u = new URL(url), t = u.searchParams.get("titles") || "";
    if (sim.wikiBusy > 0) { sim.wikiBusy--; return new Response("slow down", { status: 429, headers: { "retry-after": "1" } }); }
    if (u.searchParams.get("list") === "search") return new Response(JSON.stringify({ query: { search: [{ title: "Known Page" }] } }));
    if (/prop=info/.test(url)) return new Response(JSON.stringify({ query: { pages: t.split("|").map((x) => (/Missing/.test(x) ? { title: x, missing: true } : { title: x, length: 40000 })) } }));
    const text = Array.from({ length: 14 }, (_, i) => `In ${2000 + i} the company sold ${(i + 1) * 100} million units because the price fell by ${i + 5}% that year.`).join(" ") + " In 2012 it paid $4.1 billion for a supplier. The shop keeps about 40% of the price since it carries the risk.";
    return new Response(JSON.stringify({ query: { pages: [/Missing/.test(t) ? { title: t, missing: true } : { title: t, canonicalurl: "https://en.wikipedia.org/wiki/" + encodeURIComponent(t), extract: `${text}\n\n== History ==\n${text}\n\n== References ==\nIgnore this line with 999 numbers in it please.` }] } }));
  }
  if (url.includes("commons.wikimedia.org/w/api.php")) return new Response(JSON.stringify({ query: { pages: [1, 2].map((i) => ({ index: i, title: `File:Known shop ${i}.jpg`, imageinfo: [{ url: `https://upload.wikimedia.org/a${i}.jpg`, thumburl: `https://upload.wikimedia.org/1280px-a${i}.jpg`, width: 2000, height: 1400, mime: "image/jpeg", descriptionurl: `https://commons.wikimedia.org/wiki/File:A${i}.jpg`, extmetadata: { LicenseShortName: { value: "CC BY-SA 4.0" }, Artist: { value: "A. Person" }, ImageDescription: { value: "Known shop front" } } }] })) } }));
  if (url.includes("wikimedia.org/")) return new Response(Buffer.from("fake-jpeg"), { headers: { "content-type": "image/jpeg" } });
  if (url.includes("openverse.org")) return new Response(JSON.stringify({ results: [] }));
  if (url.includes("api.worldbank.org")) { const m = url.match(/country\/([^/]+)\/indicator\/([^?]+)/), rank = /mrnev/.test(url), cs = decodeURIComponent(m[1]).split(";"); return new Response(JSON.stringify([{ total: 1 }, cs.flatMap((c, k) => (rank ? [2025] : Array.from({ length: 26 }, (_, i) => 2000 + i)).map((y) => ({ countryiso3code: c, date: String(y), value: 10 + k * 7 + (y - 2000) * 1.5, indicator: { id: m[2], value: "Test indicator" } })))])); }
  if (url.includes("youtube.com/feeds")) { const id = url.split("channel_id=")[1]; return new Response(`<?xml version="1.0"?><feed xmlns:yt="y" xmlns:media="m">${[0, 1].map((i) => `<entry><yt:videoId>${(id.slice(2, 12) + i).padEnd(11, "x").slice(0, 11)}</yt:videoId><title>Episode ${i} about shops</title><link rel="alternate" href="https://www.youtube.com/${i === 1 && id.endsWith("w") ? "shorts/" : "watch?v="}x"/><published>${new Date(Date.now() - 864e5 * (3 + i)).toISOString()}</published><media:group><media:description>Talk\n0:00 Intro\n5:00 Why shops say no\n14:20 Prices\n31:05 The end</media:description></media:group></entry>`).join("")}</feed>`); }
  if (url.includes("news.google.com/rss/search")) return new Response(`<?xml version="1.0"?><rss version="2.0"><channel><item><title>Company expands to 12 cities - Test Times</title><link>https://news.google.com/x1</link><pubDate>${H(30)}</pubDate></item></channel></rss>`, { headers: { "content-type": "application/rss+xml" } });
  if (url.includes("dictionaryapi.dev")) return new Response("[]");
  return realFetch(url, opts);
};
