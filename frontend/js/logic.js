/* Pure rules with no page or network access, so they can be tested with node (tests/logic.test.mjs):
   understanding spoken or typed answers, reading requests made in chat, and the grant application checklist.
   Every number Saathi uses is read and calculated here, not by the AI model. */
const LG = (() => {
  /* digits of every app language (Devanagari, Gujarati, Tamil, Telugu, Kannada) start at these code points */
  const ZEROS = [0x966, 0xAE6, 0xBE6, 0xC66, 0xCE6];
  const norm = s => String(s || '').replace(/[०-९૦-૯௦-௯౦-౯೦-೯]/g, d => d.charCodeAt(0) - ZEROS.find(z => d.charCodeAt(0) - z >= 0 && d.charCodeAt(0) - z < 10)).replace(/(\d),(?=\d)/g, '$1').toLowerCase().trim();
  /* [^\p{L}\p{M}] instead of \b, which does not work on Indian scripts */
  const word = list => new RegExp('(?<![\\p{L}\\p{M}])(?:' + list + ')(?![\\p{L}\\p{M}])', 'iu');
  const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twenty: 20, thirty: 30, forty: 40, fifty: 50,
    hundred: 100, half: .5, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'बीस': 20, 'तीस': 30,
    'चालीस': 40, 'पचास': 50, 'सौ': 100, 'डेढ़': 1.5, 'ढाई': 2.5, 'आधा': .5, twelve: 12, fifteen: 15, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
    'बारह': 12, 'पंद्रह': 15, 'पन्द्रह': 15, 'पच्चीस': 25, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
    'ஒன்று': 1, 'ஒரு': 1, 'இரண்டு': 2, 'ரெண்டு': 2, 'மூன்று': 3, 'மூணு': 3, 'நான்கு': 4, 'நாலு': 4, 'ஐந்து': 5, 'அஞ்சு': 5, 'ஆறு': 6, 'ஏழு': 7, 'எட்டு': 8, 'ஒன்பது': 9, 'பத்து': 10,
    'பதினைந்து': 15, 'இருபது': 20, 'முப்பது': 30, 'நாற்பது': 40, 'ஐம்பது': 50, 'நூறு': 100, 'இருநூறு': 200, 'ஐநூறு': 500, 'இரண்டாயிரம்': 2000, 'மூவாயிரம்': 3000, 'நாலாயிரம்': 4000, 'ஐயாயிரம்': 5000,
    'பத்தாயிரம்': 10000, 'பதினைந்தாயிரம்': 15000, 'இருபதாயிரம்': 20000, 'முப்பதாயிரம்': 30000, 'நாற்பதாயிரம்': 40000, 'ஐம்பதாயிரம்': 50000,
    'ఒకటి': 1, 'ఒక': 1, 'రెండు': 2, 'మూడు': 3, 'నాలుగు': 4, 'ఐదు': 5, 'ఆరు': 6, 'ఏడు': 7, 'ఎనిమిది': 8, 'తొమ్మిది': 9, 'పది': 10, 'పదిహేను': 15, 'ఇరవై': 20, 'ముప్పై': 30, 'నలభై': 40, 'యాభై': 50, 'వంద': 100,
    'ಒಂದು': 1, 'ಎರಡು': 2, 'ಮೂರು': 3, 'ನಾಲ್ಕು': 4, 'ಐದು': 5, 'ಆರು': 6, 'ಏಳು': 7, 'ಎಂಟು': 8, 'ಒಂಬತ್ತು': 9, 'ಹತ್ತು': 10, 'ಹದಿನೈದು': 15, 'ಇಪ್ಪತ್ತು': 20, 'ಮೂವತ್ತು': 30, 'ನಲವತ್ತು': 40, 'ಐವತ್ತು': 50, 'ನೂರು': 100, 'ಐನೂರು': 500,
    'दोन': 2, 'पाच': 5, 'सहा': 6, 'नऊ': 9, 'दहा': 10, 'पंधरा': 15, 'वीस': 20, 'चाळीस': 40, 'पन्नास': 50, 'शंभर': 100,
    'એક': 1, 'બે': 2, 'ત્રણ': 3, 'ચાર': 4, 'પાંચ': 5, 'છ': 6, 'સાત': 7, 'આઠ': 8, 'નવ': 9, 'દસ': 10, 'પંદર': 15, 'વીસ': 20, 'ત્રીસ': 30, 'ચાલીસ': 40, 'પચાસ': 50, 'સો': 100 };
  const HUNDRED = ['hundred', 'सौ', 'शे', 'સો', 'వందల', 'వందలు'];
  const UNITS = [[/^(crores?|करोड़|करोड|कोटी|cr|கோடி|కోట|ಕೋಟಿ|કરોડ)/, 1e7], [/^(lakhs?|lacs?|लाख|லட்ச|இலட்ச|లక్ష|ಲಕ್ಷ|લાખ)/, 1e5], [/^(thousand|hazaa?r|हज़ार|हजार|ஆயிர|వేల|వేయి|వెయ్యి|ಸಾವಿರ|હજાર|k(?![a-z]))/, 1e3]];
  const NONE = 'nothing|zero|none|no money|not yet|no sales|कुछ नहीं|कुछ भी नहीं|शून्य|अभी नहीं|पैसे नहीं|बिक्री नहीं|எதுவும் இல்லை|ஒன்றும் இல்லை|ஒன்றுமில்லை|பணம் இல்லை|விற்பனை இல்லை|பூஜ்யம்|ఏమీ లేదు|ఏమీ లేవు|ఏం లేదు|డబ్బు లేదు|సున్నా|ಏನೂ ಇಲ್ಲ|ಏನಿಲ್ಲ|ಹಣ ಇಲ್ಲ|ಶೂನ್ಯ|ಸೊನ್ನೆ|काही नाही|काहीच नाही|पैसे नाही|કંઈ નહીં|કંઈ નથી|કશું નથી|પૈસા નથી|શૂન્ય';

  /* "50 हज़ार", "2 lakh", "pachas hazar" written in words, "₹1,50,000". Null when no amount is found: never a guess. */
  function parseAmount(text) {
    const t = norm(text);
    const tok = t.match(/\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) || [];
    let total = 0, cur = null, found = false;
    for (const w of tok) {
      const unit = UNITS.find(u => u[0].test(w));
      if (/^\d/.test(w)) { if (found && cur !== null) break; cur = +w; }
      else if (HUNDRED.includes(w)) cur = (cur || 1) * 100;
      else if (Object.hasOwn(WORDS, w)) cur = (cur || 0) + WORDS[w];
      else if (unit && cur !== null) { total += cur * unit[1]; cur = null; found = true; }
      else if (unit && w === tok[0]) { total += unit[1]; found = true; } /* "thousand rupees" said without "one" */
      else if (cur !== null || found) break;
    }
    if (cur !== null) { total += cur; found = true; }
    if (found) return Math.round(total);
    return word(NONE).test(t) ? 0 : null;
  }

  const STATE_WORDS = { 'Uttar Pradesh': 'uttar pradesh|उत्तर प्रदेश|यूपी|lucknow|लखनऊ|kanpur|कानपुर|varanasi|वाराणसी|बनारस|gorakhpur|गोरखपुर|agra|आगरा',
    'Tamil Nadu': 'tamil nadu|तमिलनाडु|तमिल नाडु|chennai|चेन्नई|madurai|मदुरै|coimbatore|தமிழ்நாடு|தமிழ் நாடு|சென்னை|மதுரை|கோயம்புத்தூர்|கோவை|திருச்சி|சேலம்', 'Maharashtra': 'maharashtra|महाराष्ट्र|mumbai|मुंबई|pune|पुणे|nagpur|नागपुर|nashik|नासिक',
    'Karnataka': 'karnataka|कर्नाटक|bengaluru|bangalore|बेंगलुरु|mysuru|mysore|ಕರ್ನಾಟಕ|ಬೆಂಗಳೂರು|ಮೈಸೂರು|ಹುಬ್ಬಳ್ಳಿ|ಮಂಗಳೂರು|ಬೆಳಗಾವಿ', 'Bihar': 'bihar|बिहार|patna|पटना|gaya|गया जी|muzaffarpur|मुज़फ्फरपुर',
    'Rajasthan': 'rajasthan|राजस्थान|jaipur|जयपुर|jodhpur|जोधपुर|udaipur', 'West Bengal': 'west bengal|पश्चिम बंगाल|kolkata|कोलकाता', 'Gujarat': 'gujarat|गुजरात|ahmedabad|अहमदाबाद|surat|सूरत|rajkot|ગુજરાત|અમદાવાદ|સુરત|રાજકોટ|વડોદરા|ભાવનગર',
    'Delhi': 'delhi|दिल्ली', 'Kerala': 'kerala|केरल|kochi|thiruvananthapuram', 'Telangana': 'telangana|तेलंगाना|hyderabad|हैदराबाद|warangal|తెలంగాణ|హైదరాబాద్|వరంగల్|కరీంనగర్|నిజామాబాద్', 'Madhya Pradesh': 'madhya pradesh|मध्य प्रदेश|bhopal|भोपाल|indore|इंदौर' };
  const FILLER = 'i|am|we|are|live|living|stay|from|in|at|near|my|is|city|town|village|district|मैं|हम|में|से|के|पास|रहती|रहता|रहते|हूँ|हूं|हैं|है|शहर|गाँव|गांव|ज़िला|जिला|क़स्बा|மாவட்டம்|கிராமம்|ஊர்|ஊரில்|நான்|நாங்கள்|வசிக்கிறேன்|வசிக்கிறோம்|இருக்கிறேன்|இருந்து|నేను|మేము|లో|ఉంటాను|ఉంటాము|ఉంటున్నాను|నుండి|గ్రామం|జిల్లా|ఊరు|ನಾನು|ನಾವು|ಇದ್ದೇನೆ|ಇರುತ್ತೇನೆ|ವಾಸಿಸುತ್ತೇನೆ|ವಾಸವಾಗಿದ್ದೇನೆ|ಗ್ರಾಮ|ಹಳ್ಳಿ|ಜಿಲ್ಲೆ|मी|आम्ही|मध्ये|राहतो|राहते|आहे|गाव|गावात|जिल्हा|હું|અમે|માં|રહું|રહીએ|છું|છીએ|ગામ|ગામમાં|જિલ્લો';
  function parseLocation(text) {
    const t = String(text || '').trim();
    const state = Object.keys(STATE_WORDS).find(s => word(STATE_WORDS[s]).test(t)) || '';
    let city = t.split(/[,।\n]/)[0];
    city = city.split(/\s+/).filter(w => w && !word(FILLER).test(w)).join(' ').replace(/[.?!]+$/, '');
    if (state && word(state.toLowerCase()).test(city)) city = city.replace(new RegExp(state, 'i'), '').trim();
    const rural = word('village|gaon|गाँव|गांव|ग्रामीण|rural|गाव|गावात|ગામ|ગામમાં').test(t) || /கிராம|గ్రామ|పల్లె|ಹಳ್ಳಿ|ಗ್ರಾಮ/.test(t);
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
  /* Tamil, Telugu, Kannada, Marathi and Gujarati words take endings, so only their beginnings are compared */
  const SECTOR_STEMS = { beauty: 'அழகு|பார்லர்|சோப்பு|బ్యూటీ|పార్లర్|సబ్బు|ಬ್ಯೂಟಿ|ಪಾರ್ಲರ್|ಸೋಪ್|ಸಾಬೂನು|साबण|પાર્લર|સાબુ',
    crafts: 'தையல்|சேலை|புடவை|துணி|கைவினை|நெசவு|కుట్టు|చీర|బట్టలు|చేనేత|హస్తకళ|ಹೊಲಿಗೆ|ಸೀರೆ|ಬಟ್ಟೆ|ನೇಯ್ಗೆ|ಕರಕುಶಲ|शिवण|साडी|साड्या|कपडे|हस्तकला|સિલાઈ|સાડી|કપડા|હસ્તકલા|ભરતકામ',
    agri: 'பால்|விவசாய|காய்கறி|கோழி|ஆடு|காளான்|పాలు|వ్యవసాయ|కూరగాయ|కోళ్ల|మేక|పుట్టగొడుగు|ಹಾಲು|ಹಾಲಿನ|ಕೃಷಿ|ತರಕಾರಿ|ಕೋಳಿ|ಮೇಕೆ|ಅಣಬೆ|शेती|दूध|भाजी|कोंबडी|शेळी|ખેતી|દૂધ|શાકભાજી|મરઘા|બકરી',
    retail: 'கடை|மளிகை|దుకాణ|కిరాణా|షాపు|ಅಂಗಡಿ|ಕಿರಾಣಿ|दुकान|किराणा|દુકાન|કિરાણા|કરિયાણા',
    food: 'ஊறுகாய்|உணவு|சமையல்|சாப்பாடு|இட்லி|தோசை|பலகார|இனிப்பு|அப்பள|மசாலா|టిఫిన్|పచ్చడి|ఊరగాయ|భోజన|వంట|ఆహార|స్వీట్|మిఠాయి|అప్పడా|మసాలా|ಉಪ್ಪಿನಕಾಯಿ|ಊಟ|ತಿಂಡಿ|ಅಡುಗೆ|ಆಹಾರ|ಸಿಹಿ|ಹಪ್ಪಳ|ಮಸಾಲೆ|लोणचे|लोणची|जेवण|डबा|खाद्य|मिठाई|पापड|मसाल|અથાણ|ખાવા|ટિફિન|નાસ્તા|મીઠાઈ|પાપડ|મસાલા|રસોઈ',
    services: 'பழுது|டியூஷன்|சலவை|రిపేర్|ట్యూషన్|లాండ్రీ|ರಿಪೇರಿ|ಟ್ಯೂಷನ್|ದುರಸ್ತಿ|दुरुस्ती|शिकवणी|રિપેર|ટ્યુશન' };
  const parseSector = text => {
    const t = String(text || '');
    return (SECTOR_WORDS.find(s => word('(?:' + s[1] + ')(?:s|es|ing|er)?').test(t)) || Object.entries(SECTOR_STEMS).find(([, w]) => new RegExp('(?<![\\p{L}\\p{M}])(?:' + w + ')', 'u').test(t)) || [''])[0];
  };

  /* ---------- the voice version: short spoken replies ---------- */
  const YES = 'yes|yeah|yep|ok|okay|right|correct|sure|हाँ|हां|जी|ठीक|सही|बिल्कुल|हो|होय|बरोबर|ஆம்|ஆமாம்|ஆமா|சரி|ஓகே|అవును|అవునండి|సరే|సరైనది|ఓకే|ಹೌದು|ಸರಿ|ಓಕೆ|ಆಯ್ತು|હા|હાજી|બરાબર|સાચું|ઠીક|ઓકે';
  const NO = "no|nope|not|don't|wrong|cancel|stop|नहीं|नही|ना|मत|गलत|ग़लत|नाही|नको|चूक|चुकीचे|இல்லை|இல்ல|வேண்டாம்|தவறு|தப்பு|కాదు|వద్దు|లేదు|తప్పు|ಇಲ್ಲ|ಬೇಡ|ಅಲ್ಲ|ತಪ್ಪು|ના|નહીં|નહિ|નથી|ખોટું";
  /* "no" wins when both are said ("no, that is not right"); nothing clear gives '' so the question is asked again */
  function yesNo(text) {
    const t = norm(text).replace(/(हाँ|हां) ना(?![\p{L}\p{M}])/u, '$1');
    return word(NO).test(t) ? 'no' : word(YES).test(t) ? 'yes' : '';
  }
  /* "Nothing to do", "not now" -> 'none'. "Wait", "one minute", "later" -> 'wait'. Otherwise ''.
     Every word said has to belong here, so "nothing is selling in my shop" stays a real answer. */
  const flat = s => norm(String(s || '').replace(/[’‘]/g, "'")).normalize('NFD').replace(/\u093c/g, ''); /* ज़ and ज are heard alike */
  const IDLE_WORDS = new Set(flat(`nothing i i'm im am have has got there is there's to do now right for today at the moment just no ok okay yes thanks thank you else any anything want need don't dont not saathi please all it's its fine leave it me work really currently hmm kuch bhi nahi nahin karna hai abhi
    wait hold on hang one 1 a minute minutes second seconds sec later let think thinking give some time little bit will i'll tell after while ruko
    मुझे मेरे मेरा मैं को अभी आज कुछ भी नहीं नही करना करने करनी है हैं हूँ हूं चाहिए बस कोई काम जी साथी फ़िलहाल अब और के लिए पास तो धन्यवाद शुक्रिया रहने दो दीजिए दें छोड़ो छोड़िए ज़रूरत की अच्छा ठीक समय पूछना बताना रुको रुकिए रुकें रुक जाओ जाइए ठहरो ठहरिए इंतज़ार इंतजार करो करें कीजिए एक मिनट थोड़ी थोड़ा देर बाद में सोचने सोच रहा रही बताऊँगा बताऊंगा बताऊँगी बताऊंगी बताता बताती ज़रा
    எனக்கு நான் இப்போது இப்போ இப்ப இப்போதைக்கு இன்று இன்னைக்கு செய்ய செய்வதற்கு பண்ண ஒன்றும் ஒண்ணும் எதுவும் ஒன்றுமில்லை ஒண்ணுமில்ல எதுவுமில்லை இல்லை இல்ல வேண்டாம் வேலை எந்த சாத்தி நன்றி சரி வேறு தேவை தேவையில்லை கேட்க காத்திரு காத்திருங்கள் காத்திருங்க கொஞ்சம் பொறு பொறுங்கள் பொறுங்க இரு இருங்கள் இருங்க ஒரு நிமிடம் நிமிஷம் நேரம் பிறகு அப்புறம் அப்புறமா சொல்கிறேன் சொல்றேன் யோசிக்கிறேன்
    నాకు నేను ఇప్పుడు ఇప్పటికి ఈరోజు చేయడానికి చేయాల్సింది చేయాలని చేయాలి పని ఏ ఏమీ ఏమి ఏం లేదు లేవు వద్దు అవసరం సాథి సాథీ ధన్యవాదాలు సరే ఇంకా అడగడానికి ఆగు ఆగండి ఉండు ఉండండి ఒక్క ఒక నిమిషం తర్వాత తరువాత వేచి కాస్త కొంచెం చెప్తాను చెబుతాను సేపు ఆలోచిస్తున్నాను
    ನನಗೆ ನಾನು ಈಗ ಇವತ್ತು ಇಂದು ಮಾಡಲು ಮಾಡೋಕೆ ಮಾಡುವುದು ಕೆಲಸ ಯಾವ ಯಾವುದೂ ಏನೂ ಏನು ಏನಿಲ್ಲ ಇಲ್ಲ ಬೇಡ ಅಗತ್ಯ ಅಗತ್ಯವಿಲ್ಲ ಸಾಥಿ ಧನ್ಯವಾದ ಧನ್ಯವಾದಗಳು ಸರಿ ಬೇರೆ ಸದ್ಯಕ್ಕೆ ತಾಳು ತಾಳಿ ನಿಲ್ಲು ನಿಲ್ಲಿ ಇರು ಇರಿ ಕಾಯಿರಿ ಒಂದು ನಿಮಿಷ ಆಮೇಲೆ ನಂತರ ಸ್ವಲ್ಪ ಹೊತ್ತು ಹೇಳುತ್ತೇನೆ ಹೇಳ್ತೀನಿ ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ
    मला मी माझ्याकडे आता आत्ता सध्या करायचं करायचे करायला काही काहीच पण नाही नको कोणतंही गरज आहे राहू दे द्या दुसरं विचारायचं थांब थांबा मिनिट नंतर थोडा थोडं थोड्या वेळ वेळाने विचार करतो करते सांगतो सांगते जरा
    મને મારે મારી પાસે હું અત્યારે હમણાં આજે કરવું કરવાનું કરવા કંઈ કઈ કાંઈ કશું પણ કોઈ કામ નહીં નહિ નથી જોઈતું જોઈએ બસ સાથી આભાર ઠીક છે બીજું માટે રહેવા દો જરૂર રાહ જો જુઓ ઊભા ઉભા રહો થોભો એક મિનિટ પછી જરા થોડી વાર કહીશ કહું છું વિચારું`).split(/\s+/));
  const WAIT = word(flat("wait|hold on|hang on|(?:one|1|a) (?:minute|second|sec|moment)|later|let me think|some time|a little time|ruko|रुको|रुकिए|रुकें|रुक जाओ|रुक जाइए|ठहरो|ठहरिए|इंतज़ार|एक मिनट|1 मिनट|थोड़ी देर|थोड़ा समय|बाद में|सोचने दो|सोच रहा|सोच रही|காத்திரு|காத்திருங்கள்|காத்திருங்க|பொறு|பொறுங்கள்|பொறுங்க|இரு|இருங்கள்|இருங்க|ஒரு நிமிடம்|ஒரு நிமிஷம்|பிறகு|அப்புறம்|அப்புறமா|யோசிக்கிறேன்|ఆగు|ఆగండి|ఉండు|ఉండండి|ఒక్క నిమిషం|ఒక నిమిషం|తర్వాత|తరువాత|ఆలోచిస్తున్నాను|ತಾಳು|ತಾಳಿ|ನಿಲ್ಲು|ನಿಲ್ಲಿ|ಇರು|ಇರಿ|ಕಾಯಿರಿ|ಒಂದು ನಿಮಿಷ|ಆಮೇಲೆ|ನಂತರ|ಯೋಚಿಸುತ್ತಿದ್ದೇನೆ|थांब|थांबा|एक मिनिट|नंतर|थोडा वेळ|थोड्या वेळाने|विचार करतो|विचार करते|રાહ જો|રાહ જુઓ|ઊભા રહો|ઉભા રહો|થોભો|એક મિનિટ|પછી|વિચારું છું"));
  const NOTHING = word(flat("nothing|no thanks|no thank you|not now|not today|no work|leave it|(?:don't|dont|do not) (?:want|need|have) (?:to do )?anything|kuch (?:bhi )?nahin?|कुछ .*नहीं|कुछ नहीं|अभी नहीं|नहीं चाहिए|काम नहीं|ज़रूरत नहीं|रहने दो|रहने दीजिए|रहने दें|छोड़ो|छोड़िए|(?:ஒன்றும்|ஒண்ணும்|எதுவும்) (?:.* )?(?:இல்லை|இல்ல|வேண்டாம்)|ஒன்றுமில்லை|ஒண்ணுமில்ல|எதுவுமில்லை|(?:இப்போது|இப்போ|இப்ப) வேண்டாம்|வேலை இல்லை|வேலை இல்ல|தேவையில்லை|தேவை இல்லை|(?:ఏమీ|ఏమి|ఏం) (?:.* )?(?:లేదు|లేవు|వద్దు)|ఇప్పుడు వద్దు|పని లేదు|అవసరం లేదు|(?:ಏನೂ|ಏನು|ಯಾವುದೂ) (?:.* )?(?:ಇಲ್ಲ|ಬೇಡ)|ಏನಿಲ್ಲ|ಈಗ ಬೇಡ|ಕೆಲಸ ಇಲ್ಲ|ಅಗತ್ಯ ಇಲ್ಲ|ಅಗತ್ಯವಿಲ್ಲ|(?:काही|काहीच) (?:.* )?(?:नाही|नको)|(?:आता|आत्ता) नको|काम नाही|गरज नाही|राहू दे|राहू द्या|(?:કંઈ|કઈ|કાંઈ|કશું) (?:.* )?(?:નહીં|નહિ|નથી)|(?:હમણાં|અત્યારે) નહીં|કામ નથી|જરૂર નથી|રહેવા દો"));
  function idleSaid(text) {
    const said = flat(text).match(/[\p{L}\p{M}\d']+/gu) || [], t = said.join(' ');
    if (!said.length || !said.every(w => IDLE_WORDS.has(w))) return '';
    return WAIT.test(t) ? 'wait' : NOTHING.test(t) ? 'none' : '';
  }
  /* Which of the things offered was said: by its place ("two"), or by a word of its name. '' when it is not clear. */
  function pickSaid(text, names) {
    const t = norm(text), said = t.match(/[\p{L}\p{M}\d]+/gu) || [], n = said.length <= 3 ? parseAmount(t) : null;
    if (n >= 1 && n <= names.length) return n - 1;
    const score = names.map(x => { const w = (norm(x).match(/[\p{L}\p{M}]{2,}/gu) || []); return w.filter(a => said.some(b => a === b || (a.length > 3 && b.length > 3 && (a.startsWith(b) || b.startsWith(a))))).length / (w.length || 1); });
    const best = Math.max(...score, 0);
    return best > 0 && score.filter(x => x === best).length === 1 ? score.indexOf(best) : -1;
  }
  const DIGIT_WORDS = { zero: 0, oh: 0, 'शून्य': 0, 'ज़ीरो': 0, 'जीरो': 0, 'பூஜ்யம்': 0, 'பூஜ்ஜியம்': 0, 'సున్నా': 0, 'ಸೊನ್ನೆ': 0, 'ಶೂನ್ಯ': 0, 'શૂન્ય': 0 };
  /* a mobile number said aloud: ten digits starting with 6-9, or '' */
  function parsePhone(text) {
    let d = '', twice = 1;
    for (const w of norm(text).match(/\d+|[\p{L}\p{M}]+/gu) || []) {
      const v = /^\d/.test(w) ? w : Object.hasOwn(DIGIT_WORDS, w) ? '0' : Object.hasOwn(WORDS, w) && WORDS[w] < 10 && WORDS[w] % 1 === 0 ? String(WORDS[w]) : '';
      if (w === 'double' || w === 'डबल') { twice = 2; continue; }
      d += v.repeat(twice); twice = 1;
    }
    d = d.length === 12 && d.startsWith('91') ? d.slice(2) : d.length === 11 && d[0] === '0' ? d.slice(1) : d;
    return /^[6-9]\d{9}$/.test(d) ? d : '';
  }

  /* ---------- interview answers ---------- */
  const UNSURE = "don't know|do not know|not sure|no idea|पता नहीं|मालूम नहीं|माहीत नाही|माहिती नाही|தெரியாது|தெரியல|தெரியவில்லை|తెలియదు|తెలీదు|ಗೊತ್ತಿಲ್ಲ|ખબર નથી";
  /* what is missing from an answer: empty, unsure, short, number (a figure was needed), long, or ok */
  function answerKind(needsNumber, text) {
    const a = String(text || '').trim(), w = a.split(/\s+/).filter(Boolean).length, has = /\p{Nd}/u.test(a) || parseAmount(a) !== null;
    if (!a) return 'empty';
    if (w < 9 && word(UNSURE).test(a)) return 'unsure';
    /* a figure says a lot in few words; Tamil, Telugu and Kannada join words, so the same sentence has fewer of them */
    if (w < (has || /[\u0B80-\u0CFF]/.test(a) ? 3 : 4)) return 'short';
    if (needsNumber && !has) return 'number';
    return w > 70 ? 'long' : 'ok';
  }
  /* The practice interviewer that needs no AI: each interviewer cares about different things and asks once more when an answer is weak. */
  const TOPICS = { bank: ['what', 'sales', 'money', 'repay', 'risk', 'papers', 'why'], investor: ['who', 'unit', 'rival', 'next100', 'money', 'risk', 'why'], panel: ['what', 'who', 'sales', 'learned', 'rival', 'risk', 'week'] };
  const FIGURES = ['sales', 'unit', 'next100', 'money', 'repay', 'week'], MOST = 7;
  function nextAsk(who, turns) {
    const last = turns[turns.length - 1];
    if (turns.length >= MOST) return null;
    if (last && last.t && !last.fu) {
      const k = answerKind(FIGURES.includes(last.t), last.a);
      if (k !== 'ok' && k !== 'long') return { t: last.t, fu: k };
    }
    const t = (TOPICS[who] || TOPICS.bank).find(x => !turns.some(y => y.t === x));
    return t ? { t, fu: '' } : null;
  }
  /* one line per thing asked about, judged on the last answer to it */
  function interviewScore(turns) {
    const by = new Map();
    turns.forEach((x, i) => by.set(x.t || i, { ...x, k: answerKind(FIGURES.includes(x.t), x.a) }));
    const list = [...by.values()];
    return { list, n: list.length, good: list.filter(x => x.k === 'ok' || x.k === 'long').length };
  }

  /* The amount in "sold 5 jars for 900 rupees" is the one beside the word for rupees. With several numbers and no such word it is not
     clear which one is meant, so the answer is null and Saathi asks. */
  const RUPEE = /^(₹|rs|rupees?|रुपये|रुपए|रुपया|रुपयों|रुपयात|रुपयांना|ரூபா|రూపా|ರೂಪಾ|રૂપિ)/;
  function spokenPrice(text) {
    const tok = norm(text).match(/₹|\d+(?:\.\d+)?|[\p{L}\p{M}]+/gu) || [], isNum = w => /^\d/.test(w) || Object.hasOwn(WORDS, w) || HUNDRED.includes(w) || UNITS.some(u => u[0].test(w));
    const runs = []; tok.forEach((w, i) => { if (!isNum(w)) return; const r = runs[runs.length - 1]; if (r && r.to === i) { r.to = i + 1; r.w.push(w); } else runs.push({ at: i, to: i + 1, w: [w] }); });
    const near = runs.filter(r => RUPEE.test(tok[r.to] || '') || RUPEE.test(tok[r.at - 1] || '')), pick = near.length ? near[near.length - 1] : runs.length === 1 ? runs[0] : null;
    return pick ? parseAmount(pick.w.join(' ')) : runs.length ? null : parseAmount(text);
  }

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

  return { parseAmount, spokenPrice, parseLocation, parseSector, parseDate, parseAction, findItem, looksLikeRequest, missingFacts, topFlaws, verdictOf, yesNo, idleSaid, pickSaid, parsePhone, answerKind, nextAsk, interviewScore, MOST };
})();
if (typeof module !== 'undefined') module.exports = LG;
