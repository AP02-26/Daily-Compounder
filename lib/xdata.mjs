// Real-number datasets for data-driven X posts and charts, computed in code (never by the AI),
// plus a check that flags wording that could read as investment advice.

export function toUSDm(amount, fx) {
  if (!amount) return null;
  const a = amount.replace(/,/g, "").toLowerCase();
  let m;
  if ((m = a.match(/\$\s*([\d.]+)\s*(b|bn|billion)/))) return parseFloat(m[1]) * 1000;
  if ((m = a.match(/\$\s*([\d.]+)\s*(m|mn|million)/))) return parseFloat(m[1]);
  if ((m = a.match(/(?:₹|rs\.?|inr)\s*([\d.]+)\s*(cr|crore)/))) return (parseFloat(m[1]) * 10) / fx;
  if ((m = a.match(/(?:₹|rs\.?|inr)\s*([\d.]+)\s*(lakh crore|lk cr)/))) return (parseFloat(m[1]) * 1e6) / fx;
  return null;
}
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

export function buildDatasets(edition) {
  const out = [];
  const q = edition.markets?.quotes || [];
  const pick = ["^NSEI", "^BSESN", "^NSEBANK", "INR=X", "GC=F", "BZ=F", "^GSPC", "^IXIC", "BTC-USD"];
  const day = pick.map((s) => q.find((x) => x.sym === s)).filter((x) => x && typeof x.pct === "number");
  if (day.length >= 4) out.push({ id: "mkt_day", title: "How markets moved today", unit: "%", source: "Yahoo Finance (delayed)", items: day.map((x) => ({ label: x.name.replace(/ \$.*| ₹.*/, ""), value: round(x.pct, 2) })) });
  const month = pick.map((s) => q.find((x) => x.sym === s)).filter((x) => x && x.spark?.length >= 10).map((x) => ({ label: x.name.replace(/ \$.*| ₹.*/, ""), value: round(((x.spark.at(-1) - x.spark[0]) / x.spark[0]) * 100, 1) }));
  if (month.length >= 4) out.push({ id: "mkt_month", title: "One-month change", unit: "%", source: "Yahoo Finance (delayed)", items: month });

  const deals = [...(edition.vc?.deals || []), ...(edition.pe?.deals || [])];
  if (deals.length >= 3) {
    const byType = {};
    deals.forEach((d) => (byType[d.type || "Other"] = (byType[d.type || "Other"] || 0) + 1));
    out.push({ id: "deals_type", title: "Today's deals by type", unit: "deals", source: "News reports compiled by The Daily Compounder", items: Object.entries(byType).sort((a, b) => b[1] - a[1]).map(([label, value]) => ({ label, value })) });
    const bySector = {};
    deals.forEach((d) => { const s = (d.sector || "").split(/[,/]/)[0].trim(); if (s) bySector[s] = (bySector[s] || 0) + 1; });
    const sec = Object.entries(bySector).sort((a, b) => b[1] - a[1]).slice(0, 7);
    if (sec.length >= 3) out.push({ id: "deals_sector", title: "Today's deals by sector", unit: "deals", source: "News reports compiled by The Daily Compounder", items: sec.map(([label, value]) => ({ label, value })) });
    const fx = q.find((x) => x.sym === "INR=X")?.price || 88;
    const sized = deals.map((d) => ({ label: d.company, value: toUSDm(d.amount, fx) })).filter((d) => d.value && d.value > 0.2).sort((a, b) => b.value - a.value).slice(0, 7);
    if (sized.length >= 3) out.push({ id: "deals_top", title: "Biggest disclosed deals today", unit: "$M", source: "News reports; ₹ converted at today's USD/INR", items: sized.map((d) => ({ label: d.label.slice(0, 22), value: round(d.value, 1) })) });
  }
  return out;
}

const ADVICE = /\b(should (you )?(buy|sell|invest)|time to (buy|sell)|buy the dip|strong buy|book (your )?profits?|target price|price target|multibagger|undervalued|overvalued|accumulate|stop[- ]?loss|entry (point|level)|guaranteed returns?|sure[- ]?shot|will (rally|crash|double|triple|skyrocket|moon)|add (it )?to (your|my) portfolio|must[- ]own|load up)\b/i;
export function adviceFlags(text) {
  const m = String(text || "").match(ADVICE);
  return m ? [m[0]] : [];
}

// Certainty words that need a confirmed source (the "accurate breaking-news card" rule).
const CLAIMS = /\b(BREAKING|confirm(?:s|ed)|officially|guaranteed)\b/i;
export function claimFlags(text) {
  const m = String(text || "").match(CLAIMS);
  return m ? [m[0]] : [];
}
