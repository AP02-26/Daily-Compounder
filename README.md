# The Daily Compounder

A daily portal for Indian business, startups and VC, private equity, high-impact policy, global news, live markets, a Consult Desk (daily case, concept and story), a VC/PE Academy, an AI-builder Skill Lab, a searchable deal tracker and an X Studio that writes finished posts.

## How it works (v5)

Everything runs on **Vercel**. GitHub only stores the code.

| When | What happens | AI used |
|---|---|---|
| ~6 am IST daily (Vercel Cron) | **Morning edition**: reads over 40 feeds, merges duplicates, fetches publisher synopses, then the AI editor writes the must-knows with analysis, news, VC and PE desks, AI tools, insider reads and one headline-based practice case | 3 free Gemini calls |
| Right after | **X Studio**, in 4 separate runs so one slow model can't sink the day: (1) find ideas in today's news and moments in new podcast episodes, (2-4) about 36 posts on different topics | about 20 free Gemini calls |
| About once an hour, 6:50 am to 10 pm IST | **Finish today's X posts**: the daily posts are written only by the best free models. If those are overloaded or used up for the day, the run waits and this check picks it up later. After about 4:30 pm a weaker model may write instead, with the same strict checks. If everything is done, nothing happens | 0 when done |
| **Write 12 more** (X Studio) | Another batch on new topics, up to 8 times a day. Earlier posts stay | 3-6 free Gemini calls |
| **Write about this** (X Studio) | Type a topic, paste an article link or a YouTube link. Two versions with sources in about a minute, up to 15 a day | 2-4 free Gemini calls |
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
- `SHELF_KEY`: opens the library of ready posts (`lib/shelf.sealed.mjs`, encrypted because this repo is public). Don't delete it: without the key the library can't be read.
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
| X Studio: topic bank | `lib/xseeds.mjs` |
| X Studio: the five learning lists (91 ideas, 3 angles each) | `lib/xlist.mjs` |
| X Studio: learning from what he really posts | `lib/xlearn.mjs` |
| X Studio: post types and how many of each | `lib/xplan.mjs` (`TYPES`, `MORNING`, `REFRESH`) |
| X Studio: voice, banned phrases, quality checks | `lib/xwrite.mjs` |
| X Studio: podcasts it listens to | `config/podcasts.mjs` |
| X Studio: blogs it looks topics up on | `lib/essays.mjs` |
| X Studio: datasets behind the charts (World Bank) | `lib/xdatasets.mjs` |
| X Studio: how often he can refresh or ask | `lib/xstudio.mjs` (`XRULES`) |
| Consult Desk concepts, stories, keywords | `public/content/consult.js` |
| Consult Desk cases and casebook page index | `public/content/cases.js` |
| Stories per section | `lib/edition.mjs` (`OUT`) |
| Junk filters and ranking | `lib/rank.mjs` |
| When refreshes happen | `lib/refresh.mjs` (`RULES`), `vercel.json` (cron) |
| Academy lessons | `public/content/academy.js` |
| Skill Lab guides | `public/content/skills.js` |
| X Studio playbook, hooks, checklist | `public/content/xplaybook.js` |
| The 42 post formats (why each works, how to use it, safety tag) | `public/content/xformats.js` |
| Charts and hand-drawn sketches | `public/postart.js` |
| Look and feel | `public/styles.css` |

## Develop locally (optional, Node 20+)
```
npm install
npm test            # 192 end-to-end checks with simulated news + AI
npm run dev         # http://localhost:3000 with simulated data
node test/dev-server.mjs --live   # real feeds + your GEMINI_API_KEY (basic mode without Blob)
```

## Notes
- "Post this on X" under an explainer (`lib/xstory.mjs`, action `story` in `api/xstudio.js`): finds several angles with their second- and third-order consequences, has a sceptic attack them, researches the one that survives, then two models write and every sentence is checked against the sources. Short (1 post and a 2-part version) or a 5 to 7 part thread. Needs the X Studio code.
- Every headline opens an explainer (`lib/story.mjs`, `api/story.js`, `public/reader.js`): what happened, earlier vs now, who it affects, so what. After each news build a background run writes the missing ones; a click on one that isn't ready writes it on the spot. Each is saved once in `stories/<day>.json`. Figures that aren't in the article are removed by code. It only uses free models that X Studio doesn't need.
- Summaries and drafts are AI-written from headlines and short publisher synopses, in its own words, and always link to the original.
- **How an X post is made:** (1) facts first: Wikipedia, good blogs with an open search feed, the article itself, World Bank data; each fact keeps its source. (2) The best free model writes, with finished posts as the standard. (3) Code checks length, every sum, every figure, quotes, robotic phrasing and advice-like wording. (4) A second model reads each post as a stranger and scores it. (5) Weak ones are rewritten once, and whatever still fails is dropped. Flash-Lite never writes posts.
- X Studio learns by comparing each draft with what he really posted. It gets his version when he edits a post on the page, answers "Did you change it before posting?", or copies his whole X page into "Catch up from X". The site never reads X by itself: X only allows that through its paid API. Rules need proof from a real edit, can be switched off, and live in private storage (`xstudio/learn.json`), not in this repo.
- Eight posts a day come from the learning lists, at least one from each. An idea comes back after 9 days or more (14 if posted), with an angle that hasn't been used.
- X Studio never gives investment advice, never writes about anyone's private life, and never invents things that happened to the author.
- **Podcast clips:** YouTube's public feeds list new episodes; Gemini listens to one chapter and returns the exact seconds and words. Nothing is downloaded: the clip is recorded by hand from the link.
- **Photos** come from Wikimedia Commons, Wikipedia articles and Flickr, only under licences that allow reuse; the credit line is shown under the post. The handwriting font (Kalam) is under the SIL Open Font License.
- **Free storage limit:** Vercel's free Blob plan allows 10,000 reads and 2,000 writes a month and pauses the store for 30 days when that's crossed. The site counts its own use (see Sources & status) and slows itself down at 80%.
- When the best free models are used up, X Studio waits for the 1:30 pm reset and then writes the rest of the day's posts.
- Consult Desk cases are original. The two casebooks are referenced by page number only; their text isn't in this repo.
- The edition day starts at 5:30 am IST (midnight UTC), just before the morning build.
- Market data is delayed and indicative. Nothing here is investment advice.
