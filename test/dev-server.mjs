// Local preview: serves public/ and runs api/*.js like Vercel does.
// `npm run dev` uses simulated news + AI (test/mock.mjs). `node test/dev-server.mjs --live` uses real services
// (set GEMINI_API_KEY; without BLOB_READ_WRITE_TOKEN it runs in basic mode).
import http from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const live = process.argv.includes("--live");
if (!live) { process.env.GEMINI_API_KEY ||= "test-key"; await import("./mock.mjs"); }
const PORT = Number(process.env.PORT || 3000);
const ROOT = new URL("../public/", import.meta.url).pathname;
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json" };

http.createServer(async (req, res) => {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(o)); return res; };
  res.send = (b) => { res.end(b); return res; };
  const path = req.url.split("?")[0];
  try {
    if (path.startsWith("/api/")) {
      const mod = await import(`../api/${path.slice(5).replace(/[^a-z]/g, "")}.js`);
      return await mod.default(req, res);
    }
    const file = normalize(join(ROOT, path === "/" ? "index.html" : path));
    if (!file.startsWith(ROOT)) return res.status(403).end();
    const body = await readFile(file);
    res.setHeader("Content-Type", TYPES[extname(file)] || "application/octet-stream");
    res.end(body);
  } catch (e) {
    if (!res.headersSent) res.status(e.code === "ENOENT" ? 404 : 500).end(String(e.message));
  }
}).listen(PORT, () => console.log(`Daily Compounder dev server on http://localhost:${PORT} (${live ? "LIVE services" : "simulated data"})`));
