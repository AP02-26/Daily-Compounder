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
// Where a price is going, which kind of company to watch, or why to put money somewhere: all of it reads as a tip.
const PRICED = "(?:rupee|dollar|yen|euro|currency|oil|crude|brent|gold|silver|bitcoin|crypto|sensex|nifty|(?:stock|bond|property|share|housing) (?:markets?|prices?)|stocks?|shares?|yields?)";
const FORECAST = [
  new RegExp(`\\b${PRICED}\\b[^.?!\\n]{0,70}\\b(?:will|could|might|may|(?:is|are) going to|(?:is|are) set to|likely to|about to|heading (?:for|to)|on track to)\\b[^.?!\\n]{0,45}\\b(?:rise|fall|drop|slide|crash|jump|climb|weaken|strengthen|collapse|rally|rebound|recover|double|halve|record|new (?:low|high))\\b`, "i"),
  new RegExp(`\\b${PRICED}\\b[^.?!\\n]{0,80}\\bnew (?:record|all-time) (?:low|high)`, "i"),
  /\b(?:I'd|I would|I'll|I'm) (?:watch(?:ing)?|bet(?:ting)? on|keep(?:ing)? an eye on|avoid(?:ing)?)\b[^.?!\n]{0,40}\b(?:stocks?|shares?|firms|companies|sectors?|banks|funds|makers)\b/i,
  /\b(?:invest(?:ing|ed)?|put(?:ting)? (?:your|their|our|my) money)\s+(?:globally|abroad|overseas|internationally|outside (?:india|your|their))\b|\bhome bias\b|\bignor\w+ \d+% of the (?:world's |global )?(?:stocks?|stock market|markets?)\b/i,
];
export function adviceFlags(text) {
  const t = String(text || ""), m = t.match(ADVICE) || FORECAST.map((re) => t.match(re)).find(Boolean);
  return m ? [m[0].slice(0, 90)] : [];
}
/** Headlines that only say a price moved, or that a share offer is open. There's no post in them that isn't about trading. */
const PRICE_MOVE = /\b(?:rupee|sensex|nifty|gold|silver|crude|brent|oil|bitcoin|ether|bond yields?|stocks?|shares?|scrip|markets?|dow|nasdaq|s&p)\b[^.]{0,60}\b(?:falls?|fell|slips?|slid(?:es)?|rises?|rose|gains?|drops?|jumps?|climbs?|sheds?|settles?|opens?|closes?|ends?|tumbles?|rall(?:y|ies)|surges?|soars?|plunges?|recovers?|rebounds?|below|higher|lower|flat|hits? (?:a )?(?:record|\d))\b|\b(?:buybacks?|record date|price band|grey market|gmp|open offer|tender offer|target price|brokerages?|subscri(?:bed|ption) (?:status|\d))\b/i;
const GRIM = /(?<!\b(?:price|talent|trade|tariff|bidding|cola|chip|browser|streaming|discount|turf|patent)\s)\bwars?\b|\b(?:killed|killing|deaths?|murder\w*|terror\w*|missiles?|airstrikes?|hostages?|rape\w*|suicide|soldiers?|troops|assassinat\w*|earthquake|stampede|bomb(?:s|ing|ed)|shooting|molest\w*)\b/i;
export const notForX = (headline) => PRICE_MOVE.test(headline) || GRIM.test(headline);
