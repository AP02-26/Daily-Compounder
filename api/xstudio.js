// GET  /api/xstudio            -> today's posts, what's been posted, refreshes left (?lib=1 adds the library). Starts the
//                                 day's writing if it is due.   ?poll=1 -> progress only.   ?day=YYYY-MM-DD -> an earlier day
// POST /api/xstudio            -> { action: "refresh", types?, steer? } | { action: "ask", topic, image } | { action: "rework", post, how, note? }
//                                 | { action: "story", day, link, size: short|long, take?, angle? }
//                                 | { action: "marks", marks: [...] } | { action: "voice", text } | { action: "unlock", pin } | { action: "morning" }
//                                 | { action: "mine", id, before, text | asIs } | { action: "import", text, handle } | { action: "rule", op, id | text }
// Uses the free Gemini key only. Locked: everything except "unlock" and "morning" needs a pass (see lib/lock.mjs).
import { waitUntil } from "@vercel/functions";
import { readJSON, storeMode, PATHS } from "../lib/store.mjs";
import { readState, publicState, statusOf, dayPosts, startX, askX, storyX, reworkX, feedback, saveVoice, mineX, importX, ruleX, studyX, morningDue, running } from "../lib/xstudio.mjs";
import { lockOn, lockReady, passOK, unlock } from "../lib/lock.mjs";
import { editionDay } from "../lib/day.mjs";
import { TYPES, MORNING } from "../lib/xplan.mjs";
import { kick } from "../lib/kick.mjs";

async function body(req) {
  if (req.body !== undefined) return typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
  let s = "";
  for await (const c of req) { s += c; if (s.length > 260000) throw new Error("too large"); }
  return s ? JSON.parse(s) : {};
}
const once = { day: "", at: 0 }; // this server already knows today's writing is finished

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  try {
    if (storeMode() === "none") return res.status(200).json({ storage: "none" });
    const q = new URL(req.url || "/", "http://x").searchParams, ok = passOK(req), morning = (extra) => startX({ mode: "morning", waitUntil, chain: kick, ...extra });
    if (req.method === "POST") {
      const b = await body(req).catch(() => ({}));
      if (b.action === "unlock") return res.status(200).json(lockOn() ? await unlock(req, String(b.pin || "").slice(0, 20)) : { status: "ok", pass: "" });
      // The morning build asks for its posts this way. Safe without the code: it only runs when they are due, and reveals nothing.
      if (b.action === "morning") { const r = await morning(); return res.status(200).json({ status: r.status }); }
      if (!ok) return res.status(401).json({ status: "locked", error: "locked" });
      if (b.action === "refresh") {
        const types = Array.isArray(b.types) ? [...new Set(b.types)].filter((t) => TYPES[t]).slice(0, 10) : null;
        const steer = lockOn() ? String(b.steer || "").replace(/["\n\r]/g, " ").slice(0, 200).trim() : "";
        return res.status(200).json(await startX({ mode: "refresh", types: types?.length ? types : null, steer, waitUntil }));
      }
      if (b.action === "ask") { const job = askX({ topic: b.topic, key: String(b.key || "").slice(0, 60), image: b.image !== false }); waitUntil(job); return res.status(200).json(await job); }
      if (b.action === "story") {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(b.day || "") || typeof b.link !== "string" || b.link.length > 3000) return res.status(400).json({ status: "bad-request" });
        const job = storyX({ day: b.day, link: b.link, size: b.size, take: b.take, angle: b.angle, log: (m) => console.log("[story post]", m) }); waitUntil(job); return res.status(200).json(await job);
      }
      if (b.action === "rework") return res.status(200).json(await reworkX(b));
      if (b.action === "voice") return lockOn() ? res.status(200).json(await saveVoice(b.text)) : res.status(403).json({ status: "needs-lock" });
      // What he really posted. Only behind the lock, because it holds his drafts and habits.
      if (["mine", "import", "rule"].includes(b.action)) {
        if (!lockOn()) return res.status(403).json({ status: "needs-lock" });
        const job = b.action === "mine" ? mineX(b) : b.action === "import" ? importX(b) : ruleX(b); waitUntil(job.catch(() => {}));
        return res.status(200).json(await job);
      }
      const r = await feedback(b.marks || b);
      if (r.study) waitUntil(studyX().catch(() => {}));
      return res.status(200).json(r);
    }
    // Family members open other pages, which also ask this address. Once today's writing is done there is nothing to check for them.
    if (!ok && storeMode() === "blob" && once.day === editionDay() && Date.now() - once.at < 36e5) return res.status(200).json({ storage: storeMode(), locked: true, ready: lockReady() });
    const poll = q.has("poll"), day = q.get("day");
    let state = await readState({ maxAge: poll ? 7000 : 1500 });
    if (day && ok) { const d = /^\d{4}-\d{2}-\d{2}$/.test(day) ? await dayPosts(state, day) : null; return d ? res.status(200).json(d) : res.status(404).json({ error: "not found" }); }
    if (!running(state)) {
      // Runs even while locked, so the day's posts are ready when he opens the page.
      if (state.day === editionDay() && state.step >= MORNING.length) { once.day = editionDay(); once.at = Date.now(); }
      else {
        const ed = await readJSON(PATHS.latest, { maxAge: 30000 }).catch(() => null);
        if (morningDue(state, ed)) { const r = await morning({ state, ed }).catch((e) => ({ status: "error", error: e.message })); if (r.status === "started") state = { ...state, run: { since: r.since, mode: "morning" } }; }
      }
    }
    if (!ok) return res.status(200).json({ storage: storeMode(), locked: true, ready: lockReady() });
    if (poll) return res.status(200).json({ storage: storeMode(), ...statusOf(state) });
    return res.status(200).json({ storage: storeMode(), ...(await publicState(state, { lib: q.has("lib") })) });
  } catch (e) {
    return res.status(500).json({ error: String(e.message || e) });
  }
}
