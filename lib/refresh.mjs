// Decides when to rebuild, makes sure only one build runs at a time, and saves the result.
import { buildEdition } from "./edition.mjs";
import { editionDay } from "./day.mjs";
import { addDeals } from "./deals.mjs";
import { readJSON, writeJSON, updateJSON, storeMode, tally, tight, PATHS } from "./store.mjs";
import { kick } from "./kick.mjs";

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
// Near the free storage limit for the month, automatic refreshes get rarer. "Update now" still works.
export function isStale(latest, ops) {
  return !latest || needsDeep(latest) || minutesSince(latest.generatedAt) > (tight(ops) ? 360 : RULES.autoStaleMin);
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
    await kick("/api/story", "prepare").catch((e) => log(`could not start the story explainers: ${e.message}`));
    if (mode === "deep") await kick().catch((e) => log(`could not start the X Studio run: ${e.message}`));
    return { ok: true, edition: ed };
  } catch (e) {
    await updateJSON(PATHS.lock, (l) => ({ since: lockSince, doneAt: new Date().toISOString(), mode, ok: false, error: String(e.message || e).slice(0, 400), ops: tally(l?.ops) })).catch(() => {});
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
  if (reason === "visit" && !isStale(latest, lock?.ops)) return { status: "fresh" };
  if (reason === "manual" && !deep && age < RULES.manualMin) return { status: "too-soon", minutes: Math.round(age), wait: Math.ceil(RULES.manualMin - age) };
  // A failed build shouldn't be retried in a tight loop by every visitor.
  if (reason === "visit" && lock?.ok === false && minutesSince(lock.doneAt) < 15) return { status: "failed-recently", error: lock.error };

  const mode = deep ? "deep" : "news";
  const since = new Date().toISOString();
  // Two visits in the same second: only one of them gets to build.
  let busy = null;
  await updateJSON(PATHS.lock, (l) => { if (lockActive(l, latest)) { busy = l; return undefined; } busy = null; return { since, mode, reason, ops: tally(l?.ops) }; });
  if (busy) return { status: "running", since: busy.since, mode: busy.mode };
  const job = runBuild(mode, latest, since, log);
  if (background && waitUntil) { waitUntil(job); return { status: "started", mode, since }; }
  const r = await job;
  return { status: r.ok ? "built" : "failed", mode, since, error: r.error };
}
