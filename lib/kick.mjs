// Asks the live site for the next X Studio writing run in its own function call, so each run gets its own 5 minutes.
// Test deployments never do this: they would start work on the live site.
export async function kick() {
  const host = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL : null;
  if (host) await fetch(`https://${host}/api/xstudio`, { method: "POST", headers: { "content-type": "application/json" }, body: '{"action":"morning"}', signal: AbortSignal.timeout(10000) });
}
