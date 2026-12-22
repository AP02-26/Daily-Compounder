// GET /api/deals -> every deal collected so far (VC and PE), newest first.
import { readDeals } from "../lib/deals.mjs";
import { storeMode } from "../lib/store.mjs";

export default async function handler(req, res) {
  try {
    if (storeMode() === "none") return res.status(200).json({ deals: [], storage: "none" });
    const d = await readDeals();
    res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
    return res.status(200).json(d);
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).json({ error: String(e.message || e) });
  }
}
