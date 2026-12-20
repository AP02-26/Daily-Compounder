// Where editions live between builds: Vercel Blob (free on the Hobby plan).
// Works with both "Private" and "Public" Blob stores. Tests use an in-memory store.
import { put, get, list } from "@vercel/blob";

export const PATHS = { latest: "edition/latest.json", lock: "edition/lock.json", archive: (d) => `archive/${d}.json` };

export function storeMode() {
  if (globalThis.__DC_MEMSTORE) return "memory";
  // New stores connect with OIDC (BLOB_STORE_ID, token supplied by Vercel at runtime); older ones with a read-write token.
  if (process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN) return "blob";
  return "none";
}

let access = process.env.BLOB_ACCESS || null; // remembered after the first success
const order = () => (access ? [access, access === "public" ? "private" : "public"] : ["private", "public"]);

export async function readJSON(path) {
  const mode = storeMode();
  if (mode === "memory") { const v = globalThis.__DC_MEMSTORE.get(path); return v ? JSON.parse(v) : null; }
  if (mode === "none") return null;
  let lastErr;
  for (const a of order()) {
    try {
      const r = await get(path, { access: a, useCache: false });
      if (!r) return null;
      if (r.statusCode === 200) { access = a; return JSON.parse(await new Response(r.stream).text()); }
    } catch (e) {
      if (/not ?found/i.test(e.message)) return null;
      lastErr = e;
    }
  }
  throw lastErr || new Error("Blob read failed");
}

export async function writeJSON(path, obj) {
  const mode = storeMode();
  const body = JSON.stringify(obj);
  if (mode === "memory") { globalThis.__DC_MEMSTORE.set(path, body); return; }
  if (mode === "none") return;
  let lastErr;
  for (const a of order()) {
    try {
      await put(path, body, { access: a, addRandomSuffix: false, allowOverwrite: true, contentType: "application/json", cacheControlMaxAge: 60 });
      access = a;
      return;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("Blob write failed");
}

export async function listArchive() {
  const mode = storeMode();
  if (mode === "memory") return [...globalThis.__DC_MEMSTORE.keys()].filter((k) => k.startsWith("archive/")).map((k) => k.slice(8, 18)).sort().reverse();
  if (mode === "none") return [];
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix: "archive/", limit: 1000, cursor });
    out.push(...r.blobs.map((b) => b.pathname.slice(8, 18)));
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return [...new Set(out)].sort().reverse();
}
