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

function fakeX(p) {
  const cats = [...p.matchAll(/^- (\w+) \(/gm)].map((m) => m[1]);
  const id = (pref) => (ids(p).find((x) => x.startsWith(pref)) || "b0");
  const T = {
    news: [
      { format: "thread", text: "A small-merchant lender just raised $25M. Sounds routine. It isn't: it's a bet that kirana stores can be underwritten from their order data.", thread: ["What happened: Acme Credit raised a $25M Series B led by Growth Fund. It lends working capital to small merchants.", "Why it matters: banks struggle to assess tiny shops. Lenders that see daily orders can price risk better.", "The question to watch: do defaults stay low as it expands to new cities? That decides whether this scales."], hook: "Curiosity gap: 'routine' news reframed as a bigger bet", style: "Finshots", src: [id("v")] },
      { format: "single", text: "The RBI held the repo rate today. For your EMI, nothing changes yet. For banks, the bigger signal is the tone: room to cut if inflation stays low.", hook: "Answers 'what does this mean for me' in the first line", style: "Finshots", src: [id("p")] },
      { format: "single", graphic: { kind: "headline", label: "Update", title: "Steel prices rise for a third straight month", subtitle: "Confirmed: monthly price data. Not yet known: impact on car prices." }, text: "Steel prices are up for a third straight month. Good news for steel mills' margins. Less good for carmakers and builders who buy the steel.", hook: "Winners and losers framing in two short sentences", style: "Original", src: [id("b")] },
    ],
    opinion: [
      { format: "single", text: "Unpopular view: the best Indian fintech moat isn't technology. It's distribution through people shop owners already trust. Software is copyable; trust takes years.", hook: "Contrarian opener, then one clear reason", style: "Original", src: [id("v")] },
      { format: "thread", text: "Everyone talks about startup valuations. I think the more important number in today's deals is something else: how many rounds were insiders following on.", thread: ["When existing investors lead again, it's usually conviction, or a lack of outside interest. The press release won't tell you which.", "The tell is the price. Flat or lower price with insiders = bridge. Higher price with a new lead = real demand.", "Counter-point: insider rounds are faster and cheaper to close. Not every one is a red flag."], hook: "Shifts attention to an overlooked metric", style: "Aswath Damodaran", src: [id("v")] },
      { format: "single", text: "Private credit is quietly becoming the most important source of growth capital for Indian mid-sized companies. Not glamorous. Very consequential.", hook: "Short, declarative claim that invites replies", style: "Original", src: [id("e")] },
    ],
    explainer: [
      { format: "thread", text: "A PE fund buying a hospital chain will say it 'paid 12x EBITDA'. Here's what that means, in 4 posts.", thread: ["EBITDA is roughly operating cash profit before interest, tax and depreciation.", "12x means the fund valued the whole business at 12 times that profit. Say EBITDA is ₹500 crore: EV ≈ ₹6,000 crore (illustrative).", "Why hospitals get high multiples: steady demand, pricing power, long runway to add beds."], hook: "Takes a jargon phrase from today's news and decodes it", style: "Tavaga", src: [id("e")], graphic: { kind: "explainer", title: "What '12x EBITDA' means", subtitle: "How PE funds price a whole business", points: ["EBITDA ≈ operating cash profit", "Multiple × EBITDA = enterprise value", "Steady, growing cash flows earn higher multiples", "Equity value = EV minus net debt"], example: "EBITDA ₹500 cr × 12 = ₹6,000 cr EV (illustrative)" } },
      { format: "thread", text: "What is a DRHP and why does every IPO story mention it? A 3-post explainer.", thread: ["DRHP = Draft Red Herring Prospectus. It's the first document a company files with SEBI before an IPO.", "It shows the business, risks, financials, who owns what and why they're raising money."], hook: "Question hook on a term people see but rarely understand", style: "Finshots", src: [id("v")], graphic: { kind: "explainer", title: "The DRHP, decoded", subtitle: "The first step to an Indian IPO", points: ["Filed with SEBI before an IPO", "Explains the business and its risks", "Shows who owns what, and at what cost", "Lists fresh issue vs offer for sale"], example: "Fresh issue: money to company. OFS: money to sellers." } },
      { format: "single", text: "Repo rate in one line: the rate at which the RBI lends to banks. When it falls, loans usually get cheaper a few months later.", hook: "One-line definition plus the 'so what'", style: "Tavaga", src: [id("p")], graphic: { kind: "ladder", label: "Skill tree", title: "The VC analyst skill tree", points: ["Read deal news daily", "Build market maps", "Understand unit economics", "Write investment memos", "Develop judgement"] } },
    ],
    company: [
      { format: "thread", text: "Why would a listed FMCG giant buy a small D2C snack brand? Three reasons, none of them about this year's revenue.", thread: ["1. Speed: building a new brand online takes years; buying one takes months.", "2. Learning: D2C brands know digital marketing and fast product launches.", "3. Distribution: plug the brand into thousands of stores overnight. The question is whether the founders stay."], hook: "Question + 'none of them are obvious' curiosity", style: "Sahil Bloom", src: [id("v")] },
      { format: "single", text: "A $1.2B deal for an IT services firm tells you clients are still paying for cloud migration even as AI budgets grow. Worth watching what share is AI work.", hook: "Connects one deal to a bigger industry shift", style: "Original", src: [id("b")] },
      { format: "single", text: "Steelmakers have pricing power for now because of a safeguard duty. The business question: what happens to margins when the duty is reviewed?", hook: "Frames a policy-dependent advantage", style: "Aswath Damodaran", src: [id("b")] },
    ],
    casestudy: [
      { format: "thread", text: "In 2026 a founding family sold control of the hospital chain it built. The story of why families sell is one every PE student should know.", thread: ["Most Indian PE deals are minority stakes. Families rarely give up control.", "So when they do, it's usually one of three things: succession, capital needs too big to fund, or a price too good to refuse.", "For the PE buyer, control means it can professionalise management and plan the exit.", "Lesson: in India, the seller's 'why now' is often more important than the multiple."], hook: "Story-led hook with a promised lesson", style: "Sahil Bloom", src: [id("e")] },
      { format: "thread", text: "An agritech startup shut down this week after failing to raise. The lesson isn't 'agritech is hard'. It's about runway.", thread: ["Fundraising takes 6 months. If you start with 6 months of cash, you're already late.", "The best founders raise when they don't need to."], hook: "Rejects the obvious lesson to promise a better one", style: "Sahil Bloom", src: [id("v")] },
      { format: "single", text: "A seed fund just closed ₹400 crore mostly from family offices. Ten years ago that money would have come from abroad. That shift is the story.", hook: "Then vs now contrast", style: "Original", src: [id("v")] },
    ],
    ai: [
      { format: "single", text: "Browser AI that can work across tabs changes one finance task overnight: comparing five companies' websites into a table. What took an hour now takes minutes.", hook: "Concrete task, concrete time saved", style: "Original", src: [id("a")] },
      { format: "thread", text: "This week I built my first Claude Skill: [what it does]. Three things I learned:", thread: ["1. The description line matters most. It decides when the AI uses the skill. [your example]", "2. One worked example beats ten instructions.", "3. It saved me [time] on [task]."], hook: "Learning-in-public template; fill the [brackets] honestly", style: "Original", src: [id("a")] },
      { format: "single", text: "Tip: before asking AI to analyse a company, paste its annual report and ask 'what are the 5 numbers an investor would check first, and where are they?'", hook: "Actionable tip people can try immediately", style: "Tavaga", src: [] },
    ],
    data: [
      { format: "single", text: "Today's market in one chart: Indian indices up modestly, India VIX down sharply, gold lower. A calm day for equities.", hook: "Numbers-first summary with a chart", style: "Kobeissi Letter", src: [], graphic: { kind: "chart", datasetId: "mkt_day", title: "How markets moved today" } },
      { format: "single", text: "Today's Indian deal flow by type: funding rounds still dominate, but PE and exits are a bigger share than usual.", hook: "Leads with a count and a twist", style: "Kobeissi Letter", src: [], graphic: { kind: "tierlist", title: "Startup business models by speed to profit", subtitle: "Illustrative, by a stated rule", tiers: [{ label: "S", items: ["B2B SaaS", "Lending (good data)"] }, { label: "A", items: ["D2C with repeat buyers"] }, { label: "B", items: ["Quick commerce", "Edtech"] }, { label: "C", items: ["Social apps"] }] } },
      { format: "single", text: "The biggest disclosed deals today, in one chart. Healthcare PE dwarfs every startup round.", hook: "Ranking chart with a surprising top", style: "Kobeissi Letter", src: [], graphic: { kind: "chart", datasetId: "deals_top", title: "Biggest disclosed deals today" } },
    ],
    engagement: [
      { format: "poll", text: "Quick poll for founders, investors and MBA folks:", poll: { question: "What decides a startup's valuation most?", options: ["Growth rate", "Market size", "Team", "Investor demand"] }, hook: "Low-effort vote on a debatable question", style: "Original", src: [] },
      { format: "thread", text: "Quiz: a PE fund buys a company at 10x EBITDA and sells at 10x five years later. Can it still make 2.5x? Answer in the reply.", thread: ["Yes. Returns come from EBITDA growth and paying down debt, not just a higher multiple."], hook: "Quiz with the answer in the reply drives engagement", style: "Original", src: [] },
      { format: "single", text: "Debate: should early-stage funds in India take more domestic LP money even if it comes with shorter patience? Make your case.", hook: "Open question with two reasonable sides", style: "Original", src: [id("v")] },
    ],
    humor: [
      { format: "single", text: "MBA life: 9 am lecture on 'work-life balance'. 2 am group call on the same assignment.", hook: "Relatable contrast", style: "Original", src: [], graphic: { kind: "meme", panels: [{ label: "The syllabus", text: "Session 4: Managing work-life balance" }, { label: "The group chat at 2 am", text: "can someone just make the last 3 slides" }] } },
      { format: "single", text: "Every VC deck: 'We are the Uber of X.' Every founder in diligence: 'We are nothing like Uber.'", hook: "Industry in-joke", style: "Original", src: [], graphic: { kind: "meme", panels: [{ label: "In the pitch", text: "We're the Uber of B2B chemicals" }, { label: "In diligence", text: "We're completely unlike Uber, please stop asking" }] } },
      { format: "single", text: "Finance student level up: you now see 'EBITDA' in a news headline and feel something.", hook: "Self-aware humor for the niche", style: "Original", src: [], graphic: { kind: "grid", label: "Starter pack", title: "The VC intern starter pack", points: ["40 tabs of market maps", "'Any thoughts?' DMs", "A TAM slide", "Cold coffee", "Founder podcast at 2x", "Notion page called 'Theses'"] } },
    ],
    journey: [
      { format: "thread", text: "Week [n] of teaching myself VC and PE. What I read, learned, built and got wrong:", thread: ["Read: today's PE Desk stories on [deal] and the Academy lesson on the distribution waterfall.", "Learned: [one concept in your words].", "Built: [what you made this week].", "Got wrong: [one honest mistake]."], hook: "Weekly log readers can follow", style: "Original", src: [id("e")] },
      { format: "single", text: "My 2026 Wrapped: [x] deals studied, [y] Academy lessons, top skill: [skill], biggest lesson: [lesson].", hook: "Year-end template everyone recognises", style: "Original", src: [], graphic: { kind: "grid", label: "2026 Wrapped", title: "My 2026 in finance, wrapped", points: ["[x] deals studied", "[y] lessons done", "Top skill: [skill]", "Biggest lesson: [lesson]"] } },
      { format: "single", text: "Six months ago I couldn't read a term sheet. Today I [real milestone]. I didn't study more. I changed one thing: [what].", hook: "Before/after with a single change", style: "Sahil Bloom", src: [] },
    ],
    resources: [
      { format: "thread", text: "3 essays worth your weekend if you want to understand how venture really works:", thread: ["1. Why seed funds need more shots on goal: the power law explained.", "2. What makes a great Series A board member.", "3. Founders, stop optimising for valuation."], hook: "Curated list with a clear audience", style: "Original", src: [id("i")] },
      { format: "single", text: "If you're new to PE, learn these 5 terms first: EV, EBITDA, MOIC, IRR, leverage. Everything else builds on them.", hook: "Short list for beginners", style: "Tavaga", src: [] },
      { format: "single", text: "The best free way to learn how Indian companies work: read the 'risk factors' section of any DRHP. It's honest in a way annual reports rarely are.", hook: "Unexpected resource recommendation", style: "Original", src: [id("v")] },
    ],
  };
  const F = { news: [0, 23, 3], opinion: [25, 10, 11], explainer: [6, 35, 40], company: [30, 21, 29], casestudy: [28, 15, 23], journey: [42, 34, 17], ai: [8, 1, 22], data: [37, 5, 37], engagement: [16, 9, 30], humor: [4, 7, 33], resources: [19, 11, 27] };
  const posts = [];
  for (const c of cats) (T[c] || []).forEach((x, k) => posts.push({ category: c, formatId: (F[c] || [])[k] ?? 0, angle: x.hook.split(":")[0].slice(0, 40), format: x.format, text: x.text, thread: x.thread || [], poll: x.poll, hook: x.hook, style: x.style, sourceIds: x.src.filter(Boolean), graphic: x.graphic }));
  return { posts };
}

function fakeGemini(body, model) {
  const p = body.contents[0].parts[0].text;
  const props = body.generationConfig.responseSchema?.properties || {};
  const all = ids(p);
  let json;
  if (props.posts || /X post drafts/.test(p)) json = fakeX(p);
  else if (props.brief || /business = b\*/.test(p)) {
    const b = all.filter((i) => i[0] === "b"), pol = all.filter((i) => i[0] === "p"), g = all.filter((i) => i[0] === "g");
    json = {
      brief: [pol[0], all.find((i) => i[0] === "b"), g[0]].filter(Boolean).map((id, k) => ({ id, headline: titleFor(p, id), sowhat: ["Loans won't get cheaper yet, but the door to a cut is open; banks and NBFCs react first.", "Better margins for steelmakers, higher input costs for carmakers and builders.", "Lower US rates tend to pull foreign money into markets like India."][k], tag: ["Policy", "Companies", "Global"][k], analysis: props.brief?.items?.properties?.analysis ? "The decision keeps borrowing costs steady for now. The signal matters more than the hold: a cut becomes possible if inflation stays low, which would help rate-sensitive sectors first. Watch bank deposit and lending rates over the next two quarters." : undefined })),
      business: b.slice(0, 10).map((id) => item(p, id)),
      policy: pol.filter((id) => !/rally/i.test(titleFor(p, id))).slice(0, 5).map((id, k) => item(p, id, { impact: [5, 4, 4, 3, 3][k], scope: ["Nationwide", "Nationwide", "Sector", "Sector", "Sector"][k], sector: ["Banking", "", "Capital markets", "Insurance, EV", "Electronics"][k] })),
      global: g.slice(0, 5).map((id) => item(p, id)),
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
