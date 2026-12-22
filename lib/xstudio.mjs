// X Studio's own store and rules, separate from the news edition so neither can overwrite the other.
//   xstudio/state.json: today's batches + a rolling memory of what was written, posted and rejected
//   xstudio/lock.json:  makes sure only one writing run happens at a time
import { timingSafeEqual, createHash } from "node:crypto";
import { readJSON, writeJSON, storeMode, PATHS } from "./store.mjs";
import { editionDay } from "./day.mjs";
import { aiConfigured, makeUsage, usageForSave } from "./llm.mjs";
import { buildDatasets } from "./xdata.mjs";
import { planBatch, mixReport, TYPES } from "./xplan.mjs";
import { writePosts } from "./xwrite.mjs";

export const XPATHS = { state: "xstudio/state.json", lock: "xstudio/lock.json" };
export const XRULES = {
  refreshPerDay: Number(process.env.X_REFRESH_DAILY_CAP || 8), // all free; the cap just protects the daily allowance
  coolMin: 2, lockMin: 6, morningAttempts: 3, retryMin: 15, batchSize: 10, historyDays: 45, historyMax: 1400,
};
const minutesSince = (iso) => (iso ? (Date.now() - new Date(iso)) / 60000 : Infinity);

// ---- optional private mode: set STUDIO_PIN in Vercel and only people with the PIN see or change X Studio ----
export const pinSet = () => !!process.env.STUDIO_PIN;
export function pinOK(req) {
  if (!pinSet()) return true;
  const h = (s) => createHash("sha256").update(String(s)).digest();
  return timingSafeEqual(h(req.headers?.["x-studio-pin"] || ""), h(process.env.STUDIO_PIN));
}

export const emptyState = () => ({ day: null, batches: [], history: [], refreshes: 0, attempts: 0, usage: null, voice: "" });
export const readState = async () => ({ ...emptyState(), ...((await readJSON(XPATHS.state)) || {}) });
export const xLockActive = (lock) => !!lock?.since && !lock.doneAt && minutesSince(lock.since) < XRULES.lockMin;

// The morning batch is due once today's edition exists and has no drafts yet.
export function morningDue(state, ed) {
  const today = editionDay();
  if (!ed || (ed.day || ed.istDay) !== today || !aiConfigured()) return false;
  if (state.day !== today) return true;
  return !state.batches.length && state.attempts < XRULES.morningAttempts;
}
function trimHistory(h, today) {
  const cut = new Date(new Date(today) - XRULES.historyDays * 864e5).toISOString().slice(0, 10);
  const keep = h.filter((x) => x.day >= cut);
  // posted topics matter longest: when trimming for size, drop the oldest unposted first
  if (keep.length <= XRULES.historyMax) return keep;
  const posted = keep.filter((x) => x.posted), rest = keep.filter((x) => !x.posted);
  return [...posted, ...rest.slice(-(XRULES.historyMax - posted.length))].sort((a, b) => a.day.localeCompare(b.day));
}

// ---- one writing run ----
export async function runX({ mode, since, types = null, steer = "", log = () => {}, budgetMs = 270000 }) {
  const deadline = Date.now() + budgetMs;
  try {
    const [ed, state] = await Promise.all([readJSON(PATHS.latest), readState()]);
    if (!ed) throw new Error("No news edition saved yet");
    const today = editionDay();
    const fresh = state.day === today ? state : { ...state, day: today, batches: [], refreshes: 0, attempts: 0 };
    const datasets = buildDatasets(ed);
    // Share one view of the free allowance with the news builds.
    const usage = makeUsage(state.usage);
    const eu = makeUsage(ed.usage); eu.exhausted.forEach((m) => usage.exhausted.add(m));
    const slots = planBatch({ ed, history: fresh.history, datasets, today, types, size: mode === "morning" ? 0 : XRULES.batchSize, steer, salt: since });
    if (!slots.length) throw new Error("Nothing new to write about for those types right now. Try other types.");
    const recentOpenings = fresh.history.slice(-14).map((h) => h.open).filter(Boolean);
    const r = await writePosts({ slots, usage, deadline, recentOpenings, voice: fresh.voice, steer, log });

    // Re-read before saving, so a "posted" tap made while we were writing isn't lost.
    const now = await readState();
    const base = now.day === today ? now : { ...now, day: today, batches: [], refreshes: 0, attempts: 0 };
    const n = base.batches.reduce((a, b) => a + b.posts.length, 0);
    const posts = r.posts.map((p, i) => ({ id: `${today.slice(5).replace("-", "")}-${n + i + 1}`, ...p }));
    const next = {
      ...base, usage: usageForSave(usage),
      attempts: base.attempts + (mode === "morning" ? 1 : 0),
      refreshes: base.refreshes + (mode === "refresh" && posts.length ? 1 : 0),
      datasets: [...new Map([...(base.datasets || []), ...datasets].map((d) => [d.id, d])).values()],
      lastRun: { at: new Date().toISOString(), mode, models: r.models, notes: r.notes, ...r.stats },
      batches: posts.length ? [{ at: new Date().toISOString(), mode, types, steer, posts }, ...base.batches] : base.batches,
      history: trimHistory([...base.history, ...posts.map((p) => ({ id: p.id, day: today, topic: p.topic, title: p.topicTitle, cat: p.category, shape: p.shape, format: p.formatId, open: p.text.split(/\s+/).slice(0, 4).join(" ") }))], today),
    };
    await writeJSON(XPATHS.state, next);
    if (!posts.length) throw new Error(r.notes.length ? `The free AI models didn't answer (${r.notes[0].slice(0, 160)})` : "None of the drafts passed the quality check");
    await writeJSON(XPATHS.lock, { since, doneAt: new Date().toISOString(), mode, ok: true });
    return { ok: true, count: posts.length };
  } catch (e) {
    await writeJSON(XPATHS.lock, { since, doneAt: new Date().toISOString(), mode, ok: false, error: String(e.message || e).slice(0, 300) }).catch(() => {});
    return { ok: false, error: String(e.message || e) };
  }
}

/** Start a run if allowed. mode: "morning" (automatic) or "refresh" (the button). */
export async function startX({ mode, types = null, steer = "", state, lock, ed, waitUntil, background = true, log }) {
  if (storeMode() === "none") return { status: "no-storage" };
  if (!aiConfigured()) return { status: "no-ai" };
  state ||= await readState();
  if (lock === undefined) lock = await readJSON(XPATHS.lock);
  if (xLockActive(lock)) return { status: "running", mode: lock.mode };
  const today = editionDay();
  if (mode === "morning") {
    ed ||= await readJSON(PATHS.latest);
    if (!morningDue(state, ed)) return { status: "fresh" };
    if (lock?.ok === false && lock.mode === "morning" && state.day === today && minutesSince(lock.doneAt) < XRULES.retryMin) return { status: "failed-recently", error: lock.error };
  } else {
    const used = state.day === today ? state.refreshes : 0;
    if (used >= XRULES.refreshPerDay) return { status: "limit", limit: XRULES.refreshPerDay };
    if (lock?.doneAt && lock.ok && lock.mode === "refresh" && minutesSince(lock.doneAt) < XRULES.coolMin) return { status: "too-soon", wait: Math.ceil(XRULES.coolMin - minutesSince(lock.doneAt)) };
  }
  const since = new Date().toISOString();
  await writeJSON(XPATHS.lock, { since, mode });
  const job = runX({ mode, since, types, steer, log });
  if (background && waitUntil) { waitUntil(job); return { status: "started", mode, since }; }
  const r = await job;
  return { status: r.ok ? "built" : "failed", mode, error: r.error, count: r.count };
}

/** Remember that a draft was posted, or that he doesn't want ones like it. */
export async function feedback({ id, action }) {
  const field = { posted: "posted", unposted: "posted", skip: "skipped", unskip: "skipped" }[action];
  if (!field || !/^\d{4}-\d{1,3}$/.test(String(id))) return { status: "bad-request" };
  const state = await readState();
  const h = state.history.find((x) => x.id === id && x.day >= new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10));
  if (!h) return { status: "not-found" };
  const val = action === "posted" || action === "skip";
  if (!!h[field] !== val) { if (val) h[field] = 1; else delete h[field]; await writeJSON(XPATHS.state, state); }
  return { status: "ok", mix: mixReport(state.history, editionDay()) };
}
export async function saveVoice(text) {
  const state = await readState();
  state.voice = String(text || "").replace(/"""/g, '"').slice(0, 3000).trim();
  await writeJSON(XPATHS.state, state);
  return { status: "ok" };
}

/** What the page needs (no raw memory, no usage). */
export function publicState(state, lock) {
  const today = editionDay();
  const isToday = state.day === today;
  const flags = Object.fromEntries(state.history.filter((h) => h.day === state.day).map((h) => [h.id, h]));
  return {
    day: state.day, isToday,
    batches: state.batches.map((b) => ({ ...b, posts: b.posts.map((p) => ({ ...p, posted: !!flags[p.id]?.posted, skipped: !!flags[p.id]?.skipped })) })),
    datasets: state.datasets || [], mix: mixReport(state.history, today),
    types: Object.fromEntries(Object.entries(TYPES).map(([k, v]) => [k, v.label])),
    refreshesLeft: Math.max(0, XRULES.refreshPerDay - (isToday ? state.refreshes : 0)), refreshPerDay: XRULES.refreshPerDay,
    writing: xLockActive(lock), writingMode: lock?.mode || null, writingSince: xLockActive(lock) ? lock.since : null,
    lastError: lock?.ok === false && minutesSince(lock.doneAt) < 120 ? lock.error : null,
    lastRun: state.lastRun || null, private: pinSet(), voice: pinSet() ? state.voice : undefined,
  };
}
