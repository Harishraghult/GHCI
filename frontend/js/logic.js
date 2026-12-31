/* Pure rules with no page or network access, so they can be tested with node (tests/logic.test.mjs):
   understanding spoken or typed answers, reading requests made in chat, and the grant application checklist.
   Every number Saathi uses is read and calculated here, not by the AI model. */
const LG = (() => {
  const DIGITS = '०१२३४५६७८९';
  const norm = s => String(s || '').replace(/[०-९]/g, d => DIGITS.indexOf(d)).replace(/(\d),(?=\d)/g, '$1').toLowerCase().trim();
  /* [^\p{L}\p{M}] instead of \b, which does not work on Indian scripts */
  const word = list => new RegExp('(?<![\\p{L}\\p{M}])(?:' + list + ')(?![\\p{L}\\p{M}])', 'iu');
  const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50,
    hundred: 100, half: .5, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20, 'तीस': 30,
    'चालीस': 40, 'पचास': 50, 'सौ': 100, 'डेढ़': 1.5, 'ढाई': 2.5, 'आधा': .5 };
  const UNITS = [[/^(crores?|करोड़|करोड|cr)/, 1e7], [/^(lakhs?|lacs?|लाख)/, 1e5], [/^(thousand|hazaa?r|हज़ार|हजार|k(?![a-z]))/, 1e3]];
  const NONE = 'nothing|zero|none|no money|not yet|no sales|कुछ नहीं|कुछ भी नहीं|शून्य|अभी नहीं|पैसे नहीं|बिक्री नहीं';

  /* "50 हज़ार", "2 lakh", "pachas hazar" written in words, "₹1,50,000". Null when no amount is found: never a guess. */
  function parseAmount(text) {
    const t = norm(text);
    const tok = t.match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) || [];
    let total = 0, cur = null, found = false;
    for (const w of tok) {
      const unit = UNITS.find(u => u[0].test(w));
      if (/^\d/.test(w)) { if (found && cur !== null) break; cur = +w; }
      else if (w in WORDS) cur = w === 'hundred' || w === 'सौ' ? (cur || 1) * 100 : (cur || 0) + WORDS[w];
      else if (unit && cur !== null) { total += cur * unit[1]; cur = null; found = true; }
      else if (cur !== null || found) break;
    }
    if (cur !== null) { total += cur; found = true; }
    if (found) return Math.round(total);
    return word(NONE).test(t) ? 0 : null;
  }

  const STATE_WORDS = { 'Uttar Pradesh': 'uttar pradesh|उत्तर प्रदेश|यूपी|lucknow|लखनऊ|kanpur|कानपुर|varanasi|वाराणसी|बनारस|gorakhpur|गोरखपुर|agra|आगरा',
    'Tamil Nadu': 'tamil nadu|तमिलनाडु|तमिल नाडु|chennai|चेन्नई|madurai|मदुरै|coimbatore', 'Maharashtra': 'maharashtra|महाराष्ट्र|mumbai|मुंबई|pune|पुणे|nagpur|नागपुर|nashik|नासिक',
    'Karnataka': 'karnataka|कर्नाटक|bengaluru|bangalore|बेंगलुरु|mysuru|mysore', 'Bihar': 'bihar|बिहार|patna|पटना|gaya|गया जी|muzaffarpur|मुज़फ्फरपुर',
    'Rajasthan': 'rajasthan|राजस्थान|jaipur|जयपुर|jodhpur|जोधपुर|udaipur', 'West Bengal': 'west bengal|पश्चिम बंगाल|kolkata|कोलकाता', 'Gujarat': 'gujarat|गुजरात|ahmedabad|अहमदाबाद|surat|सूरत|rajkot',
    'Delhi': 'delhi|दिल्ली', 'Kerala': 'kerala|केरल|kochi|thiruvananthapuram', 'Telangana': 'telangana|तेलंगाना|hyderabad|हैदराबाद|warangal', 'Madhya Pradesh': 'madhya pradesh|मध्य प्रदेश|bhopal|भोपाल|indore|इंदौर' };
  const FILLER = 'i|am|we|are|live|living|stay|from|in|at|near|my|is|city|town|village|district|मैं|हम|में|से|के|पास|रहती|रहता|रहते|हूँ|हूं|हैं|है|शहर|गाँव|गांव|ज़िला|जिला|क़स्बा';
  function parseLocation(text) {
    const t = String(text || '').trim();
    const state = Object.keys(STATE_WORDS).find(s => word(STATE_WORDS[s]).test(t)) || '';
    let city = t.split(/[,।\n]/)[0];
    city = city.split(/\s+/).filter(w => w && !word(FILLER).test(w)).join(' ').replace(/[.?!]+$/, '');
    if (state && word(state.toLowerCase()).test(city)) city = city.replace(new RegExp(state, 'i'), '').trim();
    const rural = word('village|gaon|गाँव|गांव|ग्रामीण|rural').test(t);
    return { city: city.slice(0, 60), state, area: rural ? 'rural' : '' };
  }

  /* first match wins, so the narrower trades come first */
  const SECTOR_WORDS = [['beauty', 'beauty|parlour|parlor|salon|soap|cosmetic|mehendi|mehandi|ब्यूटी|पार्लर|साबुन|मेहंदी'],
    ['crafts', 'craft|handicraft|weav|saree|sari|cloth|tailor|stitch|embroider|pottery|bag|jewell?ery|candle|सिलाई|साड़ी|कपड़े|कपड़ा|बुनाई|कढ़ाई|हस्तशिल्प|गहने|मोमबत्ती|मिट्टी के बर्तन|थैले|बैग'],
    ['agri', 'farm|dairy|milk|vegetable|poultry|goat|mushroom|खेती|दूध|डेयरी|सब्ज़ी|सब्जी|मुर्गी|बकरी|मशरूम'],
    ['retail', 'shop|kirana|store|retail|dukaan|दुकान|किराना'],
    ['food', 'pickle|achaa?r|food|tiffin|snack|cake|bakery|papad|sweets?|spice|masala|kitchen|catering|juice|अचार|खाना|खाने|टिफ़िन|टिफिन|नमकीन|मिठाई|पापड़|मसाले|केक'],
    ['tech', 'app|software|website|computer|mobile repair|online platform|ऐप|सॉफ़्टवेयर|कंप्यूटर'],
    ['services', 'service|repair|tuition|coaching|clean|laundry|transport|photograph|सेवा|मरम्मत|ट्यूशन|कोचिंग|धुलाई']];
  const parseSector = text => (SECTOR_WORDS.find(s => word('(?:' + s[1] + ')(?:s|es|ing|er)?').test(String(text || ''))) || [''])[0];

  /* ---------- requests made in chat ---------- */
  const ASKING = word('how|what|which|why|when|where|should|can i|could i|do i|is it|कैसे|क्या|कौन|कब|क्यों|कहाँ|कितना|कितनी|कितने');
  const DOING = word('make|create|prepare|draft|write|set|update|change|add|remove|sold|bought|send|remind|log|record|बनाओ|बनाइए|बनाएँ|बनाएं|बना दो|बनाना है|तैयार करो|तैयार करें|लिखो|लिखें|लिखिए|करो|करें|कर दो|कीजिए|रखो|रखें|रख दो|जोड़ो|जोड़ें|घटाओ|भेजो|भेजें|दिलाओ|दिलाना|दिला दो|बेचे|बेचा|बेच दिए|आए|खरीदे|ख़रीदे');
  const KIND_WORDS = [['reminder', 'remind me|set (?:a )?reminder|due date|मुझे याद|याद दिलाना|याद दिलाओ|याद दिला दो|रिमाइंडर लगा\\S*'],
    ['message', 'message|whatsapp|मैसेज|मेसेज|संदेश'], ['invoice', 'invoice|bill|receipt|बिल|रसीद|इनवॉइस'],
    ['stock', 'stock|inventory|sold|bought|स्टॉक|बेचे|बेचा|बेच दिए|माल आया'], ['price', 'price|rate|दाम|कीमत|क़ीमत|रेट|भाव']];
  const TEMPLATES = [['remind', 'payment|pending|udhaar|udhar|reminder|भुगतान|बकाया|उधार|पैसे'], ['festival', 'festival|offer|discount|diwali|त्योहार|ऑफ़र|ऑफर|छूट|दिवाली'],
    ['batch', 'batch|fresh|ready|stock|नया|ताज़ा|ताजा|बैच|तैयार'], ['thanks', 'thank|review|feedback|धन्यवाद|शुक्रिया']];
  const stems = s => norm(s).match(/[\p{L}\p{M}]+/gu) || [];
  /* English item names are often said in Hindi */
  const SAME = { 'आम': 'mango', 'नींबू': 'lime', 'अचार': 'pickle', 'मिक्स': 'mixed', 'जार': 'jars', 'लेबल': 'labels', 'साबुन': 'soap' };
  function findItem(text, items) {
    const said = stems(text).map(w => SAME[w] || w.replace(/s$/, ''));
    let best = '', score = 0;
    for (const n of items || []) {
      const hit = stems(n).map(w => SAME[w] || w.replace(/s$/, '')).filter(w => said.includes(w)).length;
      if (hit > score) { score = hit; best = n; }
    }
    return best;
  }
  const MONTHS = ['jan|जनवरी', 'feb|फ़रवरी|फरवरी', 'mar|मार्च', 'apr|अप्रैल', 'may|मई', 'jun|जून', 'jul|जुलाई', 'aug|अगस्त', 'sep|सितंबर|सितम्बर', 'oct|अक्टूबर|अक्तूबर', 'nov|नवंबर', 'dec|दिसंबर'];
  const iso = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  function parseDate(text, now = new Date()) {
    const t = norm(text), at = n => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
    let m = t.match(/(\d{4})-(\d{2})-(\d{2})/); if (m) return m[0];
    if (word('tomorrow|कल').test(t)) return at(1);
    if (word('today|आज').test(t)) return at(0);
    if ((m = t.match(/(\d{1,3})\s*(?:days?|दिन)/))) return at(+m[1]);
    for (let i = 0; i < 12; i++) {
      if ((m = t.match(new RegExp('(\\d{1,2})\\s*(?:st|nd|rd|th)?\\s*(?:' + MONTHS[i] + ')'))) || (m = t.match(new RegExp('(?:' + MONTHS[i] + ')[a-z]*\\s*(\\d{1,2})')))) {
        const d = new Date(now.getFullYear(), i, +m[1]); if (d < new Date(at(0) + 'T00:00')) d.setFullYear(d.getFullYear() + 1); return iso(d);
      }
    }
    if ((m = t.match(/(\d{1,2})\s*(?:st|nd|rd|th|तारीख|तारीख़)/))) { const d = new Date(now.getFullYear(), now.getMonth(), +m[1]); if (+m[1] < now.getDate()) d.setMonth(d.getMonth() + 1); return iso(d); }
    return '';
  }
  const money = t => { const m = t.match(/(?:₹|rs\.?|@|\bat\b)\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*(?:रुपये|रुपए|रुपया|rupees|₹|के भाव|की दर)/); return m ? +(m[1] || m[2]) : null; };

  /* Returns what was asked for, or null for an ordinary question. Missing details stay empty for the founder to fill. */
  function parseAction(text, items, now) {
    const t = norm(text);
    if (!t || ASKING.test(t) || !DOING.test(t)) return null;
    const kind = (KIND_WORDS.find(k => word('(?:' + k[1] + ')(?:s)?').test(t)) || [])[0];
    if (!kind) return null;
    const item = findItem(t, items);
    if (kind === 'reminder') return { action: 'reminder', note: String(text).trim().slice(0, 140), date: parseDate(t, now) };
    if (kind === 'message') return { action: 'message', template: (TEMPLATES.find(x => word('(?:' + x[1] + ')(?:s)?').test(t)) || ['batch'])[0] };
    const rate = money(t);
    const rest = t.replace(/(?:₹|rs\.?|@|\bat\b)\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*(?:रुपये|रुपए|रुपया|rupees|₹|के भाव|की दर)/g, ' ').replace(/\d+\s*(?:g|gm|kg|ml|l|ग्राम|किलो)(?![\p{L}])/gu, ' ');
    const q = rest.match(/\d+/), qty = q ? +q[0] : null;
    if (kind === 'price') { const p = rate ?? qty; return { action: 'price', item, price: p }; }
    if (kind === 'stock') {
      const mode = word('sold|remove|reduce|less|बेचे|बेचा|बेच दिए|घटाओ|कम').test(t) ? 'remove' : word('add|bought|came|received|जोड़ो|जोड़ें|आए|आया|खरीदे|ख़रीदे').test(t) ? 'add' : 'set';
      return { action: 'stock', item, qty, mode };
    }
    const b = String(text).match(/(?:\b(?:to|for)\s+)([A-Za-z][\w .&']{2,40}?)(?=\s+(?:for|of|with|at)\b|[,.]|$)/i) || String(text).match(/^\s*([\p{L}\p{M} .]{2,40}?)\s+(?:को|के लिए|के नाम)(?![\p{L}\p{M}])/u);
    return { action: 'invoice', buyer: b ? b[1].trim() : '', item, qty, rate };
  }

  const looksLikeRequest = text => { const t = norm(text); return !!t && !ASKING.test(t) && DOING.test(t); };


  /* ---------- grant application: what must be known before anything is written ---------- */
  const NEEDS = [['name', p => p.name], ['bizName', p => p.bizName], ['idea', p => p.idea], ['city', p => p.city], ['state', p => p.state],
    ['problem', p => p.problem], ['customer', (p, f) => f.customer], ['loan', p => +p.loan > 0 && p.loan], ['use', (p, f) => f.use], ['age', p => +p.age > 0 && p.age]];
  const missingFacts = (profile, facts) => NEEDS.filter(([, get]) => !String(get(profile || {}, facts || {}) || '').trim()).map(([k]) => k);

  /* at most three flaws that could end the business; everything else is shown as a warning */
  const topFlaws = checks => [...checks.filter(x => x.s === 'red'), ...checks.filter(x => x.s === 'amb')].slice(0, 3);
  const verdictOf = checks => checks.some(x => x.s === 'red') ? 'stop' : checks.some(x => x.s === 'amb') ? 'change' : 'go';

  return { parseAmount, parseLocation, parseSector, parseDate, parseAction, findItem, looksLikeRequest, missingFacts, topFlaws, verdictOf };
})();
if (typeof module !== 'undefined') module.exports = LG;
