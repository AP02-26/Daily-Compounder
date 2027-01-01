// Test bench (preview only, never merged)
import { storiesIn, explain, material } from "../lib/story.mjs";
import { makeUsage } from "../lib/llm.mjs";
export default async function handler(req, res) {
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).json({});
  const q = new URL(req.url, "http://x").searchParams, t = Date.now(), notes = [];
  const ed = await (await fetch("https://dailycompounder.vercel.app/api/edition?poll=1")).json();
  const all = storiesIn(ed), from = +(q.get("from") || 0), n = +(q.get("n") || 3);
  if (q.get("mat")) { const m = await Promise.all(all.map(async (s) => { const x = await material(s); return { h: s.headline, src: s.source, from: x.from, via: x.via, len: x.text.length, ...(q.get("mat") === "2" ? { text: x.text.slice(0, 900) } : {}) }; })); return res.status(200).json({ ms: Date.now() - t, m }); }
  const groups = []; for (let i = from; i < Math.min(all.length, from + n); i += 3) groups.push(all.slice(i, Math.min(i + 3, from + n)));
  const usage = makeUsage(), out = [];
  await Promise.all([0, 1, 2].map(async () => { while (groups.length) { const g = groups.shift(), a = Date.now(); try { const r = await explain(g, { usage, best: q.get("best") === "1", deadline: Date.now() + 200000, log: (m) => notes.push(m) }); for (const s of g) out.push({ h: s.headline, src: s.source, secs: Math.round((Date.now() - a) / 1000), ...(r[s.link] || { none: true }) }); } catch (e) { notes.push(e.message); } } }));
  console.log("[lab]", Date.now() - t, JSON.stringify(usage.counts), JSON.stringify(usage.trail || []), notes.join(" / ").slice(0, 900));
  res.status(200).json({ ms: Date.now() - t, total: all.length, counts: usage.counts, trail: usage.trail, notes, out });
}
