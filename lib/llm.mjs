// One function, generateJSON(), that asks an AI model for structured JSON and never hangs.
//
// tier "deep" (morning edition + X Studio):  the best free Gemini models, then Flash-Lite.
// tier "fast" (refreshes during the day):     Gemini Flash-Lite, then Flash.
//
// FREE BY DEFAULT: only the free GEMINI_API_KEY is ever used. Paid models (Claude, OpenAI, Gemini Neon) are
// ignored, even if their keys exist, unless ALLOW_PAID_AI=yes is also set. X Studio never uses them at all.
//
// Free Gemini API keys allow roughly 20 Flash requests and 500 Flash-Lite requests per day (per Google
// Cloud project). A daily Flash budget keeps us under that; if a model is out of quota we move on
// to the next one instantly instead of waiting.

const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
const env = (k, d) => (process.env[k] ?? d);

// ---------- usage accounting (persisted inside the edition so it survives between builds) ----------
export const pacificDay = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(d);
export function makeUsage(prev) {
  const day = pacificDay();
  const u = prev && prev.day === day ? { ...prev, counts: { ...prev.counts } } : { day, counts: {} };
  u.exhausted = new Set(prev && prev.day === day ? prev.exhausted || [] : []);
  u.flaky = prev && prev.day === day ? { ...prev.flaky } : {}; // models that timed out or were overloaded: { model: [times, last minute] }
  return u;
}
const minute = () => Math.floor(Date.now() / 60000);
const trouble = (u, m) => { const f = [].concat(u.flaky?.[m] || [0, 0]); return minute() - (f[1] || 0) < 180 ? f[0] : 0; };
export function usageForSave(u) {
  return { day: u.day, counts: u.counts, exhausted: [...u.exhausted], ...(Object.keys(u.flaky || {}).length ? { flaky: u.flaky } : {}) };
}
const bump = (u, m) => (u.counts[m] = (u.counts[m] || 0) + 1);

// ---------- Gemini model discovery ----------
let modelCache = null, modelCacheAt = 0;
// Used only when Google's list of models can't be read for a moment. A name that no longer exists is skipped.
const KNOWN = ["gemini-helium", "gemini-4-hydrogen", "gemini-3-flash-preview", "gemini-3.8-flash", "gemini-3.7-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"];
const ver = (n) => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
async function geminiModels(key) {
  if (modelCache && Date.now() - modelCacheAt < 6 * 36e5) return modelCache;
  let names = [];
  for (let i = 0; i < 2 && !names.length; i++) try {
    const r = await fetch(`${GEMINI}/models?pageSize=300&key=${key}`, { signal: AbortSignal.timeout(6000) });
    const d = await r.json();
    names = (d.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
      .map((m) => m.name.replace(/^models\//, ""))
      .filter((n) => /^gemini-(?:[\d.]+-)?(flash|hydrogen|helium)/.test(n) && !/(image|tts|audio|live|embedding|computer|8b|exp\b|robotics|latest|transcribe|omni)/.test(n) && !/^gemini-2/.test(n));
  } catch {}
  const found = names.length > 0; if (!found) { if (modelCache) return modelCache; names = KNOWN; }
  const sort = (a, b) => (/preview/.test(a) - /preview/.test(b)) || ver(b) - ver(a) || a.length - b.length;
  const lite = names.filter((n) => /flash-lite/.test(n)).sort(sort);
  // Helium (Dec 2026) and Hydrogen are the strongest models on the free tier; then the Flash models, newest first.
  const one = (re) => names.filter((n) => re.test(n)).sort((a, b) => a.length - b.length).slice(0, 1);
  const flash = [...one(/helium/), ...one(/hydrogen/), ...names.filter((n) => /-flash/.test(n) && !/flash-lite/.test(n)).sort(sort).slice(0, 5)];
  const out = {
    flash: (env("GEMINI_MODEL") ? [env("GEMINI_MODEL")] : []).concat(flash.length ? flash : ["gemini-flash-latest"]),
    lite: (env("GEMINI_LITE_MODEL") ? [env("GEMINI_LITE_MODEL")] : []).concat(lite.length ? lite.slice(0, 2) : ["gemini-flash-lite-latest"]),
  };
  if (!found) { out.flash.push("gemini-flash-latest"); out.lite.push("gemini-flash-lite-latest"); }
  // Only remember a successful lookup; a failed one is retried next time.
  if (found) { modelCache = out; modelCacheAt = Date.now(); }
  return out;
}

// ---------- JSON helpers ----------
function extractJSON(t) {
  try { return JSON.parse(t); } catch {}
  const s = t.indexOf("{"), e = t.lastIndexOf("}");
  if (s >= 0 && e > s) { try { return JSON.parse(t.slice(s, e + 1)); } catch {} }
  throw new Error("Model did not return valid JSON");
}
// Gemini-style schema (TYPE in caps) -> plain JSON-schema text for Claude / OpenAI prompts.
function toJsonSchema(s) {
  if (!s || typeof s !== "object") return s;
  if (Array.isArray(s)) return s.map(toJsonSchema);
  const o = {};
  for (const [k, v] of Object.entries(s)) o[k] = k === "type" && typeof v === "string" ? v.toLowerCase() : toJsonSchema(v);
  return o;
}
class ModelError extends Error {
  constructor(msg, kind) { super(msg); this.kind = kind; } // kind: quota | rate | notfound | bad | server | timeout
}

// ---------- providers ----------
async function callGemini({ key, model, system, prompt, parts: input, schema, maxTokens, temperature, timeoutMs, thinking, thinkingLevel = "low", lowRes = false }) {
  let useSchema = !!schema, useThinking = thinking;
  for (let i = 0; i < 3; i++) {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: input || [{ text: prompt }] }],
      generationConfig: {
        temperature, maxOutputTokens: maxTokens, responseMimeType: "application/json",
        ...(lowRes ? { mediaResolution: "MEDIA_RESOLUTION_LOW" } : {}),
        ...(useSchema ? { responseSchema: schema } : {}),
        ...(useThinking ? { thinkingConfig: /gemini-2/.test(model) ? { thinkingBudget: 0 } : { thinkingLevel } } : {}),
      },
    };
    let res;
    try {
      res = await fetch(`${GEMINI}/models/${model}:generateContent?key=${key}`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) { throw new ModelError(`${model} took too long to reply`, "timeout"); }
    const data = await res.json().catch(() => ({}));
    const msg = String(data?.error?.message || "").slice(0, 220);
    if (res.status === 429) {
      // Google puts the quota type in error.details (e.g. "...RequestsPerDay..." vs "...PerMinute...").
      const raw = JSON.stringify(data?.error || {});
      const daily = /PerDay|per ?day|daily/i.test(raw) && !/PerMinute|per ?minute/i.test(raw);
      const delay = Number((raw.match(/retryDelay"?\s*:\s*"?(\d+)/) || [])[1] || 0);
      const err = new ModelError(`${model}: ${daily ? "daily free limit reached" : "per-minute limit, retry shortly"} (${msg.slice(0, 120)})`, daily ? "quota" : "rate");
      err.retryAfter = delay;
      throw err;
    }
    if (res.status === 404) throw new ModelError(`${model}: not available`, "notfound");
    if (res.status >= 500) throw new ModelError(`${model}: server error ${res.status}`, "server");
    if (!res.ok) {
      if (useThinking && /think/i.test(msg)) { useThinking = false; continue; }
      if (useSchema && /schema/i.test(msg)) { useSchema = false; continue; }
      if (res.status === 400 && (useThinking || useSchema)) { useThinking = false; useSchema = false; continue; }
      if (res.status === 403 || /API key/i.test(msg)) throw new ModelError(`Gemini key problem: ${msg}`, "auth");
      throw new ModelError(`${model}: HTTP ${res.status} ${msg}`, "bad");
    }
    const parts = data?.candidates?.[0]?.content?.parts || [];
    const out = parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
    if (!out) throw new ModelError(`${model}: empty reply (${data?.candidates?.[0]?.finishReason || data?.promptFeedback?.blockReason || "unknown"})`, "bad");
    return extractJSON(out);
  }
  throw new ModelError(`${model}: request rejected`, "bad");
}

async function callClaude({ key, model, system, prompt, schema, maxTokens, temperature, timeoutMs }) {
  let res;
  try {
    res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model, max_tokens: maxTokens, temperature, system,
        messages: [{ role: "user", content: `${prompt}\n\nReply with ONLY one JSON object (no markdown fences) that follows this JSON schema:\n${JSON.stringify(toJsonSchema(schema))}` }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch { throw new ModelError(`${model} took too long to reply`, "timeout"); }
  const data = await res.json().catch(() => ({}));
  const msg = String(data?.error?.message || "").slice(0, 220);
  if (res.status === 429 || res.status === 529) throw new ModelError(`${model}: ${msg || "busy"}`, "rate");
  if (res.status === 401 || res.status === 403) throw new ModelError(`Claude key problem: ${msg}`, "auth");
  if (res.status === 404) throw new ModelError(`${model}: not available`, "notfound");
  if (!res.ok) throw new ModelError(`${model}: HTTP ${res.status} ${msg}`, res.status >= 500 ? "server" : "bad");
  const out = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return extractJSON(out);
}

async function callOpenAI({ key, model, system, prompt, schema, maxTokens, timeoutMs }) {
  let res;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model, max_completion_tokens: maxTokens, response_format: { type: "json_object" },
        messages: [{ role: "system", content: system }, { role: "user", content: `${prompt}\n\nReply with ONLY a JSON object that follows this JSON schema:\n${JSON.stringify(toJsonSchema(schema))}` }],
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch { throw new ModelError(`${model} took too long to reply`, "timeout"); }
  const data = await res.json().catch(() => ({}));
  const msg = String(data?.error?.message || "").slice(0, 220);
  if (res.status === 429) throw new ModelError(`${model}: ${msg}`, /quota|billing/i.test(msg) ? "quota" : "rate");
  if (res.status === 401) throw new ModelError(`OpenAI key problem: ${msg}`, "auth");
  if (res.status === 404) throw new ModelError(`${model}: not available`, "notfound");
  if (!res.ok) throw new ModelError(`${model}: HTTP ${res.status} ${msg}`, res.status >= 500 ? "server" : "bad");
  return extractJSON(data?.choices?.[0]?.message?.content || "");
}

// ---------- the chain ----------
const paidAllowed = () => /^(yes|true|1)$/i.test(env("ALLOW_PAID_AI", ""));
async function chainFor(tier, usage, freeOnly, opts) {
  const steps = [];
  if (!freeOnly && paidAllowed()) steps.push(...paidSteps(tier));
  steps.push(...(await freeSteps(tier, usage, opts)));
  return steps.filter((s) => !usage.exhausted.has(s.model));
}
function paidSteps(tier) {
  const steps = [];
  const deepProvider = env("DEEP_PROVIDER", "").toLowerCase() || (env("GEMINI_DEEP_MODEL") ? "gemini-paid" : env("ANTHROPIC_API_KEY") ? "claude" : env("OPENAI_API_KEY") ? "openai" : "gemini");
  // Optional paid Gemini model for the morning edition (e.g. gemini-4-neon). Use a separate billed key so refreshes stay free.
  const paidKey = env("GEMINI_PAID_API_KEY");
  if (tier === "deep" && env("GEMINI_DEEP_MODEL") && paidKey && (deepProvider === "gemini" || deepProvider === "gemini-paid"))
    steps.push({ provider: "gemini", model: env("GEMINI_DEEP_MODEL"), thinking: true, thinkingLevel: env("GEMINI_DEEP_THINKING", "low").toLowerCase(), key: paidKey, paid: true });
  if (tier === "deep" && deepProvider === "claude" && env("ANTHROPIC_API_KEY")) steps.push({ provider: "claude", model: env("CLAUDE_MODEL", "claude-sonnet-5-5") });
  if (tier === "deep" && deepProvider === "openai" && env("OPENAI_API_KEY")) steps.push({ provider: "openai", model: env("OPENAI_MODEL", "gpt-5-mini") });
  return steps;
}
async function freeSteps(tier, usage, { wide = false, start = 0, strong = false, top = false, spare = false, cap = Number(env("GEMINI_FLASH_DAILY_CAP", 15)) } = {}) {
  const gkey = env("GEMINI_API_KEY");
  if (!gkey) return [];
  const m = await geminiModels(gkey);
  // The free daily allowance (about 20) is per model, so each one gets its own budget.
  let pool = m.flash.filter((model) => (usage.counts[model] || 0) < cap && !usage.exhausted.has(model));
  // X Studio spreads parallel calls over several models, because each one has its own free allowance and per-minute limit.
  // Overloaded ones go to the back of the queue; among the older Flash models the quickest to answer is tried first.
  const shaky = (x) => (trouble(usage, x) >= 2 ? 1 : 0), old = (x) => (/helium|hydrogen/.test(x) || x === m.flash.find((y) => /-flash/.test(y)) ? 0 : /gemini-3-flash/.test(x) ? 1 : 2);
  if (wide) pool = pool.map((x, i) => ({ x, i })).sort((a, b) => shaky(a.x) - shaky(b.x) || old(a.x) - old(b.x) || a.i - b.i).map((o) => o.x);
  // Parallel calls each start on a different good model, then fall back to the best one.
  if (wide && start && pool.length > 1) { const good = pool.filter((x) => !shaky(x) && old(x) <= 1).length || 1, k = start % Math.min(4, good); if (k) pool = [pool[k], ...pool.slice(0, k), ...pool.slice(k + 1)]; }
  // top: only the best writers, in order of quality. The daily posts would rather wait an hour than be written by a weaker one.
  // (If Google ever renames or retires them, the normal order applies: nobody should wait for a model that's gone.)
  if (top && m.flash.some((x) => TOP.test(x))) pool = pool.filter((x) => TOP.test(x)).sort((a, b) => /helium/.test(b) - /helium/.test(a));
  // spare: the models the daily posts rarely need come first, so a post he asks for doesn't use up the morning's best writers.
  if (spare) { const rank = (x) => shaky(x) * 10 + (TOP.test(x) ? 2 : /gemini-3-flash/.test(x) === (spare === "quick") ? 0 : 1); pool = pool.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map((o) => o.x); }
  if (!wide && !/^explain/.test(tier)) pool = pool.slice(0, 3);
  const flash = pool.map((model) => ({ provider: "gemini", model, thinking: true }));
  const lite = m.lite.map((model) => ({ provider: "gemini", model, thinking: true }));
  if (tier === "judge") { const quick = flash.filter((f) => /gemini-3-flash/.test(f.model)), other = flash.filter((f) => !/gemini-3-flash|helium|hydrogen/.test(f.model)).slice(0, 2); return [...quick, ...other, ...(strong ? [] : lite)]; }
  if (tier === "listen") return [...lite, ...flash.filter((f) => /gemini-3-flash/.test(f.model))]; // light models hear podcasts well enough, and the better one is needed for checking posts
  // Story explainers: light models first (they have hundreds of free calls), then the older Flash models. Never the ones X Studio needs.
  // "best" turns that round, for the run that prepares a whole edition and isn't in a hurry.
  // Two stalls among the stronger models in the last hours and the run stops trying them, so a slow day at Google can't leave stories unwritten.
  if (/^explain/.test(tier)) {
    const mine = (x) => !/gemini-3-flash|helium|hydrogen/.test(x), stalls = m.flash.filter(mine).reduce((n, x) => n + trouble(usage, x), 0), other = stalls >= 2 ? [] : flash.filter((f) => mine(f.model));
    return tier === "explain-best" ? [...other.slice(0, 1), ...lite] : [...lite, ...other.slice(0, 2)];
  }
  return tier === "deep" ? (strong ? flash : [...flash, ...lite]) : [...lite, ...flash.slice(0, 1)];
}

const TOP = /helium|hydrogen/;
/** Do the best writers still have some of today's free allowance? */
export async function topLeft(usage, cap = 19) {
  const key = env("GEMINI_API_KEY"); if (!key) return false;
  const u = usage?.exhausted instanceof Set ? usage : makeUsage(usage), best = (await geminiModels(key)).flash.filter((x) => TOP.test(x));
  return !best.length || best.some((x) => !u.exhausted.has(x) && (u.counts[x] || 0) < cap);
}
/** Is any model good enough to write posts still available today? (Light models never write for X Studio.) */
export async function writersLeft(usage, cap = 19) {
  const key = env("GEMINI_API_KEY"); if (!key) return false;
  const u = usage?.exhausted instanceof Set ? usage : makeUsage(usage), m = await geminiModels(key);
  return m.flash.some((x) => /helium|hydrogen|gemini-3-flash|gemini-3\.[678]-flash/.test(x) && !u.exhausted.has(x) && (u.counts[x] || 0) < cap);
}

export function aiConfigured() {
  return !!(env("GEMINI_API_KEY") || (paidAllowed() && (env("GEMINI_PAID_API_KEY") || env("ANTHROPIC_API_KEY") || env("OPENAI_API_KEY"))));
}

/**
 * generateJSON({ tier, system, prompt, schema, deadline, usage, maxTokens })
 * Returns { json, model }. Throws only when every model in the chain failed or time ran out.
 */
export async function generateJSON({ tier = "fast", system, prompt, parts, schema, deadline = Date.now() + 120000, usage, maxTokens = 12000, temperature = 0.4, freeOnly = false, stepMs = 140000, wide = false, start = 0, thinkingLevel, lowRes = false, cap, strong = false, top = false, spare = false }) {
  usage ||= makeUsage();
  if (parts) freeOnly = true; // pictures and video go to Gemini only
  const chain = await chainFor(tier, usage, freeOnly, { wide, start, strong, top, spare, cap: cap ?? usage.cap });
  if (!chain.length) throw new Error("No AI model available (check API keys or daily limits)");
  const errors = [];
  const isLite = (st) => st.provider === "gemini" && /lite/.test(st.model);
  for (const [si, step] of chain.entries()) {
    // A slower model never uses the time a fast Flash-Lite fallback later in the chain would need (~60 s).
    const reserve = !isLite(step) && chain.slice(si + 1).some(isLite) ? (/^explain/.test(tier) ? 30000 : 60000) : 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const left = deadline - Date.now();
      if (left < 8000) { errors.push("out of time"); return Promise.reject(new Error(errors.join(" | "))); }
      const slow = wide && !isLite(step) && !/helium/.test(step.model) && si < chain.length - 1 ? 80000 : Infinity; // an overloaded model shouldn't use up everyone's time
      const timeoutMs = Math.min(left - 3000 - reserve, slow, isLite(step) ? Math.min(75000, stepMs + 15000) : stepMs);
      if (timeoutMs < 25000) { errors.push(`${step.model}: skipped to leave time for a faster model`); break; }
      try {
        bump(usage, step.model);
        const args = { system, prompt, parts, schema, maxTokens, temperature, timeoutMs, lowRes, model: step.model, thinking: step.thinking, ...(step.thinkingLevel || (thinkingLevel && !isLite(step)) ? { thinkingLevel: step.thinkingLevel || thinkingLevel } : {}) };
        const json = step.provider === "claude" ? await callClaude({ ...args, key: env("ANTHROPIC_API_KEY") })
          : step.provider === "openai" ? await callOpenAI({ ...args, key: env("OPENAI_API_KEY") })
          : await callGemini({ ...args, key: step.key || env("GEMINI_API_KEY") });
        return { json, model: step.model };
      } catch (e) {
        errors.push(e.message);
        if (e.kind === "quota") usage.exhausted.add(step.model);
        if (e.kind === "server") usage.counts[step.model] = Math.max(0, (usage.counts[step.model] || 1) - 1); // an answer of "overloaded" doesn't use up the allowance
        if (e.kind === "timeout" || e.kind === "server") (usage.flaky ||= {})[step.model] = [trouble(usage, step.model) + 1, minute()];
        (usage.trail ||= []).push(`${e.message.slice(0, 90)}`);
        // Per-minute limit: wait once (if there is time), otherwise move on.
        if (e.kind === "rate" && attempt === 0) {
          const wait = Math.min(Math.max((e.retryAfter || 20) * 1000, 5000), 40000);
          if (deadline - Date.now() > wait + 30000) { await new Promise((r) => setTimeout(r, wait)); continue; }
        }
        // "Overloaded" often passes in seconds, so the best writer gets a second chance.
        if (e.kind === "server" && attempt === 0 && top && si === 0 && deadline - Date.now() > 75000) { await new Promise((r) => setTimeout(r, Number(env("OVERLOAD_WAIT_MS", 9000)))); continue; }
        if (e.kind === "server" && attempt === 0 && !(wide && si < chain.length - 1)) { await new Promise((r) => setTimeout(r, 3000)); continue; }
        break; // quota, notfound, timeout, auth, bad -> next model
      }
    }
  }
  throw new Error(errors.slice(-3).join(" | "));
}
