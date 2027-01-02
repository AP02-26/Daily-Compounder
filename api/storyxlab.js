// Test bench (preview only, never merged)
import { storiesIn } from "../lib/story.mjs";
import { writeStory } from "../lib/xstory.mjs";
import { shelf } from "../lib/shelf.mjs";
import { readLearn, emptyLearn } from "../lib/xlearn.mjs";
import { makeUsage } from "../lib/llm.mjs";
import { waitUntil } from "@vercel/functions";
import { readJSON, writeJSON } from "../lib/store.mjs";
export default async function handler(req, res) {
  if (process.env.VERCEL_ENV !== "preview") return res.status(404).json({});
  const q = new URL(req.url, "http://x").searchParams, id = q.get("id") || "x", path = `lab/${id.replace(/\W/g, "")}.json`;
  if (q.has("get")) return res.status(200).json((await readJSON(path)) || { none: 1 });
  const live = "https://dailycompounder.vercel.app", ed = await (await fetch(live + "/api/edition?poll=1")).json(), day = ed.day, all = storiesIn(ed);
  if (q.has("list")) return res.status(200).json(all.map((s, i) => `${i} ${s.headline}`));
  const ex = (await (await fetch(`${live}/api/story?day=${day}`)).json()).items || {}, s = all[+q.get("n")], usage = makeUsage(), t = Date.now(), log = []; usage.cap = 17;
  for (const m of (q.get("skip") || "").split(",").filter(Boolean)) usage.exhausted.add(m);
  const learn = await readLearn().catch(() => emptyLearn());
  const ctx = { learn, shelf: shelf().posts, own: shelf().own, voice: "", disliked: [], openings: [], steer: "", salt: day + s.link };
  const job = writeStory({ s, explained: ex[s.link], size: q.get("size") || "short", take: q.get("take") || "", usage, deadline: Date.now() + 270000, ctx, log: (m) => log.push(m) })
    .then((w) => ({ secs: Math.round((Date.now() - t) / 1000), h: s.headline, angles: w.angles, light: w.posts.map((p) => !!p.light), used: w.angle.title, posts: w.posts.map((p) => ({ title: p.title, parts: p.parts, hooks: p.hooks, image: p.image, flags: p.flags, unsure: p.unsure, facts: p.facts, sources: p.sources.map((x) => x.title) })), scores: w.scores, notes: w.notes, log, counts: usage.counts, trail: usage.trail }))
    .catch((e) => ({ error: e.message, log, counts: usage.counts, trail: usage.trail, secs: Math.round((Date.now() - t) / 1000) })).then((r) => writeJSON(path, r));
  waitUntil(job); res.status(200).json({ started: s.headline });
}
