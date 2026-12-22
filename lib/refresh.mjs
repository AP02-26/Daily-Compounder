// Decides when to rebuild, makes sure only one build runs at a time, and saves the result.
import { buildEdition } from "./edition.mjs";
import { editionDay } from "./day.mjs";
import { addDeals } from "./deals.mjs";
import { readJSON, writeJSON, storeMode, PATHS } from "./store.mjs";

export const RULES = {
  autoStaleMin: Number(process.env.AUTO_REFRESH_MINUTES || 90), // a visit after this long triggers a background refresh
  manualMin: 12,      // "Update now" won't rebuild more often than this
  lockMin: 7,         // a build is assumed dead after this long
};

const minutesSince = (iso) => (iso ? (Date.now() - new Date(iso)) / 60000 : Infinity);

export function needsDeep(latest) {
  if (!latest || (latest.day || latest.istDay) !== editionDay()) return true;
  if (!latest.deepAt) return true;
  return false;
}
export function isStale(latest) {
  return !latest || needsDeep(latest) || minutesSince(latest.generatedAt) > RULES.autoStaleMin;
}

// Ask for the X Studio drafts in a separate function call, so they get their own 5-minute budget.
async function kickX(log) {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (!host) return;
  try { await fetch(`https://${host}/api/xstudio`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"action":"morning"}', signal: AbortSignal.timeout(10000) }); }
  catch (e) { log(`could not start the X Studio run: ${e.message}`); }
}
export function lockActive(lock, latest) {
  if (!lock?.since || lock.doneAt) return false;
  if (latest && new Date(latest.generatedAt) >= new Date(lock.since)) return false;
  return minutesSince(lock.since) < RULES.lockMin;
}

async function runBuild(mode, latest, lockSince, log) {
  const deadline = Date.now() + (mode === "news" ? 200000 : 275000);
  try {
    const ed = await buildEdition({ mode, prev: latest, deadline, log });
    const total = ed.business.length + ed.vc.stories.length + ed.pe.stories.length + ed.policy.length;
    if (total < 5) throw new Error(`Only ${total} stories could be fetched (news sites may be blocking the server). ${ed.notes.slice(0, 2).join(" ")}`);
    // A new day: keep yesterday's final edition in the archive.
    const prevDay = latest && (latest.day || latest.istDay);
    if (prevDay && prevDay !== ed.day) await writeJSON(PATHS.archive(prevDay), latest).catch(() => {});
    await writeJSON(PATHS.latest, ed);
    await addDeals(ed).catch((e) => log(`deal tracker: ${e.message}`));
    if (mode === "deep") await kickX(log);
    return { ok: true, edition: ed };
  } catch (e) {
    await writeJSON(PATHS.lock, { since: lockSince, doneAt: new Date().toISOString(), mode, ok: false, error: String(e.message || e).slice(0, 400) }).catch(() => {});
    return { ok: false, error: e.message };
  }
}

/**
 * Start a refresh if one is due. Returns { status: "started" | "running" | "fresh" | "too-soon" | "no-storage", mode }.
 * reason: "visit" (automatic), "manual" (Update now) or "cron" (daily schedule).
 * background: run with waitUntil so the HTTP response returns immediately.
 */
export async function maybeRefresh({ reason = "visit", latest, lock, background = true, waitUntil, log = () => {} } = {}) {
  if (storeMode() === "none") return { status: "no-storage" };
  if (latest === undefined) latest = await readJSON(PATHS.latest);
  if (lock === undefined) lock = await readJSON(PATHS.lock);
  if (lockActive(lock, latest)) return { status: "running", since: lock.since, mode: lock.mode };

  const deep = needsDeep(latest);
  const age = minutesSince(latest?.generatedAt);
  if (reason === "visit" && !isStale(latest)) return { status: "fresh" };
  if (reason === "manual" && !deep && age < RULES.manualMin) return { status: "too-soon", minutes: Math.round(age), wait: Math.ceil(RULES.manualMin - age) };
  // A failed build shouldn't be retried in a tight loop by every visitor.
  if (reason === "visit" && lock?.ok === false && minutesSince(lock.doneAt) < 15) return { status: "failed-recently", error: lock.error };

  const mode = deep ? "deep" : "news";
  const since = new Date().toISOString();
  await writeJSON(PATHS.lock, { since, mode, reason });
  const job = runBuild(mode, latest, since, log);
  if (background && waitUntil) { waitUntil(job); return { status: "started", mode, since }; }
  const r = await job;
  return { status: r.ok ? "built" : "failed", mode, since, error: r.error };
}
