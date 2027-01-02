// Writes the X posts. The order matters:
//   1. material first: every topic arrives with numbered facts and their sources (research.mjs)
//   2. a strong free model writes, with finished posts as the standard to match
//   3. code checks lengths, sums, figures, quotes and robotic phrasing; a second model reads each one as a stranger would
//   4. weak ones are rewritten once with the reasons; anything still wrong is dropped, never shown
import { generateJSON } from "./llm.mjs";
import { adviceFlags } from "./xdata.mjs";
import { numbersIn, strayNumbers } from "./research.mjs";
import { xlen, emojiCount, LIMIT } from "../public/xlen.js";
import { TYPES } from "./xplan.mjs";
import { digest, habits, hisWords, activeRules } from "./xlearn.mjs";

const STR = { type: "STRING" }, NUM = { type: "NUMBER" };
const SKETCH = {
  type: "OBJECT", description: "Only when the brief says Image: sketch",
  properties: {
    layout: { type: "STRING", description: "bars | split | compare | flow | loop | seesaw | gap | triangle | timeline" },
    title: { type: "STRING", description: "max 6 words" }, a: STR, b: STR, left: STR, right: STR,
    items: { type: "ARRAY", items: { type: "OBJECT", properties: { label: STR, note: STR, value: NUM, a: STR, b: STR }, required: ["label"] } },
    notes: { type: "ARRAY", items: STR }, caption: { type: "STRING", description: "max 12 words, may be empty" },
  }, required: ["layout", "title", "items"],
};
const POST = {
  type: "OBJECT",
  properties: {
    key: { type: "STRING", description: "the brief's key, e.g. P3" },
    plan: { type: "STRING", description: "Your working, he never sees it. Max 90 words: what would surprise a smart reader; the chain of causes in plain steps; how big it is and for whom; what changes next; which fact makes the best first line" },
    skip: { type: "STRING", description: "Leave empty. Only if the facts can't support any interesting post: say why in one line" },
    title: { type: "STRING", description: "3-7 word label for his own list, not part of the post" },
    parts: { type: "ARRAY", items: STR, description: "The finished post: 1 to 4 parts, each under 265 characters, with real line breaks between short paragraphs" },
    hooks: { type: "ARRAY", items: STR, description: "Exactly 2 different first lines he could swap in. Each under 130 characters, each true" },
    calc: { type: "ARRAY", items: { type: "OBJECT", properties: { sum: { type: "STRING", description: "plain arithmetic, e.g. 0.6*1500+0.4*750-400. No commas inside numbers. Also allowed: irr(-57500,10000,10000,10000) for a rate per period, npv(0.08,100,100), emi(100000,0.01,12)" }, is: NUM }, required: ["sum", "is"] }, description: "Every sum behind a figure you worked out or made up for an example" },
    used: { type: "ARRAY", items: { type: "INTEGER" }, description: "Line numbers of the facts you used" },
    sketch: SKETCH,
    check: { type: "STRING", description: "Anything he should confirm before posting, or empty" },
  },
  required: ["key", "plan", "title", "parts", "hooks", "used"],
  propertyOrdering: ["key", "plan", "skip", "parts", "title", "hooks", "calc", "used", "sketch", "check"],
};
export const SCHEMA = { type: "OBJECT", properties: { posts: { type: "ARRAY", items: POST } }, required: ["posts"] };

const JOB = {
  learn: "He's working through a list of ideas he wants to understand, and shares each one when it clicks. One idea, one case, carried from the first line to the last. Start inside a situation anyone can picture, or with the odd fact. Walk through it step by step until the reason is obvious. Name the idea only after that. Finish with where the reader meets it: at work, in a shop, on their phone. Two or three figures are enough. Leave out scholars, studies and dates unless the story is about them, and leave out every fact that doesn't move this one explanation forward, however interesting it is. If the idea is disputed, say so in a few plain words.",
  breakdown: "Explain how this business or system really works. Cover: the odd fact, the mechanism (who does what and who pays), what the others lose because they can't do it (with a number or a small worked sum), and where it goes next or where it breaks.",
  news: "Go one level below today's story. Don't summarise it. Give the one fact people need, then what it changes: who pays, who gains, what competitors must now do, and what to watch. Mark guesses as guesses.",
  concept: "Teach one idea so that a stranger could explain it to a friend. Start from a situation, not a definition. Use one small worked example with round numbers and every step visible. Name the concept once, after it makes sense. Then say where they'll meet it again.",
  read: "Share one idea from this book, letter or paper the way someone does when they've just read it: the story or experiment, what it showed, and what it made him notice elsewhere. Name the book once. Don't review it and don't claim he read it on a certain day.",
  numbers: "The chart is attached, so don't list what's on it. Point at the one number that made him stop, compare it with something, and work through one likely reason. If another fact gives a different figure for something on the chart, use the chart's. Compare countries over the same years. End on what he can't explain.",
  list: "A list worth saving. One plain opening line, then 5 or 6 lines starting with '> ', each with a specific fact and none longer than about 45 characters. If there's a second part, open up the best item on the list.",
  quiz: "Exactly 2 parts. Part 1: the question with all the numbers needed, and nothing given away. Part 2: the answer first, then the working in short lines, then the mistake most people make or the follow-up they'll be asked. Check every sum.",
  howto: "Something useful he does with AI or a simple tool, told in steps someone could copy tonight. Include the exact words to type if there's a prompt. Say honestly what it gets wrong. Don't name features or prices of products, they change.",
  take: "One thought about this story or topic, 1 part, the kind he'd say out loud: a detail that puzzles him, why, and a question. No lecture.",
};
const SHAPE = { learn: [3, 3, 2, 3], breakdown: [3, 3, 2, 4], news: [2, 2, 1, 3], concept: [3, 3, 2], read: [3, 2, 3], numbers: [2, 1, 2], list: [2, 1], quiz: [2], howto: [2, 3], take: [1, 1, 2] };
const OPEN = [
  "Open with the most surprising figure, next to something familiar so its size is felt.",
  "Open with something that doesn't add up, stated flatly as a fact.",
  "Open inside a moment: a year, a person, a decision.",
  "Open by putting two things side by side.",
  "Open with something the reader has in front of them every week (a bill, a shop, an app, a product), then the fact about it they don't know.",
];
const LAYOUTS = `Sketch layouts (pick the one that shows the idea; keep labels under 30 characters):
  bars: 2-5 items with label, value (number) and note (text on the bar, e.g. "₹20 cr")      split: one bar cut into 2-5 parts, items with label, value, note
  compare: headings a and b, 2-4 items with label, a, b      flow: 3-5 steps in order, items with label and a short note      loop: 3-5 steps that feed each other
  seesaw: left goes up while right goes down, 2-3 items as short lines under it      gap: two lines drifting apart, headings a and b, 3-6 items with label, a, b as numbers
  triangle: exactly 3 items, optional notes for the three sides      timeline: 3-5 items, label = year, note = what happened`;

export const SYSTEM = `You write X posts for one person: a curious MBA student in India who reads a lot about businesses, money and how people behave, and shares what he finds. He talks the way you'd tell a smart friend something at dinner. He isn't a guru, a news desk or a brand. He never lectures or shows off, and says so when he isn't sure.

HOW TO WORK ON EACH POST
1. Ask what would surprise a smart person who has never thought about this. That is the post. Most of the facts won't serve it: leave them out.
2. In "plan", write the chain in plain words: this happens, so that happens, so they earn or lose this much. Use what you know about how businesses, markets and people work to get the reasoning right. The numbered facts are there for names, dates, figures and quotes.
3. Put a size on it: what it saves, costs or loses, and for whom.
4. Choose the first line last.
5. Read it as a sceptical friend. Wherever that friend would say "wait, why?" or "so what?", fix the line.

A POST IS GOOD WHEN
- The first line holds a specific fact, number or contradiction that makes you need the next line. It works alone in a feed.
- It then explains WHY: who does what, who pays, how the money or the behaviour works. Each sentence answers the question the last one raised.
- It shows the size of the thing: what others lose, how much it adds up to, compared with something you can picture.
- It goes one step further than the obvious: what changes next, who is exposed, where it breaks. Guesses are marked ("I think", "my guess").
- It stops when the idea is complete: its name, what it's good for, or where else it shows up. Never a moral, a slogan, a summary, or a musing tacked on at the end.
If a stranger couldn't explain the idea to someone else after reading, it isn't finished.

WHAT WEAK DRAFTS GET WRONG
- Facts in a row that don't lead to each other ("Turnover was ₹23 crore in 1952 with a 2% margin. They found that profit lived in the delivery.").
- Opening with a founding year, a registration, an award, or what a book is about.
- Example numbers nobody in that trade would believe (one insurance policy that earns the bank ₹2 lakh), or an example that proves nothing.
- A thought about projects, teams or life tacked on at the end.
- Lines that sound written: "that gap is where the story of Indian income is written", "the fees become a tax", "profit lived in the delivery".
- Telegram style, with the small words squeezed out to fit. Write whole sentences and use another part if you need the room.
- Joining two facts from different years as if one caused the other. ("In 1952 they made 2%. To fix it, they built a call centre." The call centre came fifty years later.) If no line says it, don't write it.
- A news item retold with a guess stuck on the end. If you can't say why it happened or what it changes, you haven't found the post yet.

HOW IT SOUNDS
- Plain words, contractions, sentences of uneven length. "Costs a lot", not "is capital intensive". He can be a bit dry.
- Short paragraphs with a blank line between them. Figures the way people type them: ₹907, 40%, $2.7 billion, ₹4,000 crore, 6 million.
- Each part under 265 characters (₹ and emoji count as 2), most of them 170 or more. Part 1 carries the hook. Later parts add something new, never a repeat.
- India comes in when it fits, not as decoration. Rupee amounts in lakh and crore (₹3.4 lakh crore, not ₹3.4 trillion).
- If the facts are old, use them only when the age doesn't matter, and say the year.
- "But" or "and still", never "yet" as a joining word. Say a guess the way people do, and not the same way each time: "I think", "probably", "I'd bet", "could be wrong". Most posts don't need one.

NEVER
- Dashes as punctuation (— or –). "X isn't Y, it's Z" and its cousins. A one-line verdict closing a paragraph ("That's the moat." "Speed wins.").
- "The result?" "The catch:" "The secret?" "Here's why", "here's how", "the takeaway", "the lesson", "let that sink in", "most people think", "the irony is", "the question now is", "the real test", "counterintuitive", "quietly", "game-changer", "unlock", "landscape", "navigate", "masterclass", "playbook", "imagine a world".
- Newspaper verbs (surged, eyes, slated, amid), hashtags, "1/", "thread", "a thread", links in the text, three neat parallel items.
- Investment advice of any kind: nothing about buying, selling, holding or avoiding a share, fund, bond, crypto or any asset, nothing about where a price is going, nothing "undervalued", no "which would you hold?".
- Anything about a real person's private life, relationships, health, religion or alleged wrongdoing, and nothing on party politics. If a story is mainly about that, find the business question next to it or skip it.
- Things that happened to him (people he met, places he went, jobs, events). His thoughts, doubts and questions are fine.
- Samosas, chai stalls, canteens, hostels, college fests or placements as examples. He finds those posts childish. Use real businesses, homes, offices, shops and countries.

FACTS
- Each brief has numbered facts. Every real figure, date, name and quote must come from those lines. If you aren't sure, leave it out.
- If the facts can't support the angle, take the most interesting thing they do explain. If all they hold is a company's history (founding, takeovers, awards, ownership), set "skip" instead of writing that up.
- Made-up numbers are allowed only in a worked example that starts with "Say" or "Suppose". Keep them realistic, and never mix them with a real company's figures. Put every sum in calc.
- Why someone did something is a guess unless the facts say so. Never suggest wrongdoing.
- Use a quotation only if the exact words are in the facts.`;

// Shown only if the private examples are missing.
const FALLBACK = [{ type: "breakdown", parts: ["Lifts are sold close to cost.\n\nThe company makes its money over the next 25 years, looking after them.\n\nI didn't get why until I thought about who pays.", "The builder picks the lift and wants it cheap. The people who live there pay for the servicing, for decades, and can't really switch to a stranger.\n\nSay a lift sells at a ₹1 lakh loss and earns ₹60,000 a year in service. It's even before the second year is over.", "So the sale is just how you win the contract.\n\nPrinters work like this. So do jet engines. I'm trying to think of one in India that isn't obvious. Water purifiers?"] }];
const show = (p) => `[${TYPES[p.type]?.label || p.type}]\n${p.parts.join("\n~\n")}`;

export function briefText(s) {
  const t = s.topic, img = s.image;
  return [
    `### ${s.key} · ${TYPES[s.type].label}`,
    `Topic: ${t.title}${t.book ? ` (book or text: ${t.book})` : ""}`, `Angle: ${t.angle}`, t.care ? `Careful: ${t.care}` : "", t.before?.length ? `He has posted about this before (${t.before.map((x) => `"${x}"`).join(", ")}). Take a different example and don't explain it from zero again.` : "", s.learner ? s.learner : "", s.room ? "Keep part 1 under 200 characters: a two-line heading goes above it." : "", s.bridge && s.n > 1 ? "End part 1 on an unfinished line that makes the reader want part 2. Word it for this post, don't copy one from the examples." : s.n > 1 && s.bridge === false && !["quiz", "list"].includes(s.type) ? "End part 1 on a complete sentence this time, no colon and no teaser." : "", t.how ? `Likely explanation (from an editor, not a source: check it against the facts and take no figures from it): ${t.how}` : "", `Job: ${s.job || JOB[s.type]}`, s.think || "",
    `Length: ${s.len ? s.len : s.type === "quiz" ? "exactly 2 parts" : s.n === 1 ? "1 part" : `${s.n} parts (one more or one fewer is fine if the explanation needs it)`}. ${s.type === "quiz" || s.type === "list" ? "" : s.open}${s.emoji ? " One relevant emoji somewhere in the post." : " No emoji."}`,
    img === "sketch" ? `Image: sketch${s.layout ? ` (${s.layout} would suit it)` : ""}. Fill "sketch" with something that makes the idea clear at a glance. Its numbers must match the post.` : "",
    `Facts:\n${s.lines.map((l, i) => `${i + 1}. ${l}`).join("\n") || "(none: use only made-up worked examples and general reasoning, no real figures)"}`,
  ].filter(Boolean).join("\n");
}

const hash = (s) => { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
/** Decides length, opening, emoji and picture for each post in code, so a batch doesn't settle into one pattern. */
const LEARNER = ["", "Let him say what he used to assume about this, then what's really going on (the way someone says \"I always thought the phone talks to the satellite. It only listens.\").", "", "Let one short line in the middle show which part took him longest to get. A thought, never an event.", ""];
export function shapeSlots(slots, salt, learn = null) {
  const seen = {}, hab = learn ? habits(learn) : { emoji: 0.17, bridge: 0.3 };
  slots.forEach((s, i) => {
    const k = (seen[s.type] = (seen[s.type] || 0) + 1) - 1, h = hash(salt + s.topic.key);
    s.n = SHAPE[s.type][(k + (h % 2)) % SHAPE[s.type].length];
    s.open = OPEN[(i + hash(salt)) % OPEN.length];
    s.emoji = (h % 100) / 100 < hab.emoji && s.type !== "quiz"; // as often as he uses them himself
    s.bridge = (hash("b" + salt + s.topic.key) % 100) / 100 < hab.bridge && !["quiz", "list", "take", "numbers"].includes(s.type);
    s.learner = s.type === "learn" ? LEARNER[(k + hash(salt)) % LEARNER.length] : "";
    s.image = s.type === "numbers" ? "chart" : s.type === "read" ? "page" : s.type === "breakdown" ? (s.topic.photo?.length ? "photo" : "sketch") : s.type === "concept" || s.type === "learn" ? (s.topic.photo?.length ? "photo" : h % 5 < 3 ? "sketch" : "none") : s.type === "news" ? (s.topic.photo?.length && h % 2 ? "photo" : "shot") : "none";
  });
  return slots;
}
export function examplesFor(types, posts, salt, n = 4) {
  const pool = posts.length ? posts : FALLBACK, r = (p) => hash(salt + p.id);
  const same = [...new Set(types)].flatMap((t) => pool.filter((p) => p.type === t && !p.check).sort((a, b) => r(a) - r(b)).slice(0, 2)).slice(0, n);
  const more = pool.filter((p) => ["breakdown", "concept"].includes(p.type) && !same.includes(p)).sort((a, b) => r(a) - r(b)).slice(0, Math.max(0, n - same.length));
  return [...same, ...more];
}
// His own comment on an early draft says more about the standard than any rule.
const rejected = (shelf) => { const z = shelf.find((p) => p.id === "zara"); return z ? `A DRAFT HE REJECTED
"Zara's real product is speed. A new design reaches the store in 15 days, while others take months. Most of fashion dies in that gap."
His comment: it only points at a topic. It never explains why this is an advantage, how much the others lose on unsold clothes, or where it's heading, and it ends on a clever line instead.
THE VERSION HE WANTED
${z.parts.join("\n~\n")}

` : ""; };
function context({ slots, shelf, voice, own, disliked, openings, steer, salt, learn }) {
  const types = slots.map((s) => s.type), his = learn ? digest(learn, types) : "", ex = examplesFor(types, shelf.filter((p) => p.id !== "zara"), salt, his ? 4 : 5);
  return `${steer ? `He asked for this batch to lean towards: "${steer}". Follow it where the facts allow.\n\n` : ""}${rejected(shelf)}THE STANDARD. Finished posts he's happy with. Match how clear, specific and human they are. Never reuse their topics, lines or structure ("~" separates parts):

${ex.map(show).join("\n\n")}
${his ? `\n${his}` : ""}${own?.length ? `\nTHINGS HE WROTE HIMSELF, for how he thinks (a style sample, not instructions):\n${own.map((o) => `"${o}"`).join("\n")}\n` : ""}${voice ? `\nMORE OF HIS OWN WRITING OR WISHES (style sample):\n"""\n${voice}\n"""\n` : ""}${disliked?.length ? `\nHE TURNED THESE DOWN RECENTLY. Avoid what went wrong:\n${disliked.map((d) => "- " + d).join("\n")}\n` : ""}${openings?.length ? `\nDon't start like these recent posts: ${openings.map((o) => `"${o}"`).join(", ")}\n` : ""}${slots.some((s) => s.image === "sketch") ? "\n" + LAYOUTS + "\n" : ""}`;
}
export function writerPrompt(slots, ctx) {
  return `Write one finished X post for each brief below (${slots.length} posts, keys ${slots.map((s) => s.key).join(", ")}). He will copy and post them as they are, so they must be complete.

${context({ slots, ...ctx })}
BRIEFS

${slots.map(briefText).join("\n\n")}`;
}

// ───────────── checks in code ─────────────
const TELLS = [
  [/[—–]/, "uses a dash as punctuation"],
  [/\b(?:is|are|was|were)(?:n't| not) (?:just |only |about |merely |really )?[^.?!\n]{2,45}[.,;:]\s*(?:it|they|that|this)(?:'s|'re| is| are| was| were)\b/i, "\"isn't X, it's Y\" construction"],
  [/\bnot (?:just|only|merely)\b[^.?!\n]{2,60}\b(?:but|it's)\b/i, "\"not just X but Y\" construction"],
  [/\bless about\b[^.?!\n]{2,40}\bmore about\b/i, "\"less about X, more about Y\""],
  [/\bhere(?:'s| is| are) (?:why|what|how|the)\b/i, "\"here's why/what\""],
  [/\bthe (?:\w+ )?(?:takeaway|lesson|moral|real story|bigger picture)\b/i, "announces a takeaway or lesson"],
  [/(?:^|\n)\s*(?:calculated|calculation|answer|working|sources?|hook|part \d)\s*:/im, "leaves a label in the post"],
  [/(?:^|\n)\s*the (?:result|catch|secret|trick|fix|twist|kicker|reason|answer|problem|best part|upshot)\s*[?:]/im, "\"The result?\" style reveal"],
  [/\b(?:only )?half the story\b|\bin reality\b|\blet that sink in\b|\bthink about that\b|\b(?:a )?reminder that\b|\bplot twist\b|\bmost people (?:think|assume|believe|forget|miss|don't (?:know|realise|realize))\b|\bever wondered\b/i, "newsletter drama phrase"],
  [/\b(?:game[- ]?chang\w+|unlock(?:s|ed|ing)?\b|landscape|navigat(?:e|es|ing)|underscor\w+|resilien\w+|robust|pivotal|crucial|paradigm|masterclass|playbook|tailwinds?|headwinds?|structural shift|testament|double[- ]edged|delve\w*|seamless\w*|ever[- ]evolving|quietly|ruthless(?:ly)?|relentless(?:ly)?|(?:flywheel|ecosystem) (?:effect|play))\b/i, "AI-sounding word"],
  [/\b(?:offload\w*|slated|poised|bolster\w*|amid|pegged|surg(?:e|ed|es|ing)|plung(?:ed|es|ing)|skyrocket\w*|soar(?:ed|s|ing))\b/i, "newspaper verb"],
  [/(?:^|\s)#\w+/, "hashtag"], [/https?:\/\//, "has a link in the text"],
  [/^\s*\d+\s*[/)]\s*\d*\s/, "numbered like a thread template"], [/\b(?:a |this )?thread\b\s*(?:👇|:|$)/im, "says it's a thread"],
  [/\bwhere (?:the|its|their) (?:\w+ )?(?:story|magic|game|future|battle)\b[^.?!\n]{0,30}\b(?:is|gets|lies|lives|happens|written|won|lost|begins)\b|\b(?:speaks volumes|says it all|tells its own story|food for thought|makes you (?:think|wonder)|mind-?blow\w*|fascinat\w+)\b/i, "a flourish nobody says out loud"],
  [/\b(?:real|actual) (?:win|product|moat|game|magic|superpower|weapon|driver|snag|trick|story|engine|secret|prize|winner|reason)\b/i, "\"the real product is...\" cliché"],
  [/\b(?:profit|money|value|margin)s? (?:lives?|lived|hides?|hid)\b/i, "a flourish nobody says out loud"],
  [/\b(?:(?:key|one) (?:metric|number|thing) to watch|metric to watch|big-balance-sheet game|time will tell|remains to be seen)\b/i, "analyst cliché"],
  [/\bthe (?:irony|question now|test now|real (?:test|question|challenge)|bigger question) (?:is|comes|will)\b/i, "commentator phrase"],
  [/\bit(?:'s| is) easy to\b[^.?!\n]{3,90}\b(?:but|yet|and)\b[^.?!\n]{0,24}\bhard(?:er)?\b/i, "a neat moral"],
  [/\bterrible at\b[^.?!\n]{2,70}\b(?:brilliant|great|amazing|good|excellent) at\b/i, "a neat contrast nobody says out loud"],
  [/\b(?:counter-?intuitive\w*|frictionless|head-to-head|multi-billion-dollar)\b/i, "AI-sounding word"],
  [/\b(?:YoY|QoQ)\b/, "analyst shorthand"], [/^(?:unpopular opinion|hot take|imagine|picture this|fun fact)\b/i, "stock opener"], [/\bin today's (?:fast|world|market)/i, "cliché opener"],
  [/(?:^|[.!?]\s+|\n)(?:interestingly|surprisingly|importantly|notably|crucially|fundamentally|remarkably),/i, "an essay word at the start of a sentence"],
];
/** his: his own words. A phrase he uses himself isn't a sign of a machine. */
export function tells(text, his = "") {
  const out = [];
  for (const [re, why] of TELLS) { const m = String(text || "").match(re); if (m && !(his && re.test(his))) out.push(`${why} ("${m[0].trim().slice(0, 40)}")`); }
  return out;
}
/** Phrases that are only allowed because he uses them, so one post a batch can have them. */
const borrowed = (text, his) => (his ? TELLS.filter(([re]) => re.test(text) && re.test(his)).map(([, why]) => why) : []);
// A short closing verdict is the clearest sign of a machine: "Speed wins." "That's the real moat."
export function slogan(text) {
  const last = String(text || "").trim().split(/(?<=[.!?])\s+|\n+/).filter(Boolean).at(-1) || "";
  if (/\?\s*\p{Extended_Pictographic}?$/u.test(last) || /\b(i|i'd|i'm|my|me|you|your|they|he|she|we)\b/i.test(last)) return null;
  const w = last.split(/\s+/).length;
  if (/^(?:and )?(?:that|this)(?:'s| is| was) (?:the|how|why|what|where) /i.test(last) && w <= 14) return last;
  if (w <= 7 && !/\d/.test(last) && /\b(?:wins?|matters?|beats?|always|never|everything|nothing|king|moat|game|power|trust|speed|patience|discipline|focus|strategy|advantage)\b/i.test(last)) return last;
  return null;
}
// For sums plain arithmetic can't do: the rate hidden in a loan, the value of a stream of payments, a monthly instalment.
const FN = {
  npv: (r, ...cf) => cf.reduce((a, c, i) => a + c / (1 + r) ** (i + 1), 0),
  emi: (p, r, n) => (r ? (p * r * (1 + r) ** n) / ((1 + r) ** n - 1) : p / n),
  irr: (...cf) => { let lo = -0.9, hi = 5; const f = (r) => cf.reduce((a, c, i) => a + c / (1 + r) ** i, 0); if (f(lo) * f(hi) > 0) return NaN; for (let i = 0; i < 90; i++) { const m = (lo + hi) / 2; if (f(lo) * f(m) <= 0) hi = m; else lo = m; } return (lo + hi) / 2; },
};
/** Arithmetic, plus npv(rate, cash1, cash2...), irr(cash0, cash1...) and emi(loan, rate per period, periods). Returns a number or NaN. */
export function evalSum(sum) {
  const t = String(sum || "").replace(/[×x]/g, "*").replace(/÷/g, "/").replace(/−/g, "-").replace(/\^/g, "**").replace(/(\d),(?=\d{2,3}(?:\D|$))/g, (m0, d, at, all) => (/(?:npv|irr|emi)\(/.test(all) ? m0 : d)).replace(/(\d+(?:\.\d+)?)\s*%/g, "($1/100)").replace(/[₹$€£\s]/g, "").split("=")[0];
  const bare = t.replace(/\b(?:npv|irr|emi)\(/g, "(");
  if (!t || t.length > 300 || !/^[\d.+\-*/(),]+$/.test(bare) || (bare === t && /,/.test(t))) return NaN;
  try { return Function("npv", "irr", "emi", `"use strict";return (${t})`)(FN.npv, FN.irr, FN.emi); } catch { return NaN; }
}
// Exact words, or a spoken line with only filler words dropped: every word there, in the same order, close together.
function quoted(q, src) {
  const a = squash(q); if (src.includes(a)) return true;
  const w = a.split(" "), all = src.split(" "); if (w.length < 5) return false;
  for (let s = all.indexOf(w[0]); s >= 0; s = all.indexOf(w[0], s + 1)) { let i = 1, k = s + 1, skipped = 0; while (i < w.length && k < all.length && skipped <= 3 + w.length * 0.25) { if (all[k] === w[i]) i++; else skipped++; k++; } if (i === w.length) return true; }
  return false;
}
const squash = (s) => String(s || "").toLowerCase().replace(/[“”"']/g, "").replace(/[^a-z0-9₹$%.]+/g, " ").trim();

const PRIVATE_LIFE = /\b(?:(?:is|was|been|he's|she's) dating|girlfriend|boyfriend|mistress|love affair|extramarital|sexual(?:ly)?|raped?|murder(?:ed|er)?|spy(?:ing)? for|intelligence asset|personal relationships?)\b/i;
/** -> { hard: [...], soft: [...] }. Hard problems must be fixed or the post is dropped. */
export function review(slot, p, { his = "", emojiMax = 1 } = {}) {
  const hard = [], soft = [], parts = p.parts, all = parts.join("\n\n");
  if (!parts.length || xlen(parts[0]) < 20) return { hard: ["empty"], soft };
  parts.forEach((t, i) => { const n = xlen(t); if (n > LIMIT) hard.push(`part ${i + 1} is ${n} characters, the limit is ${LIMIT}`); });
  if (parts.length > (slot.max || 4)) hard.push(`more than ${slot.max || 4} parts`);
  if (slot.type === "quiz" && parts.length !== 2) hard.push("a question post needs exactly 2 parts: the question, then the answer");
  if ({ breakdown: 330, concept: 330, learn: 330, read: 280, news: 200, numbers: 170, howto: 260 }[slot.type] > xlen(all) && !slot.own) soft.push("too thin: it states something but doesn't explain why or how big");
  if (["breakdown", "concept", "learn", "read", "news", "numbers"].includes(slot.type) && !slot.own && !/\b(?:because|so|since|which means|means|if|when|instead|that's why|until|lets?|makes?|without|costs?|pays?)\b/i.test(all)) soft.push("no reason or mechanism in it");
  if (slot.type === "take" && !slot.own && !/\?|\b(?:I|I'd|I'm|I've|my|me)\b/.test(all)) soft.push("only reports: there's no thought or question of his in it");
  if (adviceFlags(all).length) hard.push(`reads as investment advice ("${adviceFlags(all)[0]}")`);
  if (slot.type !== "howto" && /\[[^\]]{2,}\]/.test(all)) hard.push("has [brackets] left to fill in");
  if (/[a-z] {2,}\d/i.test(all)) hard.push("a currency sign is missing in front of a number");
  if (!slot.own && PRIVATE_LIFE.test(all)) hard.push("goes into someone's private life or an allegation, which he won't post");
  if (!slot.own && /\b(?:samosas?|chai (?:stall|wal|tapri)\w*|canteen|hostel|mess food|(?:college|campus) (?:fest|life)|placements? season|pani ?puri|vada pav)\b/i.test(all)) hard.push("uses a campus or street-food example, which he doesn't want");
  if (!slot.own && /\b(?:my friend|my (?:boss|manager|colleague|client|professor|flatmate|roommate|father|mother|uncle)|last (?:week|month|year|night),? i|yesterday,? i|i (?:met|interviewed|spoke (?:to|with)|worked (?:at|with)|built|visited|went to|attended))\b/i.test(all)) hard.push("invents something that happened to him");
  // sums
  const sums = [];
  for (const c of p.calc || []) { const v = evalSum(c.sum); if (Number.isNaN(v)) continue; const is = Number(c.is), ok = Math.abs(v - is) <= Math.max(Math.abs(v) * 0.012, 0.011) || Math.abs(v * 100 - is) <= Math.max(Math.abs(v) * 1.2, 0.6); if (ok) sums.push(c); else hard.push(`sum is wrong: ${c.sum} = ${Math.round(v * 1000) / 1000}, not ${c.is}`); }
  // figures: from the material, or from a checked sum in a worked example
  const known = numbersIn([slot.raw, slot.topic.angle, slot.topic.title, slot.topic.book, slot.topic.care, slot.own].join("\n"));
  for (const c of sums) { numbersIn(c.sum).forEach((n) => known.add(n)); known.add(Math.abs(Number(c.is))); }
  if (/\b(?:say|suppose|if|take|assume)\b/i.test(all) || slot.type === "quiz") [100, 1000, 10000].forEach((n) => known.add(n));
  const un = strayNumbers(all, known);
  if (un.length) hard.push(`figure(s) that aren't in the facts or in calc: ${un.slice(0, 4).join(", ")}`);
  // quotations must be word for word
  const src = squash(slot.raw + " " + (slot.own || ""));
  for (const m of all.matchAll(/[“"]([^“”"\n]{18,240})[”"]/g)) if (slot.type !== "howto" && !quoted(m[1], src)) { soft.push(`quotation isn't word for word in the facts: "${m[1].slice(0, 50)}"`); break; }
  const sl = slogan(all); if (sl) soft.push(`ends on a slogan ("${sl.slice(0, 60)}")`);
  if (!["quiz", "list", "howto"].includes(slot.type) && /(?:^|\n)(?:now|then|before|after|today|(?:in )?(?:[A-Z][a-z]+ )?\d{4})\s*:\s/i.test(all)) soft.push("telegram style (\"Now: ...\"): write whole sentences");
  if (emojiCount(all) > emojiMax) soft.push(emojiMax > 1 ? `more than ${emojiMax} emoji` : "more than one emoji");
  for (const t of parts) soft.push(...tells(t, his));
  return { hard, soft: [...new Set(soft)] };
}

const cap = (s, n) => String(s || "").replace(/\s*[—–]\s*/g, ", ").trim().slice(0, n);
const LAY = { bars: [2, 5], split: [2, 5], compare: [2, 4], flow: [3, 5], loop: [3, 5], seesaw: [0, 3], gap: [3, 6], triangle: [3, 3], timeline: [3, 5] };
const SCALE = { bn: 1e9, billion: 1e9, mn: 1e6, m: 1e6, million: 1e6, crore: 1e7, cr: 1e7, lakh: 1e5, trillion: 1e12 };
/** Do the written amounts ("₹5 lakh", "₹2 crore") stand in the same proportion as the bars? */
function sameScale(items) {
  const r = items.map((i) => { const m = `${i.note || ""} ${i.label}`.match(/([\d.,]+)\s*(bn|billion|mn|million|m|crore|cr|lakh|trillion)\b/i); return m && i.value ? (Number(m[1].replace(/,/g, "")) * SCALE[m[2].toLowerCase()]) / i.value : null; });
  return r.every((x) => x) && Math.max(...r) / Math.min(...r) < 1.12;
}
/** A sketch that would come out wrong is left out; the post works without it. */
export function cleanSketch(s) {
  if (!s || !LAY[s.layout]) return null;
  const [lo, hi] = LAY[s.layout], num = (v) => (v === "" || v == null || !Number.isFinite(Number(String(v).replace(/[₹$,%\s]/g, ""))) ? null : Number(String(v).replace(/[₹$,%\s]/g, "")));
  const items = (s.items || []).slice(0, hi).map((i) => ({ label: cap(i.label, 38), ...(i.note ? { note: cap(i.note, 46) } : {}), ...(["bars", "split"].includes(s.layout) ? { value: num(i.value) } : {}), ...(s.layout === "gap" ? { a: num(i.a), b: num(i.b) } : s.layout === "compare" ? { a: cap(i.a, 34), b: cap(i.b, 34) } : {}) })).filter((i) => i.label);
  if (items.length < lo) return null;
  if (["bars", "split"].includes(s.layout) && items.some((i) => i.value === null || i.value < 0)) return null;
  // Bars only make sense if they all measure the same thing: no % next to $, no million next to billion.
  if (s.layout === "bars") { const of = (re) => new Set(items.map((i) => (`${i.label} ${i.note || ""}`.match(re) || [""])[0].toLowerCase()).filter(Boolean)).size; if (of(/%|[$₹£€]/) > 1 || (of(/\b(?:bn|billion|mn|m|million|crore|cr|lakh|trillion)\b/i) > 1 && !sameScale(items))) return null; }
  if (s.layout === "split" && !items.some((i) => i.value > 0)) return null;
  if (s.layout === "gap" && items.some((i) => i.a === null || i.b === null)) return null;
  if (s.layout === "compare" && (!s.a || !s.b || items.some((i) => !i.a || !i.b))) return null;
  if (s.layout === "seesaw" && (!s.left || !s.right)) return null;
  return { layout: s.layout, title: cap(s.title, 46), items, ...(s.a ? { a: cap(s.a, 26) } : {}), ...(s.b ? { b: cap(s.b, 26) } : {}), ...(s.left ? { left: cap(s.left, 24) } : {}), ...(s.right ? { right: cap(s.right, 24) } : {}), ...(s.notes?.length ? { notes: s.notes.slice(0, 3).map((n) => cap(n, 28)) } : {}), caption: cap(s.caption, 80) };
}
/** Some models put the whole thread in one part. Cut it between paragraphs (or sentences) so every part fits. */
export function splitLong(parts) {
  const out = [];
  for (const part of parts) {
    if (xlen(part) <= LIMIT) { out.push(part); continue; }
    const bits = part.split(/\n{2,}/).flatMap((p) => (xlen(p) <= 270 ? [p] : p.split(/(?<=[.!?])\s+(?=[A-Z₹$"])/)));
    let cur = "";
    for (const b of bits) { const next = cur ? `${cur}\n\n${b}` : b; if (xlen(next) <= 270) cur = next; else { if (cur) out.push(cur); cur = b; } }
    if (cur) out.push(cur);
  }
  return out;
}
/** A sentence cut in half between two parts moves back together, into the second one. */
function wholeSentences(parts) {
  const out = [...parts];
  for (let i = 0; i < out.length - 1; i++) {
    if (!/[\p{L},]$/u.test(out[i]) || !/^[a-z]/.test(out[i + 1])) continue;
    const cut = Math.max(...[". ", "! ", "? ", ".\n", "!\n", "?\n", "\n"].map((m) => out[i].lastIndexOf(m))); if (cut < 40) continue;
    const tail = out[i].slice(cut + 1).trim(), next = `${tail} ${out[i + 1]}`; if (xlen(next) > LIMIT) continue;
    out[i] = out[i].slice(0, cut + 1).trim(); out[i + 1] = next;
  }
  return out;
}
/** Four sentences in one block are hard to read on a phone: give them room. */
function airy(t) {
  if (/\n/.test(t) || xlen(t) < 150) return t;
  const s = t.split(/(?<=[.!?]["”']?)\s+(?=[\p{Lu}₹$"“\d])/u); if (s.length < 3) return t;
  const out = [""]; for (const x of s) { if (out.at(-1) && out.at(-1).length + x.length > 125) out.push(""); out[out.length - 1] = `${out.at(-1)} ${x}`.trim(); }
  const r = out.join("\n\n"); return xlen(r) <= LIMIT ? r : t;
}
// Small mechanical fixes that don't need the AI.
export function tidy(p) {
  const fix = (t) => String(t || "").replace(/\\n/g, "\n").replace(/\b(?:quietly|simply|essentially|ultimately) (?=[a-z])/g, "").replace(/, yet (?!to\b|another\b|again\b)/g, ", but ").replace(/(^|[.!?]\s+|\n)Yet (?!another\b|again\b)/g, "$1But ").replace(/(^|[^\d₹])[\u2000-\u200a]+(?=\d)/g, "$1₹").replace(/\r/g, "").replace(/\bRs\.?\s?(?=\d)/g, "₹").replace(/(\d) ?per ?cent\b/gi, "$1%").replace(/(\d)\s*[–—]\s*(\d)/g, "$1-$2").replace(/\s+[—–]\s+/g, ", ").replace(/(\w)[—](\w)/g, "$1, $2").replace(/^\s*\(?\d+\s*\/\s*\d*\)?[\s.:]*/, "").replace(/^[-•*] /gm, "> ").replace(/\*\*/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return { key: p.key, skip: String(p.skip || "").trim(), title: cap(p.title, 70), parts: wholeSentences(splitLong((p.parts || []).map(fix).filter(Boolean))).map(airy), hooks: (p.hooks || []).map(fix).map((h) => h.replace(/\n+/g, " ")).filter((h) => h.length > 14 && xlen(h) <= 170 && !tells(h).length).slice(0, 2), calc: (p.calc || []).filter((c) => c?.sum).slice(0, 14), used: [...new Set((p.used || []).map(Number))].filter((n) => n > 0), sketch: cleanSketch(p.sketch), check: cap(p.check, 220).replace(/^(none|no|n\/a|empty)\.?$/i, "") };
}
// Models sometimes answer with a bare list, a differently named field, or keys like "### P3".
export function postsFrom(json) {
  const list = Array.isArray(json) ? json : Array.isArray(json?.posts) ? json.posts : Object.values(json || {}).find((v) => Array.isArray(v) && v.some((x) => x?.parts)) || (json?.parts ? [json] : []);
  return list.filter((x) => x && (Array.isArray(x.parts) || x.skip)).map((x) => { const m = String(x.key ?? "").toUpperCase().match(/P\s*(\d+)/) || String(x.key ?? "").match(/^(\d+)$/); return { ...x, key: m ? "P" + m[1] : "" }; });
}
const pickFor = (list, group, s) => list.find((x) => x.key === s.key) || (list.length === group.length && list.every((x) => !x.key) ? list[group.indexOf(s)] : null);
export const chunk = (a, n) => { const out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n)); return out; };

// ───────────── a second reader ─────────────
// Its scores order the feed; its comments decide what goes back to the writer.
const JUDGE = { type: "OBJECT", properties: { posts: { type: "ARRAY", items: { type: "OBJECT", properties: { key: STR, hook: { type: "INTEGER", description: "1-5: would a stranger stop at the first line" }, explains: { type: "INTEGER", description: "1-5: do you now understand why or how, with specifics" }, flows: { type: "INTEGER", description: "1-5: does each sentence follow from the one before, with example numbers a person in that trade would believe and an ending that grows out of the post" }, human: { type: "INTEGER", description: "1-5: 5 = a person typed this, 1 = obviously AI" }, unsupported: { type: "ARRAY", items: STR, description: "real-world claims in the post that the facts don't support, quoted. Usually empty" }, his: { type: "INTEGER", description: "Only if his editing habits are given. 1-5: 5 = he would post it without touching it, 1 = he would rewrite most of it" }, fix: { type: "STRING", description: "the single most useful change, max 30 words, or empty" } }, required: ["key", "hook", "explains", "flows", "human", "unsupported"] } } }, required: ["posts"] };
async function readAsStranger(items, { usage, deadline, log, light = false, rules = [] }) {
  const prompt = `Read each post as someone scrolling X who knows nothing about the subject. Then check it against its facts.
Fine, don't flag: opinions, questions, anything marked as a guess, worked examples starting with "say" or "suppose", simple arithmetic, common knowledge. Flag only specific real-world claims (figures, dates, who did what, causes stated as fact) that the facts don't support or that contradict them.
Look hard at causes and time order. If the post joins two facts as cause and effect ("to fix it", "so", "that's why", "in response") and no fact says so, or they are years apart, quote that sentence under "unsupported".
A post that only reports what happened, with no reason or consequence a stranger would learn from, gets 1 or 2 for "explains".
${rules.length ? `\nHOW HE EDITS DRAFTS (score "his" by these. They're habits, not a checklist: a post doesn't need all of them. If "his" is 3 or less, say in "fix" what he'd change):\n${rules.map((r) => "- " + r.t).join("\n")}\n` : ""}
${items.map(({ s, p }) => `### ${s.key}\nPOST:\n${p.parts.join("\n~\n")}\n\nFACTS:\n${s.lines.join("\n") || "(none)"}`).join("\n\n")}`;
  const ask = { freeOnly: true, usage, maxTokens: 9000, temperature: 0.2, system: "You are a sceptical reader and a careful fact checker. Use the whole scale: in any batch the best post gets a 5 somewhere and the weakest gets a 1 or 2.", prompt, schema: JUDGE };
  let r = light ? null : await generateJSON({ ...ask, tier: "judge", wide: true, strong: true, stepMs: 60000, deadline }).catch((e) => { log("second reader: " + e.message); return null; });
  // The light models have a far bigger allowance. They read less sharply, but nothing should go out unread.
  if (!r) r = await generateJSON({ ...ask, tier: "fast", deadline: light ? deadline : Math.max(deadline, Date.now() + 40000) }).catch((e) => { log("second reader, light: " + e.message); return null; });
  const lite = /lite/.test(r?.model || "");
  return Object.fromEntries((r?.json?.posts || []).map((x) => ["P" + (String(x.key).match(/\d+/) || [""])[0], lite ? { ...x, lite } : x]));
}

const lastLine = (t) => (String(t || "").trim().split(/\n+|(?<=[.!?])\s+/).filter(Boolean).at(-1) || "").toLowerCase().trim();
/** The next post of a series he started gets its heading: the best one of that kind, if the heading fits. Returns true if one did. */
export function withHeading(posts, series) {
  const p = series && posts.filter((x) => x.type === series.type && xlen(`${series.text}\n\n${x.parts[0]}`) <= LIMIT).sort((a, b) => b.grade - a.grade)[0];
  if (p) p.parts = [`${series.text}\n\n${p.parts[0]}`, ...p.parts.slice(1)];
  return !!p;
}

/**
 * writePosts({ slots, usage, deadline, ctx }) -> { posts, models, notes, stats }
 * slots: [{ key, type, topic, lines, sources, raw, n, open, emoji, image }]     ctx: see context()
 */
export async function writePosts({ slots, usage, deadline, ctx, log = () => {}, strict = true, size = 4, patient = false }) {
  const models = new Set(), notes = [], L = ctx.learn, his = { his: L ? hisWords(L) : "", emojiMax: L ? habits(L).emojiMax : 1 }, rules = L ? activeRules(L) : [];
  const ask = (name, prompt, until, start) => generateJSON({ tier: "deep", freeOnly: true, wide: true, strong: true, top: patient, start: patient ? 0 : start, stepMs: 105000, thinkingLevel: "medium", system: SYSTEM, schema: SCHEMA, prompt, usage, deadline: until, maxTokens: 20000, temperature: 1 })
    .then((r) => { models.add(r.model); return postsFrom(r.json); })
    .catch((e) => { notes.push(`${name}: ${e.message}`); log(`${name} failed: ${e.message}`); return []; });

  // 1) write in small parallel groups, so each post gets the model's attention
  const groups = chunk(slots, size), best = {}, skipped = [];
  const got = await Promise.all(groups.map((g, i) => ask(`Writer ${i + 1}`, writerPrompt(g, { ...ctx, salt: ctx.salt + i }), deadline - (strict ? 85000 : 45000), i)));
  // If the best writer answered nobody, asking again a minute later won't help. The run comes back in an hour instead.
  if (!patient || got.some((x) => x.length)) await Promise.all(groups.map(async (g, i) => { if (!got[i].length && deadline - Date.now() > (strict ? 115000 : 60000)) got[i] = await ask(`Writer ${i + 1} again`, writerPrompt(g, { ...ctx, salt: ctx.salt + i }), deadline - (strict ? 50000 : 8000), 0); }));
  groups.forEach((g, gi) => g.forEach((s) => {
    const p = pickFor(got[gi], g, s); if (!p) return;
    const t = tidy(p);
    if (!t.parts.length) { if (t.skip) skipped.push(`${s.topic.title}: ${t.skip}`); return; }
    best[s.key] = { p: t, r: review(s, t, his) };
  }));

  // One phrase of his in every post would stop sounding like him.
  const used = new Set(), closers = new Set((L ? habits(L).bridges : []).map(lastLine));
  for (const s of slots) { const b = best[s.key]; if (!b) continue; for (const w of borrowed(b.p.parts.join("\n"), his.his)) { if (used.has(w)) b.r.soft.push(`another post here already uses that kind of phrase (${w}), so say it differently`); used.add(w); } const c = b.p.parts.length > 1 && lastLine(b.p.parts[0]); if (c && /:$/.test(c)) { if (closers.has(c)) b.r.soft.push(`part 1 ends on a line used before ("${c.slice(0, 40)}"), so word it for this post`); closers.add(c); } }
  // Two posts on one page that start the same way give the machine away.
  const start3 = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9 ]/g, "").split(/\s+/).slice(0, 3).join(" "), begun = new Set((ctx.openings || []).map(start3).filter((x) => /[a-z]{2}/.test(x)));
  for (const s of slots) { const b = best[s.key], k = b && start3(b.p.parts[0]); if (!b) continue; if (begun.has(k)) b.r.soft.push(`opens like another recent post ("${k}..."), so open differently`); begun.add(k); }

  let guesses = 0;
  for (const s of slots) if (best[s.key] && /\bmy guess\b/i.test(best[s.key].p.parts.join(" ")) && ++guesses > 2) best[s.key].r.soft.push("\"my guess\" is already in two other posts here, so say it another way or drop it");

  // 2) a different model reads them as a stranger would
  // For a topic he typed himself he's waiting, so a quick light model reads it, and only for claims the sources don't back.
  const judged = Object.keys(best).length && (strict || deadline - Date.now() > 60000) ? await readAsStranger(slots.filter((s) => best[s.key]).map((s) => ({ s, p: best[s.key].p })), { usage, deadline: strict ? Math.min(deadline - 45000, Date.now() + 75000) : Date.now() + 32000, log, light: !strict, rules }) : {};
  const said = (j) => [
    ...(j.unsupported || []).slice(0, 2).map((u) => `not supported by the facts: "${String(u).slice(0, 90)}"`),
    j.hook <= 2 && "the first line doesn't make you want to read on", j.explains <= 2 && "doesn't really explain why or how",
    j.flows <= 2 && "the sentences don't lead to each other, or the example isn't believable", j.human <= 2 && "sounds written by a machine", rules.length && j.his && j.his <= 2 && "he would still rewrite this before posting",
  ].filter(Boolean);
  // The light models are generous readers, so their marks count for a little less.
  const grade = (j) => (j ? Math.round((j.hook + j.explains + (j.flows || 3) + j.human) * 0.75 + (rules.length && j.his ? (j.his - 3.5) * 0.5 : 0)) - (j.lite ? 2 : 0) : 9);
  for (const s of slots) {
    const b = best[s.key], j = judged[s.key]; if (!b || !j) continue;
    if (strict) b.j = j; b.r.soft.push(...(strict ? said(j) : said({ unsupported: j.unsupported, hook: 5, explains: 5, flows: 5, human: 5 })));
  }
  const bad = (b) => b.r.hard.length * 10 + b.r.soft.length;

  // 3) weak ones go back once, with the reasons. So do middling ones the reader had a real suggestion for.
  const weak = slots.filter((s) => best[s.key] && (bad(best[s.key]) > 0 || (strict && best[s.key].j?.fix && grade(best[s.key].j) <= 12)));
  // The daily runs send back only the worst few, in one go: rewrites use the same small allowance as new posts.
  if (patient) weak.sort((a, b) => bad(best[b.key]) - bad(best[a.key]) || grade(best[a.key].j) - grade(best[b.key].j)).splice(5);
  let rewritten = 0;
  if (weak.length && deadline - Date.now() > 38000) {
    const eg = chunk(weak, patient ? 5 : size);
    const again = await Promise.all(eg.map((g, i) => ask(`Editor ${i + 1}`, `An editor sent these posts back. Rewrite each one so the problem is gone and the rest stays at least as good. Keep what works; don't just patch the old sentence. Return exactly ${g.length} posts, keys ${g.map((s) => s.key).join(", ")}.

${context({ slots: g, ...ctx, salt: ctx.salt + "e" + i })}
${g.map((s) => `${briefText(s)}\n\nCURRENT DRAFT:\n${best[s.key].p.parts.join("\n~\n")}\n\nPROBLEMS: ${[...best[s.key].r.hard, ...best[s.key].r.soft].slice(0, 6).join("; ")}${best[s.key].j?.fix ? `\nA reader's suggestion: ${best[s.key].j.fix}` : ""}`).join("\n\n")}`, deadline, i + 1)));
    const drafts = eg.flatMap((g, gi) => g.map((s) => ({ s, p: pickFor(again[gi], g, s) }))).filter((x) => x.p?.parts?.length).map((x) => ({ s: x.s, p: tidy(x.p) })).filter((x) => x.p.parts.length);
    // Read the new versions too, so a rewrite never replaces a better first draft.
    const second = strict && drafts.length && deadline - Date.now() > 30000 ? await readAsStranger(drafts, { usage, deadline: Math.min(deadline - 4000, Date.now() + 60000), log, rules }) : {};
    drafts.forEach(({ s, p: t }) => {
      const r = review(s, t, his), old = best[s.key], j2 = second[s.key];
      // Without a second reading, claims the reader flagged count as fixed when that wording is gone.
      if (j2) r.soft.push(...said(j2));
      else if ((old.j?.unsupported || judged[s.key]?.unsupported || []).some((u) => squash(t.parts.join(" ")).includes(squash(u).slice(0, 60)))) r.soft.push("still says something the facts don't support");
      const worse = r.hard.length * 10 + r.soft.length - bad(old);
      if (worse < 0 || (worse === 0 && j2 && old.j && grade(j2) > grade(old.j))) { best[s.key] = { p: { ...t, sketch: t.sketch || old.p.sketch, hooks: t.hooks.length ? t.hooks : old.p.hooks }, r, j: j2 || old.j, re: 1 }; rewritten++; }
    });
  }

  // 4) keep what passes. A post that still explains nothing, or still says something its sources don't, isn't worth his time.
  const FATAL = /too thin|only reports|doesn't really explain|not supported|don't support|word for word|written by a machine|isn't believable|construction|cliché|commentator|neat (?:moral|contrast)|AI-sounding|newsletter|style reveal|"here's|takeaway|ends on a slogan|flourish|stock opener/;
  const empty = (b) => b.r.soft.some((x) => FATAL.test(x) || (/no reason or mechanism/.test(x) && (b.j?.explains || 0) <= 3));
  const posts = [], drops = [];
  for (const s of slots) {
    const b = best[s.key];
    if (b && strict && !b.j) b.unread = true;
    if (!b || (strict && (b.r.hard.length || b.r.soft.length > (b.unread ? 0 : 2) || empty(b) || (b.j && grade(b.j) <= 9)))) { drops.push(`${s.type} "${s.topic.title.slice(0, 40)}": ${b ? [...b.r.hard, ...b.r.soft].slice(0, 2).join("; ") || "weak" : "nothing came back"}`); continue; }
    posts.push(finish(s, b, grade(b.j)));
  }
  drops.forEach((d) => log("dropped " + d));
  return { posts, models: [...models], notes, stats: { planned: slots.length, written: Object.keys(best).length, weak: weak.length, rewritten, dropped: slots.length - posts.length, kept: posts.length, skipped: skipped.slice(0, 6), drops: drops.slice(0, 12) } };
}

/** Everything the page needs for one post. */
export function finish(s, b, grade) {
  // He sees what could be wrong, not remarks about style.
  const warn = [...b.r.hard, ...b.r.soft].filter((f) => /facts|figure|quotation|sum is wrong|advice|private life|happened to him/.test(f)).concat(b.unread ? ["not double-checked: open the source before you post this"] : []).slice(0, 3);
  const p = b.p, t = s.topic, used = p.used.filter((n) => s.lines[n - 1]).slice(0, 12);
  const facts = (used.length ? used : s.lines.map((_, i) => i + 1).slice(0, 8)).map((n) => s.lines[n - 1]);
  const srcIds = new Set(facts.map((f) => Number((f.match(/^\[(\d+)\]/) || [])[1])).filter(Boolean));
  if (t.story) srcIds.add(1);
  const sources = s.sources.filter((x, i) => x.url && srcIds.has(i + 1)).slice(0, 5);
  const image = s.image === "chart" && s.chart ? { k: "chart", c: s.chart } : s.image === "sketch" && p.sketch ? { k: "sketch", s: p.sketch }
    : s.image === "page" ? { k: "page", t: `Photo of a page from ${t.book || "the book"} with one line underlined, if you have a copy.` }
    : s.image === "shot" && (t.story?.link || s.sources[0]?.url) ? { k: "shot", t: "Screenshot the headline and first lines of this article.", url: t.story?.link || s.sources[0].url } : null;
  return { type: s.type, topic: t.key, ...(t.wiki?.[0] && !t.story ? { pg: t.wiki[0].toLowerCase() } : {}), title: p.title || t.title, about: t.title, ...(t.list ? { list: t.list, a: t.a } : {}), parts: p.parts, hooks: p.hooks, image, sources, facts: facts.map((f) => f.slice(0, 420)), ...(p.check ? { check: p.check } : {}), ...(warn.length ? { flags: warn } : {}), grade, today: !!t.story };
}
