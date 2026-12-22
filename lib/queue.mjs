// Free libraries (Wikipedia, Wikimedia Commons, Flickr search) slow down or refuse clients that ask for many things at
// once. Every request to them goes through a short queue per site, waits when told to, and is remembered for a while.
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const UA = "DailyCompounder/1.0 (https://dailycompounder.vercel.app; personal study site)";
const RULES = { wiki: [4, 60], commons: [3, 120], flickr: [1, 400] }; // [how many at once, pause between]
const lanes = {}, memo = new Map(), pausedTill = {};

function lane(name, job) {
  const [width, gap] = RULES[name] || [3, 100], l = (lanes[name] ||= { busy: 0, q: [] });
  return new Promise((done) => {
    const next = () => { if (l.busy >= width || !l.q.length) return; l.busy++; const j = l.q.shift(); j().finally(() => setTimeout(() => { l.busy--; next(); }, gap)); };
    l.q.push(() => job().then(done, () => done(null))); next();
  });
}
/** JSON from one of the free libraries, or null if it stayed unavailable. */
export async function polite(name, url, { ms = 8000, tries = 4 } = {}) {
  if (memo.has(url)) return memo.get(url);
  return lane(name, async () => {
    for (let i = 0; i < tries; i++) {
      const hold = (pausedTill[name] || 0) - Date.now();
      if (hold > 0) await wait(Math.min(hold, 6000));
      try {
        const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(ms) });
        if (r.status === 429 || r.status === 503) {
          if (name === "flickr") return null; // out of anonymous requests for now
          const s = Number(r.headers.get("retry-after")) || 2 * (i + 1);
          pausedTill[name] = Date.now() + Math.min(s, 6) * 1000; // everyone in this queue waits
          continue;
        }
        const d = await r.json();
        if (r.ok && !d.error) { memo.set(url, d); if (memo.size > 400) memo.delete(memo.keys().next().value); return d; }
      } catch {}
      await wait(600 * (i + 1) + Math.random() * 400);
    }
    return null;
  });
}
