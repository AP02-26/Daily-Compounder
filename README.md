# The Daily Compounder

A daily portal for Indian business, startups and VC, private equity, high-impact policy, global news, live markets, a Consult Desk (daily case, concept and story), a VC/PE Academy, an AI-builder Skill Lab, a searchable deal tracker and an X Studio of post drafts.

## How it works (v4)

Everything runs on **Vercel**. GitHub only stores the code.

| When | What happens | AI used |
|---|---|---|
| ~6 am IST daily (Vercel Cron) | **Morning edition**: reads ~60 feeds, merges duplicates, fetches publisher synopses, then the AI editor writes the must-knows with analysis, news, VC and PE desks, AI tools, insider reads and one headline-based practice case | 3 free Gemini calls |
| Right after | **X Studio**: the planner picks ~25 different topics, the writer drafts them, a check sends weak ones back once and drops the rest | 5-6 free Gemini calls |
| **Write 10 new** button (X Studio) | Another batch on new topics, up to 8 times a day. Earlier drafts stay | 2-3 free Gemini calls |
| Whenever someone opens the site and the edition is >90 min old | **Background refresh** of news, VC and PE desks. Visitors see the current edition instantly; the page updates itself when the new one is ready (new stories marked NEW) | Gemini Flash-Lite (2 calls) |
| **Update now** button | Same refresh, on demand (at most every 12 minutes) | Flash-Lite |

Editions are saved in **Vercel Blob** (free), so the site never shows a sample or times out. Each day's final edition goes to the Archive.

**Always free.** Only `GEMINI_API_KEY` (free tier) is used. When a model's free daily allowance runs out, the next free model takes over, ending with Flash-Lite, which has a much larger allowance. Paid models are ignored even if their keys are present, unless `ALLOW_PAID_AI=yes` is also set, and X Studio never uses them at all. Tip: keep the key in a Google project **without billing**, so Google can't charge for it either.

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
- `STUDIO_PIN`: the 4-digit code that opens X Studio (only that page; the rest of the site stays open). Keep it here and never in the code, because this repo is public. To change it, edit the value and redeploy; everyone who was in is locked out. Five wrong tries block that visitor for 15 minutes. The page locks again when the tab is closed, after 20 idle minutes, or with the Lock button.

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
| Editorial rules and analysis depth | `lib/prompts.mjs` |
| X Studio: evergreen topics | `lib/xtopics.mjs` |
| X Studio: post types, how many of each, formats | `lib/xplan.mjs` (`TYPES`) |
| X Studio: voice, example posts, banned phrases, quality rules | `lib/xwrite.mjs` |
| Consult Desk concepts, stories, keywords | `public/content/consult.js` |
| Consult Desk cases and casebook page index | `public/content/cases.js` |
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
npm test            # 79 end-to-end checks with simulated news + AI
npm run dev         # http://localhost:3000 with simulated data
node test/dev-server.mjs --live   # real feeds + your GEMINI_API_KEY (basic mode without Blob)
```

## Notes
- Summaries and drafts are AI-written from headlines and short publisher synopses, in its own words, and always link to the original.
- X Studio never gives investment advice: drafts with advice-like wording, figures that aren't in their source, or invented personal stories are dropped before they reach the page.
- Consult Desk cases are original. The two casebooks are referenced by page number only; their text isn't in this repo.
- The edition day starts at 5:30 am IST (midnight UTC), just before the morning build.
- Market data is delayed and indicative. Nothing here is investment advice.
