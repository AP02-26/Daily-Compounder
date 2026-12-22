// GET /api/status -> health check for the Sources & status page. Shows which keys are set (never their values).
import { readJSON, storeMode, PATHS } from "../lib/store.mjs";
import { RULES, lockActive, needsDeep } from "../lib/refresh.mjs";
import { readState, morningDue, XPATHS } from "../lib/xstudio.mjs";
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
    const [latest, lock, x, xlock] = await Promise.all([readJSON(PATHS.latest), readJSON(PATHS.lock), readState(), readJSON(XPATHS.lock)]);
    out.lock = lock; out.refreshing = lockActive(lock, latest); out.morningDue = needsDeep(latest);
    const xToday = x.day === editionDay();
    out.xstudio = { drafts: xToday ? x.batches.reduce((a, b) => a + b.posts.length, 0) : 0, batches: xToday ? x.batches.length : 0, refreshesUsed: xToday ? x.refreshes : 0, due: morningDue(x, latest), lastRun: x.lastRun ? { ...x.lastRun, drops: undefined } : null, lock: xlock, remembered: x.history.length, usage: x.usage };
    if (latest) {
      out.edition = { generatedAt: latest.generatedAt, day: latest.day || latest.istDay, mode: latest.mode, deepAt: latest.deepAt, models: latest.models, notes: latest.notes, buildSeconds: latest.buildSeconds, usage: latest.usage, counts: latest.counts, enriched: latest.enriched };
      out.feedHealth = latest.feedHealth;
    }
  } catch (e) { out.error = String(e.message || e); }
  res.status(200).json(out);
}
