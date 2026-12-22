// X counts characters its own way: most letters are 1, but ₹, → and every emoji are 2, and any link is 23.
export const LIMIT = 280;
const LINK = /https?:\/\/\S+/g;
const EMOJI = /\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Emoji_Modifier})*/gu;
export function xlen(t) {
  let n = 0;
  const s = String(t || "").normalize("NFC").replace(LINK, () => { n += 23; return ""; }).replace(EMOJI, () => { n += 2; return ""; });
  for (const c of s) { const p = c.codePointAt(0); n += p <= 4351 || (p >= 8192 && p <= 8205) || (p >= 8208 && p <= 8223) || (p >= 8242 && p <= 8247) ? 1 : 2; }
  return n;
}
export const emojiCount = (t) => (String(t || "").match(EMOJI) || []).length;
