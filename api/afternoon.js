// Called once a day at about 1:40 pm IST (see vercel.json), just after Google resets the free AI allowance.
// If the allowance ran out before all of today's X posts were written, this finishes them. Otherwise it does nothing.
import { waitUntil } from "@vercel/functions";
import { startX } from "../lib/xstudio.mjs";
import { kick } from "../lib/kick.mjs";

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: "unauthorized" });
  try {
    const r = await startX({ mode: "morning", waitUntil, chain: kick });
    res.status(200).json({ status: r.status });
  } catch (e) {
    res.status(500).json({ status: "error", error: String(e.message || e) });
  }
}
