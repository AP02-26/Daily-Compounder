// GET  /api/story?day=YYYY-MM-DD      -> every explainer written for that day, { items: { link: explainer } }
// POST /api/story { day, link }       -> one story's explainer, written now if it doesn't exist yet
// POST /api/story { action: prepare } -> writes the missing ones for today's edition in the background
import { waitUntil } from "@vercel/functions";
import { readStories, storyFor, prepareStories, storiesDue } from "../lib/story.mjs";

async function body(req) {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  let s = ""; for await (const c of req) { s += c; if (s.length > 8000) throw new Error("too large"); }
  return JSON.parse(s || "{}");
}
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export default async function handler(req, res) {
  const log = (m) => console.log("[stories]", m);
  res.setHeader("Cache-Control", "no-store");
  try {
    if (req.method === "POST") {
      const b = await body(req).catch(() => ({}));
      if (b.action === "prepare") { waitUntil(prepareStories({ log }).then((r) => log(JSON.stringify(r))).catch((e) => log(e.message))); return res.status(202).json({ status: "started" }); }
      if (!DAY.test(b.day || "") || typeof b.link !== "string" || !/^https?:\/\//i.test(b.link) || b.link.length > 3000) return res.status(400).json({ error: "bad request" });
      const r = await storyFor(b.day, b.link, { log });
      return res.status(r.item ? 200 : r.error === "unknown" ? 404 : 503).json(r);
    }
    const day = new URL(req.url, "http://x").searchParams.get("day") || "";
    if (!DAY.test(day)) return res.status(400).json({ error: "bad day" });
    const f = await readStories(day, { maxAge: 10000 });
    if (await storiesDue(day, f).catch(() => false)) waitUntil(prepareStories({ log }).then((r) => log(JSON.stringify(r))).catch((e) => log(e.message)));
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    return res.status(200).json({ day, items: f?.items || {} });
  } catch (e) {
    log(e.message);
    return res.status(500).json({ error: req.method === "POST" ? "failed" : "unavailable" });
  }
}
