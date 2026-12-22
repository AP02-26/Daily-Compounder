// An "edition day" runs from 5:30 am IST to 5:29 am IST the next day (= one UTC day), so a
// late-night visit refreshes the news instead of starting tomorrow's morning edition at 1 am.
export const editionDay = (d = new Date()) => new Date(d).toISOString().slice(0, 10);
