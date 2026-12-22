// Where editions live between builds: Vercel Blob (free on the Hobby plan).
// Works with both "Private" and "Public" Blob stores. Tests use an in-memory store.
//
// The free plan includes 10,000 reads and 2,000 writes a month, and locks the store for 30 days if that is crossed.
// So this file is careful: reads repeated within a few seconds come from memory, finished files are cached for good,
// updates that change nothing are skipped, and everything is counted (see tally) so the site can slow down in time.
import { put, get, list, del, BlobPreconditionFailedError } from "@vercel/blob";

export const PATHS = { latest: "edition/latest.json", lock: "edition/lock.json", archive: (d) => `archive/${d}.json` };
// Test deployments share the store but write to their own folder, so they can never touch the live site's files.
const PRE = process.env.VERCEL_ENV === "preview" ? "preview/" : "";

export function storeMode() {
  if (globalThis.__DC_MEMSTORE) return "memory";
  // New stores connect with OIDC (BLOB_STORE_ID, token supplied by Vercel at runtime); older ones with a read-write token.
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  return "none";
}

// ---------- counting ----------
const OPS = { r: 0, w: 0 };
export const LIMITS = { r: 10000, w: 2000 };
/** Adds what this server has done since the last call to a saved monthly total: { m: "2026-12", r, w }. */
export function tally(prev) {
  const m = new Date().toISOString().slice(0, 7), base = prev?.m === m ? prev : { m, r: 0, w: 0 };
  const out = { m, r: base.r + OPS.r, w: base.w + OPS.w };
  OPS.r = 0; OPS.w = 0;
  return out;
}
/** 0 = plenty left this month, 1 = slow down. Compares use with where a steady month would be. */
export function tight(...totals) {
  const m = new Date().toISOString().slice(0, 7), sum = (k) => totals.reduce((a, t) => a + (t?.m === m ? t[k] : 0), 0);
  return sum("w") > LIMITS.w * 0.8 || sum("r") > LIMITS.r * 0.8;
}

// ---------- low level ----------
let access = process.env.BLOB_ACCESS || null; // remembered after the first success
const order = () => (access ? [access, access === "public" ? "private" : "public"] : ["private", "public"]);

// Compressed replies carry a weak version tag (W/"..."), but conditional writes want the strong one.
const strong = (t) => (t ? String(t).replace(/^W\//, "") : null);
// -> { body: string|null, etag }
async function fetchRaw(path, cdn) {
  if (storeMode() === "memory") { const body = globalThis.__DC_MEMSTORE.get(path) ?? null; return { body, etag: body }; }
  let lastErr;
  for (const a of order()) {
    try {
      OPS.r++;
      const r = await get(path, { access: a, useCache: cdn });
      if (!r) return { body: null, etag: null };
      if (r.statusCode === 200) { access = a; return { body: await new Response(r.stream).text(), etag: strong(r.blob?.etag) }; }
    } catch (e) {
      if (/not ?found/i.test(e.message)) return { body: null, etag: null };
      lastErr = e;
    }
  }
  throw lastErr || new Error("Blob read failed");
}
const mem = new Map(), inflight = new Map();
const keep = (path, v) => { mem.delete(path); mem.set(path, { ...v, at: Date.now() }); if (mem.size > 60) mem.delete(mem.keys().next().value); };
async function load(path, { maxAge = 0, fixed = false } = {}) {
  const c = storeMode() === "memory" ? null : mem.get(path);
  if (c && (fixed ? c.body !== null : Date.now() - c.at < maxAge)) return c;
  const k = path + (maxAge || fixed ? "" : "!");
  if (inflight.has(k)) return inflight.get(k);
  const job = (async () => {
    let v = await fetchRaw(PRE + path, fixed), own = true;
    if (PRE && v.body === null) { v = await fetchRaw(path, fixed); own = false; } // a test deployment starts from a copy of the live data
    v = { ...v, own };
    keep(path, v);
    return v;
  })().finally(() => inflight.delete(k));
  inflight.set(k, job);
  return job;
}
async function save(path, body, opts) {
  if (storeMode() === "memory") {
    const cur = globalThis.__DC_MEMSTORE.get(path) ?? null;
    if ("ifMatch" in opts && opts.ifMatch !== cur) throw new BlobPreconditionFailedError();
    globalThis.__DC_MEMSTORE.set(path, body); return;
  }
  let lastErr;
  for (const a of order()) {
    try {
      OPS.w++;
      const cond = !("ifMatch" in opts) ? { allowOverwrite: true } : opts.ifMatch ? { ifMatch: opts.ifMatch, allowOverwrite: true } : { allowOverwrite: false };
      const r = await put(PRE + path, body, { access: a, addRandomSuffix: false, contentType: "application/json", cacheControlMaxAge: opts.fixed ? 2592000 : 60, ...cond });
      access = a;
      keep(path, { body, etag: strong(r.etag), own: true });
      return;
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError || /already exists|precondition/i.test(e.message)) throw new BlobPreconditionFailedError();
      lastErr = e;
    }
  }
  throw lastErr || new Error("Blob write failed");
}

// ---------- what the rest of the site uses ----------
/** maxAge: accept a copy this server read or wrote up to that many ms ago. fixed: the file never changes once written. */
export async function readJSON(path, opts) {
  if (storeMode() === "none") return null;
  const { body } = await load(path, opts);
  return body === null ? null : JSON.parse(body);
}
export async function writeJSON(path, obj, { fixed = false } = {}) {
  if (storeMode() === "none") return;
  await save(path, JSON.stringify(obj), { fixed });
}
/**
 * Change a file safely even if two requests do it at the same moment: fn gets the current value and returns the new one.
 * If someone else saved in between, it runs again on their version. Return undefined to leave the file alone.
 */
export async function updateJSON(path, fn) {
  for (let i = 0; ; i++) {
    const cur = await load(path);
    const next = await fn(cur.body === null ? null : JSON.parse(cur.body));
    if (next === undefined) return { value: cur.body === null ? null : JSON.parse(cur.body), wrote: false };
    const body = JSON.stringify(next);
    if (body === cur.body) return { value: next, wrote: false };
    try { await save(path, body, { ifMatch: cur.own === false ? null : cur.etag }); return { value: next, wrote: true }; }
    catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) || i >= 5) throw e;
      mem.delete(path); await new Promise((r) => setTimeout(r, 150 + Math.random() * 350 * (i + 1)));
    }
  }
}
/** Deleting is free, but nothing depends on it, so problems are ignored. */
export async function removeFiles(paths) {
  if (!paths.length || storeMode() === "none") return;
  if (storeMode() === "memory") { paths.forEach((p) => globalThis.__DC_MEMSTORE.delete(p)); return; }
  await del(paths.map((p) => PRE + p)).catch(() => {});
}

export async function listArchive() {
  const mode = storeMode();
  if (mode === "memory") return [...globalThis.__DC_MEMSTORE.keys()].filter((k) => k.startsWith("archive/")).map((k) => k.slice(8, 18)).sort().reverse();
  if (mode === "none") return [];
  const out = [];
  let cursor;
  do {
    OPS.w++; // listing counts as a write on Vercel's meter
    const r = await list({ prefix: "archive/", limit: 1000, cursor });
    out.push(...r.blobs.map((b) => b.pathname.slice(8, 18)));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return [...new Set(out)].sort().reverse();
}
