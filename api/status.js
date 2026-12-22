// GET /api/status -> health check for the Sources & status page. Shows which keys are set (never their values).
import { readJSON, storeMode, tight, LIMITS, PATHS } from "../lib/store.mjs";
import { RULES, lockActive, needsDeep } from "../lib/refresh.mjs";
import { readState, morningDue, statusOf } from "../lib/xstudio.mjs";
import { shelf } from "../lib/shelf.mjs";
import { lockOn, lockReady } from "../lib/lock.mjs";
import { editionDay } from "../lib/day.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const out = {
    serverTime: new Date().toISOString(), storage: storeMode(), rules: RULES,
    paidAI: /^(yes|true|1)$/i.test(process.env.ALLOW_PAID_AI || ""),
    keys: { gemini: !!process.env.GEMINI_API_KEY, geminiPaid: !!process.env.GEMINI_PAID_API_KEY, claude: !!process.env.ANTHROPIC_API_KEY, openai: !!process.env.OPENAI_API_KEY, blob: !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN), cronSecret: !!process.env.CRON_SECRET, studioPin: lockReady() }, studioLocked: lockOn(),
  };
  try {
    const [latest, lock, x] = await Promise.all([readJSON(PATHS.latest, { maxAge: 15000 }), readJSON(PATHS.lock, { maxAge: 15000 }), readState({ maxAge: 15000 })]);
    out.lock = lock; out.refreshing = lockActive(lock, latest); out.morningDue = needsDeep(latest);
    const xToday = x.day === editionDay(), m = new Date().toISOString().slice(0, 7), sum = (k) => [x.ops, lock?.ops].reduce((n, t) => n + (t?.m === m ? t[k] : 0), 0);
    out.xstudio = { drafts: xToday ? x.batches.reduce((n, b) => n + b.n, 0) : 0, batches: xToday ? x.batches.length : 0, step: xToday ? x.step : 0, steps: statusOf(x).steps, refreshesUsed: xToday ? x.refreshes : 0, asked: xToday ? x.asks : 0, due: morningDue(x, latest), library: shelf().posts.length, lastRun: x.lastRun ? { ...x.lastRun, drops: undefined, skipped: undefined, notes: x.lastRun.notes?.length || 0 } : null, run: x.run ? { mode: x.run.mode, ok: x.run.ok, since: x.run.since, doneAt: x.run.doneAt, error: x.run.error } : null, remembered: x.history.length, usage: x.usage };
    // What Vercel's free storage has been used for this month (its own dashboard has the exact figures).
    out.storageUse = { month: m, reads: sum("r"), writes: sum("w"), limits: LIMITS, slowingDown: tight(x.ops, lock?.ops) };
    if (latest) {
      out.edition = { generatedAt: latest.generatedAt, day: latest.day || latest.istDay, mode: latest.mode, deepAt: latest.deepAt, models: latest.models, notes: latest.notes, buildSeconds: latest.buildSeconds, usage: latest.usage, counts: latest.counts, enriched: latest.enriched };
      out.feedHealth = latest.feedHealth;
    }
  } catch (e) { out.error = String(e.message || e); }
  res.status(200).json(out);
}
