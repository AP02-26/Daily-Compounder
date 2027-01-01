// The researcher behind X Studio. Before anything is written, each topic gets real material:
//   - Wikipedia articles (only the sentences that carry facts about the angle)
//   - essays and reported pieces from good blogs with an open search feed (essays.mjs)
//   - recent headlines from Google News, for "what's happening now"
//   - the article itself, when a draft starts from a news story or a link he pasted
// Everything here is free and needs no key. The writer may only use figures that appear in this material.
import { parseFeed, cleanText } from "./feeds.mjs";
import { polite, wait } from "./queue.mjs";
import { essaysFor } from "./essays.mjs";

const BROWSER = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const WIKI = "https://en.wikipedia.org/w/api.php?format=json&formatversion=2&origin=*&";

// ---------- Wikipedia ----------
const pageCache = new Map();
/** The plain text of one article, or null. Follows redirects. */
export async function wikiPage(title) {
  const key = title.toLowerCase();
  if (pageCache.has(key)) return pageCache.get(key);
  const d = await polite("wiki", `${WIKI}action=query&prop=extracts|info|pageprops&inprop=url&explaintext=1&redirects=1&titles=${encodeURIComponent(title)}`);
  const p = d?.query?.pages?.[0];
  const out = p && !p.missing && p.extract && !p.pageprops?.disambiguation ? { title: p.title, url: p.canonicalurl || p.fullurl, text: p.extract } : null;
  if (d) { pageCache.set(key, out); if (pageCache.size > 200) pageCache.delete(pageCache.keys().next().value); }
  return out;
}
/** Which of these articles exist: { asked title: { title, size } | null }. One request per 50 titles. */
export async function wikiExists(titles) {
  const out = {};
  for (let i = 0; i < titles.length; i += 50) {
    const part = titles.slice(i, i + 50);
    const d = await polite("wiki", `${WIKI}action=query&prop=info|pageprops&redirects=1&titles=${encodeURIComponent(part.join("|"))}`);
    if (!d) { part.forEach((t) => (out[t] = { title: t, size: 0 })); continue; } // couldn't check: assume it is there
    const step = Object.fromEntries([...(d.query?.normalized || []), ...(d.query?.redirects || [])].map((x) => [x.from, x.to]));
    const pages = Object.fromEntries((d.query?.pages || []).map((p) => [p.title, p]));
    for (const t of part) { let k = t; for (let n = 0; n < 4 && step[k]; n++) k = step[k]; const p = pages[k]; out[t] = p && !p.missing && !p.invalid && p.pageprops?.disambiguation === undefined ? { title: p.title, size: p.length } : null; }
  }
  return out;
}
/** Article titles for a free-text topic. */
export async function wikiSearch(q, n = 3) {
  const d = await polite("wiki", `${WIKI}action=query&list=search&srlimit=${n}&srsearch=${encodeURIComponent(q)}`);
  return (d?.query?.search || []).map((s) => s.title);
}

const SKIP = /^(see also|references|external links|further reading|notes|bibliography|sources|citations|gallery|filmography|discography)$/i;
const ABBR = /\b(?:U\.S|U\.K|E\.U|Inc|Ltd|Co|Corp|Mr|Mrs|Ms|Dr|St|No|vs|approx|c|ca|e\.g|i\.e|Rs|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec|[A-Z])\.$/;
/** Article text -> sentences, with the section each one came from. */
export function sentences(text) {
  const out = []; let section = "", skip = false;
  for (const line of String(text || "").split("\n")) {
    const h = line.match(/^=+\s*(.+?)\s*=+$/);
    if (h) { section = h[1]; if (/^==[^=]/.test(line)) skip = SKIP.test(h[1]); continue; }
    if (skip || line.trim().length < 30) continue;
    const parts = line.trim().split(/(?<=[.!?]["”’)]?)\s+(?=["“(]?[A-Z0-9₹$€£])/);
    for (let i = 0; i < parts.length; i++) {
      let s = parts[i];
      while (ABBR.test(s) && i + 1 < parts.length) s += " " + parts[++i];
      s = s.replace(/\s+/g, " ").trim();
      if (s.length > 30) out.push({ s, section });
    }
  }
  return out;
}
const STOP = new Set("the a an and or of to in on for with by from as at is are was were be been has have had its it this that these those their they he she his her which who what why how when where than then into over under about after before between through while more most such can could would will may also not but if so we you your our one two new".split(" "));
export const keywords = (s) => [...new Set(String(s || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)))];
/** The sentences most worth handing to the writer: on the angle, with figures, in the article's own order. */
export function pickFacts(text, terms, { max = 26, chars = 5200 } = {}) {
  const ks = terms.map((t) => String(t).toLowerCase().replace(/(ies|es|s|ing|ed)$/, "")).filter((t) => t.length > 2);
  const all = sentences(text);
  const scored = all.map((x, i) => {
    const low = x.s.toLowerCase();
    let n = i < 6 ? 2 : 0;
    n += Math.min(4, ks.filter((k) => low.includes(k)).length) * 2;
    if (/\d/.test(x.s)) n += 1;
    if (/[%₹$€£]|\b(per ?cent|million|billion|crore|lakh|times)\b/i.test(x.s)) n += 1.5;
    if (/\b(because|since|allow|instead|unlike|compared|due to|result|so that|which means|led to)\b/i.test(x.s)) n += 1;
    if (x.s.length > 420) n -= 3;
    if (/\b(born|award|sponsor|lawsuit|logo|slogan|plagiar)\b/i.test(x.s)) n -= 1.5;
    return { ...x, i, n };
  }).filter((x) => x.n >= 2.5).sort((a, b) => b.n - a.n || a.i - b.i);
  const out = []; let size = 0;
  for (const x of scored) { if (out.length >= max || size + x.s.length > chars) break; out.push(x); size += x.s.length; }
  return out.sort((a, b) => a.i - b.i).map((x) => x.s);
}

// ---------- news ----------
/** Recent headlines for a query: [{ title, source, day, link }]. */
export async function newsFor(q, { n = 6, when = "1y" } = {}) {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:${when}`)}&hl=en-IN&gl=IN&ceid=IN:en`;
  try {
    const r = await fetch(url, { headers: { "user-agent": BROWSER }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) return [];
    return parseFeed(await r.text(), { id: "gn", name: "Google News", url, section: "x" }).slice(0, n).map((x) => ({ title: x.title, source: x.source, day: (x.published || "").slice(0, 10), link: x.link }));
  } catch { return []; }
}

// ---------- one web page ----------
const meta = (h, n) => cleanText((h.match(new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']+)`, "i")) || h.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${n}["']`, "i")) || [])[1] || "", 600);
const PRIVATE = /^(localhost$|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[|.*\.(local|internal)$)/i;
export function safeLink(s) {
  try { const u = new URL(String(s).trim()); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !PRIVATE.test(u.hostname) && !u.port && !u.username ? u.href : null; } catch { return null; }
}
// Several news sites put the story's text in a data block for search engines instead of plain paragraphs.
// Articles marked as subscriber-only are left alone.
export function articleBody(h) {
  if (/"isAccessibleForFree"\s*:\s*"?false/i.test(h)) return "";
  const m = h.match(/"articleBody"\s*:\s*"((?:[^"\\]|\\.)*)"/); if (!m) return "";
  try { return cleanText(JSON.parse(`"${m[1].replace(/[\u0000-\u001f]/g, " ")}"`), 20000); } catch { return ""; }
}
/** Title, description, main text and lead image of a public web page, or null. */
export async function readPage(link, { ms = 8000, max = 7000 } = {}) {
  let url = safeLink(link);
  if (!url || /news\.google\.com/.test(url)) return null;
  try {
    let r;
    for (let hop = 0; hop < 4; hop++) { // follow redirects by hand so none can lead to a private address
      r = await fetch(url, { headers: { "user-agent": BROWSER, accept: "text/html" }, redirect: "manual", signal: AbortSignal.timeout(ms) });
      if (r.status < 300 || r.status > 399) break;
      url = safeLink(new URL(r.headers.get("location") || "", url).href);
      if (!url) return null;
    }
    if (!r.ok || !/html/.test(r.headers.get("content-type") || "")) return null;
    const reader = r.body.getReader(), dec = new TextDecoder(); let h = "", bytes = 0;
    while (bytes < 1200000) { const { done, value } = await reader.read(); if (done) break; bytes += value.length; h += dec.decode(value, { stream: true }); }
    reader.cancel().catch(() => {});
    const title = meta(h, "og:title") || cleanText((h.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || "", 300);
    const body = h.replace(/<(script|style|noscript|nav|footer|aside|form|header)[\s\S]*?<\/\1>/gi, " ");
    const paras = [...body.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => cleanText(m[1], 1500)).filter((p) => p.length > 60 && !/cookie|subscribe|sign up|newsletter|all rights reserved|©/i.test(p));
    const shown = [...new Set(paras)].join("\n"), block = articleBody(h), text = block.length > Math.max(600, shown.length * 1.3) ? block : shown;
    return { url, title, desc: meta(h, "og:description") || meta(h, "description"), site: meta(h, "og:site_name") || new URL(url).hostname.replace(/^www\./, ""), image: (h.match(/<meta[^>]+property=["']og:image["'][^>]*content=["']([^"']+)/i) || [])[1] || null, text: text.slice(0, max) };
  } catch { return null; }
}

/**
 * gather({ title, angle, wiki, news, link, story, notes, find, essays }) -> { lines, sources, raw }
 * essays: { type, query, must } looks the topic up on a few good blogs
 * lines: material for the writer, each marked with its source number; raw: everything, for checking figures.
 */
export async function gather({ title, angle = "", wiki = [], news = "", link = "", story = null, notes = [], find = "", noteSource = null, essays = null }) {
  const terms = [...keywords(find), ...keywords(angle), ...keywords(title)].slice(0, 22);
  const [pages, heads, page, reads] = await Promise.all([
    Promise.all(wiki.slice(0, 5).map(wikiPage)),
    news ? newsFor(news) : [],
    link || (story?.link && !story.full) ? readPage(link || story.link) : null,
    essays ? Promise.race([essaysFor({ terms, ...essays }).catch(() => []), wait(14000).then(() => [])]) : [], // an extra, never worth a long wait
  ]);
  const sources = [], lines = [];
  const add = (src, items) => { if (!items.length) return; sources.push(src); const n = sources.length; items.forEach((t) => lines.push(`[${n}] ${t}`)); };
  if (story) add({ title: story.originalTitle || story.title, url: story.link, site: story.source }, [story.title + ". " + (story.summary || ""), story.why && `Why it matters: ${story.why}`, ...(page?.text ? pickFacts(page.text, terms, { max: 16, chars: 3200 }) : [])].filter(Boolean));
  else if (page) add({ title: page.title, url: page.url, site: page.site }, [page.desc, ...pickFacts(page.text, terms, { max: 22, chars: 4800 })].filter(Boolean));
  if (notes.length) add(noteSource || { title: "Checked notes", url: "", site: "" }, notes);
  const share = Math.floor(6800 / Math.max(1, pages.filter(Boolean).length));
  for (const p of pages) if (p) add({ title: p.title, url: p.url, site: "Wikipedia" }, pickFacts(p.text, terms, { max: 24, chars: Math.min(5200, share) }));
  for (const e of reads) add({ title: e.title, url: e.url, site: e.site }, pickFacts(e.text, terms, { max: 12, chars: 2600 }).map((x) => (e.day && e.day < "2024" ? `(${e.day.slice(0, 4)}) ${x}` : x)));
  for (const h of heads) add({ title: h.title, url: h.link, site: h.source }, [`Headline, ${h.day}: ${h.title} (${h.source})`]);
  return { lines, sources, page, raw: [lines.join("\n"), ...pages.filter(Boolean).map((p) => p.text), ...reads.map((e) => e.text), page?.text || ""].join("\n"), reads: reads.length };
}

// ---------- checking figures ----------
const WORDNUM = { ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const SMALL = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ...WORDNUM, half: 50, hundred: 100, dozen: 12 };
const nums = (s) => (String(s || "").replace(/(\d)[,\u00a0\u2009 ](?=\d{2,3}\b)/g, "$1").match(/\d+(?:\.\d+)?/g) || []).map(Number);
export function numbersIn(text) {
  const low = String(text || "").toLowerCase();
  return new Set([...nums(low), ...Object.entries(SMALL).filter(([w]) => new RegExp(`\\b${w}\\b`).test(low)).map(([, n]) => n)]);
}
/** Figures in the text that the material doesn't contain. Rounding, unit changes (bn/crore) and years nearby are allowed. */
export function strayNumbers(text, known) {
  const ok = [...known];
  const near = (n) => ok.some((o) => o === n || (n >= 10 && Math.abs(o - n) <= Math.max(0.03 * Math.abs(o), 0.5)) || (n < 10 && Math.abs(o - n) <= 0.051)
    || [10, 100, 1000, 1e5, 1e6, 1e7].some((k) => Math.abs(o / k - n) <= 0.03 * n || Math.abs(o * k - n) <= 0.03 * n));
  const spelled = [...String(text).toLowerCase().matchAll(/\b([a-z]+)[ -](?:per ?cent|crore|billion|million|lakh)\b/g)].map((m) => WORDNUM[m[1]]).filter(Boolean);
  return [...new Set([...nums(text), ...spelled])].filter((n) => n > 9 && !near(n));
}
