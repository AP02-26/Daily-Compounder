// The library: finished, fact-checked posts written by hand, plus samples of how he writes.
// This repo is public, so they are stored encrypted (shelf.sealed.mjs). The key is SHELF_KEY, set only in Vercel.
import { createDecipheriv, createCipheriv, createHash, randomBytes } from "node:crypto";
import { gunzipSync, gzipSync } from "node:zlib";
import sealed from "./shelf.sealed.mjs";

const keyOf = (k) => createHash("sha256").update("shelf|" + k).digest();
export function seal(obj, key) {
  const iv = randomBytes(12), c = createCipheriv("aes-256-gcm", keyOf(key), iv), body = Buffer.concat([c.update(gzipSync(JSON.stringify(obj), { level: 9 })), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}
export function unseal(text, key) {
  const b = Buffer.from(text, "base64"), d = createDecipheriv("aes-256-gcm", keyOf(key), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(gunzipSync(Buffer.concat([d.update(b.subarray(28)), d.final()])).toString());
}
const EMPTY = { posts: [], own: [] };
let cache = null;
/** { posts: [...], own: [his own past posts] }. Empty if the key is missing or wrong: the rest keeps working. */
export function shelf() {
  if (globalThis.__DC_SHELF) return globalThis.__DC_SHELF;
  if (cache) return cache;
  if (!process.env.SHELF_KEY || !sealed) return EMPTY;
  try { cache = unseal(sealed, process.env.SHELF_KEY); } catch (e) { console.error("library could not be opened:", e.message); return EMPTY; }
  return cache;
}
