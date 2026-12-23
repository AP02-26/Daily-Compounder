// Real photographs for posts, from free libraries that allow reuse with credit: the pictures in the Wikipedia article
// the post is based on, Wikimedia Commons and Flickr (through Openverse). Every result carries its licence and a ready credit line.
import { generateJSON } from "./llm.mjs";
import { keywords } from "./research.mjs";
import { cleanText } from "./feeds.mjs";
import { polite, politeImage } from "./queue.mjs";


const strip = (u) => String(u || "").split("?")[0];
const OKLIC = /^(cc0|cc-zero|public domain|pd\b|no restrictions|cc[ -]by(?:[ -]sa)?(?:[ -]\d|\b(?!-))|attribution)/i;

export async function commons(q, n = 10) {
  const d = await polite("commons", `https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=search&gsrnamespace=6&gsrlimit=${n}&gsrsearch=${encodeURIComponent(q + " filetype:bitmap")}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&iiextmetadatafilter=LicenseShortName|Artist|ImageDescription|DateTimeOriginal`);
  return shaped((d?.query?.pages || []).sort((a, b) => a.index - b.index));
}
/** Every freely licensed photo used in a Wikipedia article. Chosen by editors, so usually the right thing. */
export async function pageImages(title) {
  const d = await polite("wiki", `https://en.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&origin=*&generator=images&gimlimit=60&redirects=1&titles=${encodeURIComponent(title)}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1280&iiextmetadatafilter=LicenseShortName|Artist|ImageDescription`);
  return shaped(d?.query?.pages || []);
}
function shaped(list) {
  return list.map((p) => {
    const i = p.imageinfo?.[0]; if (!i) return null;
    const m = i.extmetadata || {}, by = cleanText(m.Artist?.value || "", 60).replace(/^(Unknown author){1,2}$/i, "Unknown author");
    return { title: p.title.replace(/^File:|\.\w{3,4}$/g, "").replace(/_/g, " "), img: strip(i.thumburl || i.url), w: i.width, h: i.height, mime: i.mime, page: i.descriptionurl || "", lic: m.LicenseShortName?.value || "", by, desc: cleanText(m.ImageDescription?.value || "", 260), from: "Wikimedia Commons" };
  }).filter(Boolean);
}
export async function flickr(q, n = 10) {
  const d = await polite("flickr", `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=${n}&license=cc0,pdm,by,by-sa&source=flickr&mature=false`);
  return (d?.results || []).map((r) => ({ title: r.title || "", img: strip(r.url), w: r.width || 1024, h: r.height || 683, mime: "image/jpeg", page: r.foreign_landing_url, lic: { cc0: "CC0", pdm: "Public domain", by: `CC BY ${r.license_version || ""}`.trim(), "by-sa": `CC BY-SA ${r.license_version || ""}`.trim() }[r.license] || "", by: r.creator || "", desc: (r.tags || []).slice(0, 12).map((t) => t.name).join(" "), from: "Flickr" }));
}
export const PHOTO_HOSTS = /^(?:[a-z0-9-]+\.)?(?:wikimedia\.org|staticflickr\.com|ytimg\.com)$/;
const BAD = /\b(logo|map|flag|coat of arms|diagram|icon|screenshot|signature|seal|chart|graph|poster|cover|stamp|crest|architecture|infographic|illustration|schematic|clip ?art|slide|presentation|cartoon|diversity|word ?cloud)\b/i;
/** Drawings, diagrams and clip art look like filler under a post. Real photos only. */
export const isGraphic = (c) => !!c && (BAD.test(c.title || "") || /\b(?:diagrams?|charts?|graphs?|infographic|graphic|illustration|collage|clip ?art|icons?|logos?|schematic|screenshot|poster|presentation|abstract|word ?cloud)\b/i.test(c.what || ""));
/** Candidate photos for a few search phrases, best first: [{ img, small, page, credit, title, w, h }] */
export async function findPhotos(queries, { max = 6, pages = [], about = "" } = {}) {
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
  // From the article: what the post is about counts more than the order on the page.
  const want = keywords([about, ...qs].join(" "));
  for (const [i, l] of (await Promise.all(pages.slice(0, 2).map((t) => pageImages(t).catch(() => [])))).entries()) for (const x of l) {
    let host = ""; try { host = new URL(x.img).hostname; } catch {}
    if (!PHOTO_HOSTS.test(host) || seen.has(x.img) || !OKLIC.test(x.lic) || !/jpe?g/.test(x.mime) || BAD.test(x.title)) continue;
    if (Math.min(x.w, x.h) < 420 || Math.max(x.w, x.h) < 800 || x.w / x.h > 2.6 || x.w / x.h < 0.55) continue;
    seen.add(x.img); const hay = `${x.title} ${x.desc}`.toLowerCase(), hit = want.filter((w) => hay.includes(w.replace(/s$/, ""))).length;
    out.push({ ...x, score: 1.5 + Math.min(4, hit) * 1.3 - i + (x.w > x.h ? 0.6 : 0) });
  }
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

/**
 * Looks at the candidates and keeps only photos a person would really attach.
 * sets: [{ key, about, shows, cands }] -> { key: [cands in order of preference] } (missing or empty = no good photo)
 */
export async function choosePhotos(sets, { usage, deadline, log = () => {} }) {
  const parts = [], idx = {};
  const loaded = await Promise.all(sets.map(async (s) => ({ ...s, pics: (await Promise.all(s.cands.slice(0, 6).map((c) => politeImage(c.small).then((d) => d && { c, p: { inlineData: d } })))).filter(Boolean) })));
  for (const s of loaded) {
    if (!s.pics.length) continue;
    parts.push({ text: `POST ${s.key}: ${s.about}\nIdeal photo: ${s.shows || "the subject of the post"}` });
    s.pics.forEach((x, i) => { idx[`${s.key}#${i + 1}`] = x.c; parts.push({ text: `${s.key} photo ${i + 1} ("${x.c.title.slice(0, 90)}")` }, x.p); });
  }
  if (!parts.length) return {};
  parts.push({ text: "For each POST list the photo numbers worth using, best first. A photo is worth using only if a reader would instantly see the link to the post: the actual shop, factory, product, person or place, clear and decent quality. If the post is about a named company or product, the photo has to show that one: another company's shop, sign or product is wrong, even in the same trade. Leave out anything generic, blurry, watermarked, dominated by an unrelated stranger's face, about a different thing with the same name, or that would look silly. An empty list is a fine answer." });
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
    if (isGraphic(out[key][0])) out[key] = [];
  }
  return out;
}
