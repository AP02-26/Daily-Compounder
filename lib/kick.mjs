// Asks the live site to start background work (X Studio writing, story explainers) in its own function call, so each run gets its own 5 minutes.
// Test deployments never do this: they would start work on the live site.
export async function kick(path = "/api/xstudio", action = "morning") {
  const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL : null;
  if (host) await fetch(`https://${host}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action }), signal: AbortSignal.timeout(10000) });
}
