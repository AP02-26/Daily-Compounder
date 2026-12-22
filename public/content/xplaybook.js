// X Studio reference content: post categories, the creator playbook, hooks and a pre-posting checklist.
// Descriptions of creators are general observations of their public style, written in our own words.

export const CATEGORY_INFO = {
  news: { label: "Current affairs", short: "Current affairs", tip: "Don't report the story, people have seen it. Pick the one odd detail and say what you make of it." },
  secondorder: { label: "Second-order effects", short: "2nd-order effects", tip: "Skip the obvious winner and loser. Who two steps away has to change what they do?" },
  opinion: { label: "Takes", short: "Takes", tip: "Something a sensible person could disagree with, and one reason. Say which part you're unsure about." },
  explainer: { label: "Finance concepts", short: "Finance concept", tip: "One idea, one everyday picture. If your cousin wouldn't get it, make it simpler." },
  consulting: { label: "Consulting & strategy", short: "Consulting", tip: "Show the thinking on a small, real situation. Nobody saves a definition of MECE." },
  company: { label: "How a business works", short: "Businesses", tip: "The surprising bit of how a company makes money. Never whether its shares are worth buying." },
  casestudy: { label: "Business stories", short: "Stories", tip: "Start in the middle. Let people work out the lesson themselves." },
  everyday: { label: "Everyday economics", short: "Everyday", tip: "Notice the business logic in ordinary things. These travel furthest because everyone has seen them." },
  ai: { label: "AI at work", short: "AI", tip: "What you'd tell a friend to try, and where it falls short." },
  data: { label: "Numbers & charts", short: "Charts", tip: "Point at one number. The chart does the rest." },
  engagement: { label: "Polls & debates", short: "Polls & debates", tip: "Easy to answer, fun to argue. Reply to everyone who answers; that's how accounts grow." },
  humor: { label: "Humour", short: "Humour", tip: "Dry and specific. If you have to explain it, skip it. Never about a real person or community." },
  journey: { label: "My learning log", short: "Learning log", tip: "Only true things. Fill in the [brackets] or don't post it." },
  resources: { label: "Useful resources", short: "Resources", tip: "One good thing and exactly which part to read." },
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
  { name: "The surprising number", how: "Open with one specific, sourced figure that breaks expectations.", example: "[X] Indian startups raised money this week. Only [Y] raised more than $20M." },
  { name: "The curiosity gap", how: "Promise an answer the reader can only get by reading on.", example: "Most PE returns in India don't come from buying cheap. They come from the company just growing." },
  { name: "Story first", how: "Start with a scene, a person or a moment, then zoom out.", example: "Picture a kirana owner in Indore getting a working-capital loan approved on WhatsApp in minutes. That's the bet behind [company]." },
  { name: "Myth vs reality", how: "State a common belief, then correct it with evidence.", example: "'A ₹1,000 crore valuation means the founders are rich.' Not quite." },
  { name: "The question", how: "Ask something the reader has an opinion on.", example: "Would you rather own 10% of a profitable D2C brand or 1% of a unicorn?" },
  { name: "The framework", how: "Name a simple model and walk through it.", example: "The 3 sources of PE returns, explained with one Indian deal." },
  { name: "The contrarian take", how: "Disagree with the consensus, then earn it with reasoning.", example: "Page 34 of the DRHP is less cheerful than the press release." },
  { name: "The list", how: "Promise a specific number of useful items.", example: "5 terms every VC intern should understand before day one." },
  { name: "Before / after", how: "Show change over time to make a trend tangible.", example: "[Year]: [company] was a [size] business. Today: [size]. One contract did most of it." },
  { name: "The lesson learned", how: "Share what you learned, specifically, and what you'd do differently.", example: "I built my first Claude Skill this week. Most of the work was writing one good sentence." },
];

export const CHECKLIST = [
  "No investment advice: no buy/sell/hold, no price targets, no 'this will go up'.",
  "Every number traces back to a source you've read; link it in a reply.",
  "Change it until it sounds like something you'd say out loud. Add one thought that's yours.",
  "First line works on its own (that's all most people see).",
  "Each post under 280 characters; threads numbered or clearly flowing.",
  "Graphic is readable on a phone; add alt text when you upload it.",
  "Be kind in humor; never mock real people.",
  "Reply to every comment in the first hour.",
];
