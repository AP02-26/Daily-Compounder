// Good essays and reported pieces as material for the posts. These sites publish an open search feed (RSS), so a topic
// can be looked up the way a reader would search the blog. Only facts and reasoning are used, in his own words, and the
// piece itself is linked under the post, so he can read it before posting.
import { cleanText } from "./feeds.mjs";
import { politeText } from "./queue.mjs";

// good: which kinds of topics each one is worth searching for
export const SHELVES = [
  { id: "conversable", name: "Conversable Economist", url: "https://conversableeconomist.com", good: ["concept", "news", "breakdown", "numbers", "read"] },
  { id: "freakonomics", name: "Freakonomics", url: "https://freakonomics.com", good: ["concept", "breakdown", "read", "list"] },
  { id: "behavioral", name: "Behavioral Scientist", url: "https://behavioralscientist.org", good: ["concept", "read"] },
  { id: "sloan", name: "MIT Sloan Management Review", url: "https://sloanreview.mit.edu", good: ["breakdown", "concept", "howto"] },
  { id: "inc42", name: "Inc42", url: "https://inc42.com", good: ["breakdown", "news"] },
  { id: "restofworld", name: "Rest of World", url: "https://restofworld.org", good: ["breakdown", "news"] },
  { id: "25iq", name: "25iq", url: "https://25iq.com", good: ["breakdown", "read", "concept"] },
  { id: "chen", name: "Andrew Chen", url: "https://andrewchen.com", good: ["concept", "breakdown"] },
  { id: "mr", name: "Marginal Revolution", url: "https://marginalrevolution.com", good: ["concept", "news", "read"] },
];
const text = (h) => cleanText(String(h || "").replace(/<(script|style|figure|figcaption|aside)[\s\S]*?<\/\1>/gi, " ").replace(/<\/(p|li|h\d|blockquote)>/gi, "\n"), 40000);

/** Up to n pieces that are really about the topic: [{ title, url, site, day, text }]. must: words that have to appear. */
export async function essaysFor({ type = "breakdown", query, must = [], terms = [], n = 2, sites = 4 }) {
  const q = String(query || "").replace(/\([^)]*\)/g, " ").replace(/[^\p{L}\p{N}' -]/gu, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 4).join(" ");
  if (q.length < 3) return [];
  const need = (must.length ? must : q.toLowerCase().split(" ").filter((w) => w.length > 3)).map((w) => w.toLowerCase().replace(/(ies|es|s)$/, ""));
  const from = SHELVES.filter((s) => s.good.includes(type)).slice(0, sites);
  const got = await Promise.all(from.map(async (s) => {
    const xml = await politeText("essays", `${s.url}/?s=${encodeURIComponent(q)}&feed=rss2`); if (!xml || !/<item>/.test(xml)) return [];
    return xml.split("<item>").slice(1, 11).map((i) => {
      const tag = (t) => (i.match(new RegExp(`<${t}>\\s*(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?\\s*</${t}>`)) || [])[1] || "", at = Date.parse(tag("pubDate"));
      return { title: cleanText(tag("title"), 200), url: tag("link").replace(/&#0?38;|&amp;/g, "&").replace(/\?utm_[^#]*$/, "").trim(), site: s.name, day: at ? new Date(at).toISOString().slice(0, 10) : "", text: text(tag("content:encoded")) };
    });
  }));
  return got.flat().filter((e) => e.text.length > 900 && /^https:\/\//.test(e.url)).map((e) => {
    const t = e.title.toLowerCase(), b = e.text.toLowerCase(), count = (w) => b.split(w).length - 1;
    if (!need.length || !need.every((w) => t.includes(w) || count(w) >= 2)) return null;
    // The words also have to stand together somewhere: "Sam Walton" isn't a piece about another Walton.
    const ws = q.toLowerCase().split(" "), pairs = ws.slice(1).map((w, i) => `${ws[i]} ${w}`), both = `${t}\n${b}`;
    if (pairs.length && !pairs.some((p) => both.includes(p.replace(/s$/, "")))) return null;
    const depth = need.reduce((a, w) => a + Math.min(6, count(w)) + (t.includes(w) ? 8 : 0), 0) / need.length;
    const about = terms.filter((w) => w.length > 3 && b.includes(w)).length;
    return { ...e, score: depth + about * 0.6 };
  }).filter((e) => e && e.score >= 7).sort((a, b) => b.score - a.score).slice(0, n);
}
