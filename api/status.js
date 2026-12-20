// GET /api/status -> health check for the Sources & status page. Shows which keys are set (never their values).
import { readJSON, storeMode, PATHS } from "../lib/store.mjs";
import { RULES, lockActive, needsDeep, needsX } from "../lib/refresh.mjs";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const out = {
    serverTime: new Date().toISOString(), storage: storeMode(), rules: RULES,
    deepModel: process.env.GEMINI_DEEP_MODEL || process.env.CLAUDE_MODEL || null,
    keys: { gemini: !!process.env.GEMINI_API_KEY, geminiPaid: !!process.env.GEMINI_PAID_API_KEY, claude: !!process.env.ANTHROPIC_API_KEY, openai: !!process.env.OPENAI_API_KEY, blob: !!(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN), cronSecret: !!process.env.CRON_SECRET },
  };
  try {
    const [latest, lock] = await Promise.all([readJSON(PATHS.latest), readJSON(PATHS.lock)]);
    out.lock = lock; out.refreshing = lockActive(lock, latest); out.morningDue = needsDeep(latest); out.xStudioDue = needsX(latest);
    if (latest) {
      out.edition = { generatedAt: latest.generatedAt, day: latest.day || latest.istDay, mode: latest.mode, deepAt: latest.deepAt, models: latest.models, notes: latest.notes, buildSeconds: latest.buildSeconds, usage: latest.usage, counts: latest.counts, enriched: latest.enriched, xPosts: latest.xstudio?.posts?.length || 0 };
      out.feedHealth = latest.feedHealth;
    }
  } catch (e) { out.error = String(e.message || e); }
  res.status(200).json(out);
}
