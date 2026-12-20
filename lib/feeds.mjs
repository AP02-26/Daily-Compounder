import { XMLParser } from "fast-xml-parser";

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  removeNSPrefix: true,
  // Long blog feeds contain thousands of &amp;-style entities; the default cap (1,000) rejects them.
  // Nested/recursive entity tricks stay blocked by the depth and size limits.
  processEntities: { enabled: true, maxTotalExpansions: 1000000, maxExpandedLength: 5000000, maxExpansionDepth: 10, maxEntitySize: 10000 },
  htmlEntities: true,
  trimValues: true,
});

// A normal browser user-agent: several Indian news sites refuse unknown bots.
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

const asArray = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (x) => {
  if (x == null) return "";
  if (typeof x === "string" || typeof x === "number") return String(x);
  if (Array.isArray(x)) return text(x[0]);
  if (typeof x === "object") return text(x["#text"] ?? x["@href"] ?? "");
  return "";
};

const ENT = { "&nbsp;": " ", "&amp;": "&", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&lt;": "<", "&gt;": ">", "&rsquo;": "’", "&lsquo;": "‘", "&ldquo;": "“", "&rdquo;": "”", "&hellip;": "…", "&ndash;": "–", "&mdash;": "—", "&#8217;": "’", "&#8216;": "‘", "&#8220;": "“", "&#8221;": "”", "&#8230;": "…", "&#8211;": "–", "&#8212;": "—", "&#038;": "&" };

export function cleanText(s, max = 600) {
  if (!s) return "";
  let t = String(s)
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&#x?[0-9a-f]+;|&[a-z]+;/gi, (m) => {
      if (ENT[m.toLowerCase()]) return ENT[m.toLowerCase()];
      const num = m.match(/&#(x?)([0-9a-f]+);/i);
      if (num) { try { return String.fromCodePoint(parseInt(num[2], num[1] ? 16 : 10)); } catch { return " "; } }
      return " ";
    })
    .replace(/\s+/g, " ")
    .replace(/The post .* appeared first on .*$/i, "")
    .replace(/Continue reading.*$/i, "")
    .trim();
  if (t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, "") + "…";
  return t;
}

function parseDate(s) {
  if (!s) return null;
  const d = new Date(text(s));
  return isNaN(d) ? null : d;
}

// Turn any RSS 2.0 / Atom / RDF document into a flat list of items.
export function parseFeed(xml, feed) {
  const doc = parser.parse(xml);
  let raw = [];
  if (doc.rss?.channel) raw = asArray(doc.rss.channel.item);
  else if (doc.feed) raw = asArray(doc.feed.entry);
  else if (doc.RDF) raw = asArray(doc.RDF.item);
  const isGoogle = feed.url.includes("news.google.com");
  const isBing = feed.url.includes("bing.com/news");
  return raw
    .map((it) => {
      let title = cleanText(text(it.title), 300);
      let link = "";
      if (it.link) {
        const links = asArray(it.link);
        const alt = links.find((l) => typeof l === "object" && (l["@rel"] === "alternate" || !l["@rel"]));
        link = typeof links[0] === "string" ? links[0] : text(alt ?? links[0]);
        if (!link && alt) link = alt["@href"];
      }
      if (!link && it.guid) link = text(it.guid);
      // Bing wraps article links in a click-tracking URL; the real address is in its "url" parameter.
      if (isBing && /apiclick\.aspx/i.test(link)) {
        try { link = new URL(link).searchParams.get("url") || link; } catch {}
      }
      let source = feed.name;
      if (isBing && text(it.Source)) source = text(it.Source);
      if (isGoogle) {
        const src = text(it.source);
        if (src) source = src;
        const suffix = " - " + source;
        if (title.endsWith(suffix)) title = title.slice(0, -suffix.length);
      }
      const desc = cleanText(
        text(it.description) || text(it.summary) || text(it.content) || text(it.encoded),
        isGoogle ? 0 : 600
      );
      const published = parseDate(it.pubDate || it.published || it.updated || it.date);
      return {
        title,
        link: link.trim(),
        snippet: isGoogle ? "" : desc === title ? "" : desc,
        source,
        feedId: feed.id,
        section: feed.section,
        tier: feed.tier ?? 1,
        published: published ? published.toISOString() : null,
      };
    })
    .filter((x) => x.title && x.link && /^https?:/i.test(x.link));
}

export async function fetchFeed(feed, { timeoutMs = 12000 } = {}) {
  const started = Date.now();
  try {
    const res = await fetch(feed.url, {
      headers: { "User-Agent": UA, Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*" },
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "follow",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const xml = await res.text();
    const items = parseFeed(xml, feed);
    if (!items.length) throw new Error("no items parsed");
    return { feed, items, ok: true, ms: Date.now() - started };
  } catch (err) {
    return { feed, items: [], ok: false, error: String(err.message || err).slice(0, 140), ms: Date.now() - started };
  }
}

export async function fetchAll(feeds, opts) {
  const results = await Promise.all(feeds.map((f) => fetchFeed(f, opts)));
  return {
    items: results.flatMap((r) => r.items),
    health: results.map((r) => ({
      id: r.feed.id, name: r.feed.name, section: r.feed.section, ok: r.ok,
      count: r.items.length, error: r.error || null, ms: r.ms,
    })),
  };
}

// ---------- Article enrichment ----------
// For the top stories, read the article page's own description (og:description / meta description)
// so the AI summarises from a proper 1-3 sentence synopsis instead of a bare headline.
// Google News links are redirects that need JavaScript, so they are skipped.
function metaContent(html, names) {
  for (const n of names) {
    const re1 = new RegExp(`<meta[^>]+(?:property|name)=["']${n}["'][^>]*content=["']([^"']{30,})["']`, "i");
    const re2 = new RegExp(`<meta[^>]+content=["']([^"']{30,})["'][^>]*(?:property|name)=["']${n}["']`, "i");
    const m = html.match(re1) || html.match(re2);
    if (m) return cleanText(m[1], 500);
  }
  return "";
}
async function readHead(url, timeoutMs) {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "text/html" }, signal: AbortSignal.timeout(timeoutMs), redirect: "follow" });
  if (!res.ok || !(res.headers.get("content-type") || "").includes("html")) return "";
  // Only the first ~150 KB: meta tags live in <head>.
  const reader = res.body.getReader(), dec = new TextDecoder(); let html = "", bytes = 0;
  while (bytes < 150000) { const { done, value } = await reader.read(); if (done) break; bytes += value.length; html += dec.decode(value, { stream: true }); if (/<\/head>/i.test(html)) break; }
  reader.cancel().catch(() => {});
  return html;
}
export async function enrich(items, { max = 40, timeoutMs = 5000 } = {}) {
  const targets = items.filter((it) => !/news\.google\.com/.test(it.link) && (it.snippet || "").length < 160).slice(0, max);
  let added = 0;
  await Promise.all(targets.map(async (it) => {
    try {
      const html = await readHead(it.link, timeoutMs);
      const d = metaContent(html, ["og:description", "description", "twitter:description"]);
      if (d && d.length > (it.snippet || "").length + 20 && d.toLowerCase() !== it.title.toLowerCase()) { it.snippet = d; added++; }
    } catch {}
  }));
  return added;
}
