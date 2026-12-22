// The deal tracker: every deal the site has ever extracted, in one small file that keeps growing.
import { readJSON, writeJSON, listArchive, storeMode, PATHS } from "./store.mjs";
import { toUSDm } from "./xdata.mjs";

const PATH = "deals/all.json", MAX = 6000;
const norm = (s) => String(s || "").toLowerCase().replace(/\b(pvt|private|ltd|limited|inc|india|technologies|technology)\b/g, "").replace(/[^a-z0-9]/g, "");

function rows(ed) {
  const fx = ed.markets?.quotes?.find((q) => q.sym === "INR=X")?.price || 88;
  const day = ed.day || ed.istDay;
  return [...(ed.vc?.deals || []).map((d) => ["vc", d]), ...(ed.pe?.deals || []).map((d) => ["pe", d])].filter(([, d]) => d.company && d.link).map(([desk, d]) => {
    const usd = toUSDm(d.amount, fx);
    return { day, desk, company: d.company.slice(0, 70), type: d.type || "", round: (d.round || "").slice(0, 40), amount: (d.amount || "").slice(0, 30), usd: usd ? Math.round(usd * 10) / 10 : null, investors: (d.investors || "").slice(0, 140), sector: (d.sector || "").slice(0, 40), about: (d.oneLiner || "").slice(0, 100), link: d.link, source: d.source || "" };
  });
}
// The same deal is often reported for several days: match on company + type within 10 days and keep the fuller record.
export function mergeDeals(all, fresh) {
  const out = [...all];
  for (const n of fresh) {
    const i = out.findIndex((o) => norm(o.company) === norm(n.company) && o.type === n.type && Math.abs(new Date(o.day) - new Date(n.day)) <= 10 * 864e5);
    if (i < 0) { out.push(n); continue; }
    const o = out[i];
    out[i] = { ...n, ...Object.fromEntries(Object.entries(o).filter(([, v]) => v !== "" && v != null)), day: o.day < n.day ? o.day : n.day };
  }
  return out.sort((a, b) => b.day.localeCompare(a.day)).slice(0, MAX);
}
export async function readDeals() {
  const saved = await readJSON(PATH);
  if (saved) return saved;
  // First run: start from the days already in the archive.
  let all = [];
  for (const d of (await listArchive()).slice(0, 40)) { const ed = await readJSON(PATHS.archive(d)).catch(() => null); if (ed) all = mergeDeals(all, rows(ed)); }
  const latest = await readJSON(PATHS.latest).catch(() => null);
  if (latest) all = mergeDeals(all, rows(latest));
  return { deals: all, since: all.length ? all[all.length - 1].day : null };
}
export async function addDeals(ed) {
  if (storeMode() === "none") return;
  const cur = await readDeals();
  const deals = mergeDeals(cur.deals, rows(ed));
  if (cur.updatedAt && JSON.stringify(deals) === JSON.stringify(cur.deals)) return; // nothing new: save a write
  await writeJSON(PATH, { deals, since: deals.length ? deals[deals.length - 1].day : null, updatedAt: new Date().toISOString() });
}
