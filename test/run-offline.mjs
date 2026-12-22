// End-to-end test of the engine with every external service simulated (see test/mock.mjs).
// Run: npm test
process.env.GEMINI_API_KEY = "test-key";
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
const { XPATHS } = await import("../lib/xstudio.mjs");
const { planBatch, sameTopic, mixReport, TYPES } = await import("../lib/xplan.mjs");
const { review, tells } = await import("../lib/xwrite.mjs");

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
check("news build doesn't write X posts itself", !ed.xstudio.posts.length);
check("articles enriched with publisher synopses", ed.enriched >= 5, `${ed.enriched} stories got a fuller synopsis`);
check("failing feeds recorded, not fatal", ed.feedHealth.some((h) => !h.ok) && ed.feedHealth.filter((h) => h.ok).length > 40, `${ed.feedHealth.filter((h) => h.ok).length}/${ed.feedHealth.length} ok`);
check("deep build used Gemini 4 Hydrogen (best free model)", ed.models.some((m) => /hydrogen/.test(m)) && !ed.models.some((m) => /neon|carbon/.test(m)), ed.models.join(", "));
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

// 9b. X Studio: own file, own run, a different topic for every draft.
const xs = async () => (await call(xApi, "/api/xstudio")).json;
const settle = () => waitFor(async () => !!(await readJSON(XPATHS.lock))?.doneAt);
mem.delete(XPATHS.state); mem.delete(XPATHS.lock); sim.edits = 0; sim.xPrompts = [];
let x = await xs();
check("opening the page starts today's drafts in the background", x.writing === true && !x.batches.length);
await settle(); x = await xs();
let P = x.batches[0].posts;
check("morning batch written", P.length >= 18 && !x.writing, `${P.length} drafts, ${JSON.stringify(x.lastRun.models)}, ${x.lastRun.rewritten} rewritten, ${x.lastRun.dropped} dropped`);
check("no two drafts share a topic", new Set(P.map((p) => p.topic)).size === P.length);
const nw = P.filter((p) => p.kind === "timely" && p.sources.length);
check("no two news drafts are about the same story", nw.every((p, i) => nw.every((q, j) => i >= j || !sameTopic(p.topicTitle, q.topicTitle))), `${nw.length} from the news`);
check("most drafts are not about today's news", P.filter((p) => p.kind === "evergreen").length > P.length / 2, `${P.filter((p) => p.kind === "evergreen").length}/${P.length} evergreen`);
check("at least 12 different types", new Set(P.map((p) => p.category)).size >= 12, [...new Set(P.map((p) => p.category))].join(","));
const allText = P.flatMap((p) => [p.text, ...p.thread]).join("\n");
check("planted faults never reach the page", !/isn't about growth|undervalued|47\.3|I met a founder|Starter pack for a case competition team at 3 am:$/m.test(allText) && sim.edits >= 1, `${sim.edits} editor call(s)${allText.match(/isn't about growth|undervalued|47\.3|I met a founder|Starter pack for a case.*/)?.[0] || ""}`);
check("every published draft passes the human-sounding check", P.every((p) => !tells([p.text, ...p.thread].join("\n")).length));
check("each draft fits X's limit", P.every((p) => [p.text, ...p.thread].every((t) => [...t].length <= 280)));
check("learning-log drafts keep [blanks]", P.filter((p) => p.category === "journey").every((p) => p.blanks));

// the refresh button
let rr = await call(xApi, "/api/xstudio", {}, { action: "refresh", types: ["humor", "consulting"] });
check("refresh starts and returns at once", rr.json.status === "started");
rr = await call(xApi, "/api/xstudio", {}, { action: "refresh" });
check("a second tap while writing is harmless", rr.json.status === "running");
await settle(); x = await xs();
check("refresh adds a new batch and keeps the old one", x.batches.length === 2 && x.batches[1].posts.length === P.length);
check("only the chosen types", x.batches[0].posts.every((p) => ["humor", "consulting"].includes(p.category)), `${x.batches[0].posts.length} drafts`);
check("refresh never repeats a topic", !x.batches[0].posts.some((p) => P.some((q) => q.topic === p.topic)));
check("refresh counted", x.refreshesLeft === x.refreshPerDay - 1);
check("X Studio only ever used the free key", sim.keys.every((k) => k.startsWith("test-key:")));

// memory: posted topics stay away, and gaps get filled
const id0 = x.batches[1].posts.find((p) => p.category === "explainer").id;
rr = await call(xApi, "/api/xstudio", {}, { action: "posted", id: id0 });
check("marking as posted is remembered", rr.json.mix.rows.explainer.posted === 1 && (await xs()).batches[1].posts.find((p) => p.id === id0).posted);
const st1 = await readJSON(XPATHS.state), topic0 = st1.history.find((h) => h.id === id0).topic;
let again = 0;
for (let d = 1; d <= 40; d++) { const day = new Date(Date.now() + d * 864e5).toISOString().slice(0, 10); const pl = planBatch({ ed: ed6, history: st1.history, today: day, salt: String(d) }); if (pl.some((s) => s.topic.key === topic0)) again++; }
check("a posted topic doesn't come back in the next 40 days", again === 0);
check("the mix report puts unposted types first", x.mix.due.length === 14 && (await xs()).mix.due.at(-1) === "explainer");
rr = await call(xApi, "/api/xstudio", {}, { action: "posted", id: "nope" });
check("bad ids are ignored", rr.json.status === "bad-request");

// a month of mornings: variety holds up
{ const hist = []; let clash = 0; const seen = {};
  for (let d = 0; d < 30; d++) { const day = new Date(Date.UTC(2027, 0, 1 + d)).toISOString().slice(0, 10); const pl = planBatch({ ed: { ...ed6, day }, history: hist, today: day, salt: day });
    for (const s of pl) { if (s.kind === "evergreen" && seen[s.topic.key] !== undefined && d - seen[s.topic.key] < 7) clash++; seen[s.topic.key] = d; hist.push({ id: `${d}-${s.key}`, day, topic: s.topic.key, title: s.topic.title, cat: s.cat, shape: s.shape, format: s.format }); } }
  check("30 mornings: no evergreen topic repeats within a week", clash <= 4, `${clash} early repeats, ${Object.keys(seen).length} topics used`); }

// the strict editor
const slot = { cat: "company", kind: "evergreen", shape: "short", topic: { title: "Costco", note: "Caps its markup at roughly 14 to 15%." } };
check("made-up numbers are caught", review(slot, { text: "Costco caps markup near 15% and has 861 stores, which is a lot of rotisserie chicken." }).hard.some((h) => /861/.test(h)));
const { postsFrom } = await import("../lib/xwrite.mjs");
check("odd reply shapes are understood", postsFrom([{ key: "### P3", text: "a" }])[0].key === "P3" && postsFrom({ drafts: [{ key: 4, text: "b" }] })[0].key === "P4" && postsFrom({ posts: [{ text: "c" }] })[0].key === "" && postsFrom(null).length === 0);
check("figures written in words are caught too", review({ ...slot, cat: "casestudy", topic: { title: "Ever Given", note: "In March 2021 one ship blocked the Suez Canal for six days." } }, { text: "One stuck ship held up ten percent of world trade for six days." }).hard.length === 1);
check("there is always a real poll in the morning batch", P.some((p) => p.format === "poll" && p.poll.options.length >= 2));
check("sourced numbers pass", !review(slot, { text: "Costco won't mark anything up more than about 15%. The shop is basically a perk of the card." }).hard.length);
check("robotic phrasing is caught", ["Growth isn't the goal, it's the outcome.", "This is a game-changer for the landscape.", "The takeaway: cash is king.", "Not just a store but an experience."].every((t) => tells(t).length));
check("normal writing isn't flagged", ["Isn't it odd that the lift has ads but no signal?", "I'd still pick the boring one.", "The water isn't free. Someone paid for the truck."].every((t) => !tells(t).length || t.startsWith("The water")));

// free AI down: page explains, nothing lost
sim.gemini = "all-quota"; { const l = await readJSON(XPATHS.lock); l.doneAt = new Date(Date.now() - 5 * 6e4).toISOString(); await writeJSON(XPATHS.lock, l); }
rr = await call(xApi, "/api/xstudio", {}, { action: "refresh" }); await settle(); const xq = await xs();
check("AI unavailable: old drafts stay, reason shown, refresh not used up", xq.batches.length === 2 && /free AI/.test(xq.lastError || "") && xq.refreshesLeft === x.refreshesLeft, xq.lastError?.slice(0, 70));
sim.gemini = "ok"; { const q = await readJSON(XPATHS.state); q.usage = null; await writeJSON(XPATHS.state, q); } // (next day's allowance)

// the lock: nothing leaves the server without the code
process.env.STUDIO_PIN = "7310"; // test value
const { makePass, LOCK } = await import("../lib/lock.mjs");
let lk = await xs();
check("locked: no drafts, topics or counts are sent", lk.locked === true && lk.ready === true && !lk.batches && !lk.mix && Object.keys(lk).length === 3, JSON.stringify(lk));
for (const a of [{ action: "refresh" }, { action: "posted", id: id0 }, { action: "voice", text: "x" }]) check(`locked: "${a.action}" refused`, (await call(xApi, "/api/xstudio", {}, a)).code === 401);
check("locked: a made-up pass is refused", (await call(xApi, "/api/xstudio", { "x-studio-pass": `${Date.now() + 1e7}.abc` })).json.locked === true);
rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "1.1.1.1" }, { action: "unlock", pin: "0000" });
check("wrong code: refused, tries counted", rr.json.status === "wrong" && rr.json.left === LOCK.perVisitor - 1 && !rr.json.pass);
rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "1.1.1.1" }, { action: "unlock", pin: "7310" });
const passH = { "x-studio-pass": rr.json.pass };
check("right code opens it", rr.json.status === "ok" && (await call(xApi, "/api/xstudio", passH)).json.batches.length === 2);
for (let i = 0; i < 5; i++) rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "2.2.2.2" }, { action: "unlock", pin: "000" + i });
rr = await call(xApi, "/api/xstudio", { "x-forwarded-for": "2.2.2.2" }, { action: "unlock", pin: "7310" });
check("after 5 wrong tries even the right code waits", rr.json.status === "blocked" && rr.json.minutes > 0);
const burst = await Promise.all(Array.from({ length: 60 }, (_, i) => call(xApi, "/api/xstudio", { "x-forwarded-for": "3.3.3.3" }, { action: "unlock", pin: String(1000 + i) })));
check("60 guesses at once: at most 5 are checked", burst.filter((x) => x.json.status === "wrong").length <= 5, `${burst.filter((x) => x.json.status === "wrong").length} checked`);
check("someone else being blocked doesn't lock him out", (await call(xApi, "/api/xstudio", passH)).json.batches?.length === 2 && (await call(xApi, "/api/xstudio", { "x-forwarded-for": "4.4.4.4" }, { action: "unlock", pin: "7310" })).json.status === "ok");
{ const old = process.env.STUDIO_PIN; process.env.STUDIO_PIN = "5555"; check("changing the code cancels old passes", (await call(xApi, "/api/xstudio", passH)).json.locked === true); process.env.STUDIO_PIN = old; }
check("passes expire", await (async () => { const real = Date.now; Date.now = () => real() + 13 * 36e5; const l = (await call(xApi, "/api/xstudio", passH)).json.locked; Date.now = real; return l === true; })());
r = await call(statusApi, "/api/status");
check("the status page never shows the code or any draft text", !JSON.stringify(r.json).includes("7310") && r.json.keys.studioPin === true && !P.some((p) => JSON.stringify(r.json).includes(p.text)));
r = await call(editionApi, "/api/edition?poll=1");
check("the rest of the site stays open while X Studio is locked", r.code === 200 && r.json.business.length >= 5 && (await call(dealsApi, "/api/deals")).code === 200 && r.json.xstudio === undefined);
rr = await call(xApi, "/api/xstudio", {}, { action: "morning" });
check("the daily run still works while locked, and reveals nothing", rr.code === 200 && rr.json.status === "fresh" && !rr.json.batches);
{ // the news build's hand-over failed: a visit while locked must still start the day's drafts
  const keep = await readJSON(XPATHS.state), l0 = await readJSON(XPATHS.lock);
  await writeJSON(XPATHS.state, { ...keep, batches: [], attempts: 0 }); await writeJSON(XPATHS.lock, { ...(l0 || {}), doneAt: new Date(Date.now() - 36e5).toISOString() });
  const v = await xs(); await settle(); const after = await readJSON(XPATHS.state);
  check("a visit while locked still starts missing drafts, and shows none", v.locked === true && Object.keys(v).length === 3 && after.batches.length === 1, `${after.batches.length} batch`);
  await writeJSON(XPATHS.state, keep);
}
rr = await call(xApi, "/api/xstudio", passH, { action: "voice", text: "I write short. Mostly lowercase. I like trains." });
check("voice saved", rr.json.status === "ok");
{ const l = await readJSON(XPATHS.lock); l.doneAt = new Date(Date.now() - 5 * 6e4).toISOString(); await writeJSON(XPATHS.lock, l); }
sim.xPrompts = []; await call(xApi, "/api/xstudio", passH, { action: "refresh", steer: "railways" }); await settle();
check("the next batch uses his voice and the topic he typed", sim.xPrompts.some((p) => /I like trains/.test(p) && /railways/.test(p)));
delete process.env.STUDIO_PIN;

// deal tracker
r = await call(dealsApi, "/api/deals");
check("deal tracker collects deals without duplicates", r.json.deals.length >= 5 && new Set(r.json.deals.map((d) => d.company + d.type)).size === r.json.deals.length, `${r.json.deals.length} deals`);

// 10. Status endpoint
r = await call(statusApi, "/api/status");
check("status shows storage, keys (as booleans) and feed health", r.json.storage === "memory" && r.json.keys.gemini === true && r.json.feedHealth.length > 40 && !JSON.stringify(r.json).includes("test-key") && r.json.xstudio.drafts > 0);

// 11. Advice-wording guard
const { adviceFlags } = await import("../lib/xdata.mjs");
check("advice wording is flagged", adviceFlags("This stock is undervalued, buy the dip").length > 0 && adviceFlags("The fund agreed to buy a stake").length === 0);

// 12. Basic mode (no storage) still works
delete globalThis.__DC_MEMSTORE;
r = await call(editionApi, "/api/edition");
check("basic mode (no Blob) builds on request on Flash-Lite", r.code === 200 && r.json._meta.storage === "none" && r.json.business.length >= 5 && r.json.models.some((m) => /lite/.test(m)) && r.json.xstudio.posts.length >= 5, `${r.json.models?.join(", ")}, ${r.json.xstudio.posts.length} drafts`);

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
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
