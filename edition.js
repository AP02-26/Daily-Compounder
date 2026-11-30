// GET /api/edition — builds the full edition on Vercel itself (no GitHub Actions needed).
// Vercel's edge caches the result for 3 hours and serves the cached copy instantly while it
// rebuilds in the background (stale-while-revalidate), so visitors rarely wait.
import { buildEdition } from "../lib/edition.mjs";

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  try {
    const edition = await buildEdition({ fast: true, log: () => {} });
    const total = edition.business.length + edition.vc.stories.length + edition.policy.length;
    if (total < 5) {
      res.setHeader("Cache-Control", "no-store");
      return res.status(503).send(JSON.stringify({ error: "Too few stories fetched", notes: edition.notes }));
    }
    edition.builtBy = "vercel";
    res.setHeader("Cache-Control", "public, s-maxage=10800, stale-while-revalidate=86400");
    return res.status(200).send(JSON.stringify(edition));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).send(JSON.stringify({ error: String(e.message || e) }));
  }
}
