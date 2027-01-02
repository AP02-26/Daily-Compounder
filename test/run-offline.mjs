// End-to-end test of the engine with every external service simulated (see test/mock.mjs).
// Run: npm test
process.env.GEMINI_API_KEY = "test-key";
process.env.OVERLOAD_WAIT_MS = "5";
const { sim } = await import("./mock.mjs");
const { default: editionApi } = await import("../api/edition.js");
const { default: refreshApi } = await import("../api/refresh.js");
const { default: cronApi } = await import("../api/cron.js");
const { default: statusApi } = await import("../api/status.js");
const { default: archiveApi } = await import("../api/archive.js");
const { readJSON, writeJSON, PATHS } = await import("../lib/store.mjs");
const { buildEdition } = await import("../lib/edition.mjs");
const { default: xApi } = await import("../api/xstudio.js");
const { default: dealsApi } = await import("../api/deals.js");
const X = await import("../lib/xstudio.mjs");
const { planSlots, refreshMix, sameTopic, mixReport, TYPES, MORNING } = await import("../lib/xplan.mjs");
const { review, tells, slogan, evalSum, tidy, postsFrom, cleanSketch } = await import("../lib/xwrite.mjs");
const { seal, unseal } = await import("../lib/shelf.mjs");
const { chapters } = await import("../lib/clips.mjs");
const { xlen } = await import("../public/xlen.js");
globalThis.__DC_SHELF = { own: ["I like castles and moats"], posts: Array.from({ length: 20 }, (_, i) => ({ id: "book-" + i, type: Object.keys(TYPES)[[0, 2, 3, 6, 7][i % 5]], title: "Library post " + i, parts: [`Library ${i}: a shop pays rent because it wants people to walk in.`, "And then it stops."], hooks: ["Another opening line here"], image: null, sources: [] })) };

const keepAlive = setInterval(() => {}, 1000);
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  — " + extra : ""}`); };
const call = async (h, url = "/", headers = {}, body) => {
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, send(b) { r.body = b; return r; }, json(o) { r.body = JSON.stringify(o); return r; } };
  await h({ url, headers, method: body ? "POST" : "GET", body }, r);
  return { code: r.code, headers: r.h, json: JSON.parse(r.body) };
};
const waitFor = async (fn, ms = 30000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const mem = globalThis.__DC_MEMSTORE;

// 1. First visit with an empty store: returns immediately and builds the morning edition in the background.
let t = Date.now();
let r = await call(editionApi, "/api/edition");
check("first visit returns instantly with empty + refreshing", r.json.empty && r.json._meta.refreshing && Date.now() - t < 3000, `${Date.now() - t} ms`);
await waitFor(async () => !!(await readJSON(PATHS.latest)));
let ed = await readJSON(PATHS.latest);
check("morning (deep) edition saved", ed?.mode === "deep", `mode=${ed?.mode}, ${ed?.buildSeconds}s`);
check("brief has 3 items with analysis", ed.brief.length === 3 && ed.brief.every((b) => b.analysis));
check("business/policy/global filled by AI", ed.business.length >= 5 && ed.policy.length >= 3 && ed.global.length >= 3 && ed.business[0].ai, `${ed.business.length}/${ed.policy.length}/${ed.global.length}`);
check("party rally filtered out of policy", !ed.policy.some((p) => /rally/i.test(p.headline)));
check("VC desk: stories, deals, deal of day", ed.vc.stories.length >= 5 && ed.vc.deals.length >= 3 && !!ed.vc.dealOfDay, `${ed.vc.stories.length} stories, ${ed.vc.deals.length} deals`);
check("PE desk: stories, deals, deal of day with exits", ed.pe.stories.length >= 5 && ed.pe.deals.length >= 3 && ed.pe.dealOfDay?.exitRoutes?.length === 3, `${ed.pe.stories.length} stories, ${ed.pe.deals.length} deals`);
check("AI tools + insider reads", ed.ai.length >= 3 && ed.insider.length >= 2);
check("a headline turned into a practice case", ed.caseOfDay?.structure?.length >= 3 && !!ed.caseOfDay.link);
check("news build doesn't write X posts itself", !ed.xstudio);
check("articles enriched with publisher synopses", ed.enriched >= 5, `${ed.enriched} stories got a fuller synopsis`);
check("failing feeds recorded, not fatal", ed.feedHealth.some((h) => !h.ok) && ed.feedHealth.filter((h) => h.ok).length > 40, `${ed.feedHealth.filter((h) => h.ok).length}/${ed.feedHealth.length} ok`);
check("deep build used the best free model", ed.models.some((m) => /helium|hydrogen/.test(m)) && !ed.models.some((m) => /neon|carbon/.test(m)), ed.models.join(", "));
check("markets attached", ed.markets.quotes.length >= 10);

// 2. Second visit: served from storage, no new build.
sim.calls.length = 0;
r = await call(editionApi, "/api/edition");
check("second visit serves stored edition, no rebuild", r.json.generatedAt === ed.generatedAt && !r.json._meta.refreshing && sim.calls.length === 0);
check("stored edition is CDN-cacheable", /s-maxage/.test(r.headers["Cache-Control"]));

// 3. Update now right away: too soon.
r = await call(refreshApi, "/api/refresh");
check("Update now within 12 min is declined politely", r.json.status === "too-soon", JSON.stringify(r.json));

// 4. Edition ages 2 hours: the next visit triggers a light news refresh that keeps the morning extras.
// (simulating 2 hours passing: the edition and the last build marker both get older)
ed.generatedAt = new Date(Date.now() - 2 * 36e5).toISOString();
await writeJSON(PATHS.latest, ed); mem.delete(PATHS.lock);
sim.calls.length = 0;
r = await call(editionApi, "/api/edition");
check("stale visit returns old edition immediately + starts refresh", r.json.generatedAt === ed.generatedAt && r.json._meta.refreshing);
await waitFor(async () => (await readJSON(PATHS.latest)).generatedAt !== ed.generatedAt);
let ed2 = await readJSON(PATHS.latest);
check("refresh is a 'news' build on Flash-Lite", ed2.mode === "news" && sim.calls.every((m) => /lite/.test(m)), `calls: ${[...new Set(sim.calls)].join(", ")}`);
check("refresh made only 2 AI calls", sim.calls.length === 2, `${sim.calls.length}`);
check("refresh keeps the case, deals of the day, AI reads", !!ed2.caseOfDay && ed2.pe.dealOfDay && ed2.vc.dealOfDay && ed2.ai.length >= 3);
check("brief analysis carried over", ed2.brief.some((b) => b.analysis));
r = await call(editionApi, "/api/edition?poll=1");
check("poll endpoint never cached", r.headers["Cache-Control"] === "no-store");

// 4b. A model that returns 3 business stories when asked for 10.
for (const kind of ["lazy", "lazy-twice"]) {
  sim.gemini = kind; sim.topUps = 0;
  const lz = await buildEdition({ mode: "news", prev: null, deadline: Date.now() + 200000 });
  check(`short news answer (${kind}): business is topped up`, lz.business.length >= 8 && new Set(lz.business.map((x) => x.link)).size === lz.business.length && sim.topUps === 1, `${lz.business.length} stories, ${sim.topUps} extra call`);
  sim.topUps = 0;
  const lz2 = await buildEdition({ mode: "news", prev: ed2, deadline: Date.now() + 200000 });
  check(`short news answer (${kind}): stories written earlier today are kept`, lz2.business.length >= 7 && lz2.business.filter((x) => x.ai).length >= 5, `${lz2.business.length} stories, ${sim.topUps} extra call`);
}
sim.gemini = "ok";

// 5. Flash daily quota exhausted: morning build falls back to Flash-Lite instead of failing.
sim.gemini = "flash-quota"; sim.calls.length = 0;
let e3 = await buildEdition({ mode: "deep", prev: null, deadline: Date.now() + 275000 });
check("Flash out of quota → deep build still completes on Flash-Lite", e3.aiUsed && e3.models.every((m) => /lite/.test(m)), e3.models.join(", "));
check("exhausted models remembered (later calls skip them)", e3.usage.exhausted.length >= 1 && sim.calls.filter((m) => !/lite/.test(m)).length <= 12, `rejected flash calls: ${sim.calls.filter((m) => !/lite/.test(m)).length}, exhausted: ${e3.usage.exhausted.join(", ")}`);

// 5b. A per-minute limit is NOT treated as the daily limit: wait the suggested delay and retry the same model.
sim.gemini = "rpm-once"; sim._rpmHit = false; sim.calls.length = 0;
t = Date.now();
let e3b = await buildEdition({ mode: "news", prev: ed2, deadline: Date.now() + 120000 });
check("per-minute 429 → waits and retries same model, not marked exhausted", e3b.aiUsed && !e3b.usage.exhausted.length && e3b.models.every((m) => /lite/.test(m)), `${((Date.now() - t) / 1000).toFixed(1)}s, exhausted: [${e3b.usage.exhausted}]`);

// 6. Gemini hangs: the build still finishes before the deadline with headline fallbacks.
sim.gemini = "hang";
t = Date.now();
let e4 = await buildEdition({ mode: "news", prev: ed2, deadline: Date.now() + 20000 });
check("Gemini hanging → build finishes before deadline with headlines", Date.now() - t < 21000 && e4.business.length >= 5 && !e4.aiUsed, `${((Date.now() - t) / 1000).toFixed(1)}s`);

// 7. All quota gone: still a usable edition.
sim.gemini = "all-quota";
let e5 = await buildEdition({ mode: "news", prev: ed2, deadline: Date.now() + 30000 });
check("all AI quota gone → rule-ranked edition, notes explain why", e5.business.length >= 5 && e5.notes.some((n) => /quota|per day/i.test(n)));
sim.gemini = "ok";

// 8. News sites blocked: the build fails safely and the previous edition stays live with a clear error.
sim.feeds = "down";
ed2.generatedAt = new Date(Date.now() - 3 * 36e5).toISOString(); await writeJSON(PATHS.latest, ed2); mem.delete(PATHS.lock);
r = await call(editionApi, "/api/edition");
await waitFor(async () => (await readJSON(PATHS.lock))?.ok === false);
r = await call(editionApi, "/api/edition?poll=1");
check("feeds down → previous edition still served", r.json.generatedAt === ed2.generatedAt);
check("…with the failure reason exposed", /stories could be fetched/.test(r.json._meta.lastError || ""), r.json._meta.lastError?.slice(0, 80));
r = await call(editionApi, "/api/edition");
check("failed build isn't retried on every visit", !r.json._meta.refreshing);
sim.feeds = "ok";

// 9. New day: daily cron builds the morning edition and archives yesterday's.
ed2.day = ed2.istDay = "2026-12-19"; ed2.generatedAt = new Date(Date.now() - 10 * 36e5).toISOString();
await writeJSON(PATHS.latest, ed2); mem.delete(PATHS.lock);
process.env.CRON_SECRET = "s3cret";
r = await call(cronApi, "/api/cron");
check("cron rejects calls without the secret", r.code === 401);
r = await call(cronApi, "/api/cron", { authorization: "Bearer s3cret" });
const ed6 = await readJSON(PATHS.latest);
check("cron builds today's morning edition", r.json.status === "built" && ed6.mode === "deep" && ed6.day !== "2026-12-19", JSON.stringify(r.json).slice(0, 80));
r = await call(archiveApi, "/api/archive");
check("yesterday archived", r.json.days.includes("2026-12-19"), JSON.stringify(r.json));
r = await call(archiveApi, "/api/archive?day=2026-12-19");
check("archived day readable", r.code === 200 && r.json.day === "2026-12-19");

// 9b. X Studio: ideas and clips first, then three writing runs, each post on its own researched topic.
const xs = async (h = {}, q = "") => (await call(xApi, "/api/xstudio" + q, h)).json;
const xst = async () => X.upgrade(await readJSON(X.XPATHS.state));
const settle = async (ms = 60000) => waitFor(async () => { const st = await xst(); return !!st.run && !X.running(st); }, ms);
const backdate = async () => { const st = await xst(); if (st.run?.doneAt) st.run.doneAt = new Date(Date.now() - 30 * 6e4).toISOString(); await writeJSON(X.XPATHS.state, st); };
mem.delete(X.XPATHS.state); sim.edits = 0; sim.xPrompts = [];
let x = await xs();
check("opening the page starts today's writing in the background", x.writing === true && !x.posts.length);
let pol = await xs({}, "?poll=1");
check("a progress check is tiny and starts nothing", pol.writing === true && !pol.posts && !pol.lib && JSON.stringify(pol).length < 700, `${JSON.stringify(pol).length} characters`);
await settle(); x = await xs();
const clips = x.posts.filter((p) => p.type === "clip");
check("run 1: podcast clips with exact, sane times", clips.length >= 3 && clips.every((p) => /^[\w-]{11}$/.test(p.clip.v) && p.clip.end - p.clip.start >= 15 && p.clip.end - p.clip.start <= 140 && p.clip.start > 60 && p.sources[0].url.includes(`t=${p.clip.start}s`)), `${clips.length} clips, e.g. ${clips[0]?.clip.start}-${clips[0]?.clip.end}`);
check("shorts are never used as clips", !clips.some((p) => p.clip.title === "Episode 1 about shops" && p.clip.v.endsWith("w")));
check("run 1: the scout's ideas are kept for later runs", (await xst()).briefs.length >= 6 && !(await xst()).briefs.some((b) => /rumour/.test(b.title)), `${(await xst()).briefs.length} ideas, unsourced ones dropped`);
for (let i = 1; i < MORNING.length; i++) { if (!X.running(await xst())) await xs(); await settle(); }
x = await xs();
let P = x.posts.filter((p) => p.type !== "clip"), st0 = await xst();
check("the whole morning is written in separate runs", st0.step === MORNING.length && x.runs.length === MORNING.length && !x.writing, `${x.posts.length} posts in ${x.runs.length} runs, ${sim.edits} editor calls`);
check("30+ new posts a morning, plus library picks", P.length + clips.length >= 30 && x.picks.length === X.XRULES.libraryPerDay, `${P.length} written, ${clips.length} clips, ${x.picks.length} from the library`);
check("no two posts share a topic", new Set(P.map((p) => p.topic)).size === P.length);
const nw = P.filter((p) => p.topic.startsWith("s:"));
check("no two news posts are about the same story", nw.every((p, i) => nw.every((q, j) => i >= j || p.topic !== q.topic)), `${nw.length} from the news`);
check("at least 8 different types", new Set(x.posts.map((p) => p.type)).size >= 8, [...new Set(x.posts.map((p) => p.type))].join(","));
const allText = P.flatMap((p) => p.parts).join("\n");
check("planted faults never reach the page", !/isn't about growth|undervalued|47\.3|I met a founder|made 25%/.test(allText) && sim.edits >= 1);
check("every published post passes the human-sounding check", P.every((p) => p.parts.every((t) => !tells(t).length)));
check("every part fits X's own character count", x.posts.every((p) => p.parts.every((t) => xlen(t) <= 280)));
check("researched posts carry sources and the facts used", P.filter((p) => ["breakdown", "concept", "read", "numbers"].includes(p.type)).every((p) => p.sources.length && p.facts.length));
check("number posts carry a chart drawn from fetched data", P.filter((p) => p.type === "numbers").length >= 1 && P.filter((p) => p.type === "numbers").every((p) => p.image.k === "chart" && (p.image.c.rows || p.image.c.series).length));
check("photos come with a link and a credit line", P.some((p) => p.image?.k === "photo") && P.filter((p) => p.image?.k === "photo").every((p) => p.image.opts.every((o) => /^https:/.test(o.page) && /A\. Person/.test(o.credit) && !o.free)));
check("weak models never write a post", st0.usage && x.lastRun.models.every((m) => !/lite/.test(m)), x.lastRun.models.join(", "));
check("nothing is written twice on a later visit", (await xs()).writing === false && (await xst()).run.mode === "morning");
r = await xs({}, "?lib=1");
check("the library is sent once, when asked for", r.lib.length === 20 && r.lib[0].id.startsWith("lib:") && !(await xs()).lib);

// the refresh button
let rr = await call(xApi, "/api/xstudio", {}, { action: "refresh", types: ["quiz", "concept"] });
check("refresh starts and returns at once", rr.json.status === "started");
rr = await call(xApi, "/api/xstudio", {}, { action: "refresh" });
check("a second tap while writing is harmless", rr.json.status === "running");
await settle(); x = await xs();
let N = x.posts.filter((p) => p.batch === x.batches[0]);
check("refresh adds new posts and keeps the old ones", x.runs.length === MORNING.length + 1 && x.posts.length > P.length + clips.length && N.length >= 8, `${N.length} new`);
check("only the chosen types", N.every((p) => ["quiz", "concept"].includes(p.type)));
check("refresh never repeats a topic", !N.some((p) => P.some((q) => q.topic === p.topic)));
check("refresh counted", x.refreshesLeft === x.refreshPerDay - 1);
check("X Studio only ever used the free key", sim.keys.every((k) => k.startsWith("test-key:")));

// two visits at the same moment must not start two runs
await backdate(); { const q = await xst(); q.step = 3; await writeJSON(X.XPATHS.state, q); }
const pair = await Promise.all([1, 2, 3].map(() => X.startX({ mode: "morning", background: false })));
check("simultaneous visits start only one run", pair.filter((p) => ["built", "failed"].includes(p.status)).length === 1, pair.map((p) => p.status).join(","));

// "write about this"
rr = await call(xApi, "/api/xstudio", {}, { action: "ask", topic: "Why do banks open branches right next to each other?", image: true });
check("his own topic: two versions, short and fuller, with sources and a picture", rr.json.status === "ok" && rr.json.batch.posts.length === 2 && rr.json.batch.posts[0].parts.length === 1 && rr.json.batch.posts[1].parts.length > 1 && rr.json.batch.posts.every((p) => p.sources.length && p.image?.k === "photo"));
rr = await call(xApi, "/api/xstudio", {}, { action: "ask", topic: "Why do banks open branches right next to each other?", image: false });
check("without the image box ticked there is no picture", rr.json.status === "ok" && rr.json.batch.posts.every((p) => !p.image));
rr = await call(xApi, "/api/xstudio", {}, { action: "ask", topic: "this bit was great https://www.youtube.com/watch?v=abcdefghijk&t=600" });
check("a YouTube link becomes a clip with times", rr.json.status === "ok" && rr.json.batch.posts[0].clip.v === "abcdefghijk" && rr.json.batch.posts[0].clip.start > 500, JSON.stringify(rr.json.batch?.posts[0].clip || rr.json).slice(0, 90));
x = await xs(); check("asked posts are saved and counted", x.runs.filter((q) => q.mode === "asked").length === 3 && x.asksLeft === x.asksPerDay - 3);
sim.gemini = "all-quota"; rr = await call(xApi, "/api/xstudio", {}, { action: "ask", topic: "Why are airports far from cities?" }); sim.gemini = "ok";
check("a failed try says why and isn't counted", rr.json.status === "failed" && !!rr.json.error && (await xs()).asksLeft === x.asksLeft, rr.json.error);
{ const q = await xst(); q.usage = null; await writeJSON(X.XPATHS.state, q); }
rr = await call(xApi, "/api/xstudio", {}, { action: "rework", how: "shorter", post: { type: "breakdown", title: "t", parts: P[0].parts, facts: P[0].facts } });
check("rewrite buttons return a new version", rr.json.status === "ok" && rr.json.parts.length >= 1);
check("a made-up rewrite request is refused", (await call(xApi, "/api/xstudio", {}, { action: "rework", how: "nope", post: { parts: ["x"] } })).json.status === "bad-request");

// memory: posted topics stay away, and gaps get filled
const c0 = x.posts.find((p) => p.type === "concept"), b0 = x.posts.find((p) => p.type === "breakdown");
rr = await call(xApi, "/api/xstudio", {}, { action: "marks", marks: [{ id: c0.id, action: "posted" }, { id: b0.id, action: "skip", why: "basic" }, { id: "lib:book-1", action: "posted" }] });
check("several marks are saved in one go", rr.json.status === "ok" && rr.json.mix.total === 2 && (await xs()).flags[c0.id].posted === 1 && (await xs()).flags["lib:book-1"].posted === 1);
const st1 = await xst(); let again = 0;
for (let d = 1; d <= 40; d++) { const day = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10); if (planSlots({ mix: { concept: 6, breakdown: 6 }, ed: ed6, history: st1.history, today: day, salt: String(d) }).some((s) => s.topic.key === c0.topic)) again++; }
check("a posted topic doesn't come back in the next 40 days", again === 0);
check("the mix report puts unposted types first", rr.json.mix.due.length === Object.keys(TYPES).length && ["concept", TYPES[globalThis.__DC_SHELF.posts[1].type] && globalThis.__DC_SHELF.posts[1].type].includes(rr.json.mix.due.at(-1)));
check("a posted library post isn't picked again tomorrow", (() => { for (let d = 1; d < 30; d++) { const day = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10); if (X.libraryPicks(st1.history, day).includes("book-1")) return false; } return true; })());
check("bad ids are ignored", (await call(xApi, "/api/xstudio", {}, { action: "marks", marks: [{ id: "../x", action: "posted" }] })).json.status === "bad-request");
sim.xPrompts = []; await backdate(); await call(xApi, "/api/xstudio", {}, { action: "refresh", types: ["breakdown"] }); await settle();
check("the writer is told what he turned down and why", sim.xPrompts.some((p) => /TURNED THESE DOWN/.test(p) && /too basic/.test(p)));
check("the writer sees finished examples and his own past posts", sim.xPrompts.some((p) => /THE STANDARD/.test(p) && /Library \d+: a shop pays rent/.test(p) && /castles and moats/.test(p)));

// a month of mornings: variety holds up
{ const hist = []; let clash = 0, thin = 0; const seen = {};
  for (let d = 0; d < 30; d++) { const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10);
    for (const [k, mix] of MORNING.slice(1).entries()) { const pl = planSlots({ mix, ed: { ...ed6, day }, history: hist, today: day, salt: day + k }), want = Object.values(mix).reduce((a, q) => a + q, 0); if (pl.length < want - 4) thin++;
      for (const s of pl) { if (!s.topic.key.startsWith("s:") && seen[s.topic.key] !== undefined && d - seen[s.topic.key] < 6) clash++; seen[s.topic.key] = d; hist.push({ id: `${d}-${k}-${s.key}`, day, topic: s.topic.key, title: s.topic.title, type: s.type, open: "" }); } } }
  check("30 mornings from the topic bank alone: no topic repeats within 6 days", clash <= 6 && thin <= 3, `${clash} early repeats, ${thin} short runs, ${Object.keys(seen).length} topics used`); }
check("a surprise refresh adds up to 12 and skips what he keeps rejecting", (() => { const h = Array.from({ length: 5 }, (_, i) => ({ id: "q" + i, day: ed6.day, type: "read", skipped: 1, pd: ed6.day, topic: "z" + i, title: "z" })); const m = refreshMix(null, h, ed6.day); return Object.values(m).reduce((a, q) => a + q, 0) === 12 && !m.read; })());

// the strict editor
const slot = { type: "breakdown", topic: { title: "Costco", angle: "", key: "x" }, raw: "Caps its markup at roughly 14 to 15%. It sold 861 hot dogs because they are cheap.", sources: [], lines: [] };
const rv = (t, o = {}) => review({ ...slot, ...o.slot }, { parts: [].concat(t), calc: o.calc || [], hooks: [] });
check("made-up numbers are caught", rv("Costco caps markup near 15% and runs 723 stores because it can.").hard.some((h) => /723/.test(h)));
check("sourced numbers pass", !rv("Costco won't mark anything up more than about 15%, because the shop is a perk of the card.").hard.length);
check("numbers behind a checked sum pass, wrong sums don't", !rv("Say 40 people pay ₹120 each, so you get ₹4,800 because everyone turns up.", { calc: [{ sum: "40*120", is: 4800 }] }).hard.length && rv("Say 40 people pay ₹120 each, so you get ₹5,200.", { calc: [{ sum: "40*120", is: 5200 }] }).hard.some((h) => /sum is wrong/.test(h)));
check("sums: loans and payment streams", Math.abs(evalSum("irr(-57500,10000,10000,10000,10000,10000,10000)") - 0.012297) < 1e-4 && Math.abs(evalSum("npv(0.08,100,100)") - 178.326) < 0.01 && Number.isNaN(evalSum("process.exit(1)")) && Number.isNaN(evalSum("fetch(1)")));
check("made-up quotations are caught", rv('He said "we never once raised the price of a hot dog in all these years" because he meant it.').soft.some((h) => /quotation/.test(h)));
check("robotic phrasing is caught", ["Growth isn't the goal, it's the outcome.", "This is a game-changer for the landscape.", "The takeaway: cash is king.", "Not just a store but an experience.", "The result? More cash.", "Here's why it works."].every((t) => tells(t).length));
check("closing slogans are caught, real endings aren't", slogan("It works. Speed wins.") && slogan("They own the shop. That's the moat.") && !slogan("Who goes first?") && !slogan("I keep going back and forth on this.") && !slogan("It took 3 years."));
check("normal writing isn't flagged", ["Isn't it odd that the lift has ads but no signal?", "I'd still pick the boring one.", "Ships didn't get faster. Waiting got shorter."].every((t) => !tells(t).length));
check("X's character count: ₹ and emoji are 2, links 23", xlen("₹100") === 5 && xlen("hi 👇") === 5 && xlen("https://example.com/a/very/long/link/that/goes/on") === 23);
check("commentator phrases and neat morals are caught", ["The irony is that the same firm got trapped.", "The question now is how long that lasts.", "It is easy to ask, but much harder to do.", "AI is terrible at jokes, yet it is brilliant at sums."].every((t) => tells(t).length));
check("a thought that only reports is caught", rv("The founder sold ₹15 of stock in one afternoon and the price rose that day.", { slot: { type: "take" } }).soft.some((x) => /only reports/.test(x)) && !rv("The founder sold ₹15 of stock and the price rose. Why would that be?", { slot: { type: "take" } }).soft.some((x) => /only reports/.test(x)));
check("\"yet\" becomes \"but\", other uses stay", tidy({ key: "P1", parts: ["It is owned by farmers, yet it wins. Yet nobody noticed. He has yet to reply."], hooks: [] }).parts[0] === "It is owned by farmers, but it wins. But nobody noticed. He has yet to reply.");
{ // the second reader: never skipped just because the best models are used up
  const { writePosts, shapeSlots } = await import("../lib/xwrite.mjs"), { makeUsage } = await import("../lib/llm.mjs");
  const mk = () => shapeSlots(Array.from({ length: 4 }, (_, i) => ({ key: "P" + (i + 6), type: "breakdown", topic: { key: "t" + i, title: "Topic " + i, angle: "why" }, lines: ["Costco sold 861 hot dogs because they are cheap and paid $4.1 billion in 2012 for something, about 40% of 100"], raw: "861 4.1 2012 40 100 10 1000 20 5 3 25 60", sources: [] })), "salt");
  const go = (usage = makeUsage(null)) => writePosts({ slots: mk(), usage, deadline: Date.now() + 260000, ctx: { shelf: [], salt: "s" } }).then((r) => ({ ...r, usage }));
  sim.judged = 0; sim.judgeGone = "strong"; const a = await go(); check("a light model reads the posts when the good ones are used up", sim.judged > 0 && a.posts.length > 0 && !a.posts.some((p) => (p.flags || []).some((f) => /double-checked/.test(f))), `${a.posts.length} posts, read ${sim.judged}x`);
  sim.judgeGone = "all"; const b = await go(); check("if nobody can read them, only spotless ones show, marked as not double-checked", b.posts.every((p) => (p.flags || []).some((f) => /double-checked/.test(f))), `${b.posts.length} posts`);
  sim.judgeGone = null;
}
{ const { adviceFlags, notForX } = await import("../lib/xdata.mjs"), { offTopic } = await import("../lib/clips.mjs"), { isGraphic } = await import("../lib/photos.mjs"), { named } = X;
  check("forecasts and nudges to invest are caught", ["I'd bet inflows are the only thing standing between the rupee and a new record low.", "I'd watch transport firms first.", "Oil prices could fall sharply if insurers return.", "We ignore 70% of the world's stocks.", "It pays to invest globally."].every((t) => adviceFlags(t).length) && !["The bank earns the gap between the two rates.", "I'd watch who eats the loss when that hardware ages.", "Say the share price is ₹20 and it issues 50 shares.", "Gold doesn't rust, so nearly all of it is still around."].some((t) => adviceFlags(t).length));
  check("price moves, open offers and grim news aren't topics", ["Rupee falls 14 paise to 92.54 against US dollar in early trade", "Gold Slips Below $3,600 on Rate Hike Fears", "Vedanta Aluminium ₹3,400 cr buyback: offer price, record date", "US passes bill to ban prediction market bets on death and war"].every(notForX) && !["Zepto and Blinkit in a price war over delivery fees", "Nvidia to rent AI chips instead of selling them", "Ice cream brand Hocco raises Rs 460 crore from Sofina", "RBI consults banks on rebuilding FX reserves"].some(notForX));
  check("health claims and market returns are kept out of podcast clips", offTopic("Usually the right term for diabetes reversal is remission.") && offTopic("The Korean market rose by nearly 92% while ours fell.") && !offTopic("We never once raised the price, because the customer would notice before the accountant did."));
  check("only real photos and searches that name something", isGraphic({ title: "SaaS architecture" }) && isGraphic({ title: "x", what: "software architecture diagram" }) && !isGraphic({ title: "Alipay HQ", what: "Alipay headquarters building" }) && !named({ shows: "an office building", photo: ["Office building exterior"], wiki: ["Corporate spin-off"] }) && named({ shows: "a Narayana hospital", photo: ["Narayana Health hospital"], wiki: ["Narayana Health"] }));
  check("a lost ₹ sign is put back", tidy({ key: "P1", parts: ["A coffee costs \u2000100 and a big one \u2000250."], hooks: [] }).parts[0] === "A coffee costs ₹100 and a big one ₹250." && rv("A coffee costs  100 because rent is high.").hard.some((h) => /currency sign/.test(h)));
}
check("mechanical fixes", tidy({ key: "P1", parts: ["1/ Rs 500 is 5 percent — a lot"], hooks: [] }).parts[0] === "₹500 is 5%, a lot");
check("odd reply shapes are understood", postsFrom([{ key: "### P3", parts: ["a"] }])[0].key === "P3" && postsFrom({ drafts: [{ key: 4, parts: ["b"] }] })[0].key === "P4" && postsFrom(null).length === 0);
check("a broken sketch is left out, a good one kept", !cleanSketch({ layout: "bars", title: "x", items: [{ label: "a", value: "lots" }, { label: "b", value: 2 }] }) && cleanSketch({ layout: "flow", title: "x", items: [{ label: "a" }, { label: "b" }, { label: "c" }] }).items.length === 3);
check("chapter times are read from a description", chapters("0:00 Intro\n12:47 - What a VC does\n(1:02:10) End").map((c) => c.at).join() === "0,767,3730");
check("the library opens only with the right key", unseal(seal({ a: 1 }, "k1"), "k1").a === 1 && (() => { try { unseal(seal({ a: 1 }, "k1"), "k2"); return false; } catch { return true; } })());

// free AI down: page explains, nothing lost
sim.gemini = "all-quota"; await backdate(); const before = await xs();
rr = await call(xApi, "/api/xstudio", {}, { action: "refresh" }); await settle(); const xq = await xs();
check("allowance used up: old posts stay, the page says so, refresh not used up", xq.posts.length === before.posts.length && xq.waiting === true && xq.refreshesLeft === before.refreshesLeft);
rr = await call(xApi, "/api/xstudio", {}, { action: "refresh" }); check("another refresh says when it resets instead of trying", rr.json.status === "waiting" && /1:30/.test(rr.json.error));
{ // a morning run that finds nothing left is not a failed try: the step stays for later
  const q = await xst(); await writeJSON(X.XPATHS.state, { ...q, step: 2, tries: {}, run: null });
  const { startX } = X; const r = await startX({ mode: "morning", background: false }); const a = await xst();
  check("morning posts wait for the reset instead of being skipped", r.status === "failed" && a.step === 2 && !a.tries[2] && X.waiting(a), JSON.stringify({ r: r.status, step: a.step, t: a.tries }));
  { const p = await xs(); check("a morning without AI shows more from the library", a.more === X.editionToday() ? p.picks.length === X.XRULES.libraryOnDryDays : p.picks.length === X.XRULES.libraryPerDay, `${p.picks.length} picks`); }
  const { default: afternoon } = await import("../api/afternoon.js"); const w = await call(afternoon, "/api/afternoon", { authorization: `Bearer ${process.env.CRON_SECRET || ""}` }); check("the afternoon check leaves it alone before the reset", w.code === 200 && w.json.status === "fresh", w.json.status);
  check("no more attempts until then", (await startX({ mode: "morning", background: false })).status === "fresh");
  await writeJSON(X.XPATHS.state, { ...a, step: q.step, tries: q.tries, run: { ...a.run, dry: "2026-01-01" }, hold: null, usage: null }); // (next day's allowance)
  check("after the reset it writes again", !X.waiting(await xst()));
  { // the daily posts wait for the best writers
    const base = { ...(await xst()), step: 1, tries: {}, run: null, hold: null, usage: null }, hours = X.XRULES.patientHours, weaker = (from) => sim.calls.slice(from).filter((m) => !/helium|hydrogen|lite/.test(m)).length;
    sim.gemini = "ok"; X.XRULES.patientHours = 48;
    await writeJSON(X.XPATHS.state, base); sim.top = "busy"; let n = sim.calls.length, r2 = await startX({ mode: "morning", background: false }), b = await xst();
    check("best writers overloaded: the run waits, no weaker model writes, nothing is skipped", r2.status === "failed" && b.step === 1 && !b.tries[1] && b.run.busy === 1 && !weaker(n) && /tries again/.test(b.run.error), JSON.stringify({ r: r2.status, step: b.step, t: b.tries, e: b.run.error, w: weaker(n) }));
    check("an answer of \"overloaded\" doesn't count against the allowance", !(b.usage?.counts?.["gemini-helium"] > 0), JSON.stringify(b.usage?.counts));
    check("it doesn't try again straight away", (await startX({ mode: "morning", background: false })).status === "fresh" && (await xs()).paused === true);
    await writeJSON(X.XPATHS.state, { ...base, run: { ...b.run, doneAt: new Date(Date.now() - 40 * 60000).toISOString() } }); sim.top = null; r2 = await startX({ mode: "morning", background: false }); b = await xst();
    check("half an hour later it writes them", r2.status === "built" && b.step === 2, r2.status);
    await writeJSON(X.XPATHS.state, base); sim.top = "gone"; n = sim.calls.length; r2 = await startX({ mode: "morning", background: false }); b = await xst();
    check("best writers used up: the rest waits for the reset", b.hold && b.step === 1 && !weaker(n) && !X.waiting(b) && (await startX({ mode: "morning", background: false })).status === "fresh", JSON.stringify({ h: b.hold, step: b.step, w: weaker(n) }));
    r2 = await startX({ mode: "refresh", background: false }); check("the refresh button still works then, with the other models", r2.status === "built", r2.status + " " + (r2.error || ""));
    X.XRULES.patientHours = 0; await writeJSON(X.XPATHS.state, base); sim.top = "busy"; r2 = await startX({ mode: "morning", background: false }); check("late in the day a weaker model may write instead", r2.status === "built" && (await xst()).step === 2, r2.status);
    sim.top = null; X.XRULES.patientHours = hours; await writeJSON(X.XPATHS.state, { ...base, step: 3 });
    check("after the 1:30 pm reset the daily posts leave some allowance for the next morning", !X.lateRun("2026-12-23", new Date("2026-12-23T00:10:00Z")) && X.lateRun("2026-12-23", new Date("2026-12-23T08:10:00Z")) && !X.lateRun("2026-12-24", new Date("2026-12-24T07:30:00Z")));
    { // a wait that starts after the reset ends with the day
      const { pacificDay } = await import("../lib/llm.mjs"), held = { ...base, hold: pacificDay() }, next = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
      check("a wait never carries over to the next day's posts", !!X.rollover(held, X.editionToday()).hold && !X.rollover(held, next).hold);
    }
    { // Google renames its best models, or its list of models can't be read for a moment
      const one = async (list) => { sim.list = list; const L = await import("../lib/llm.mjs?" + list), left = await L.topLeft(L.makeUsage(null), 12), spent = await L.topLeft({ ...L.makeUsage(null), counts: { "gemini-helium": 12, "gemini-4-hydrogen": 12 } }, 12); const r = await L.generateJSON({ tier: "deep", strong: true, top: true, wide: true, freeOnly: true, prompt: "x", schema: { properties: { angle: {}, wiki: {} } } }); sim.list = null; return { left, spent, model: r.model }; };
      const a1 = await one("renamed"), a2 = await one("down");
      check("if the best models are renamed, posts are still written, by the next best", a1.left && a1.spent && a1.model === "gemini-9-flash", JSON.stringify(a1));
      check("if Google's list of models can't be read, the known names are used", a2.left && !a2.spent && a2.model === "gemini-helium", JSON.stringify(a2));
    }
    const old = X.rollover({ ...X.emptyState(), day: "2026-12-23", step: 4, tries: { 3: 1 }, batches: [{ id: "a", n: 5 }, { id: "1223-j5yc6xk", n: 11 }] }, "2026-12-23"); check("a batch taken back is hidden and written again", old.step === 3 && old.batches.length === 1 && !old.tries[3] && X.rollover(old, "2026-12-23").step === 3);
  }
  sim.gemini = "ok"; await writeJSON(X.XPATHS.state, { ...(await xst()), step: 3, run: null, hold: null, usage: null }); const g = await call(afternoon, "/api/afternoon", { authorization: `Bearer ${process.env.CRON_SECRET || ""}` }); await settle(); const d = await xst(); check("the afternoon check finishes the day's posts", g.json.status === "started" && d.step === 4 && d.run.ok, JSON.stringify({ s: g.json.status, step: d.step }));
  await writeJSON(X.XPATHS.state, { ...d, step: 4, usage: null });
}
sim.gemini = "ok";
// Wikipedia asks us to slow down: wait and carry on
sim.wikiBusy = 2; { const { wikiPage } = await import("../lib/research.mjs"); check("a busy library is retried politely", (await wikiPage("Fresh Page " + Date.now()))?.text.length > 200); }

// moving up from the previous version keeps his history and voice
{ const keep = await readJSON(X.XPATHS.state); const old = X.upgrade({ day: "2026-12-21", batches: [{ posts: [{ id: "1221-1" }] }], history: [{ id: "1221-1", day: "2026-12-21", topic: "t:neg-wc", title: "Negative working capital", cat: "explainer", posted: 1, shape: "short" }], voice: "short sentences", usage: null });
  check("the old memory is carried over", old.v === 5 && old.history[0].type === "concept" && old.history[0].posted === 1 && old.voice === "short sentences" && !old.batches.length);
  const nd = X.rollover({ ...keep, day: "2026-12-01", days: { "2026-11-02": ["old"] } }, "2026-12-02"); check("a new day keeps yesterday's posts and clears out old files", nd.days["2026-12-01"].length > 0 && !nd.days["2026-11-02"] && nd.expired[0] === "xstudio/day/2026-11-02/old.json" && nd.step === 0); }

// the lock: nothing leaves the server without the code
process.env.STUDIO_PIN = "7310"; // test value
const { LOCK } = await import("../lib/lock.mjs");
let lk = await xs();
check("locked: no posts, topics or counts are sent", lk.locked === true && lk.ready === true && !lk.posts && !lk.mix && Object.keys(lk).length === 3, JSON.stringify(lk));
for (const q of ["?lib=1", "?poll=1", `?day=${ed6.day}`]) check(`locked: ${q} reveals nothing`, Object.keys(await xs({}, q)).sort().join() === "locked,ready,storage");
for (const a of [{ action: "refresh" }, { action: "marks", marks: [{ id: c0.id, action: "posted" }] }, { action: "voice", text: "x" }, { action: "ask", topic: "anything at all" }, { action: "rework", how: "shorter", post: { parts: ["x"] } }]) check(`locked: "${a.action}" refused`, (await call(xApi, "/api/xstudio", {}, a)).code === 401);
check("locked: a made-up pass is refused", (await call(xApi, "/api/xstudio", { "x-studio-pass": `${Date.now() + 1e7}.abc` })).json.locked === true);
rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "1.1.1.1" }, { action: "unlock", pin: "0000" });
check("wrong code: refused, tries counted", rr.json.status === "wrong" && rr.json.left === LOCK.perVisitor - 1 && !rr.json.pass);
rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "1.1.1.1" }, { action: "unlock", pin: "7310" });
const passH = { "x-studio-pass": rr.json.pass }, nPosts = (await xs(passH)).posts.length;
check("right code opens it", rr.json.status === "ok" && nPosts > 30);
for (let i = 0; i < 5; i++) rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "2.2.2.2" }, { action: "unlock", pin: "000" + i });
rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "2.2.2.2" }, { action: "unlock", pin: "7310" });
check("after 5 wrong tries even the right code waits", rr.json.status === "blocked" && rr.json.minutes > 0);
const burst = await Promise.all(Array.from({ length: 60 }, (_, i) => call(xApi, "/api/xstudio", { "x-forwarded-for": "3.3.3.3" }, { action: "unlock", pin: String(1000 + i) })));
check("60 guesses at once: at most 5 are checked", burst.filter((x) => x.json.status === "wrong").length <= 5, `${burst.filter((x) => x.json.status === "wrong").length} checked`);
check("someone else being blocked doesn't lock him out", (await xs(passH)).posts?.length === nPosts && (await call(xApi, "/api/xstudio", { "x-forwarded-for": "4.4.4.4" }, { action: "unlock", pin: "7310" })).json.status === "ok");
// ── learning from what he really posts ──
{ const Q = await import("../lib/xlearn.mjs"), Z = await import("../lib/xlist.mjs"), W = await import("../lib/xwrite.mjs"), today = X.editionToday(), post = (b) => call(xApi, "/api/xstudio", passH, b);
  const before = ["A lift is sold close to cost, which looks like a bad business until you see who pays later on.\n\nThe builder picks it and wants it cheap, so the maker cuts the price to win the order.", "The people who live there pay for the servicing for the next 25 years, because they can't easily switch to another firm.\n\nThat's where the maker earns its money back, a little every single month.", "Printers work the same way with ink.\n\nI wonder what else in the house does. It's a bit funny once you notice."];
  const after = ["Why would anyone sell a lift at cost?\n\nA lift is sold close to cost, which looks like a bad business until you see who pays later on.\n\nThe builder picks it and wants it cheap, so the maker cuts the price to win the order. But then:", "The people who live there pay for the servicing for the next 25 years, because they can't easily switch to another firm.\n\nThat's where the maker earns its money back, a little every single month 📈", "Printers work the same way with ink."];
  const page = (rows) => ["Home", "Explore", "Post", "", "Asha", "@asha_test", "Asha", "12 posts", "", "Asha", "@asha_test", "Learning in public", "Joined May 2019", "", "Pinned", "", "Asha", "@asha_test", "Mar 3, 2021", "An old pinned line that should never be read as something new from this week", "", "", ...rows.flatMap(([t, x, h = "asha_test"]) => ["Asha", "@" + h, t, ...x.split("\n"), "", "", ""]), "Who to follow", "", "Somebody", "@somebody", "I tweet about things", "Show more"].join("\n");
  const now = Date.parse("2026-12-23T20:00:00Z"), px = Q.parseX(page([["9h", after[0]], ["9h", after[1]], ["Dec 22", "My own thought that no draft had: people buy the story first and the product a week later."], ["Dec 30", "A post from a year ago that is long enough to be read as a post."], ["2h", "Someone else's words", "other_one"]]), "@yourhandle", now);
  check("a copied X page is read: only his posts, no pinned one, right days", px.me === "asha_test" && px.posts.length === 4 && px.posts[0].text === after[0] && px.posts[0].day === "2026-12-23" && px.posts[2].day === "2026-12-22" && px.posts[3].day === "2025-12-30", JSON.stringify(px.posts.map((q) => [q.day, q.text.length])));
  const md = Q.matchDrafts(px.posts, [{ id: "d1", type: "concept", title: "Lifts", parts: before, day: "2026-12-23" }, { id: "d2", type: "take", title: "Other", parts: ["Nothing to do with it at all, this one is about trains and timetables in winter."], day: "2026-12-23" }]);
  check("each post finds its draft, and a part X hides isn't counted as cut", md.found.length === 1 && md.found[0].id === "d1" && md.found[0].partial === 1 && md.found[0].before.length === 2 && md.own.length === 2, JSON.stringify({ f: md.found.map((q) => [q.id, q.partial, q.before.length]), o: md.own.length }));
  const df = Q.difference(before, after); check("what he cut and added is worked out", df.cut.some((t) => /bit funny/.test(t)) && df.added.some((t) => /^Why would anyone/.test(t)) && Q.changed(before, before) === 0 && Q.changed(before, after) > 0.05 && Q.changed(["About ₹5 now"], ["Only ₹5 now 🤯"]) > 0);
  check("one pasted thread is put back into its parts", Q.splitLike(after.join("\n\n"), before).length === 3);
  // the whole way through the page's own requests
  const y = await xs(passH), c1 = y.posts.find((q) => q.parts.length > 1 && q.type !== "clip" && !y.flags[q.id]?.posted), mine = [c1.parts[0] + "\n\nAnd the odd part is this:", ...c1.parts.slice(1)]; sim.studies = [];
  let r5 = await post({ action: "import", text: page([["1h", mine[0]], ...mine.slice(1).map((t) => ["1h", t])]), handle: "" });
  check("pasting his page ticks off the post and learns", r5.json.status === "ok" && r5.json.matched >= 1 && r5.json.flags[c1.id]?.posted === 1 && r5.json.edited >= 1 && sim.studies.length === 1 && r5.json.added.length === 2, JSON.stringify({ ...r5.json, learn: undefined, flags: undefined, mix: undefined }));
  { const st0 = await readJSON("xstudio/learn.json"), r0 = st0.rules.find((q) => /drop the last aside/.test(q.t)); await X.studyX(); const r1 = (await readJSON("xstudio/learn.json")).rules.find((q) => q.id === r0.id); check("studying the same posts again keeps the same rules, and only quotes his own words", r1?.t === r0.t && r1.eg === undefined && (await readJSON("xstudio/learn.json")).rules.length === st0.rules.length, JSON.stringify(r1)); }
  check("rules need proof and can't be about buying", r5.json.learn.rules.length === 2 && !r5.json.learn.rules.some((q) => /accumulate|nothing behind/.test(q.t)) && r5.json.learn.pairs.some((q) => q.id === c1.id));
  r5 = await post({ action: "import", text: page([["1h", mine[0]], ...mine.slice(1).map((t) => ["1h", t])]) }); check("pasting the same page twice changes nothing", r5.json.fresh === 0 && r5.json.marked === 0 && r5.json.learn.n === 1);
  check("something that isn't an X page is refused kindly", (await post({ action: "import", text: "just a sentence with nothing in it" })).json.status === "empty");
  const id0 = r5.json.learn.rules[0].id; r5 = await post({ action: "rule", op: "off", id: id0 }); check("he can switch a rule off", r5.json.learn.rules.find((q) => q.id === id0)?.off === 1);
  r5 = await post({ action: "rule", op: "add", text: "Never use the word moat in anything" }); check("he can add his own rule", r5.json.learn.rules[0].by === "him" && (await post({ action: "rule", op: "add", text: "accumulate good stocks" })).json.status === "bad-request");
  sim.xPrompts = []; await writeJSON("xstudio/state.json", { ...(await readJSON("xstudio/state.json")), refreshes: 0, run: null, usage: null }); await post({ action: "refresh", types: ["concept", "learn"] }); await settle();
  const wp = sim.xPrompts.join("\n"), offT = (await xs(passH)).learn.rules.find((q) => q.off).t;
  check("the next batch is written with his rules and his before-and-after", /HOW HE EDITS DRAFTS/.test(wp) && /Never use the word moat/.test(wp) && /\[what he posted\]/.test(wp) && !wp.includes("- " + offT), `${sim.xPrompts.length} writer calls`);
  const c2 = (await xs(passH)).posts.find((q) => q.type !== "clip" && !y.flags[q.id]?.posted && q.id !== c1.id);
  r5 = await post({ action: "mine", id: c2.id, type: c2.type, title: c2.title, before: c2.parts, asIs: true }); check("\"posted as it was\" counts as a good draft", r5.json.status === "ok" && r5.json.learn.asIs === 1 && r5.json.ch === 0);
  sim.studies = []; r5 = await post({ action: "mine", id: c2.id, type: c2.type, title: c2.title, before: c2.parts, text: "A different opening of my own about this.\n\n" + c2.parts.join("\n\n") }); check("his pasted version replaces it and is studied", r5.json.ch > 0 && r5.json.learn.n === 2 && sim.studies.length === 1, JSON.stringify({ ch: r5.json.ch, n: r5.json.learn.n, s: sim.studies.length }));
  check("a rule he switched off is never brought back", r5.json.learn.rules.filter((q) => q.off).length === 1 && !r5.json.learn.rules.some((q) => !q.off && q.t === offT));
  sim.badRules = true; const l0 = (await xs(passH)).learn.rules.length; await X.studyX(); sim.badRules = false; check("an empty answer from the AI doesn't wipe what was learned", (await xs(passH)).learn.rules.length === l0);
  // phrases, emoji, series
  check("a phrase he uses himself isn't called robotic", W.tells("Ever wondered why lifts are cheap?").length === 1 && W.tells("Ever wondered why lifts are cheap?", "Ever wondered how this works?").length === 0);
  const ser = { ...Q.emptyLearn(), pairs: [{ id: "h1", day: today, type: "howto", title: "x", before: ["a"], after: ["Small tools that help:\nDay 3/n\n\nSay a call takes an hour.", "Do this."], ch: 0.2 }] }, nx = X.seriesFor(ser, { history: [] }, today);
  check("a series he started goes on with the next number", nx?.text === "Small tools that help:\nDay 4/n" && nx.type === "howto" && X.seriesFor(ser, { history: [{ day: today, type: "howto" }] }, today) === null, JSON.stringify(nx));
  const hp = [{ type: "howto", grade: 10, parts: ["Short one."] }, { type: "howto", grade: 13, parts: ["Better one.", "b"] }, { type: "concept", grade: 15, parts: ["c"] }]; check("the heading goes on the best post of that kind", W.withHeading(hp, nx) && hp[1].parts[0] === "Small tools that help:\nDay 4/n\n\nBetter one." && hp[0].parts[0] === "Short one." && hp[2].parts[0] === "c");
  const tp = W.tidy({ parts: ["A bank wants to know if customers are loyal, so it counts how many products each one holds. But the moment that number becomes a", "target for bonuses, the count breaks."] }).parts; check("a sentence cut between two parts is put back together", tp[0].endsWith("holds.") && tp[1].startsWith("But the moment that number becomes a target"), JSON.stringify(tp));
  check("one block of text gets room to breathe", W.tidy({ parts: ["The builder picks the lift and wants it cheap. The people who live there pay for the service for decades. They can't easily switch. So the maker sells it at cost and earns later."] }).parts[0].includes("\n\n"));
  const bs = (a, b) => W.cleanSketch({ layout: "bars", title: "t", items: [a, b] }); check("bars that measure different things are left out", bs({ label: "Share 15%", value: 15 }, { label: "Exports", note: "$12 billion", value: 12 }) === null && bs({ label: "A", note: "$77 million", value: 77 }, { label: "B", note: "$12 billion", value: 12 }) === null && !!bs({ label: "A", note: "₹50 lakh", value: 0.5 }, { label: "B", note: "₹2 crore", value: 2 }) && !!bs({ label: "A", note: "30%", value: 30 }, { label: "B", note: "5%", value: 5 }));
  const wk = { ...Q.emptyLearn(), pairs: Array.from({ length: 5 }, (_, i) => ({ id: "w" + i, day: "2026-12-25", type: "concept", title: "Idea " + i, before: ["a"], after: ["I read about idea " + i], ch: 0 })) }; check("on Sundays his week becomes a list, made only from his posts", X.recapSlot(wk, "2026-12-27")?.lines.length === 5 && X.recapSlot(wk, "2026-12-28") === null);
  const lean = Array.from({ length: 40 }, (_, i) => ({ id: "t" + i, day: today, topic: "q" + i, title: "t", type: i % 2 ? "concept" : "news", ...(i % 2 && i < 20 ? { posted: 1, pd: today } : {}) })), tm = Q.tuneMix({ news: 3, concept: 2, learn: 3 }, lean, today); check("the daily mix leans towards the kinds he picks, but never drops the news", tm.concept > 2 && tm.news >= 1 && Object.values(tm).reduce((a, b) => a + b, 0) === 8 && Q.tuneMix({ news: 3, concept: 2 }, lean.slice(0, 4), today).news === 3, JSON.stringify(tm));
  // the five lists
  { const hist = []; let gap = 99, angleRepeat = 0, minSets = 5; const last = {}, used = {};
    for (let d = 0; d < 60; d++) { const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10), sets = new Set();
      for (const n of [3, 3, 2]) for (const s of planSlots({ mix: { learn: n }, history: hist, today: day, salt: day + n })) { const k = s.topic.key; sets.add(s.topic.list); if (last[k] !== undefined) gap = Math.min(gap, d - last[k]); last[k] = d; (used[k] ||= []).push(s.topic.a); hist.push({ id: `${d}-${hist.length}`, day, topic: k, a: s.topic.a, title: s.topic.title, type: "learn", open: "" }); }
      minSets = Math.min(minSets, sets.size); }
    for (const a of Object.values(used)) if (new Set(a.slice(0, 3)).size !== a.slice(0, 3).length) angleRepeat++;
    check("91 ideas: every list every day, all covered, back after 9+ days with a new angle", Z.LEARN.length === 91 && minSets === 5 && Object.keys(used).length === 91 && gap >= 9 && !angleRepeat && hist.length >= 470, JSON.stringify({ n: hist.length, minSets, topics: Object.keys(used).length, gap, angleRepeat })); }
  const lp = (await xs(passH)).lists; check("the page knows how far each list has come", lp.length === 5 && lp.reduce((a, l) => a + l.topics.length, 0) === 91);
  r5 = await post({ action: "ask", topic: "Arbitrage", key: "l:arbitrage", image: false }); check("tapping an idea writes that one", r5.json.status === "ok" && r5.json.batch.posts[0].topic === "l:arbitrage" && r5.json.batch.posts[0].list === "systems" && (await xs(passH)).lists.find((l) => l.id === "systems").topics.find((t) => t.id === "arbitrage").n === 1, JSON.stringify(r5.json).slice(0, 160));
  check("his edits stay behind the lock", (await call(xApi, "/api/xstudio", {}, { action: "import", text: "x" })).code === 401 && !(await xs()).learn);
}
{ const old = process.env.STUDIO_PIN; process.env.STUDIO_PIN = "5555"; check("changing the code cancels old passes", (await xs(passH)).locked === true); process.env.STUDIO_PIN = old; }
check("passes expire", await (async () => { const real = Date.now; Date.now = () => real() + 13 * 36e5; const l = (await xs(passH)).locked; Date.now = real; return l === true; })());
r = await call(statusApi, "/api/status");
check("the status page never shows the code or any post text", !JSON.stringify(r.json).includes("7310") && r.json.keys.studioPin === true && !P.some((p) => JSON.stringify(r.json).includes(p.parts[0].slice(0, 40))));
r = await call(editionApi, "/api/edition?poll=1");
check("the rest of the site stays open while X Studio is locked", r.code === 200 && r.json.business.length >= 5 && (await call(dealsApi, "/api/deals")).code === 200 && r.json.xstudio === undefined);
rr = await call(xApi, "/api/xstudio", {}, { action: "morning" });
check("the daily run still works while locked, and reveals nothing", rr.code === 200 && rr.json.status === "fresh" && Object.keys(rr.json).length === 1);
{ // the news build's hand-over failed: a visit while locked must still start the day's posts
  const keep = await readJSON(X.XPATHS.state); await writeJSON(X.XPATHS.state, { ...keep, step: 3, batches: [], run: null });
  const v = await xs(); await settle(); const after = await xst();
  check("a visit while locked still starts missing posts, and shows none", v.locked === true && Object.keys(v).length === 3 && after.batches.length === 1, `${after.batches.length} run`);
  await writeJSON(X.XPATHS.state, keep);
}
rr = await call(xApi, "/api/xstudio", passH, { action: "voice", text: "I write short. Mostly lowercase. I like trains." });
check("voice saved", rr.json.status === "ok");
await backdate(); sim.xPrompts = []; sim.scouts = []; await call(xApi, "/api/xstudio", passH, { action: "refresh", steer: "railways" }); await settle();
check("the next batch uses his voice and the topic he typed", sim.xPrompts.some((p) => /I like trains/.test(p) && /railways/.test(p)) && sim.scouts.some((p) => /railways/.test(p)));
x = await xs(passH); check("old days can be opened", (await (async () => { const q = await xst(); q.days = { "2026-12-01": [x.batches[0]] }; await writeJSON(X.XPATHS.state, q); mem.set("xstudio/day/2026-12-01/" + x.batches[0] + ".json", mem.get(`xstudio/day/${x.day}/${x.batches[0]}.json`)); return (await xs(passH, "?day=2026-12-01")).posts.length; })()) > 0);
delete process.env.STUDIO_PIN;

// deal tracker
r = await call(dealsApi, "/api/deals");
check("deal tracker collects deals without duplicates", r.json.deals.length >= 5 && new Set(r.json.deals.map((d) => d.company + d.type)).size === r.json.deals.length, `${r.json.deals.length} deals`);

// 10. Status endpoint
r = await call(statusApi, "/api/status");
check("status shows storage, keys (as booleans) and feed health", r.json.storage === "memory" && r.json.keys.gemini === true && r.json.feedHealth.length > 40 && !JSON.stringify(r.json).includes("test-key") && r.json.xstudio.drafts > 0 && r.json.storageUse.limits.w === 2000);

// 11. Advice-wording guard
const { adviceFlags } = await import("../lib/xdata.mjs");
check("advice wording is flagged", adviceFlags("This stock is undervalued, buy the dip").length > 0 && adviceFlags("The fund agreed to buy a stake").length === 0);

// 12. Basic mode (no storage) still works
delete globalThis.__DC_MEMSTORE;
r = await call(editionApi, "/api/edition");
check("basic mode (no Blob) builds on request on Flash-Lite", r.code === 200 && r.json._meta.storage === "none" && r.json.business.length >= 5 && r.json.models.some((m) => /lite/.test(m)), r.json.models?.join(", "));

// 13. Optional paid model (e.g. Gemini 4 Neon) for the morning edition only, on its own billed key.
sim.gemini = "ok"; sim.keys = [];
process.env.GEMINI_DEEP_MODEL = "gemini-4-neon"; process.env.GEMINI_PAID_API_KEY = "paid";
const e8 = await buildEdition({ mode: "deep", prev: null, deadline: Date.now() + 120000 });
check("paid key present but not allowed → never used", e8.aiUsed && sim.keys.every((k) => k.startsWith("test-key:")) && !e8.models.some((m) => /neon/.test(m)), e8.models.join(", "));
process.env.ANTHROPIC_API_KEY = "sk-x"; process.env.OPENAI_API_KEY = "sk-y"; sim.paidCalls = 0;
await buildEdition({ mode: "deep", prev: null, deadline: Date.now() + 120000 });
check("Claude/OpenAI keys present but not allowed → never called", !sim.paidCalls);
delete process.env.ANTHROPIC_API_KEY; delete process.env.OPENAI_API_KEY;
process.env.ALLOW_PAID_AI = "yes"; sim.keys = [];
const e9 = await buildEdition({ mode: "deep", prev: null, deadline: Date.now() + 120000 });
check("paid deep model writes the morning edition with the paid key", e9.models.length && e9.models.every((m) => m === "gemini-4-neon") && sim.keys.every((k) => k.startsWith("paid:gemini-4-neon")), e9.models.join(", "));
sim.keys = [];
const e10 = await buildEdition({ mode: "news", prev: e9, deadline: Date.now() + 120000 });
check("…while daytime refreshes stay on the free key and Flash-Lite", e10.models.every((m) => /lite/.test(m)) && sim.keys.every((k) => k.startsWith("test-key:")), sim.keys.slice(0, 2).join(", "));
delete process.env.GEMINI_DEEP_MODEL; delete process.env.GEMINI_PAID_API_KEY; delete process.env.ALLOW_PAID_AI;

// 14. Live-site fixes: Bing links, entity-heavy feeds, PE stories routed from general feeds.
const { parseFeed } = await import("../lib/feeds.mjs");
const { rankCandidates } = await import("../lib/rank.mjs");
const { SECTION_RULES } = await import("../config/feeds.mjs");
const bingXml = `<?xml version="1.0"?><rss version="2.0" xmlns:News="https://www.bing.com/news/search?q=x&amp;format=rss"><channel><item><title>KKR buys stake in hospital chain</title><link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;tid=abc&amp;url=https%3a%2f%2fexample.com%2fkkr-deal&amp;c=123&amp;mkt=en-in</link><description>The PE firm will invest Rs 2,000 crore.</description><pubDate>${new Date().toUTCString()}</pubDate><News:Source>Mint</News:Source></item></channel></rss>`;
const bi = parseFeed(bingXml, { id: "bn-test", name: "Bing News", section: "pe", url: "https://www.bing.com/news/search?q=x&format=rss" });
check("Bing News links unwrapped to the publisher, source kept", bi.length === 1 && bi[0].link === "https://example.com/kkr-deal" && bi[0].source === "Mint", JSON.stringify(bi[0] && { link: bi[0].link, source: bi[0].source }));
const heavy = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom">${Array.from({ length: 40 }, (_, i) => `<entry><title>Post ${i} &amp; more</title><link href="https://example.com/${i}"/><updated>2026-12-19T10:00:00Z</updated><content type="html">${"&lt;p&gt;a &amp;amp; b&lt;/p&gt;".repeat(30)}</content></entry>`).join("")}</feed>`;
let heavyOk = false; try { heavyOk = parseFeed(heavy, { id: "h", name: "Blog", section: "ai", url: "https://example.com/atom" }).length === 40; } catch (e) { console.log("   ", e.message); }
check("entity-heavy blog feeds (2,000+ entities) parse", heavyOk);
const recent = new Date().toISOString();
const rk = rankCandidates([
  { title: "Blackstone to acquire majority stake in Pune IT park operator", link: "https://example.com/a", snippet: "", source: "Mint", section: "business", tier: 2, published: recent },
  { title: "Infosys Q3 revenue rises 6%", link: "https://example.com/b", snippet: "", source: "Mint", section: "business", tier: 2, published: recent },
], { rules: SECTION_RULES });
check("clear PE stories from business feeds go to the PE Desk", rk.pe?.length === 1 && rk.business?.length === 1 && rk.pe[0].link === "https://example.com/a");

clearInterval(keepAlive);
// ---------- story explainers ----------
{
  const St = await import("../lib/story.mjs"), { default: storyApi } = await import("../api/story.js"), { articleBody, numbersIn: nums } = await import("../lib/research.mjs"), { editionDay } = await import("../lib/day.mjs");
  globalThis.__DC_MEMSTORE = mem; delete process.env.ALLOW_PAID_AI;
  sim.gemini = "ok"; sim.top = null; sim.feeds = "ok"; sim.explains = [];
  const day = editionDay(), fresh = await buildEdition({ mode: "deep", deadline: Date.now() + 60000 });
  await writeJSON(PATHS.latest, fresh); mem.delete(PATHS.lock); mem.delete(St.storyPath(day));
  const all = St.storiesIn(fresh), links = new Set(all.map((x) => x.link));
  const every = [...fresh.brief, ...fresh.business, ...fresh.policy, ...fresh.global, ...fresh.ai, ...fresh.insider, ...fresh.vc.stories, ...fresh.pe.stories, ...fresh.vc.deals, ...fresh.pe.deals];
  check("every headline on the site can be explained, each once", every.every((x) => links.has(x.link)) && links.size === all.length && all[0].link === fresh.brief[0].link, `${all.length} stories`);
  const one = await call(storyApi, "/api/story", {}, { day, link: all[5].link });
  const x = one.json.item;
  check("a click gets the explainer with all three parts", one.code === 200 && x.what && x.context && x.before && x.now && x.impact.length === 2 && x.sowhat);
  check("a figure that isn't in the article is fixed or removed", !/7777/.test(JSON.stringify(x)) && sim.explains.some((p) => /7777 is not in the material/.test(p)));
  check("advice is taken out, dashes and bare dates too", !/buy the shares/.test(JSON.stringify(x)) && !/\u2014/.test(JSON.stringify(x)) && x.watch !== "May 13");
  const before = sim.explains.length; const two = await call(storyApi, "/api/story", {}, { day, link: all[5].link });
  check("opening it again costs no AI call", two.json.item.what === x.what && sim.explains.length === before);
  check("only the site's own stories can be asked for", (await call(storyApi, "/api/story", {}, { day, link: "https://evil.example/x" })).code === 404 && (await call(storyApi, "/api/story", {}, { day: "../x", link: all[0].link })).code === 400 && sim.explains.length === before);
  const list1 = await call(storyApi, `/api/story?day=${day}`);
  check("the day's explainers come in one request", list1.code === 200 && !!list1.json.items[all[5].link] && /s-maxage/.test(list1.headers["Cache-Control"]));
  await waitFor(async () => Object.keys((await St.readStories(day))?.items || {}).length === all.length, 20000);
  const f = await St.readStories(day);
  check("a visit starts the rest in the background, and all get written", Object.keys(f.items).length === all.length, `${Object.keys(f.items).length}/${all.length}`);
  check("the story already written is kept as it was", f.items[all[5].link].at === x.at);
  const calls = sim.explains.length; const again = await St.prepareStories();
  check("nothing left to do means no AI calls", again.status === "done" && sim.explains.length === calls);
  check("background run uses neither of the X writers' models", !Object.keys(f.usage.counts).some((m) => /helium|hydrogen|gemini-3-flash/.test(m)), Object.keys(f.usage.counts).join(", "));
  const lock = await readJSON(PATHS.lock); check("only one background run at a time", !!lock.stories && !lock.doneAt);
  check("the news refresh isn't blocked by it", (await call(editionApi, "/api/edition")).json._meta.refreshing === false);
  const gone = await St.explain([all[0]], {}).then((r) => r[all[0].link]);
  sim.story = "stray"; const s2 = (await St.explain([all[1]], {}))[all[1].link]; sim.story = null;
  check("a figure the model insists on is cut, the rest stays", s2 && !/7777/.test(s2.what) && /40%/.test(s2.what) && !!gone);
  sim.story = "empty"; mem.delete(St.storyPath(day)); const none = await call(storyApi, "/api/story", {}, { day, link: all[2].link }); sim.story = null;
  check("no answer from the AI gives a clean error, not a crash", none.code === 503 && none.json.error === "failed");
  sim.gemini = "all-quota"; const q = await call(storyApi, "/api/story", {}, { day, link: all[3].link }); sim.gemini = "ok";
  check("out of free calls gives a clean error too", q.code === 503 && !!q.json.error);
  await writeJSON(PATHS.archive("2026-12-01"), { ...fresh, day: "2026-12-01" });
  check("stories from the archive work", (await call(storyApi, "/api/story", {}, { day: "2026-12-01", link: all[4].link })).code === 200);
  { const L = await import("../lib/llm.mjs"), now = Math.floor(Date.now() / 60000), u = L.makeUsage(); u.flaky = { "gemini-3.8-flash": [2, now] }; sim.explains = [];
    await St.explain([all[6]], { usage: u, best: true }); check("when the stronger models stall, the fast one takes over at once", Object.keys(u.counts).every((m) => /lite/.test(m)), Object.keys(u.counts).join(", "));
    const v = L.makeUsage(); await St.explain([all[6]], { usage: v, best: true }); check("otherwise the background run uses a stronger one", Object.keys(v.counts).some((m) => !/lite/.test(m)), Object.keys(v.counts).join(", ")); }
  check("official wording is sent back once, not thrown away", St.problems({ what: "They furnish granular disclosures. " + "w ".repeat(50), context: "c ".repeat(30), basis: "none", impact: [{ who: "a", effect: "b" }], sowhat: "c" }, nums(""), "").some((p) => /granular/.test(p)) && /granular/.test(St.clean({ what: "They furnish granular details. " + "word ".repeat(30), context: "", basis: "none", impact: [{ who: "a", effect: "b" }], sowhat: "c" }, nums(""), "").what));
  const gn = await St.material({ link: "https://news.google.com/rss/articles/abc", title: "Plan replaces the long form for firms", headline: "Plan replaces the long form for firms", summary: "", why: "", source: "Paper" });
  check("when the article can't be read, another outlet's report is used and named", gn.from === "coverage" && /long form/.test(gn.text) && gn.via, gn.via);
  check("subscriber-only articles are left alone", articleBody('{"isAccessibleForFree":"False","articleBody":"secret text"}') === "" && articleBody('{"articleBody":"open \\"text\\" here"}') === 'open "text" here');
  check("copied sentences are noticed", !!St.copied("he said the plan took the long form and cost far more to run today", "The old plan took the long form and cost far more to run, officials said") && !St.copied("a short new sentence of my own about the plan", "The old plan took the long form"));
  check("a missing background makes it try again", St.problems({ what: "w ".repeat(50), context: "", basis: "none", impact: [{ who: "a", effect: "b" }], sowhat: "c" }, nums(""), "").some((p) => /context/.test(p)));
}

// ---------- a news story turned into an X post ----------
{
  const St = await import("../lib/story.mjs"), { editionDay } = await import("../lib/day.mjs"), { cleanAngle } = await import("../lib/xstory.mjs"), Lk = await import("../lib/lock.mjs");
  globalThis.__DC_MEMSTORE = mem; sim.gemini = "ok"; sim.stubborn = false; sim.liar = false; sim.top = null; delete process.env.STUDIO_PIN;
  const day = editionDay(), ed = await readJSON(PATHS.latest), story = St.storiesIn(ed)[3], post = (b) => call(xApi, "/api/xstudio", {}, { action: "story", day, link: story.link, ...b });
  const reset = async () => { const s0 = (await readJSON("xstudio/state.json")) || {}; await writeJSON("xstudio/state.json", { ...s0, asks: 0, usage: null }); sim.xstory = []; sim.xPrompts = []; };
  await reset();
  const a = await post({ size: "short" }), p = a.json.batch?.posts || [];
  check("one tap writes a single post and a two-part version", a.json.status === "ok" && p.length === 2 && p[0].parts.length === 1 && p[1].parts.length === 2, p.map((x) => x.parts.length).join(" and "));
  check("the sceptic's choice is used, not the first idea", p[0].an === "Angle south" && /He|sceptic/.test(sim.xPrompts[0]) && /A sceptic in the industry says/.test(sim.xPrompts[0]));
  check("other angles come back to choose from", p[0].angles.length >= 2 && p[0].angles[0].title === "Angle south" && !!p[0].claim);
  check("the writer is told not to summarise and to keep sizes honest", /This is an argument, not a report/.test(sim.xPrompts[0]) && /How big the change really is/.test(sim.xPrompts[0]));
  check("posts remember their story, and so does the planner", p.every((x) => x.src === story.link && x.topic === "s:" + story.link) && (await readJSON("xstudio/state.json")).history.some((h) => h.topic === "s:" + story.link));
  check("first-draft faults are gone", !/[\u2014]|here's why|Speed wins/.test(p.map((x) => x.parts.join(" ")).join(" ")));
  await reset(); const b = await post({ size: "long" });
  check("the long version is a real thread within the limit", b.json.batch.posts.length === 1 && b.json.batch.posts[0].parts.length >= 5 && b.json.batch.posts[0].parts.every((t) => xlen(t) <= 280), b.json.batch.posts[0].parts.length + " parts");
  await reset(); const c = await post({ size: "short", angle: p[0].angles[1] });
  check("picking another angle skips the thinking and uses that one", c.json.batch.posts[0].an === p[0].angles[1].title && !sim.xstory.some((x) => /Find the three angles/.test(x)));
  await reset(); await post({ size: "short", take: "Malls win" }); check("his own take leads", sim.xstory.some((x) => /HIS OWN TAKE: "Malls win"/.test(x)) && /In his own words: "Malls win"/.test(sim.xPrompts[0]));
  await reset(); sim.invents = true; const d = await post({ size: "short" }); sim.invents = false;
  check("a sentence no source shows is pointed out to him", d.json.batch.posts.some((x) => /Every port/.test((x.unsure || []).join(" "))));
  await reset(); sim.dull = true; await post({ size: "short" }); sim.dull = false; check("a mildly interesting draft makes it try the next angle", new Set(sim.xPrompts.map((x) => (x.match(/His claim: ([^\n]*)/) || [])[1])).size >= 2);
  await reset(); sim.advice = true; const adv = await post({ size: "short" }); sim.advice = false; check("an angle that is investment advice never gets written", adv.json.status === "failed" && !sim.xPrompts.length);
  check("a failed try isn't counted", (await readJSON("xstudio/state.json")).asks === 0);
  check("only the site's own stories", (await post({ link: "https://evil.example/x" })).json.status === "unknown" && (await post({ day: "nope" })).code === 400);
  { const { unhang } = await import("../lib/xstory.mjs"), h = unhang(["First point.\n\nThey get shops to:", "Record sales every day."]); check("no part ends on a colon with its list in the next", h[0] === "First point." && /^They get shops to:\n\nRecord/.test(h[1]) && !/:$/.test(unhang(["They get shops to:", "x".repeat(270)])[0]), h.join(" | ").replace(/\n+/g, " / ")); }
  { const { sketchOK } = await import("../lib/xstory.mjs"), bars = (a, b) => sketchOK({ layout: "bars", title: "T", items: [{ label: "A", value: a }, { label: "B", value: b }] }, { raw: `${a} and ${b}` }, { parts: [""] }); check("a bar chart where one bar can't be seen is dropped", !bars(50000000, 50000) && !!bars(45, 30)); }
  await reset(); sim.thin = true; const th = await post({ size: "short" }); sim.thin = false; check("a single post with nothing new is left out when the two-part one is better", th.json.batch.posts.length === 1 && th.json.batch.posts[0].parts.length === 2);
  check("an angle from the browser is cut to size", cleanAngle({ title: "x".repeat(500), claim: "c".repeat(900), chain: ["one step", "two step"], wiki: Array(40).fill("W") }).claim.length === 320 && cleanAngle({ claim: "a claim here", chain: [] }) === null);
  process.env.STUDIO_PIN = "0000"; await reset(); const n = sim.xPrompts.length; check("locked: no code, no post", (await post({ size: "short" })).code === 401 && sim.xPrompts.length === n); delete process.env.STUDIO_PIN;
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
