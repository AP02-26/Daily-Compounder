// Real photographs for posts, from two free libraries that allow reuse with credit:
// Wikimedia Commons and Flickr (through Openverse). Every result carries its licence and a ready credit line.
import { generateJSON } from "./llm.mjs";
import { keywords } from "./research.mjs";
import { cleanText } from "./feeds.mjs";

const UA = "DailyCompounder/1.0 (https://dailycompounder.vercel.app; personal study site)";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Both libraries slow down or refuse clients that ask for many things at once, so each one gets a short queue.
const lanes = {};
function lane(name, width, gap, job) {
  const l = (lanes[name] ||= { busy: 0, q: [] });
  return new Promise((done) => {
    const next = () => { if (l.busy >= width || !l.q.length) return; l.busy++; const j = l.q.shift(); j().finally(() => setTimeout(() => { l.busy--; next(); }, gap)); };
    l.q.push(() => job().then(done, () => done(null))); next();
  });
}
const memo = new Map();
async function api(name, url, ms = 7000) {
  if (memo.has(url)) return memo.get(url);
  return lane(name, name === "commons" ? 3 : 1, name === "commons" ? 120 : 400, async () => {
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(ms) });
        if (r.status === 429 && name === "flickr") return null; // out of anonymous requests for now
        const d = await r.json();
        if (r.ok && !d.error) { memo.set(url, d); if (memo.size > 300) memo.delete(memo.keys().next().value); return d; }
      } catch {}
      await wait(700 * (i + 1) + Math.random() * 500);
    }
    return null;
  });
}
const strip = (u) => String(u || "").split("?")[0];
const OKLIC = /^(cc0|cc-zero|public domain|pd\b|no restrictions|cc[ -]by(?:[ -]sa)?(?:[ -]\d|\b(?!-))|attribution)/i;

export async function commons(q, n = 10) {
  const d = await api("commons", `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=search&gsrnamespace=6&gsrlimit=${n}&gsrsearch=${encodeURIComponent(q + " filetype:bitmap")}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&iiextmetadatafilter=LicenseShortName|Artist|ImageDescription|DateTimeOriginal`);
  return (d?.query?.pages || []).sort((a, b) => a.index - b.index).map((p) => {
    const i = p.imageinfo?.[0]; if (!i) return null;
    const m = i.extmetadata || {}, by = cleanText(m.Artist?.value || "", 60).replace(/^(Unknown author){1,2}$/i, "Unknown author");
    return { title: p.title.replace(/^File:|\.\w{3,4}$/g, "").replace(/_/g, " "), img: strip(i.thumburl || i.url), w: i.width, h: i.height, mime: i.mime, page: i.descriptionurl, lic: m.LicenseShortName?.value || "", by, desc: cleanText(m.ImageDescription?.value || "", 260), from: "Wikimedia Commons" };
  }).filter(Boolean);
}
export async function flickr(q, n = 10) {
  const d = await api("flickr", `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${n}&license=cc0,pdm,by,by-sa&source=flickr&mature=false`);
  return (d?.results || []).map((r) => ({ title: r.title || "", img: strip(r.url), w: r.width || 1024, h: r.height || 683, mime: "image/jpeg", page: r.foreign_landing_url, lic: { cc0: "CC0", pdm: "Public domain", by: `CC BY ${r.license_version || ""}`.trim(), "by-sa": `CC BY-SA ${r.license_version || ""}`.trim() }[r.license] || "", by: r.creator || "", desc: (r.tags || []).slice(0, 12).map((t) => t.name).join(" "), from: "Flickr" }));
}
export const PHOTO_HOSTS = /^(?:[a-z0-9-]+\.)?(?:wikimedia\.org|staticflickr\.com|ytimg\.com)$/;
const BAD = /\b(logo|map|flag|coat of arms|diagram|icon|screenshot|signature|seal|chart|graph|poster|cover|stamp|crest)\b/i;
/** Candidate photos for a few search phrases, best first: [{ img, small, page, credit, title, w, h }] */
export async function findPhotos(queries, { max = 6 } = {}) {
  const qs = [...new Set((queries || []).map((q) => String(q).trim()).filter(Boolean))].slice(0, 3);
  const seen = new Set(), out = [];
  const take = (list) => { for (const x of list) {
    let host = ""; try { host = new URL(x.img).hostname; } catch {}
    if (!PHOTO_HOSTS.test(host) || seen.has(x.img) || !OKLIC.test(x.lic) || !/jpe?g|png|webp/.test(x.mime)) continue;
    if (Math.min(x.w, x.h) < 420 || Math.max(x.w, x.h) < 800 || x.w / x.h > 2.6 || x.w / x.h < 0.55) continue;
    if (BAD.test(x.title) && !BAD.test(x.q)) continue;
    seen.add(x.img);
    const ks = keywords(x.q), hay = `${x.title} ${x.desc}`.toLowerCase();
    const hit = ks.length ? ks.filter((w) => hay.includes(w.replace(/s$/, ""))).length / ks.length : 0;
    if (hit < 0.34) continue;
    out.push({ ...x, score: hit * 6 - x.k * 0.25 - x.i * 0.6 + (x.w > x.h ? 0.8 : 0) + (x.w >= 1600 ? 0.4 : 0) });
  } };
  take((await Promise.all(qs.slice(0, 2).map((q, i) => commons(q).then((l) => l.map((x, k) => ({ ...x, q, k, i }))).catch(() => [])))).flat());
  if (out.length < 4 && qs[2]) take((await commons(qs[2]).catch(() => [])).map((x, k) => ({ ...x, q: qs[2], k, i: 2 })));
  if (out.length < 3) take((await flickr(qs[0]).catch(() => [])).map((x, k) => ({ ...x, q: qs[0], k: k + 0.5, i: 0 })));
  return out.sort((a, b) => b.score - a.score).slice(0, max).map((x) => ({
    img: x.img, small: small(x.img), page: x.page, title: x.title.slice(0, 140), w: x.w, h: x.h,
    credit: /^(cc0|public|pd|no restr)/i.test(x.lic) ? `${x.by ? x.by + ", " : ""}${x.from} (${x.lic})` : `${x.by || "Unknown"} / ${x.from}, ${x.lic}`,
    free: /^(cc0|public|pd|no restr)/i.test(x.lic),
  }));
}
// Small versions for the relevance check.
export const small = (u) => u.replace(/\/\d+px-/, "/500px-").replace(/_(?:b|c|z|o|h|k)\.jpg$/, "_n.jpg");

async function inline(url) {
  const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(7000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > 900000) throw new Error("too big");
  return { inlineData: { mimeType: (r.headers.get("content-type") || "image/jpeg").split(";")[0], data: b.toString("base64") } };
}
/**
 * Looks at the candidates and keeps only photos a person would really attach.
 * sets: [{ key, about, shows, cands }] -> { key: [cands in order of preference] } (missing or empty = no good photo)
 */
export async function choosePhotos(sets, { usage, deadline, log = () => {} }) {
  const parts = [], idx = {};
  const loaded = await Promise.all(sets.map(async (s) => ({ ...s, pics: (await Promise.all(s.cands.slice(0, 5).map((c) => inline(c.small).then((p) => ({ c, p })).catch(() => null)))).filter(Boolean) })));
  for (const s of loaded) {
    if (!s.pics.length) continue;
    parts.push({ text: `POST ${s.key}: ${s.about}\nIdeal photo: ${s.shows || "the subject of the post"}` });
    s.pics.forEach((x, i) => { idx[`${s.key}#${i + 1}`] = x.c; parts.push({ text: `${s.key} photo ${i + 1} ("${x.c.title.slice(0, 90)}")` }, x.p); });
  }
  if (!parts.length) return {};
  parts.push({ text: "For each POST list the photo numbers worth using, best first. A photo is worth using only if a reader would instantly see the link to the post: the actual shop, factory, product, person or place, clear and decent quality. Leave out anything generic, blurry, watermarked, dominated by an unrelated stranger's face, about a different thing with the same name, or that would look silly. An empty list is a fine answer." });
  const r = await generateJSON({
    tier: "fast", freeOnly: true, usage, deadline, maxTokens: 2500, temperature: 0.1, parts,
    system: "You are a picture editor. You look carefully and you say no often.",
    schema: { type: "OBJECT", properties: { posts: { type: "ARRAY", items: { type: "OBJECT", properties: { post: { type: "STRING" }, photos: { type: "ARRAY", items: { type: "INTEGER" } }, what: { type: "STRING", description: "what the best photo shows, max 12 words" } }, required: ["post", "photos"] } } }, required: ["posts"] },
  }).catch((e) => { log("photo check: " + e.message); return null; });
  const out = {};
  for (const p of r?.json?.posts || []) {
    const key = (String(p.post).match(/[A-Z]+\d+/i) || [])[0]; if (!key) continue;
    out[key] = [...new Set(p.photos || [])].map((n) => idx[`${key}#${n}`]).filter(Boolean);
    if (out[key][0] && p.what) out[key][0] = { ...out[key][0], what: String(p.what).slice(0, 120) };
  }
  return out;
}
