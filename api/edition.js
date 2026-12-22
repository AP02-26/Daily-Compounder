// GET /api/edition            -> the latest saved edition (instant). Starts a background refresh if it is stale.
// GET /api/edition?poll=1     -> same, never starts anything, never cached (used while a refresh runs).
// Without Vercel Blob connected, it falls back to building on request ("basic mode").
import { waitUntil } from "@vercel/functions";
import { readJSON, storeMode, PATHS } from "../lib/store.mjs";
import { maybeRefresh, lockActive, isStale } from "../lib/refresh.mjs";
import { buildEdition } from "../lib/edition.mjs";

export default async function handler(req, res) {
  const url = new URL(req.url, "http://x");
  const poll = url.searchParams.has("poll");
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  const basic = async (why) => {
    const ed = await buildEdition({ mode: "deep", forceTier: "fast", deadline: Date.now() + 270000, withX: true });
    ed._meta = { storage: "none", storageError: why || null, refreshing: false, serverTime: new Date().toISOString() };
    res.setHeader("Cache-Control", "public, s-maxage=7200, stale-while-revalidate=43200");
    return res.status(200).send(JSON.stringify(ed));
  };
  try {
    if (storeMode() === "none") return await basic();
    let latest;
    try { latest = await readJSON(PATHS.latest, { maxAge: poll ? 7000 : 2000 }); }
    catch (e) { return await basic("Storage error: " + String(e.message || e).slice(0, 200)); }
    let lock = null, refresh = null;
    if (poll || isStale(latest)) lock = await readJSON(PATHS.lock, { maxAge: poll ? 7000 : 0 }).catch(() => null);
    if (!poll) refresh = await maybeRefresh({ reason: "visit", latest, lock, waitUntil }).catch((e) => ({ status: "error", error: e.message }));
    const refreshing = refresh?.status === "started" || refresh?.status === "running" || lockActive(lock, latest);
    const failed = lock && lock.ok === false && (!latest || new Date(lock.doneAt) > new Date(latest.generatedAt)) ? lock.error : refresh?.status === "error" ? refresh.error : null;
    const _meta = { storage: storeMode(), refreshing, refreshMode: refresh?.mode || lock?.mode || null, since: refreshing ? refresh?.since || lock?.since || null : undefined, lastError: failed, serverTime: new Date().toISOString() };
    res.setHeader("Cache-Control", poll || refreshing || !latest ? "no-store" : "public, s-maxage=60, stale-while-revalidate=120");
    if (!latest) return res.status(200).send(JSON.stringify({ empty: true, _meta }));
    // Drafts live in /api/xstudio (which can be made private), so older saved editions don't expose them here.
    delete latest.xstudio;
    return res.status(200).send(JSON.stringify({ ...latest, _meta }));
  } catch (e) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(500).send(JSON.stringify({ error: String(e.message || e) }));
  }
}
