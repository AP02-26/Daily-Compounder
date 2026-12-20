# The Daily Compounder

A daily portal for Indian business, startups and VC, private equity, high-impact policy, global news, live markets, a VC/PE Academy, an AI-builder Skill Lab and an X Studio of ready-to-edit post drafts.

## How it works (v3)

Everything runs on **Vercel**. GitHub only stores the code.

| When | What happens | AI used |
|---|---|---|
| ~6 am IST daily (Vercel Cron) | **Morning edition**: reads ~50 feeds, merges duplicates, fetches publisher synopses for the top stories, then the AI editor writes the must-knows with analysis, news, VC Desk, PE Desk, AI tools, insider reads and **33 X Studio drafts** (11 categories × 3 options, each in a different format from the 42-format library) | Gemini Flash (7 calls) or Claude if configured |
| Whenever someone opens the site and the edition is >90 min old | **Background refresh** of news, VC and PE desks. Visitors see the current edition instantly; the page updates itself when the new one is ready (new stories marked NEW) | Gemini Flash-Lite (2 calls) |
| **Update now** button | Same refresh, on demand (at most every 12 minutes) | Flash-Lite |

Editions are saved in **Vercel Blob** (free), so the site never shows a sample or times out. Each day's final edition goes to the Archive.

**Free-tier fit:** free Gemini API keys allow about 20 requests a day for each fast model (Gemini 4 Hydrogen, tried first, then Flash) and far more for Flash-Lite. The site uses about 7 of those calls (morning) plus 2 Flash-Lite calls per refresh. If a model hits its daily limit, it switches to the other one automatically; if all AI is unavailable, it still publishes rule-ranked headlines. Note: a Gemini app / Google AI Pro subscription does **not** raise API limits.

---

## Setup / upgrade (about 10 minutes)

### 1. Put the code on GitHub
Replace the old files with these. The old GitHub Actions workflow **must be deleted**, otherwise the failure emails continue:
- delete `.github/workflows/edition.yml`
- delete `api/latest.js`, `scripts/build-edition.mjs`, `lib/gemini.mjs`, `public/data/` and `test/make-sample.mjs`, `test/fixtures/` (no longer used)

### 2. Create the storage (Vercel Blob)
1. vercel.com → your **dailycompounder** project → **Storage** tab → **Create** → **Blob**.
2. Name it `compounder`, access **Private**, click **Create**, and make sure it's **connected to this project** (all environments).
3. That adds `BLOB_STORE_ID` (or `BLOB_READ_WRITE_TOKEN`) to the project automatically. You don't need to copy anything.

### 3. Check the environment variables
Project → **Settings → Environment Variables**:
- `GEMINI_API_KEY`: your key from https://aistudio.google.com (required)
- Optional `CRON_SECRET`: any random text; protects the daily schedule endpoint.
- Optional `ANTHROPIC_API_KEY`: use Claude for the morning edition (better writing for analysis and X drafts). Defaults to `claude-sonnet-5-5`; set `CLAUDE_MODEL=claude-haiku-5-5` for a much cheaper option. Refreshes during the day stay on free Gemini.
- Optional **paid Gemini for the morning edition** (e.g. Gemini 4 Neon, paid only, about $3 / $15 per million input / output tokens). In Google AI Studio create a **separate project** with billing on, make a key there, then add `GEMINI_PAID_API_KEY` = that key and `GEMINI_DEEP_MODEL` = `gemini-4-neon`. Optional `GEMINI_DEEP_THINKING` = `low` (default, cheapest), `medium` or `high`. Only the morning build uses it; daytime refreshes stay on your free key. If the paid model fails, the build falls back to the free models automatically. Keep the free and paid keys in different projects: turning on billing makes a project's usage billable.
- Optional `OPENAI_API_KEY` + `OPENAI_MODEL`: use an OpenAI model for the morning edition instead.

### 4. Redeploy
Deployments tab → ⋯ on the latest → **Redeploy** (needed after adding storage or variables). Pushing new code also redeploys.

### 5. Open the site
The first visit shows "Preparing today's edition…" for 2–4 minutes, then fills in by itself. After that, visits are instant. Check **Sources & status** (footer link) for a health checklist, which news feeds work, which AI models ran and today's AI usage.

---

## Troubleshooting
- **Sources & status** shows everything: storage connected, keys set, last build, last error, AI calls used today, failing feeds.
- **"AI summaries weren't available"**: check `GEMINI_API_KEY`, or the daily free limit was reached (resets 1:30 pm IST). The site keeps working with headlines.
- **A feed keeps failing**: edit `config/feeds.mjs` on GitHub and replace or remove it.
- **Different Gemini model**: set `GEMINI_MODEL` (and/or `GEMINI_LITE_MODEL`) in Vercel to an ID shown in AI Studio.
- **Refresh frequency**: set `AUTO_REFRESH_MINUTES` (default 90).

## Customise
| What | Where |
|---|---|
| News sources | `config/feeds.mjs` |
| Editorial rules, analysis depth, X Studio categories and voice | `lib/prompts.mjs` |
| Stories per section | `lib/edition.mjs` (`OUT`) |
| Junk filters and ranking | `lib/rank.mjs` |
| When refreshes happen | `lib/refresh.mjs` (`RULES`), `vercel.json` (cron) |
| Academy lessons | `public/content/academy.js` |
| Skill Lab guides | `public/content/skills.js` |
| X Studio playbook, hooks, checklist | `public/content/xplaybook.js` |
| The 42 post formats (why each works, how to use it, safety tag) | `public/content/xformats.js` |
| Post graphics | `public/graphics.js` |
| Look and feel | `public/styles.css` |

## Develop locally (optional, Node 20+)
```
npm install
npm test            # 40 end-to-end checks with simulated news + AI
npm run dev         # http://localhost:3000 with simulated data
node test/dev-server.mjs --live   # real feeds + your GEMINI_API_KEY (basic mode without Blob)
```

## Notes
- Summaries and drafts are AI-written from headlines and short publisher synopses, in its own words, and always link to the original.
- X Studio never gives investment advice; drafts with advice-like wording are flagged. Drafts that say "BREAKING" or "confirmed" get a check-the-source note, and journey templates are marked until you replace every [bracket] with your real details.
- The edition day starts at 5:30 am IST (midnight UTC), just before the morning build.
- Market data is delayed and indicative. Nothing here is investment advice.
