// Preview-only test bench (never merged to main). Answers only on preview deployments, which are behind Vercel login.
const G = "https://generativelanguage.googleapis.com/v1beta";
const UA = "DailyCompounder/1.0 (https://dailycompounder.vercel.app; personal study site)";
const HOSTS = /^(?:[a-z]+\.)?(?:wikipedia\.org|wikimedia\.org|wikidata\.org|openverse\.org|openverse\.engineering|worldbank\.org|youtube\.com|finance\.yahoo\.com|news\.google\.com|api\.gdeltproject\.org|api\.openalex\.org|api\.semanticscholar\.org|staticflickr\.com)$/;
const cut = (s, n) => String(s || "").slice(0, n);
async function gem(model, body, ms = 200000) {
  const t = Date.now();
  const r = await fetch(`${G}/models/${model}:generateContent?key=${process.env.GEMINI_API_KEY}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms) });
  const d = await r.json().catch(() => ({}));
  return { status: r.status, ms: Date.now() - t, error: d.error ? { message: cut(d.error.message, 500), details: cut(JSON.stringify(d.error.details || ""), 900) } : undefined, text: (d.candidates?.[0]?.content?.parts || []).map((p) => p.text || "").join(""), finish: d.candidates?.[0]?.finishReason, grounding: d.candidates?.[0]?.groundingMetadata, urlc: d.candidates?.[0]?.urlContextMetadata, usage: d.usageMetadata };
}
import { wikiPage, wikiSearch, sentences, gather, newsFor, readPage } from "../lib/research.mjs";
import { findPhotos, choosePhotos } from "../lib/photos.mjs";
import { makeUsage } from "../lib/llm.mjs";
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (process.env.VERCEL_ENV !== "preview" && !process.env.LAB_LOCAL) return res.status(404).json({ error: "not found" });
  const q = new URL(req.url, "http://x").searchParams, t = q.get("t");
  try {
    if (t === "models") {
      const d = await (await fetch(`${G}/models?pageSize=300&key=${process.env.GEMINI_API_KEY}`)).json();
      return res.status(200).json((d.models || []).filter((m) => (m.supportedGenerationMethods || []).includes("generateContent")).map((m) => `${m.name.replace("models/", "")} in:${m.inputTokenLimit} out:${m.outputTokenLimit}`));
    }
    if (t === "search") {
      const r = await gem(q.get("m"), { contents: [{ role: "user", parts: [{ text: q.get("p") || "Find 6 specific, recent, sourced facts with numbers about how Zara (Inditex) keeps unsold stock low versus H&M. One line each with year." }] }], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 3000, temperature: 0.3 } }, 120000);
      if (r.grounding) r.grounding = { queries: r.grounding.webSearchQueries, chunks: (r.grounding.groundingChunks || []).map((c) => c.web), supports: (r.grounding.groundingSupports || []).length };
      return res.status(200).json(r);
    }
    if (t === "urlc") return res.status(200).json(await gem(q.get("m"), { contents: [{ role: "user", parts: [{ text: `Read ${q.get("u")} and list the 8 most useful facts with numbers.` }] }], tools: [{ url_context: {} }], generationConfig: { maxOutputTokens: 3000 } }, 120000));
    if (t === "get") {
      const u = new URL(q.get("u"));
      if (!HOSTS.test(u.hostname)) return res.status(400).json({ error: "host not allowed" });
      const s = Date.now(), r = await fetch(u, { headers: { "user-agent": q.get("ua") === "b" ? "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36" : UA, "accept-language": "en", cookie: "SOCS=CAI" }, signal: AbortSignal.timeout(20000) });
      const b = await r.text(); const from = Number(q.get("from") || 0), n = Number(q.get("n") || 6000);
      if (q.get("re")) return res.status(200).json({ status: r.status, ms: Date.now() - s, len: b.length, m: [...b.matchAll(new RegExp(q.get("re"), "g"))].slice(0, 60).map((m) => m[1] ?? m[0]) });
      return res.status(200).json({ status: r.status, ms: Date.now() - s, type: r.headers.get("content-type"), cors: r.headers.get("access-control-allow-origin"), len: b.length, body: b.slice(from, from + n) });
    }
    if (t === "ping") { // which models answer on the free tier
      const out = {};
      await Promise.all((q.get("m") || "").split(",").map(async (m) => { const r = await gem(m, { contents: [{ role: "user", parts: [{ text: "Reply with the single word ok." }] }], generationConfig: { maxOutputTokens: 200 } }, 60000).catch((e) => ({ status: 0, error: { message: String(e.message) } })); out[m] = `${r.status} ${r.ms}ms ${r.error ? cut(r.error.message, 160) + " " + cut(r.error.details, 300) : cut(r.text, 40)}`; }));
      return res.status(200).json(out);
    }
    if (t === "chan") { // resolve @handles to channel ids and look at their latest long videos
      const out = {};
      await Promise.all((q.get("h") || "").split(",").map(async (h) => {
        try {
          const r = await fetch(`https://www.youtube.com/@${h}`, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", "accept-language": "en", cookie: "SOCS=CAI" }, signal: AbortSignal.timeout(20000) });
          const b = await r.text(), id = (b.match(/"externalId":"(UC[\w-]{22})"/) || [])[1];
          if (!id) { out[h] = `${r.status} no id`; return; }
          const x = await (await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${id}`, { headers: { "user-agent": UA } })).text();
          const es = x.split("<entry>").slice(1).filter((e) => !/\/shorts\//.test(e));
          out[h] = { id, name: (x.match(/<title>([^<]*)/) || [])[1], long: es.length, latest: es.slice(0, Number(q.get("k") || 3)).map((e) => ({ v: (e.match(/<yt:videoId>([^<]+)/) || [])[1], t: (e.match(/<title>([^<]*)/) || [])[1], d: (e.match(/<published>([^<]{10})/) || [])[1], views: Number((e.match(/views="(\d+)"/) || [])[1] || 0), chapters: ((e.match(/<media:description>([\s\S]*?)<\/media:description>/) || [])[1] || "").split("\n").filter((l) => /\b\d{1,2}:\d{2}\b/.test(l)).length })) };
        } catch (e) { out[h] = String(e.message || e); }
      }));
      return res.status(200).json(out);
    }
    if (t === "facts") { // sentences from one or more articles that match a pattern
      const out = {};
      await Promise.all((q.get("p") || "").split(";;").map(async (one) => { const [title, re] = one.split("~"); const pg = await wikiPage(title); if (!pg) { out[title] = null; return; } const rx = new RegExp(re || "\\d", "i"); out[pg.title] = sentences(pg.text).filter((x) => rx.test(x.s)).slice(0, Number(q.get("n") || 12)).map((x) => cut(x.s, 420)); }));
      return res.status(200).json(out);
    }
    if (t === "links") { // do the source links in the posts work
      const out = {};
      await Promise.all((q.get("u") || "").split(";;").map(async (u) => { try { const r = await fetch(u, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", accept: "text/html,application/pdf,*/*" }, signal: AbortSignal.timeout(15000) }); const b = /html/.test(r.headers.get("content-type") || "") ? (await r.text()).match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]?.trim().slice(0, 90) : r.headers.get("content-type"); out[u] = `${r.status} ${b || ""}`; } catch (e) { out[u] = String(e.message || e); } }));
      return res.status(200).json(out);
    }
    if (t === "wp") { // which blogs answer a feed search
      const out = {}, B = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
      await Promise.all((q.get("h") || "").split(",").map(async (h) => { const s0 = Date.now(); try { const u = (/^http/.test(h) ? h : `https://${h}/?s=QQ&feed=rss2`).replace("QQ", encodeURIComponent(q.get("p") || "bank branches")); const r = await fetch(u, { headers: { "user-agent": B, accept: "application/rss+xml,application/xml,text/xml,*/*" }, signal: AbortSignal.timeout(12000) }); const b = await r.text(); const items = b.split("<item>").slice(1); out[h] = { st: r.status, ms: Date.now() - s0, n: items.length, items: items.slice(0, Number(q.get("k") || 5)).map((i) => `${((i.match(/<pubDate>([^<]*)/) || [])[1] || "").slice(5, 16)} | ${((i.match(/<title>(?:<!\[CDATA\[)?([^<\]]*)/) || [])[1] || "").slice(0, 90)} | ${((i.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/) || [])[1] || "").length} | ${(i.match(/<link>([^<]*)/) || [])[1] || ""}`) }; } catch (e) { out[h] = `${Date.now() - s0}ms ${e.message}`; } }));
      return res.status(200).json(out);
    }
    if (t === "essays") { const { essaysFor } = await import("../lib/essays.mjs"); const { keywords } = await import("../lib/research.mjs"); const s0 = Date.now(), out = {}; await Promise.all((q.get("p") || "").split(";;").map(async (x) => { const [qq, type, about] = x.split("~"); out[qq] = (await essaysFor({ query: qq, type: type || "breakdown", terms: keywords(about || qq), sites: Number(q.get("s") || 4) })).map((e) => `${e.score.toFixed(1)} ${e.site} ${e.day} | ${e.title} | ${e.text.length} | ${e.url}`); })); return res.status(200).json({ ms: Date.now() - s0, out }); }
    if (t === "audit") { // can each topic be explained with the material it gets? (cheap model, lots of quota)
      const { SEEDS } = await import("../lib/xseeds.mjs"), { gather: G2 } = await import("../lib/research.mjs"); const from = Number(q.get("from") || 0), n = Number(q.get("n") || 12);
      const list = SEEDS.filter((x) => (q.get("types") || "breakdown,concept,read,list").split(",").includes(x.type)).slice(from, from + n);
      const mats = await Promise.all(list.map((x) => G2({ title: x.title, angle: x.angle, wiki: x.wiki, find: x.title, essays: x.type === "list" ? null : { type: x.type, query: x.search || x.wiki[0] } })));
      const prompt = `For each topic, judge whether the numbered facts let a writer EXPLAIN the angle with real specifics (how it works, why, figures), without inventing. 5 = fully, 3 = partly (the main mechanism is there, some detail missing), 1 = the facts are about something else or only company history. List in "missing" what the angle needs and the facts lack (max 15 words).\n\n${list.map((x, i) => `### T${i + 1} ${x.title}\nAngle: ${x.angle}\nFacts:\n${mats[i].lines.map((l) => l.slice(0, 330)).join("\n")}`).join("\n\n")}`;
      const { generateJSON } = await import("../lib/llm.mjs");
      const r = await generateJSON({ tier: "fast", freeOnly: true, prompt, maxTokens: 6000, temperature: 0.1, system: "You are a strict commissioning editor.", schema: { type: "OBJECT", properties: { topics: { type: "ARRAY", items: { type: "OBJECT", properties: { key: { type: "STRING" }, score: { type: "INTEGER" }, missing: { type: "STRING" } }, required: ["key", "score", "missing"] } } }, required: ["topics"] } }).catch((e) => ({ json: { topics: [] }, err: e.message }));
      return res.status(200).send(list.map((x, i) => { const j = (r.json.topics || []).find((z) => Number(String(z.key).replace(/\D/g, "")) === i + 1) || {}; return `${j.score ?? "?"} | ${x.key} | ${x.title} | facts ${mats[i].lines.length}, essays ${mats[i].reads} | ${j.missing || ""}`; }).join("\n") + (r.err ? "\nERR " + r.err : "") + `\nmodel ${r.model}`);
    }
    if (t === "clean") { // remove what the test deployments wrote (their own folder only)
      const { list, del } = await import("@vercel/blob"); const r = await list({ prefix: "preview/", limit: 1000 }); const urls = r.blobs.filter((b) => b.pathname.startsWith("preview/")).map((b) => b.url);
      if (urls.length && q.has("go")) await del(urls); return res.status(200).json({ found: r.blobs.map((b) => b.pathname), deleted: q.has("go") ? urls.length : 0 });
    }
    if (t === "live") { // read-only look at what the live site wrote
      const { get } = await import("@vercel/blob"); const rd = async (p) => { for (const access of ["private", "public"]) { try { const r = await get(p, { access, useCache: false }); if (r?.statusCode === 200) return JSON.parse(await new Response(r.stream).text()); } catch {} } return null; };
      const st = await rd("xstudio/state.json"); const day = q.get("day") || st.day, ids = day === st.day ? st.batches.map((b) => b.id) : st.days[day] || [], only = q.get("b");
      const bs = (await Promise.all(ids.filter((i) => !only || i === only).map((i) => rd(`xstudio/day/${day}/${i}.json`)))).filter(Boolean);
      return res.status(200).send(`day ${st.day} step ${st.step} tries ${JSON.stringify(st.tries)} run ${JSON.stringify(st.run)}\nlast ${JSON.stringify(st.lastRun)}\nusage ${JSON.stringify(st.usage)}\nops ${JSON.stringify(st.ops)} more ${st.more} briefs ${st.briefs.length} history ${st.history.length}\nbatches ${JSON.stringify(st.batches.map((b) => [b.id, b.mode, b.n]))} days ${JSON.stringify(st.days)}\n\n` + (q.has("s") ? "" : bs.flatMap((b) => b.posts.map((p) => `##### ${p.id} [${p.type}] ${p.title} (grade ${p.grade})\n${p.parts.join("\n~\n")}\nHOOKS: ${(p.hooks || []).join(" | ")}\nIMAGE: ${JSON.stringify(p.image)?.slice(0, 420)}${p.clip ? "\nCLIP: " + JSON.stringify(p.clip).slice(0, 700) : ""}\nSOURCES: ${p.sources.map((s) => s.site + ": " + s.title.slice(0, 60)).join(" | ")}${p.flags ? "\nFLAGS: " + p.flags.join("; ") : ""}${p.check ? "\nCHECK: " + p.check : ""}${q.has("facts") ? "\nFACTS:\n" + p.facts.join("\n") : ""}`)).join("\n\n")));
    }
    if (t === "mine") { // read-only: what the live memory gives him today and tomorrow
      const { get } = await import("@vercel/blob"), X = await import("../lib/xstudio.mjs"), P = await import("../lib/xplan.mjs"), Q = await import("../lib/xlearn.mjs"), { shelf } = await import("../lib/shelf.mjs"); const rd = async (p) => { for (const access of ["private", "public"]) { try { const r = await get(p, { access, useCache: false }); if (r?.statusCode === 200) return JSON.parse(await new Response(r.stream).text()); } catch {} } return null; };
      const st = X.upgrade(await rd("xstudio/state.json")), L = Q.withSeed(await rd("xstudio/learn.json")), today = X.editionToday(), tm = new Date(Date.parse(today) + 864e5).toISOString().slice(0, 10), name = (id) => { const p = shelf().posts.find((x) => x.id === id); return `${p.type}:${p.title}`; };
      const posted = st.history.filter((h) => h.posted).map((h) => `${h.id} ${h.type} ${h.title}`), mixes = P.MORNING.map((m) => Q.tuneMix({ ...m }, st.history, tm)), hist = [...st.history], plan = [];
      for (const m of mixes.slice(1)) for (const s of P.planSlots({ mix: m, ed: {}, history: hist, briefs: [], today: tm, salt: tm + plan.length })) { plan.push(`${s.type}: ${s.topic.title}${s.topic.list ? ` [${s.topic.list} angle ${s.topic.a}]` : ""}`); hist.push({ id: "x" + plan.length, day: tm, topic: s.topic.key, title: s.topic.title, type: s.type, a: s.topic.a }); }
      return res.status(200).json({ today, posted, skipped: st.history.filter((h) => h.skipped).map((h) => `${h.title} ${h.why || ""}`), learnFile: !!(await rd("xstudio/learn.json")), rules: L.rules.length, pairs: L.pairs.length, series: X.seriesFor(L, st, tm), mixes, picksToday: X.libraryPicks(st.history, today, 24).map(name), picksTomorrow: X.libraryPicks(st.history, tm).map(name), plan });
    }
    if (t === "page") { const p = await readPage(q.get("u"), { ms: 12000, max: Number(q.get("n") || 3000) }); return res.status(200).json(p); }
    if (t === "titles") return res.status(200).json(Object.fromEntries(await Promise.all((q.get("p") || "").split(";;").map(async (x) => [x, (await wikiPage(x))?.title || null]))));
    if (t === "wsearch") return res.status(200).json(Object.fromEntries(await Promise.all((q.get("p") || "").split("|").map(async (x) => [x, await wikiSearch(x, 4)]))));
    if (t === "news") return res.status(200).json(await newsFor(q.get("p"), { n: 12, when: q.get("w") || "1y" }));
    if (t === "gather") return res.status(200).json(await gather({ title: q.get("p"), angle: q.get("a") || "", wiki: (q.get("w") || "").split("|").filter(Boolean), news: q.get("nq") || "" }).then((g) => ({ lines: g.lines, sources: g.sources })));
    if (t === "photos") {
      const list = await findPhotos((q.get("p") || "").split("|"), { max: 6 });
      if (!q.get("pick")) return res.status(200).json(list);
      const usage = makeUsage(); const s0 = Date.now();
      const picked = await choosePhotos([{ key: "P1", about: q.get("about") || q.get("p"), shows: q.get("shows") || "", cands: list }], { usage, deadline: Date.now() + 60000, log: (m) => list.push(m) });
      return res.status(200).json({ ms: Date.now() - s0, list, picked, usage: usage.counts });
    }
    if (t === "seeds") { // which seed pages are missing, disambiguation pages or too thin
      const { SEEDS } = await import("../lib/xseeds.mjs"); const { wikiExists } = await import("../lib/research.mjs");
      const w = [...new Set([...SEEDS.flatMap((s) => s.wiki), ...(q.get("p") || "").split(";;").filter(Boolean)])], got = await wikiExists(w);
      return res.status(200).json({ n: w.length, out: Object.fromEntries(w.map((x) => [x, got[x] === null ? "MISSING" : got[x].size < 5000 ? `short ${got[x].size} -> ${got[x].title}` : got[x].title.toLowerCase() !== x.toLowerCase() ? "-> " + got[x].title : ""]).filter(([, v]) => v)) });
    }
    if (t === "write") { // same topics, one given model: compare quality and speed
      const { SEEDS } = await import("../lib/xseeds.mjs"), W = await import("../lib/xwrite.mjs"), { shelf } = await import("../lib/shelf.mjs");
      const ids = (q.get("ids") || "ikea,comparative-adv,the-goal").split(","), slots = [];
      const LI = await import("../lib/xlist.mjs"), LE = await import("../lib/xlearn.mjs"), learn = await LE.readLearn().catch(() => LE.emptyLearn());
      for (const [i, id] of ids.entries()) { const lt = LI.learnTopic(id.split("@")[0]), x = lt ? { type: "learn", ...LI.withAngle(lt, { angles: Array.from({ length: Number(id.split("@")[1] || 0) }, (_, k) => k) }) } : SEEDS.find((y) => y.key === "e:" + id); const { material } = await import("../lib/xstudio.mjs"); const g = await material({ type: x.type, topic: { ...x, find: x.title } }); if (g) slots.push({ ...g, key: "P" + (i + 1) }); }
      W.shapeSlots(slots, "s" + (q.get("salt") || "1"), learn);
      const ctx = { learn, shelf: shelf().posts, own: shelf().own, voice: "", disliked: [], openings: [], steer: "", salt: "t" + (q.get("salt") || "1") }, prompt = W.writerPrompt(slots, ctx), out = {};
      await Promise.all((q.get("m") || "").split(",").map(async (m) => { const t0 = Date.now(); try { const r = await gem(m, { systemInstruction: { parts: [{ text: W.SYSTEM }] }, contents: [{ role: "user", parts: [{ text: prompt + (q.has("plain") ? "\n\nReply with ONLY JSON: {\"posts\":[{\"key\",\"title\",\"parts\":[],\"hooks\":[],\"calc\":[{\"sum\",\"is\"}],\"used\":[]}]}" : "") }] }], generationConfig: { temperature: 1, maxOutputTokens: 14000, responseMimeType: "application/json", ...(q.has("plain") ? {} : { responseSchema: W.SCHEMA }), ...(q.get("th") ? { thinkingConfig: { thinkingLevel: q.get("th") } } : {}) } }, 200000);
        let posts = []; try { posts = W.postsFrom(JSON.parse(r.text.slice(r.text.indexOf("{"), r.text.lastIndexOf("}") + 1))).map(W.tidy); } catch (e) { r.bad = e.message + " " + r.text.slice(0, 200); }
        out[m] = `${r.status} ${Math.round(r.ms / 1000)}s ${r.error ? r.error.message : ""} ${r.bad || ""} tokens ${JSON.stringify(r.usage || "")}\n` + posts.map((p) => { const s = slots.find((z) => z.key === p.key); return `#### ${p.key} ${p.title}\n${p.parts.join("\n~\n")}\nHOOKS ${p.hooks.join(" | ")}\nCALC ${JSON.stringify(p.calc)}\nREVIEW ${s ? JSON.stringify(W.review(s, p, { his: LE.hisWords(learn), emojiMax: LE.habits(learn).emojiMax })) : ""}\nSKETCH ${JSON.stringify(p.sketch)}`; }).join("\n\n"); } catch (e) { out[m] = `${Math.round((Date.now() - t0) / 1000)}s ERR ${e.message}`; } }));
      return res.status(200).send(`prompt ${prompt.length} chars\n\n` + Object.entries(out).map(([k, v]) => `================ ${k}: ${v}`).join("\n\n"));
    }
    if (t === "x") { // the X Studio engine, without the lock (this file only exists on test deployments)
      const X = await import("../lib/xstudio.mjs"), { readJSON, updateJSON } = await import("../lib/store.mjs"), { waitUntil } = await import("@vercel/functions"), act = q.get("do") || "state";
      if (act === "skip") { const { makeUsage, usageForSave } = await import("../lib/llm.mjs"); const u = makeUsage(null); (q.get("m") || "").split(",").filter(Boolean).forEach((m) => u.exhausted.add(m)); await updateJSON("xstudio/state.json", (c) => ({ ...X.upgrade(c), usage: usageForSave(u) })); return res.status(200).json(usageForSave(u)); }
      if (act === "reset") { await updateJSON("xstudio/state.json", (c) => ({ ...X.upgrade(c), day: null, step: 0, tries: {}, run: null, batches: [], refreshes: 0, asks: 0, briefs: [], lastRun: null })); return res.status(200).json({ ok: 1 }); }
      if (act === "run") return res.status(200).json(await X.startX({ mode: q.get("mode") || "refresh", types: (q.get("types") || "").split(",").filter(Boolean), steer: q.get("steer") || "", waitUntil, log: (m) => console.log("x:", m) }));
      if (act === "ask") return res.status(200).json(await X.askX({ topic: q.get("p"), image: q.get("image") !== "0", log: (m) => console.log("x:", m) }));
      if (act === "study") { const LE = await import("../lib/xlearn.mjs"); const r = await X.studyX({ log: (m) => console.log("x:", m) }); return res.status(200).json({ ...r, learn: undefined, rules: (r.learn || (await LE.readLearn())).rules }); }
      const st = await X.readState();
      if (act === "raw") return res.status(200).json({ ...st, history: st.history.length, briefs: st.briefs });
      const pub = await X.publicState(st, { lib: q.has("lib") });
      if (act === "text") return res.status(200).send(`run ${JSON.stringify(st.run)}\nlast ${JSON.stringify(st.lastRun)}\nusage ${JSON.stringify(st.usage)}\nops ${JSON.stringify(st.ops)}\n\n` + pub.posts.filter((p) => !q.get("b") || p.batch === q.get("b")).map((p) => `##### ${p.id} [${p.type}] ${p.title}  (grade ${p.grade}; ${p.topic})\n${p.parts.join("\n~\n")}\nHOOKS: ${p.hooks.join(" | ")}\nIMAGE: ${JSON.stringify(p.image)?.slice(0, 700)}${p.clip ? "\nCLIP: " + JSON.stringify(p.clip) : ""}\nSOURCES: ${p.sources.map((s) => s.site + ": " + s.title.slice(0, 60)).join(" | ")}${p.flags ? "\nFLAGS: " + p.flags.join("; ") : ""}${p.check ? "\nCHECK: " + p.check : ""}${q.has("facts") ? "\nFACTS:\n" + p.facts.join("\n") : ""}`).join("\n\n"));
      return res.status(200).json(pub);
    }
    if (t === "pix") { // sets: key~about~shows~q1|q2;;...
      const sets = await Promise.all((q.get("sets") || "").split(";;").map(async (x, i) => { const [id, about, shows, qs] = x.split("~"); return { key: "P" + (i + 1), id, about, shows, cands: await findPhotos(qs.split("|"), { max: 5 }) }; }));
      const usage = makeUsage(), errs = [];
      const got = await choosePhotos(sets, { usage, deadline: Date.now() + 90000, log: (m) => errs.push(m) });
      const out = [];
      for (const s of sets) {
        const l = (got[s.key]?.length ? got[s.key] : []).slice(0, 3);
        out.push({ id: s.id, found: s.cands.length, picks: await Promise.all(l.map(async (c) => ({ ...c, b64: await fetch(c.small.replace("/500px-", "/330px-"), { headers: { "user-agent": UA } }).then(async (r) => r.ok ? Buffer.from(await r.arrayBuffer()).toString("base64") : "").catch(() => "") }))) });
      }
      return res.status(200).json({ out, errs, usage: usage.counts });
    }
    if (t === "yt") {
      const parts = [{ file_data: { file_uri: `https://www.youtube.com/watch?v=${q.get("v")}` }, video_metadata: { ...(q.get("s") ? { start_offset: `${q.get("s")}s` } : {}), ...(q.get("e") ? { end_offset: `${q.get("e")}s` } : {}), fps: Number(q.get("fps") || 0.2) } }, { text: q.get("p") || "Transcribe the most interesting 45-90 seconds of this clip word for word with start and end timestamps (measured from the beginning of the full video), say who is speaking, and explain in one sentence why it is interesting. Reply as JSON {start, end, speaker, words, why}." }];
      return res.status(200).json(await gem(q.get("m"), { contents: [{ role: "user", parts }], generationConfig: { maxOutputTokens: 4000, temperature: 0.3, mediaResolution: "MEDIA_RESOLUTION_LOW" } }, 240000));
    }
    return res.status(400).json({ error: "unknown test" });
  } catch (e) { return res.status(200).json({ error: String(e.message || e) }); }
}
