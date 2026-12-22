// The X Studio lock. The 4-digit code lives only in Vercel (STUDIO_PIN), never in this public repo.
//   - the server sends no drafts until the code is right, so the blurred page has nothing real behind it
//   - a correct code gives the browser tab a signed pass that expires; the code itself is never stored
//   - wrong guesses are limited, because four digits alone would be easy to guess by trying them all
import { createHash, createHmac, timingSafeEqual, randomBytes } from "node:crypto";
import { readJSON, writeJSON, storeMode } from "./store.mjs";

const PATH = "xstudio/tries.json";
export const LOCK = { perVisitor: 5, perVisitorMin: 15, everyone: 40, everyoneMin: 60, passHours: 12 };

// On the real site the page is locked even if the code hasn't been set yet (it then says how to set it).
export const lockOn = () => !!process.env.STUDIO_PIN || storeMode() === "blob";
export const lockReady = () => !!process.env.STUDIO_PIN;

const sha = (s) => createHash("sha256").update(String(s)).digest();
const devKey = randomBytes(32).toString("hex");
const key = () => sha(`studio|${process.env.BLOB_READ_WRITE_TOKEN || process.env.CRON_SECRET || process.env.GEMINI_API_KEY || devKey}|${process.env.STUDIO_PIN}`);
const sign = (exp) => createHmac("sha256", key()).update(String(exp)).digest("base64url");

export function makePass() { const exp = Date.now() + LOCK.passHours * 36e5; return `${exp}.${sign(exp)}`; }
export function passOK(req) {
  if (!lockOn()) return true;
  if (!lockReady()) return false;
  const [exp, sig] = String(req.headers?.["x-studio-pass"] || "").split(".");
  if (!sig || !(Number(exp) > Date.now())) return false;
  return timingSafeEqual(sha(sig), sha(sign(exp)));
}

// Counted in memory first (stops bursts), then in storage (survives restarts).
const mem = new Map();
const recent = (list, min) => (list || []).filter((t) => Date.now() - t < min * 6e4);
export async function unlock(req, pin) {
  if (!lockReady()) return { status: "not-set" };
  const ip = String(req.headers?.["x-forwarded-for"] || req.headers?.["x-real-ip"] || "local").split(",")[0].trim();
  const who = sha("v|" + ip).toString("hex").slice(0, 16);
  const mine = recent(mem.get(who), LOCK.perVisitorMin), all = recent(mem.get("*"), LOCK.everyoneMin);
  const wait = (l, min) => Math.max(1, Math.ceil(min - (Date.now() - l[0]) / 6e4));
  if (mine.length >= LOCK.perVisitor) return { status: "blocked", minutes: wait(mine, LOCK.perVisitorMin) };
  if (all.length >= LOCK.everyone) return { status: "blocked", minutes: wait(all, LOCK.everyoneMin) };
  // Take a slot before checking anything, so parallel guesses can't slip past the limit.
  mem.set(who, [...mine, Date.now()]); mem.set("*", [...all, Date.now()]);
  const saved = (await readJSON(PATH).catch(() => null)) || {};
  const sMine = recent(saved.by?.[who], LOCK.perVisitorMin), sAll = recent(saved.all, LOCK.everyoneMin);
  if (sMine.length >= LOCK.perVisitor) return { status: "blocked", minutes: wait(sMine, LOCK.perVisitorMin) };
  if (sAll.length >= LOCK.everyone) return { status: "blocked", minutes: wait(sAll, LOCK.everyoneMin) };
  if (timingSafeEqual(sha(pin), sha(process.env.STUDIO_PIN))) {
    mem.delete(who);
    if (sMine.length) { delete saved.by[who]; await writeJSON(PATH, { by: saved.by, all: sAll }).catch(() => {}); }
    return { status: "ok", pass: makePass() };
  }
  const by = Object.fromEntries(Object.entries(saved.by || {}).map(([k, v]) => [k, recent(v, LOCK.perVisitorMin)]).filter(([, v]) => v.length));
  by[who] = [...sMine, Date.now()];
  await writeJSON(PATH, { by, all: [...sAll, Date.now()] }).catch(() => {});
  return { status: "wrong", left: Math.max(0, LOCK.perVisitor - by[who].length) };
}
