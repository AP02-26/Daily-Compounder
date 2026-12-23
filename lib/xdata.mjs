// Money amounts in headlines -> dollars, and a check that flags wording that could read as investment advice.

export function toUSDm(amount, fx) {
  if (!amount) return null;
  const a = amount.replace(/,/g, "").toLowerCase();
  let m;
  if ((m = a.match(/\$\s*([\d.]+)\s*(b|bn|billion)/))) return parseFloat(m[1]) * 1000;
  if ((m = a.match(/\$\s*([\d.]+)\s*(m|mn|million)/))) return parseFloat(m[1]);
  if ((m = a.match(/(?:₹|rs\.?|inr)\s*([\d.]+)\s*(cr|crore)/))) return (parseFloat(m[1]) * 10) / fx;
  if ((m = a.match(/(?:₹|rs\.?|inr)\s*([\d.]+)\s*(lakh crore|lk cr)/))) return (parseFloat(m[1]) * 1e6) / fx;
  return null;
}
const ADVICE = /\b(should (you )?(buy|sell|invest)|time to (buy|sell)|buy the dip|strong buy|book (your )?profits?|target price|price target|multibagger|undervalued|overvalued|accumulate|stop[- ]?loss|entry (point|level)|guaranteed returns?|sure[- ]?shot|will (rally|crash|double|triple|skyrocket|moon)|add (it )?to (your|my) portfolio|must[- ]own|load up|prices? (?:will |would |could )?(?:collapse|crash|soar|rally|spike)s? (?:quickly|soon|next|again|from here)|which (?:one |of (?:these|them) )?would you (?:rather )?(?:buy|hold|own|pick|sell)|would you (?:rather )?(?:buy|sell|hold) (?:the |this |these |that )?(?:stocks?|shares?|bonds?|funds?|coins?|crypto))\b/i;
export function adviceFlags(text) {
  const m = String(text || "").match(ADVICE);
  return m ? [m[0]] : [];
}
