// X Studio reference content: post categories, the creator playbook, hooks and a pre-posting checklist.
// Descriptions of creators are general observations of their public style, written in our own words.

export const CATEGORY_INFO = {
  news: { label: "News, simplified", short: "News", tip: "Story first, then what happened in plain words, then why anyone should care. One idea per post." },
  opinion: { label: "Opinion / hot take", short: "Opinion", tip: "Take a clear position, give one strong reason, acknowledge the best counter-argument. Never about where a stock is headed." },
  explainer: { label: "Explainers with a graphic", short: "Explainers", tip: "Teach one concept through today's news. Checklists, ladders and skill trees get saved; a worked example with illustrative numbers and an image does best." },
  company: { label: "Company analysis", short: "Companies", tip: "Business model, how it makes money, what today's news changes, what to watch. Analysis, never a recommendation." },
  casestudy: { label: "Case studies & business stories", short: "Case studies", tip: "Hook, setup, turning point, lesson. Stories are remembered far longer than facts." },
  journey: { label: "Build in public: your journey", short: "Journey", tip: "Weekly recaps, year-in-review and before/after posts build a following that trusts you. Fill every [blank] with your real details only." },
  ai: { label: "AI: how it's changing work", short: "AI", tip: "Practical and specific beats hype. Learning posts are templates: fill the [brackets] with what you actually did." },
  data: { label: "Data-driven posts & charts", short: "Data", tip: "Lead with the most surprising number, add context in one line, attach the chart. Every number must be sourced." },
  engagement: { label: "Polls, quizzes & debates", short: "Engagement", tip: "Easy to answer, interesting to argue about. Reply to people who respond; that's what grows an account." },
  humor: { label: "Humor & satire", short: "Humor", tip: "Relatable situations from MBA, finance and startup life. Punch at situations, never at people." },
  resources: { label: "Resources & curated lists", short: "Resources", tip: "Lists get saved and shared. Give each item a one-line reason it's worth someone's time." },
};

export const PLAYBOOK = [
  {
    name: "Sahil Bloom", lane: "Business, investing, mental models and storytelling",
    moves: ["Opens with a curiosity gap or a surprising story", "Packages ideas as named frameworks and mental models", "Numbered, skimmable threads that end with one takeaway", "Connects business lessons to everyday life"],
    borrow: "Turn a deal or company story into a lesson with a name people can remember.",
  },
  {
    name: "Aswath Damodaran", lane: "Valuation, corporate finance and investment analysis",
    moves: ["Ties a company's story (narrative) to its numbers", "States assumptions openly and invites people to disagree", "Measured, humble tone; teaches the method, not just the answer", "Uses data updates and long-form analysis as the source of posts"],
    borrow: "Show your reasoning: 'here's what you'd have to believe for this to work'.",
  },
  {
    name: "Finshots", lane: "Simplified business and financial news",
    moves: ["Starts with a relatable scene or question, not jargon", "Explains one piece of news end to end in plain language", "Answers 'why should I care?' explicitly", "Light wit without losing accuracy"],
    borrow: "Write news like you're explaining it to a smart friend over chai.",
  },
  {
    name: "The Kobeissi Letter", lane: "Markets, macro and data-driven commentary",
    moves: ["Numbers first: the striking figure is the first line", "Short factual lines, then the context", "Charts attached to most posts", "High frequency around market-moving events"],
    borrow: "Lead with one number and a chart; let the data do the persuading (without predicting prices).",
  },
  {
    name: "Tavaga", lane: "Investment and personal-finance education",
    moves: ["Simple definitions and analogies for beginners", "Visual explainers and step-by-step formats", "Evergreen concepts that people save", "Focus on understanding, not tips"],
    borrow: "Make one concept so simple that a beginner could explain it back.",
  },
];

export const HOOKS = [
  { name: "The surprising number", how: "Open with one specific, sourced figure that breaks expectations.", example: "[X] Indian startups raised money this week. Only [Y] raised more than $20M. Here's what that tells us." },
  { name: "The curiosity gap", how: "Promise an answer the reader can only get by reading on.", example: "Most PE returns in India don't come from buying cheap. They come from something boring." },
  { name: "Story first", how: "Start with a scene, a person or a moment, then zoom out.", example: "Picture a kirana owner in Indore getting a working-capital loan approved on WhatsApp in minutes. That's the bet behind [company]." },
  { name: "Myth vs reality", how: "State a common belief, then correct it with evidence.", example: "'A ₹1,000 crore valuation means the founders are rich.' Not quite." },
  { name: "The question", how: "Ask something the reader has an opinion on.", example: "Would you rather own 10% of a profitable D2C brand or 1% of a unicorn?" },
  { name: "The framework", how: "Name a simple model and walk through it.", example: "The 3 sources of PE returns, explained with one Indian deal." },
  { name: "The contrarian take", how: "Disagree with the consensus, then earn it with reasoning.", example: "Everyone's celebrating this IPO. The DRHP tells a more careful story." },
  { name: "The list", how: "Promise a specific number of useful items.", example: "5 terms every VC intern should understand before day one." },
  { name: "Before / after", how: "Show change over time to make a trend tangible.", example: "[Year]: [company] was a [size] business. Today: [size]. Here's what changed." },
  { name: "The lesson learned", how: "Share what you learned, specifically, and what you'd do differently.", example: "I built my first Claude Skill this week. Three things surprised me." },
];

export const CHECKLIST = [
  "No investment advice: no buy/sell/hold, no price targets, no 'this will go up'.",
  "Every number traces back to a source you've read; link it in a reply.",
  "Rewrite in your own words and add one thought that's genuinely yours.",
  "First line works on its own (that's all most people see).",
  "Each post under 280 characters; threads numbered or clearly flowing.",
  "Graphic is readable on a phone; add alt text when you upload it.",
  "Be kind in humor; never mock real people.",
  "Reply to every comment in the first hour.",
];
