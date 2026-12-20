// Called once a day by Vercel Cron (see vercel.json) to have the morning edition ready by ~6:30 am IST.
import { maybeRefresh } from "../lib/refresh.mjs";

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ error: "unauthorized" });
  try {
    const r = await maybeRefresh({ reason: "cron", background: false });
    res.status(200).json(r);
  } catch (e) {
    res.status(500).json({ status: "error", error: String(e.message || e) });
  }
}
