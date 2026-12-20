// POST /api/refresh -> "Update now". Starts a background rebuild unless one ran in the last few minutes.
// POST /api/refresh?phase=x -> the morning build's separate X Studio run (only runs if it is still missing).
import { waitUntil } from "@vercel/functions";
import { maybeRefresh } from "../lib/refresh.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    const phase = new URL(req.url, "http://x").searchParams.get("phase");
    const r = await maybeRefresh({ reason: phase === "x" ? "chain" : "manual", waitUntil });
    res.status(200).json(r);
  } catch (e) {
    res.status(500).json({ status: "error", error: String(e.message || e) });
  }
}
