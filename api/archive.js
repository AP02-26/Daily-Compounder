// GET /api/archive            -> list of saved days
// GET /api/archive?day=YYYY-MM-DD -> that day's final edition
import { readJSON, listArchive, PATHS } from "../lib/store.mjs";

export default async function handler(req, res) {
  const day = new URL(req.url, "http://x").searchParams.get("day");
  try {
    if (day) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return res.status(400).json({ error: "bad day" });
      const ed = await readJSON(PATHS.archive(day));
      if (!ed) return res.status(404).json({ error: "not found" });
      delete ed.xstudio;
      res.setHeader("Cache-Control", "public, s-maxage=86400");
      return res.status(200).json(ed);
    }
    res.setHeader("Cache-Control", "public, s-maxage=1800");
    return res.status(200).json({ days: await listArchive() });
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: String(e.message || e) });
  }
}
