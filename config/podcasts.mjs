// Shows the clip finder listens to (YouTube channels, all public). Edit freely: [channel id, name on the card, group]
// india = checked almost every day; world = rotated through the week.
const L = `
UCXBCatA263Sngz6_pluuLqQ|Rainmatter by Zerodha|india
UCnC8SAZzQiBGYVSKZ_S3y4Q|WTF with Nikhil Kamath|india
UCXbKJML9pVclFHLFzpvBgWw|Markets by Zerodha|india
UCUUlw3anBIkbW9W44Y-eURw|Zero1 by Zerodha|india
UCDBzvGzfNpSJOv2g9iCP8IQ|Prime Venture Partners|india
UCKZozRVHRYsYHGEyNKuhhdA|Think School|india
UCXpiRa26chlVJfm5Ef0NEdw|Lightspeed India|india
UCOu85KXcYcEClNAeiKrDA6Q|Indian Silicon Valley|india
UCzwCEE_PchiBULMnAJqhGVg|Raj Shamani|india
UCGWNaThUaqoSGSEJxTWpmfQ|Peak XV|india
UCLvnJL8htRR1T9cbSccaoVw|Aswath Damodaran|world
UCyFqFYfTW2VoIQKylJ04Rtw|Acquired|world
UCESLZhusAkFfsNsApnjF_Cg|All-In|world
UCf0PBRjhf0rF8fWBIxTuoWA|20VC|world
UCpQBb0fToph3jrDulwz1iUQ|Invest Like the Best|world
UC6t1O76G0jYXOAoYCm153dA|Lenny's Podcast|world
UCcefcZRL2oaA_uBNeo5UOWg|Y Combinator|world
UC9cn0TuPq4dnbTY-CBsm8XA|a16z|world
UCWrF0oN6unbXrWsTN7RctTw|Sequoia Capital|world
UCXl4i9dYBrFOabk0xGmbkRA|Dwarkesh Patel|world
UCSHZKyawb77ixDdsGog4iWA|Lex Fridman|world
UCSI7h9hydQ40K5MJHnCrQvw|No Priors|world
UCQ-rrUCsJLNjFdPtKq0YOfA|Founders Podcast|world
UCy2FPslt0LLPsIV0iukvHpQ|David Senra|world
UCyaN6mg5u8Cjy2ZI4ikWaug|My First Million|world
UCGq-a57w-aPwyi3pW7XLiHw|The Diary of a CEO|world
UC-yRDvpR99LUc5l7i7jLzew|BG2|world
UCRhQsN8AVIfZuBNeRV1A37w|In Good Company (Norges Bank)|world
UCGwuxdEeCf0TIA2RbPOj-8g|Stanford GSB|world
UCLtTf_uKt0Itd0NG7txrwXA|The Knowledge Project|world
UCp4CBeq4nzeg9smAvdjPrig|Prof G Markets|world
UCQMqUlg362Hhar_iCZ9tcjQ|McKinsey|world
UCfnHKTFEryHWyqr4Xjsjb3w|Business Breakdowns|world
`;
export const PODCASTS = L.trim().split("\n").map((l) => { const [id, name, group] = l.split("|"); return { id, name, group }; });
