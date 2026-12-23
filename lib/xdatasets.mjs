// Real numbers for "Numbers" posts: World Bank data (free, no key), fetched fresh and drawn by code, never by the AI.
//   rank  = latest value for each country, highest first      trend = one line per country over time
//   steps = India only, a few chosen years                    change = first year against latest, per country
import { polite } from "./queue.mjs";

const C = { IND: "India", CHN: "China", USA: "United States", VNM: "Vietnam", BGD: "Bangladesh", IDN: "Indonesia", BRA: "Brazil", KOR: "South Korea", DEU: "Germany", JPN: "Japan", MEX: "Mexico", PHL: "Philippines", ZAF: "South Africa", GBR: "United Kingdom", TUR: "Türkiye", THA: "Thailand", MYS: "Malaysia", PAK: "Pakistan", LKA: "Sri Lanka", NGA: "Nigeria", ISR: "Israel", SGP: "Singapore", EGY: "Egypt", KEN: "Kenya", NPL: "Nepal", POL: "Poland" };
//   [id, title, indicator, kind, countries, from, unit, angle, wiki pages]
const D = [
  ["women-work", "Women in the workforce", "SL.TLF.CACT.FE.ZS", "rank", "IND CHN VNM BGD IDN BRA USA", 0, "% of women aged 15+", "This counts women who have work or are looking for it, unpaid family work included, so never call it paid work. Where India stands, who is ahead that you wouldn't expect, and what it means for the size of the economy.", ["Women in the workforce", "Labour in India"]],
  ["atm-upi", "ATMs per 1 lakh adults", "FB.ATM.TOTL.P5", "trend", "IND BRA", 2004, "", "India never built the ATMs richer countries have, and may never need to. What skipping a step looks like.", ["Unified Payments Interface", "Automated teller machine"]],
  ["farm-jobs", "Share of workers in farming", "SL.AGR.EMPL.ZS", "trend", "IND CHN VNM", 1995, "%", "How fast people leave farming, and compare it with farming's share of the economy.", ["Agriculture in India", "Economy of India"]],
  ["farm-gdp", "Farming's share of GDP", "NV.AGR.TOTL.ZS", "rank", "IND CHN VNM BGD IDN USA PAK", 0, "%", "Set it against how many people work on farms. What the gap says about income per worker.", ["Agriculture in India"]],
  ["factory-share", "Factories as a share of the economy", "NV.IND.MANF.ZS", "trend", "IND VNM CHN", 1995, "%", "Every plan says 25%. Look at the line and say what it actually did.", ["Make in India", "Manufacturing in India"]],
  ["exports", "Exports as a share of GDP", "NE.EXP.GNFS.ZS", "rank", "IND CHN VNM KOR BGD USA MEX", 0, "%", "Vietnam sells almost its whole GDP abroad. Why that isn't a mistake, and what it leaves you exposed to.", ["Economy of Vietnam"]],
  ["remit", "Money sent home by workers abroad", "BX.TRF.PWKR.CD.DT", "steps", "IND", 1990, "$ billion", "Bigger than most people think. Who sends it, and what it pays for.", ["Remittance", "Remittances to India"]],
  ["rnd", "Spending on research", "GB.XPD.RSDV.GD.ZS", "rank", "ISR KOR USA CHN DEU BRA IND", 0, "% of GDP", "The gap isn't only about government. What companies do differently in the countries on top.", ["List of sovereign states by research and development spending"]],
  ["fertility", "Children per woman", "SP.DYN.TFRT.IN", "trend", "IND CHN BGD", 1970, "", "It has already fallen below the level that keeps a population steady. What gets old first: schools, factories or pensions?", ["Total fertility rate", "Demographics of India"]],
  ["electricity", "Electricity used per person", "EG.USE.ELEC.KH.PC", "rank", "USA KOR CHN VNM BRA IND BGD", 0, "kWh a year", "What the number says about factories and air conditioners, and what happens when India catches up.", ["Electricity sector in India"]],
  ["credit", "Loans to people and companies", "FS.AST.PRVT.GD.ZS", "rank", "CHN KOR USA VNM BRA IND IDN", 0, "% of GDP", "Low borrowing can mean safe or can mean stuck. Which one is India?", ["Banking in India"]],
  ["tax", "Tax collected", "GC.TAX.TOTL.GD.ZS", "rank", "ZAF GBR BRA KOR IND IDN USA", 0, "% of GDP", "What a government can and can't promise at this level.", ["Taxation in India", "List of sovereign states by tax revenue to GDP ratio"]],
  ["savings", "How much countries save", "NY.GNS.ICTR.ZS", "rank", "CHN IDN IND KOR VNM USA GBR", 0, "% of GDP", "Savings pay for roads and factories. Where the money comes from when a country saves less than it invests.", ["Saving", "Gross fixed capital formation"]],
  ["air", "Air passengers in India", "IS.AIR.PSGR", "steps", "IND", 1990, "million", "From a luxury to a crowd. What had to change for that, and how small it still is per person.", ["Aviation in India", "Low-cost carrier"]],
  ["internet", "People online", "IT.NET.USER.ZS", "trend", "IND CHN IDN", 2005, "%", "There is one year where the line bends. What happened.", ["Internet in India", "Jio"]],
  ["patents", "Patents filed by residents", "IP.PAT.RESD", "change", "CHN USA KOR IND JPN", 2000, "", "One country's bar makes the others hard to see. What it does and doesn't prove.", ["World Intellectual Property Indicators", "Patent"]],
  ["college", "Young people in college", "SE.TER.ENRR", "trend", "IND CHN", 1995, "%", "How quickly it grew, and why a degree became worth less at the same time.", ["Higher education in India", "Credential inflation"]],
  ["pocket-health", "Health bills people pay themselves", "SH.XPD.OOPC.CH.ZS", "rank", "BGD IND VNM CHN BRA USA THA", 0, "% of health spending", "Why the US is at the bottom of this list, and what a high number does to a family with one bad year.", ["Healthcare in India", "Out-of-pocket expense"]],
  ["cities", "People living in cities", "SP.URB.TOTL.IN.ZS", "trend", "IND CHN", 1960, "%", "Both started at the same place. What China did with it.", ["Urbanisation in India", "Urbanization in China"]],
  ["old", "People over 65", "SP.POP.65UP.TO.ZS", "rank", "JPN DEU KOR USA CHN BRA IND", 0, "% of people", "What Japan's economy tells us about ours in 2055.", ["Aging of Japan", "Population ageing"]],
  ["containers", "Containers through ports", "IS.SHP.GOOD.TU", "rank", "CHN USA SGP KOR MYS VNM IND", 0, "million TEU", "Singapore is one city. Look at where it sits next to a whole country.", ["Port of Singapore", "Container port"]],
  ["gdp-1990", "Income per person, India and China", "NY.GDP.PCAP.CD", "trend", "IND CHN", 1985, "$ per person", "They were level around 1990. Say what the gap is now and one honest reason that isn't just 'factories'.", ["Economic history of China (1949–present)", "Economic liberalisation in India"]],
  ["bangladesh", "Income per person, India and its neighbours", "NY.GDP.PCAP.CD", "trend", "IND BGD PAK", 2000, "$ per person", "For a while Bangladesh was level with India. What one industry did.", ["Economy of Bangladesh", "Textile industry in Bangladesh"]],
  ["mobile", "Phone connections per 100 people", "IT.CEL.SETS.P2", "trend", "IND KEN USA", 2000, "", "India skipped the landline. What else did a cheap phone let it skip?", ["Telecommunications in India", "Technological leapfrogging"]],
  ["yield", "Grain from one hectare", "AG.YLD.CREL.KG", "rank", "USA CHN VNM IDN BGD IND KEN", 0, "kg", "Same crop, same land, very different output. Which part is water, which part is plot size?", ["Agriculture in India", "Green Revolution"]],
  ["power-access", "Homes with electricity", "EG.ELC.ACCS.ZS", "trend", "IND NGA BGD", 1995, "%", "A quiet change. What becomes possible for a business when everyone has a socket.", ["Electricity sector in India", "Saubhagya scheme"]],
  ["invest", "What countries put into roads, factories and homes", "NE.GDI.FTOT.ZS", "trend", "IND CHN USA", 1990, "% of GDP", "China invested over 40% for years. When is that too much?", ["Gross fixed capital formation", "Economy of China"]],
  ["it-share", "Software and services exports", "BX.GSR.CCIS.ZS", "rank", "IND ISR USA CHN PHL BRA VNM", 0, "% of service exports", "What it means when one industry carries this much, now that AI writes code.", ["Information technology in India"]],
  ["life", "How long people live", "SP.DYN.LE00.IN", "trend", "IND CHN USA", 1960, "years", "India added decades in one lifetime. What did most of the work was cheap.", ["Life expectancy", "Healthcare in India"]],
  ["logistics-cost", "How well goods move", "LP.LPI.OVRL.XQ", "rank", "SGP DEU CHN VNM IND IDN BRA", 0, "score out of 5", "What the score measures, and what a day lost at a port does to a small exporter.", ["Logistics Performance Index", "Transport in India"]],
];
export const DATASETS = D.map(([id, title, ind, kind, c, from, unit, angle, wiki]) => ({ key: "d:" + id, type: "numbers", title, ind, kind, c: c.split(" "), from, unit, angle, wiki }));

const nice = (v, unit) => { const x = /billion/.test(unit) ? v / 1e9 : /million/.test(unit) ? v / 1e6 : v; return Math.abs(x) >= 1000 ? Math.round(x) : Math.abs(x) >= 100 ? Math.round(x) : Math.round(x * 10) / 10; };
/** Fetches one dataset. -> { chart, lines, source } or null when the data isn't there. */
export async function loadDataset(d) {
  const url = `https://api.worldbank.org/v2/country/${d.c.join(";")}/indicator/${d.ind}?format=json&per_page=2000${d.kind === "rank" ? "&mrnev=1" : `&date=${d.from}:${new Date().getUTCFullYear()}`}`;
  const r = await polite("worldbank", url, { ms: 12000, tries: 2 });
  const obs = (r?.[1] || []).filter((x) => x.value !== null && x.value !== undefined).map((x) => ({ c: x.countryiso3code, y: Number(x.date), v: nice(x.value, d.unit) }));
  if (!obs.length) return null;
  const name = r[1][0].indicator.value, link = `https://data.worldbank.org/indicator/${d.ind}?locations=${"IN"}`;
  const source = { title: name, url: link, site: "World Bank" };
  let chart, facts;
  const latest = (c) => obs.filter((o) => o.c === c).sort((a, b) => b.y - a.y)[0];
  if (d.kind === "rank") {
    const l = d.c.map((c) => ({ label: C[c] || c, ...(latest(c) || {}), hl: c === "IND" ? 1 : 0 })).filter((x) => x.v !== undefined).sort((a, b) => b.v - a.v);
    if (l.length < 4) return null;
    const years = [...new Set(l.map((x) => x.y))].sort();
    chart = { type: "hbars", title: d.title, sub: `${d.unit ? d.unit + ", " : ""}latest year available (${years.length > 1 ? `${years[0]}-${years.at(-1)}` : years[0]})`, rows: l.map((x) => ({ label: x.label, v: x.v, hl: x.hl || undefined })), source: "World Bank" };
    facts = l.map((x) => `${x.label}: ${x.v} ${d.unit} (${x.y})`);
  } else if (d.kind === "steps") {
    const l = obs.filter((o) => o.c === d.c[0]).sort((a, b) => a.y - b.y); if (l.length < 6) return null;
    const last = l.at(-1), step = Math.max(1, Math.round((last.y - l[0].y) / 6)), pick = l.filter((o) => (last.y - o.y) % step === 0);
    chart = { type: "columns", title: d.title, sub: d.unit, rows: pick.map((o) => ({ label: String(o.y), v: o.v, hl: o.y === last.y ? 1 : undefined })), source: "World Bank" };
    facts = l.filter((o) => (last.y - o.y) % 5 === 0 || o.y >= last.y - 2).map((o) => `${o.y}: ${o.v} ${d.unit}`);
  } else if (d.kind === "change") {
    const l = d.c.map((c) => { const o = obs.filter((x) => x.c === c).sort((a, b) => a.y - b.y); return o.length > 1 ? { label: C[c] || c, a: o[0], b: o.at(-1) } : null; }).filter(Boolean); if (l.length < 3) return null;
    chart = { type: "pairs", title: d.title, sub: `${d.unit ? d.unit + ", " : ""}${l[0].a.y} and ${l[0].b.y}`, a: String(l[0].a.y), b: String(l[0].b.y), rows: l.map((x) => ({ label: x.label, a: x.a.v, b: x.b.v, hl: x.label === "India" ? 1 : undefined })), source: "World Bank" };
    facts = l.map((x) => `${x.label}: ${x.a.v} in ${x.a.y}, ${x.b.v} in ${x.b.y}`);
  } else {
    const l = d.c.map((c) => ({ label: C[c] || c, hl: c === "IND" ? 1 : undefined, pts: obs.filter((o) => o.c === c).sort((a, b) => a.y - b.y).map((o) => [o.y, o.v]) })).filter((x) => x.pts.length >= 6); if (!l.length) return null;
    chart = { type: "line", title: d.title, sub: d.unit, series: l, source: "World Bank" };
    facts = l.flatMap((s) => { const y1 = s.pts.at(-1)[0]; return [`${s.label}: ` + s.pts.filter(([y], i) => i === 0 || (y1 - y) % 5 === 0).map(([y, v]) => `${y}: ${v}`).join(", ") + ` ${d.unit}`]; });
  }
  return { chart, source, lines: [`Chart data, World Bank, "${name}"`, ...facts] };
}
