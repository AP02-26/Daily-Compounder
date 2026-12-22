// GET  /api/xstudio  -> today's X drafts, what's been posted lately, refreshes left. Starts the morning batch if it is due.
// POST /api/xstudio  -> { action: "refresh", types?, steer? } | { action: "posted"|"unposted"|"skip"|"unskip", id }
//                       | { action: "voice", text } | { action: "unlock", pin } | { action: "morning" }
// Uses the free Gemini key only. Locked: everything except "unlock" and "morning" needs a pass (see lib/lock.mjs).
import { waitUntil } from "@vercel/functions";
import { readJSON, storeMode, PATHS } from "../lib/store.mjs";
import { readState, publicState, startX, feedback, saveVoice, morningDue, xLockActive, XPATHS } from "../lib/xstudio.mjs";
import { lockOn, lockReady, passOK, unlock } from "../lib/lock.mjs";
import { editionDay } from "../lib/day.mjs";
import { TYPES } from "../lib/xplan.mjs";

async function body(req) {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  let s = "";
  for await (const c of req) { s += c; if (s.length > 20000) throw new Error("too large"); }
  return s ? JSON.parse(s) : {};
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (storeMode() === "none") return res.status(200).json({ storage: "none" });
    const ok = passOK(req);
    if (req.method === "POST") {
      const b = await body(req).catch(() => ({}));
      if (b.action === "unlock") return res.status(200).json(lockOn() ? await unlock(req, String(b.pin || "").slice(0, 20)) : { status: "ok", pass: "" });
      // The morning build asks for its drafts this way. Safe without the code: it only runs when they are due.
      if (b.action === "morning") return res.status(200).json(await startX({ mode: "morning", waitUntil }));
      if (!ok) return res.status(401).json({ status: "locked", error: "locked" });
      if (b.action === "refresh") {
        const types = Array.isArray(b.types) ? [...new Set(b.types)].filter((t) => TYPES[t]).slice(0, 14) : null;
        // The free-text topic goes into shared drafts, so it's only accepted when the studio is private.
        const steer = lockOn() ? String(b.steer || "").replace(/["\n\r]/g, " ").slice(0, 160).trim() : "";
        return res.status(200).json(await startX({ mode: "refresh", types: types?.length ? types : null, steer, waitUntil }));
      }
      if (b.action === "voice") return lockOn() ? res.status(200).json(await saveVoice(b.text)) : res.status(403).json({ status: "needs-lock" });
      return res.status(200).json(await feedback(b));
    }
    const [state, lock0] = await Promise.all([readState(), readJSON(XPATHS.lock).catch(() => null)]);
    let lock = lock0;
    // Only look at the edition when today's drafts might be missing. Runs even while locked, so they are ready when he opens the page.
    if (!(state.day === editionDay() && state.batches.length) && !xLockActive(lock)) {
      const ed = await readJSON(PATHS.latest).catch(() => null);
      if (morningDue(state, ed)) {
        const r = await startX({ mode: "morning", state, lock, ed, waitUntil }).catch((e) => ({ status: "error", error: e.message }));
        if (r.status === "started") lock = { since: r.since, mode: "morning" };
      }
    }
    if (!ok) return res.status(200).json({ storage: storeMode(), locked: true, ready: lockReady() });
    return res.status(200).json({ storage: storeMode(), ...publicState(state, lock) });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
