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
const { maybeRefresh, needsX } = await import("../lib/refresh.mjs");

const keepAlive = setInterval(() => {}, 1000);
let pass = 0, fail = 0;
const check = (name, cond, extra = "") => { cond ? pass++ : fail++; console.log(`${cond ? "✓" : "✗"} ${name}${extra ? "  — " + extra : ""}`); };
const call = async (h, url = "/", headers = {}) => {
  const r = { h: {}, setHeader(k, v) { r.h[k] = v; }, status(c) { r.code = c; return r; }, send(b) { r.body = b; return r; }, json(o) { r.body = JSON.stringify(o); return r; } };
  await h({ url, headers, method: "GET" }, r);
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
check("X Studio: 33 drafts across 11 categories", ed.xstudio.posts.length === 33 && new Set(ed.xstudio.posts.map((p) => p.category)).size === 11, `${ed.xstudio.posts.length} posts`);
check("every draft carries a valid format id (0-42)", ed.xstudio.posts.every((p) => Number.isInteger(p.formatId) && p.formatId >= 0 && p.formatId <= 42) && ed.xstudio.posts.filter((p) => p.formatId > 0).length >= 25);
check("new graphic kinds survive post-processing", ["tierlist", "ladder", "grid", "headline"].every((k) => ed.xstudio.posts.some((p) => p.graphic?.kind === k)), ed.xstudio.posts.map((p) => p.graphic?.kind).filter(Boolean).join(","));
check("journey templates flagged as needing blanks filled", ed.xstudio.posts.filter((p) => p.category === "journey").every((p) => p.blanks));
check("X Studio datasets computed from real data", ed.xstudio.datasets.map((d) => d.id).join(",").includes("mkt_day"), ed.xstudio.datasets.map((d) => `${d.id}(${d.items.length})`).join(" "));
check("chart graphics only reference existing datasets", ed.xstudio.posts.filter((p) => p.graphic?.kind === "chart").every((p) => ed.xstudio.datasets.some((d) => d.id === p.graphic.datasetId)));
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
check("refresh keeps morning X Studio, deals of the day, AI reads", ed2.xstudio.posts.length === 33 && ed2.pe.dealOfDay && ed2.vc.dealOfDay && ed2.ai.length >= 3);
check("brief analysis carried over", ed2.brief.some((b) => b.analysis));
r = await call(editionApi, "/api/edition?poll=1");
check("poll endpoint never cached", r.headers["Cache-Control"] === "no-store");

// 5. Flash daily quota exhausted: morning build falls back to Flash-Lite instead of failing.
sim.gemini = "flash-quota"; sim.calls.length = 0;
let e3 = await buildEdition({ mode: "deep", prev: null, deadline: Date.now() + 275000 });
check("Flash out of quota → deep build still completes on Flash-Lite", e3.aiUsed && e3.models.every((m) => /lite/.test(m)) && e3.xstudio.posts.length === 33, e3.models.join(", "));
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
check("…and still carries X Studio from the morning", e4.xstudio.posts.length === 33);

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

// 9b. Slow AI morning: X Studio is left for a separate run (own time budget), which then fills it in.
sim.gemini = "ok";
const slow = await buildEdition({ mode: "deep", prev: ed6, deadline: Date.now() + 100000 });
check("slow morning: news saved, X Studio deferred instead of timing out", slow.xstudio.pending === true && !slow.xstudio.posts.length && slow.business.length >= 5, slow.notes.find((n) => /X Studio/.test(n)));
await writeJSON(PATHS.latest, slow); mem.delete(PATHS.lock);
check("…the site knows X Studio is still due", needsX(slow));
const rx = await maybeRefresh({ reason: "chain", background: false });
const afterX = await readJSON(PATHS.latest);
const lockX = await readJSON(PATHS.lock);
check("separate X Studio run writes the drafts, keeps the news", rx.mode === "x" && afterX.xstudio.posts.length === 33 && afterX.generatedAt === slow.generatedAt && afterX.business.length === slow.business.length, `${rx.status}, ${afterX.xstudio.posts.length} drafts`);
check("…and marks itself finished (no lingering 'updating')", !!lockX?.doneAt && lockX.ok === true);
check("…and isn't repeated once drafts exist", (await maybeRefresh({ reason: "chain", background: false })).status === "fresh");
check("X Studio retries stop after 3 attempts", !needsX({ ...slow, xstudio: { posts: [], attempts: 3 } }));

// 10. Status endpoint
r = await call(statusApi, "/api/status");
check("status shows storage, keys (as booleans) and feed health", r.json.storage === "memory" && r.json.keys.gemini === true && r.json.feedHealth.length > 40 && !JSON.stringify(r.json).includes("test-key"));

// 11. Advice-wording guard
const { adviceFlags } = await import("../lib/xdata.mjs");
check("advice wording is flagged", adviceFlags("This stock is undervalued, buy the dip").length > 0 && adviceFlags("The fund agreed to buy a stake").length === 0);

// 12. Basic mode (no storage) still works
delete globalThis.__DC_MEMSTORE;
r = await call(editionApi, "/api/edition");
check("basic mode (no Blob) builds on request on Flash-Lite", r.code === 200 && r.json._meta.storage === "none" && r.json.business.length >= 5 && r.json.models.every((m) => /lite/.test(m)), r.json.models?.join(", "));

// 13. Optional paid model (e.g. Gemini 4 Neon) for the morning edition only, on its own billed key.
sim.gemini = "ok"; sim.keys = [];
process.env.GEMINI_DEEP_MODEL = "gemini-4-neon"; process.env.GEMINI_PAID_API_KEY = "paid";
const e9 = await buildEdition({ mode: "deep", prev: null, deadline: Date.now() + 120000 });
check("paid deep model writes the morning edition with the paid key", e9.models.length && e9.models.every((m) => m === "gemini-4-neon") && sim.keys.every((k) => k.startsWith("paid:gemini-4-neon")), e9.models.join(", "));
sim.keys = [];
const e10 = await buildEdition({ mode: "news", prev: e9, deadline: Date.now() + 120000 });
check("…while daytime refreshes stay on the free key and Flash-Lite", e10.models.every((m) => /lite/.test(m)) && sim.keys.every((k) => k.startsWith("test-key:")), sim.keys.slice(0, 2).join(", "));
delete process.env.GEMINI_DEEP_MODEL; delete process.env.GEMINI_PAID_API_KEY;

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
