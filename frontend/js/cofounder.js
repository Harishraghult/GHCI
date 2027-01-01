/* The co-founder flow: "Talk to Saathi" (six questions by voice or text), the grant application draft,
   actions prepared from chat, and what is known about each official source. Loaded before tools.js. */

const canHear = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);
const micFor = id => canHear() ? `<button type="button" class="tool" data-mic="${id}">${MIC} ${L('Speak', 'बोलें')}</button>` : '';

/* ================= read aloud ================= */
/* The server's voices cover every language. The phone's own voice is the fallback. */
const player = new Audio(), CLIPS = new Map();
let playing = '';
/* a few milliseconds of silence, played during the tap so that the browser allows the clip that arrives later */
const SILENT = () => { const b = new Uint8Array(844), v = new DataView(b.buffer), put = (at, s) => [...s].forEach((c, i) => { b[at + i] = c.charCodeAt(0); });
  put(0, 'RIFF'); v.setUint32(4, 836, true); put(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); put(36, 'data'); v.setUint32(40, 800, true); b.fill(128, 44);
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' })); };
let silent = '';
function stopSpeaking() { playing = ''; player.pause(); if (window.speechSynthesis) speechSynthesis.cancel(); }
function phoneSpeak(text) {
  try {
    const u = new SpeechSynthesisUtterance(text); u.lang = VOICE();
    const v = speechSynthesis.getVoices();
    if (v.length && !v.some(x => x.lang.replace('_', '-').toLowerCase().startsWith(S.lang))) toast(L('This phone has no voice for your language yet. You can add one in its text-to-speech settings.', 'इस फ़ोन में आपकी भाषा की आवाज़ नहीं है। इसे टेक्स्ट-टू-स्पीच सेटिंग में जोड़ सकते हैं।', 'இந்தக் கருவியில் உங்கள் மொழிக் குரல் இல்லை. உரை-பேச்சு அமைப்பில் சேர்க்கலாம்.'));
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch (err) { toast(tr('Read-aloud is not available here')); }
}
/* one saved clip for each sentence and language, shared by the Listen buttons and the voice version */
async function clipOf(text, lang) {
  const key = lang + '|' + text;
  if (!CLIPS.has(key)) {
    const r = await fetch('/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: text.slice(0, 1500), lang }) });
    if (!r.ok) throw new Error('voice ' + r.status);
    CLIPS.set(key, URL.createObjectURL(await r.blob()));
  }
  return CLIPS.get(key);
}
async function speakText(text) {
  const key = S.lang + '|' + text, again = playing === key;
  stopSpeaking();
  if (again) return; /* a second tap stops it */
  if (!API || !API.voice) { phoneSpeak(text); return; }
  playing = key;
  if (!CLIPS.has(key)) { player.src = silent || (silent = SILENT()); player.play().catch(() => {}); }
  try { await clipOf(text, S.lang); } catch (e) { if (playing === key) { playing = ''; phoneSpeak(text); } return; }
  if (playing !== key) return;
  player.src = CLIPS.get(key);
  player.play().catch(() => { playing = ''; toast(L('Tap Listen once more.', 'सुनें को एक बार फिर दबाएँ।')); });
}
player.addEventListener('ended', () => { if (player.src !== silent && !playing.startsWith('say|')) playing = ''; });
addEventListener('hashchange', stopSpeaking);

/* ================= new and returning people ================= */
/* The server keeps this for each account (users.onboarded, visits, prev_visit). New means the first setup is not finished or skipped. */
const isNew = () => !!USER && USER.status === 'new';
const firstName = () => esc(nm(P().name).split(' ')[0] || nm(USER.name).split(' ')[0]);
async function finishSetup() {
  if (!isNew()) return;
  let u = { status: 'returning' }; /* if the server cannot be reached the person still goes on; it is recorded the next time */
  try { u = await AUTH.onboarded(); } catch (e) { console.warn(e); }
  if (USER) Object.assign(USER, u);
}
/* the first screen after signing up: one decision, nothing else */
function newHome() {
  const iv = S.iv, half = role() === 'entrepreneur' && iv && (iv.step > 0 || (iv.a.business || '').trim());
  const gets = role() === 'supporter'
    ? [L('Founders who fit what you offer', 'आपकी मदद से मेल खाते संस्थापक'), L('Every business checked by a person', 'हर व्यवसाय की जाँच एक व्यक्ति करता है'), L('News on what your support has done', 'आपके साथ से क्या हुआ, इसकी ख़बर')]
    : [L('Government schemes that may fit you', 'सरकारी योजनाएँ जो आपके काम आ सकती हैं'), L('An honest test of your idea and your price', 'आपके विचार और दाम की ईमानदार जाँच'), L('One clear next step at a time', 'एक बार में एक साफ़ अगला कदम')];
  const main = role() === 'supporter'
    ? `<div class="talk"><h2>${L('How can you help founders?', 'आप संस्थापकों की कैसे मदद कर सकते हैं?')}</h2><p>${L('Three short questions. You can change the answers later.', 'तीन छोटे सवाल। जवाब बाद में बदल सकते हैं।')}</p><div class="talk2"><a class="pill" href="#start">${L('Start', 'शुरू करें')} ${ARROW}</a></div></div>`
    : half ? `<div class="talk"><h2>${L('Carry on where you stopped', 'जहाँ रुके थे, वहीं से आगे बढ़ें')}</h2><p>${L('Your answers are saved.', 'आपके जवाब सहेजे हुए हैं।')}</p><div class="talk2"><a class="pill" href="#start">${L('Carry on', 'आगे बढ़ें')} ${ARROW}</a></div></div>`
    : talkHTML();
  return `<section class="pagehead home newhome"><div class="g-gridbg"></div><div class="ph-in"><div class="ph-copy"><span class="g-chip"><i class="g-dot"></i>${role() === 'supporter' ? L('New investor', 'नए निवेशक') : L('New entrepreneur', 'नए उद्यमी')}</span><h1>${L('Welcome', 'स्वागत है')}, <em>${firstName()}</em></h1>${main}<button class="linkbtn skip" data-co="skip">${L('Skip for now', 'अभी छोड़ें')}</button></div>
  <div class="ph-art"><div class="ph-core"><div class="ph-pic"><img src="img/${role() === 'supporter' ? 'team-1' : 'sewing'}.jpg" alt="" style="object-position:${role() === 'supporter' ? '50% 45%' : '72% 40%'}"></div></div></div></div></section>
  <section class="card gets"><h2>${L('What you will get', 'आपको क्या मिलेगा')}</h2><ul>${gets.map(x => `<li>${esc(x)}</li>`).join('')}</ul></section>`;
}
/* for someone coming back: what happened to them while they were away */
function sinceHTML() {
  const t0 = USER.prevVisit; if (!t0) return '';
  const f = need('feed'), po = C.portfolio, ids = new Set(po && po.items ? [...po.items.map(q => q.fund.id), ...po.saved.map(x => x.id)] : []);
  /* an investor also hears from the businesses they backed or saved */
  const watched = ((f && f.public) || []).filter(e => ['fund_update', 'funded'].includes(e.kind) && ids.has(e.id));
  const rows = [...((f && f.mine) || []), ...watched].filter(e => e.created > t0).sort((a, b) => b.created - a.created).slice(0, 4);
  return `<section class="card since"><div class="row between"><h2>${L('Since your last visit', 'आपके पिछली बार आने के बाद')}</h2><span class="note">${esc(ago(t0))}</span></div>${rows.map(feedRow).join('') || `<p class="note">${L('Nothing new for you yet.', 'अभी आपके लिए कुछ नया नहीं है।')}</p>`}</section>`;
}
{ const setup = V.setup; V.setup = p => setup(p) + (isNew() && role() === 'supporter' ? `<div class="row topgap"><button class="btn alt" data-co="skip">${L('Done, go to Home', 'हो गया, होम पर जाएँ')}</button></div>` : ''); }

/* ================= Home: one page for each kind of person =================
   V.home picks by role and history, never by what happens to be filled in:
   first-time entrepreneur and first-time investor -> newHome(); returning entrepreneur -> entHome(); returning investor -> supHome().
   A returning person who never answered the questions sees them as their next step, not as a first visit. */
const running = () => P().track === 'existing';
/* rows the person wrote themselves, without the sample rows every new account starts with */
const ownLedger = () => S.ledger.filter(x => (USER && USER.demo) || !DEF().ledger.some(y => y.t === x.t && y.a === x.a));
function talkHTML() {
  return `<div class="talk"><h2>${L('Talk to Saathi', 'साथी से बात करें')}</h2><p>${L('Speak or type. Six short questions.', 'बोलें या लिखें। छह छोटे सवाल।')}</p>
  <div class="talk2"><button class="pill" data-co="start" data-path="idea">${L('I have an idea', 'मेरे पास एक विचार है')} ${ARROW}</button><button class="pill" data-co="start" data-path="business">${L('I already run a business', 'मेरा व्यवसाय पहले से है')} ${ARROW}</button></div>
  <button class="linkbtn" data-act="chatOpen">${L('Just ask a question', 'सिर्फ़ एक सवाल पूछें')}</button></div>`;
}
/* the top of Home for anyone coming back: greeting, one next step, then their own numbers */
function backHome({ chip, img, pos, step, more = '', tiles }) {
  return `<section class="pagehead home"><div class="g-gridbg"></div><div class="ph-in"><div class="ph-copy"><span class="g-chip"><i class="g-dot"></i>${esc(chip)}</span>
  <h1>${esc(USER.visits > 1 ? L('Welcome back', 'फिर से स्वागत है') : t('hi'))}, <em>${firstName()}</em></h1>
  <div class="talk nextone"><span class="h-now">${L('Your next step', 'आपका अगला कदम')}</span><p class="h-task">${esc(step.text)}</p><div class="row">${step.go || ''}${speakBtn(step.text)}</div>${more}</div></div>
  <div class="ph-art"><div class="ph-core"><div class="ph-pic"><img src="img/${img}.jpg" alt="" style="object-position:${pos}"></div></div></div></div></section>
  <section class="mynums">${tiles.map(([v, k, n, l]) => linkTo(v, k, '', 'card mynum').replace('></a>', `><b>${esc(String(n))}</b><span>${esc(l)}</span></a>`)).join('')}</section>`;
}
const goBtn = (v, k) => linkTo(v, k, L('Do it now', 'अभी करें'), 'btn alt');
/* what a returning entrepreneur should do first: people waiting on them come before the roadmap */
function entNext() {
  const p = P(), orders = C.shop && C.shop.orders ? C.shop.orders.filter(x => x.status === 'new').length : 0, pr12 = C.program, nt = nextTask();
  if (!p.idea) return { text: L('Tell Saathi about your work. Six short questions, by voice or typing.', 'साथी को अपने काम के बारे में बताएँ। छह छोटे सवाल, बोलकर या लिखकर।'), go: `<button class="btn alt" data-co="start" data-path="${running() ? 'business' : 'idea'}">${L('Answer now', 'अभी जवाब दें')}</button>` };
  if (orders) return { text: L(`${orders} new orders are waiting in your shop`, `आपकी दुकान में ${orders} नए ऑर्डर हैं`, `உங்கள் கடையில் ${orders} புதிய ஆர்டர்கள் காத்திருக்கின்றன`), go: goBtn('grow', 'orders') };
  if (C.intros && C.intros.items && C.intros.items.some(x => x.incoming && x.status === 'sent')) return { text: L('An investor wants to meet you. Say yes or no.', 'एक निवेशक आपसे मिलना चाहते हैं। हाँ या ना कहें।'), go: goBtn('matches') };
  if (pr12 && pr12.joined && pr12.due) return { text: L(`Week ${pr12.week}: tell us how it went. It takes two minutes.`, `हफ़्ता ${pr12.week}: बताएँ कैसा रहा। दो मिनट लगेंगे।`, `வாரம் ${pr12.week}: எப்படிப் போனது என்று சொல்லுங்கள். இரண்டு நிமிடம் போதும்.`), go: goBtn('program', 'week') };
  if (nt) return { text: pr(nt.task), go: goBtn(nt.task.v) };
  return { text: L('Every milestone is done. Time to set a bigger goal.', 'सारे पड़ाव पूरे हो गए। अब बड़ा लक्ष्य तय करें।'), go: goBtn('capital', 'schemes') };
}
const APPST = () => ({ in_review: L('In review', 'समीक्षा में', 'மதிப்பாய்வில்'), accepted: L('Accepted', 'चयनित'), rejected: L('Not approved', 'मंज़ूर नहीं', 'ஏற்கப்படவில்லை') });
function entHome() {
  const p = P(), pg = progress(), kind = running() ? L('Running business', 'चलता व्यवसाय') : p.idea ? L('New idea', 'नया विचार') : roleOf('entrepreneur'), month = today().slice(0, 7);
  const sold = ownLedger().filter(x => x.a > 0 && x.d.startsWith(month)).reduce((a, x) => a + x.a, 0), orders = C.shop && C.shop.orders ? C.shop.orders.filter(x => x.status === 'new').length : 0;
  /* a running shop watches money and orders; an idea watches progress and funding */
  const tiles = running()
    ? [['paperwork', 'ledger', inr(sold), L('sales recorded this month', 'इस महीने दर्ज बिक्री')], ['grow', 'orders', orders, L('new orders', 'नए ऑर्डर')], ['grow', 'credit', inr(credit().reduce((a, x) => a + x.a, 0)), L('customers owe you', 'ग्राहकों पर बाक़ी')]]
    : [['ask', 'test', `${pg.d}/${pg.n}`, L('steps done', 'कदम पूरे')], ['capital', 'schemes', p.sector && p.state ? matchedSchemes().length : '–', L('schemes you may qualify for', 'योजनाएँ जो आपको मिल सकती हैं')], ['application', '', APPST()[APP && APP.status] || L('Not sent', 'नहीं भेजा'), L('your application', 'आपका आवेदन')]];
  const more = p.idea ? `<div class="talkmore"><button class="linkbtn" data-co="start" data-path="${running() ? 'business' : 'idea'}">${L('Update my answers', 'मेरे जवाब बदलें')}</button>${running() ? '' : `<button class="linkbtn" data-co="start" data-path="business">${L('I have started my business', 'मैंने व्यवसाय शुरू कर दिया है')}</button>`}</div>` : '';
  return backHome({ chip: p.bizName ? kind + ': ' + nm(p.bizName) : kind, img: running() ? 'kirana' : 'sewing', pos: running() ? '50% 45%' : '72% 40%', step: entNext(), more, tiles }) + sinceHTML();
}

/* ================= six questions, one per screen ================= */
const STAGE_PICK = () => [['idea', L('Just an idea', 'सिर्फ़ विचार')], ['early', L('First sales', 'पहली बिक्री')], ['revenue', L('Steady sales', 'नियमित बिक्री')], ['growth', L('Growing', 'बढ़ रहा है')]];
const QS6 = () => {
  const idea = IV().path === 'idea';
  return [
    ['business', idea ? L('What do you want to sell or do?', 'आप क्या बेचना या करना चाहते हैं?') : L('What does your business sell or do?', 'आपका व्यवसाय क्या बेचता या करता है?'), L('For example: I make mango pickle', 'जैसे: मैं आम का अचार बनाती हूँ')],
    ['location', L('Where do you live?', 'आप कहाँ रहते हैं?'), L('Town or village, and state', 'शहर या गाँव, और राज्य')],
    ['stage', L('Where are you today?', 'आप आज कहाँ हैं?'), ''],
    ['money', L('How much money can you put in now?', 'अभी आप कितना पैसा लगा सकते हैं?'), L('For example: 20 thousand', 'जैसे: 20 हज़ार')],
    ['sales', L('How much do you sell in one month?', 'एक महीने में कितनी बिक्री होती है?'), L('In rupees. Say "nothing" if none.', 'रुपये में। कुछ नहीं हो तो "कुछ नहीं" कहें।')],
    ['problem', L('What is your biggest problem right now?', 'अभी आपकी सबसे बड़ी परेशानी क्या है?'), L('Say it in your own words', 'अपने शब्दों में बताएँ')]];
};
const IV = () => S.iv || (S.iv = { path: 'idea', step: 0, a: {} });

function startTalk(path) {
  const p = P(), a = {};
  if (p.idea) a.business = tr(p.idea);
  if (p.city || p.state) a.location = [tr(p.city || ''), tr(p.state || '')].filter(Boolean).join(', ');
  if (p.savings !== undefined && p.savings !== '') a.money = String(p.savings);
  if (p.monthlySales !== undefined && p.monthlySales !== '') a.sales = String(p.monthlySales);
  if (p.problem) a.problem = p.problem;
  a.stage = path === 'idea' ? 'idea' : (p.stage && p.stage !== 'idea' ? p.stage : 'early');
  S.iv = { path, step: 0, a }; save();
  if (hashRoute().r === 'start') render(); else location.hash = 'start';
}

/* what was understood from the answers, shown for correction before anything is saved */
function understood() {
  const a = IV().a, loc = LG.parseLocation(a.location || '');
  return { idea: (a.business || '').trim(), sector: LG.parseSector(a.business || '') || a.sector || P().sector || '', city: loc.city, state: stateOf(a.location || '') || a.state || (STATES.includes(P().state) ? P().state : ''), area: loc.area,
    stage: a.stage || 'idea', savings: LG.parseAmount(a.money || ''), monthlySales: LG.parseAmount(a.sales || ''), problem: (a.problem || '').trim() };
}

/* the same idea for investors: three questions, big buttons */
function supStart() {
  const p = P(), n = 3, i = Math.min(S.sv || 0, n - 1);
  const chips = (f, list) => `<div class="chips">${list.map(([k, l]) => `<button type="button" data-act="multi" data-f="${f}" data-k="${k}" aria-pressed="${(p[f] || []).includes(k)}">${esc(l)}</button>`).join('')}</div>`;
  const num = (k, l) => `<label>${l}<input type="number" min="0" inputmode="numeric" data-p="${k}" value="${p[k] || ''}"></label>`;
  const [q, body] = [
    [L('Who are you?', 'आप कौन हैं?'), () => `<div class="bigpick">${Object.keys(SUPT).map(k => `<button type="button" data-co="kind" data-v="${k}" aria-pressed="${p.supType === k}">${SUPT[k]()}</button>`).join('')}</div>`],
    [L('Which businesses do you want to see?', 'आप किस तरह के व्यवसाय देखना चाहते हैं?'), () => `<p class="note">${L('Choose any. None means all.', 'जितने चाहें चुनें। कोई नहीं चुना तो सभी।')}</p>${chips('sectors', Object.entries(SECTORS).map(([k, l]) => [k, tr(l)]))}`],
    [L('What can you give?', 'आप क्या दे सकते हैं?'), () => `<div class="row">${num('min', L('Money from (₹)', 'पैसा, कम से कम (₹)', 'தொகை, குறைந்தது (₹)'))}${num('max', L('up to (₹)', 'ज़्यादा से ज़्यादा (₹)', 'அதிகபட்சம் (₹)'))}</div><p class="note">${L('Leave both at 0 if you offer time, not money.', 'अगर पैसा नहीं, समय देते हैं तो दोनों 0 रखें।', 'பணம் அல்ல, நேரம் தருவதாக இருந்தால் இரண்டையும் 0 ஆக விடுங்கள்.')}</p><h3>${L('Help with', 'इनमें मदद', 'உதவும் துறைகள்')}</h3>${chips('offers', SKILLS.map(s => [s, tr(s)]))}`]][i];
  return head(L('How can you help founders?', 'आप संस्थापकों की कैसे मदद कर सकते हैं?'), '') + `<section class="card oneq"><p class="note">${i + 1} / ${n}</p>${bar((i + 1) / n)}<h2>${esc(q)}</h2>${speakBtn(q)}${body()}
  <div class="row between topgap">${i ? `<button class="btn ghost" data-co="sv" data-d="-1">${L('Back', 'पीछे')}</button>` : '<span></span>'}${i < n - 1 ? `<button class="btn alt" data-co="sv" data-d="1">${L('Next', 'आगे')}</button>` : `<button class="btn alt" data-co="skip">${L('Show my matches', 'मेरे मेल दिखाएँ')}</button>`}</div></section>`;
}
V.start = () => {
  if (role() === 'supporter') return supStart();
  const iv = IV(), qs = QS6(), n = qs.length;
  const top = head(L('Talk to Saathi', 'साथी से बात करें'), '');
  if (iv.step >= n) return top + confirmHTML();
  const [key, q, hint] = qs[iv.step], val = iv.a[key] || '';
  const body = key === 'stage'
    ? `<div class="bigpick">${STAGE_PICK().map(([v, l]) => `<button type="button" data-co="pick" data-v="${v}" aria-pressed="${iv.a.stage === v}">${esc(l)}</button>`).join('')}</div>`
    : `<textarea id="iv-in" data-iv6="${key}" rows="3" maxlength="600" aria-label="${esc(q)}" placeholder="${esc(hint)}">${esc(val)}</textarea>
      <div class="row">${micFor('iv-in')}${canHear() ? '' : `<span class="note">${L('Voice typing is not available in this browser. Please type.', 'इस ब्राउज़र में बोलकर लिखना उपलब्ध नहीं है। कृपया टाइप करें।')}</span>`}</div>`;
  return top + `<section class="card oneq"><p class="note">${iv.step + 1} / ${n}</p>${bar((iv.step + 1) / n)}<h2>${esc(q)}</h2>${speakBtn(q)}${body}
  <div class="row between topgap">${iv.step ? `<button class="btn ghost" data-co="step" data-d="-1">${L('Back', 'पीछे')}</button>` : '<span></span>'}<button class="btn alt" data-co="step" data-d="1">${L('Next', 'आगे')}</button></div></section>`;
};

function confirmHTML() {
  const u = IV().fix || (IV().fix = understood());
  const inp = (k, l, type = 'text') => `<label for="iv-${k}">${esc(l)}<input id="iv-${k}" type="${type}" ${type === 'number' ? 'min="0" inputmode="numeric"' : ''} value="${esc(u[k] ?? '')}" data-fix="${k}"></label>`;
  const sel = (k, l, opts) => `<label for="iv-${k}">${esc(l)}<select id="iv-${k}" data-fix="${k}">${opts.map(([v, t2]) => `<option value="${esc(v)}" ${u[k] === v ? 'selected' : ''}>${esc(t2)}</option>`).join('')}</select></label>`;
  const area = (k, l) => `<label for="iv-${k}">${esc(l)}<textarea id="iv-${k}" rows="2" maxlength="600" data-fix="${k}">${esc(u[k])}</textarea></label>`;
  const none = [['', L('Choose…', 'चुनें…')]];
  return `<section class="card oneq grid"><h2>${L('Did I understand you correctly?', 'क्या मैंने सही समझा?')}</h2><p class="sm mute">${L('Change anything that is wrong. An empty box means I did not understand it.', 'जो ग़लत हो उसे बदलें। ख़ाली खाने का मतलब है कि मैं समझ नहीं पाया।')}</p>
  ${area('idea', L('Business', 'व्यवसाय'))}${sel('sector', L('Sector', 'क्षेत्र'), [...none, ...Object.entries(SECTORS).map(([v, l]) => [v, tr(l)])])}
  ${inp('city', L('City / town', 'शहर / क़स्बा'))}${sel('state', L('State', 'राज्य'), [...none, ...STATES.map(s => [s, tr(s)])])}${sel('stage', L('Stage', 'चरण'), STAGE_PICK())}
  ${inp('savings', L('Money you can put in (₹)', 'आप कितना लगा सकते हैं (₹)'), 'number')}${inp('monthlySales', L('Sales in one month (₹)', 'एक महीने की बिक्री (₹)'), 'number')}${area('problem', L('Biggest problem', 'सबसे बड़ी परेशानी'))}
  <div class="row between"><button class="btn ghost" data-co="step" data-d="-1">${L('Back', 'पीछे')}</button><button class="btn alt" data-co="confirm">${L('Yes, save this', 'हाँ, सहेजें')}</button></div></section>`;
}

/* stay: save without opening the next page (the voice version goes its own way) */
function saveTalk(stay) {
  const u = IV().fix, p = S.p, path = IV().path;
  for (const k of ['idea', 'sector', 'city', 'state', 'problem']) if (u[k]) p[k] = u[k];
  if (u.area) p.area = u.area;
  p.stage = u.stage; p.track = path === 'idea' && u.stage === 'idea' ? 'new' : 'existing';
  for (const k of ['savings', 'monthlySales']) if (u[k] !== null && u[k] !== '') p[k] = +u[k];
  if (path === 'business' && p.monthlySales) p.turnover = p.monthlySales * 12;
  if (!p.langs.length) p.langs = [S.lang];
  /* the accelerator application starts from the same answers; anything already written there is kept */
  if (APP && APP.status === 'draft') {
    for (const [k, v] of Object.entries({ oneliner: u.idea.slice(0, 180), city: u.city, state: u.state, sector: u.sector, stage: u.stage, challenge: u.problem, revenue: u.monthlySales }))
      if (v !== '' && v !== null && !APP.data[k]) APP.data[k] = v;
    saveApp();
  }
  if (p.idea) S.done.oneline = 1; /* they have just said it, so it is not their next step again */
  delete S.iv.fix; S.sel = null; S.customRM = null; save();
  finishSetup();
  if (stay) return;
  toast(L('Saved. Saathi will use this everywhere.', 'सहेज लिया। साथी हर जगह इसी का उपयोग करेगा।'));
  if (path === 'idea') { S.tab.ask = 'test'; location.hash = 'ask'; } else { S.tab.grow = 'pricing'; location.hash = 'grow'; }
}

/* a new account starts with example figures; they must never pass as the founder's own */
const sampleNumbers = () => !(USER && USER.demo) && JSON.stringify(S.numbers) === JSON.stringify(DEF().numbers);

/* ================= what is known about each official source ================= */
/* "open" records only that the link loaded on that day. The rules themselves have not been re-verified. */
const CHECKED = '2026-12-30', LINK_DOWN = ['pmegp', 'svep'];
const docSet = {
  id: () => L('Aadhaar, PAN, address proof', 'आधार, पैन, पते का प्रमाण'),
  loan: () => L('Aadhaar, PAN, address proof, bank statement, project report, price quotes', 'आधार, पैन, पते का प्रमाण, बैंक स्टेटमेंट, प्रोजेक्ट रिपोर्ट, दाम के कोटेशन'),
  food: () => L('Aadhaar, PAN, bank statement, project report, FSSAI registration', 'आधार, पैन, बैंक स्टेटमेंट, प्रोजेक्ट रिपोर्ट, FSSAI पंजीकरण')
};
const SDOCS = { pmfme: docSet.food, mudra: docSet.loan, pmegp: docSet.loan, standup: docSet.loan, cgtmse: docSet.loan, cmyuva: docSet.loan, needs: docSet.loan, seed: docSet.loan, vishwakarma: docSet.id, nmdfc: docSet.loan, svep: docSet.id };
const schemeNext = id => ({ pmfme: L('Ask your District Industries Centre for the PMFME resource person.', 'अपने ज़िला उद्योग केंद्र में PMFME सहायक के बारे में पूछें।'),
  vishwakarma: L('Go to a Common Service Centre to register.', 'पंजीकरण के लिए कॉमन सर्विस सेंटर जाएँ।'),
  svep: L('Ask your self-help group whether your block is covered.', 'अपने स्वयं सहायता समूह से पूछें कि आपका ब्लॉक शामिल है या नहीं।') })[id]
  || L('Take these papers to your bank or District Industries Centre and ask about this scheme.', 'ये काग़ज़ लेकर अपने बैंक या ज़िला उद्योग केंद्र जाएँ और इस योजना के बारे में पूछें।');
const checkedDay = () => new Intl.DateTimeFormat(LOC(), { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(CHECKED + 'T00:00'));
function checkedLine(id) {
  return LINK_DOWN.includes(id)
    ? `<p class="chk bad">${esc(L(`Unverified: the official link did not open when checked on ${checkedDay()}.`, `अपुष्ट: ${checkedDay()} को जाँचने पर आधिकारिक लिंक नहीं खुला।`))}</p>`
    : `<p class="chk">${esc(L(`Link opened on ${checkedDay()}. Rules not re-verified, so confirm them there.`, `लिंक ${checkedDay()} को खुला था। नियम दोबारा नहीं जाँचे गए, वहाँ पुष्टि करें।`))}</p>`;
}
const schemeTrust = id => `<p class="sm"><b>${L('Papers usually asked:', 'आम तौर पर माँगे जाने वाले काग़ज़:')}</b> ${esc((SDOCS[id] || docSet.id)())}</p><p class="sm"><b>${L('Next step:', 'अगला कदम:')}</b> ${esc(schemeNext(id))}</p>${checkedLine(id)}`;
const NO_PROMISE = () => L('Only the bank or government office decides. Saathi cannot promise approval.', 'फ़ैसला सिर्फ़ बैंक या सरकारी दफ़्तर करता है। साथी मंज़ूरी का वादा नहीं कर सकता।');

/* ================= grant application ================= */
const GR = () => S.grant || (S.grant = { scheme: '', customer: '', use: '', doc: {}, view: '' });
const FACT = () => ({ name: L('Your name', 'आपका नाम'), bizName: L('Business name', 'व्यवसाय का नाम'), idea: L('What do you sell or do?', 'आप क्या बेचते या करते हैं?'), city: L('City / town', 'शहर / क़स्बा'), state: L('State', 'राज्य'),
  problem: L('What problem are you solving?', 'आप कौन सी समस्या हल कर रहे हैं?'), customer: L('Who will buy from you?', 'आपसे कौन ख़रीदेगा?'), loan: L('Money you need (₹)', 'ज़रूरी पैसा (₹)'), use: L('What will you spend it on?', 'पैसा किस पर ख़र्च करेंगे?'), age: L('Age', 'उम्र') });
const factsIn = () => ({ customer: GR().customer, use: GR().use });
const inLang = (l, fn) => { const was = S.lang; S.lang = l; try { return fn(); } finally { S.lang = was; } };

/* built only from what the founder told Saathi; nothing is filled in for them */
function grantSections() {
  const p = P(), g = GR(), s = SCHEMES.find(x => x.id === g.scheme), mine = !sampleNumbers();
  const sold = ownLedger().filter(x => x.a > 0).reduce((a, x) => a + x.a, 0);
  const regs = papers().filter(x => S.done[x.id]).map(x => tr(x.name)).join(', ');
  const out = [
    [L('Scheme applied for', 'जिस योजना के लिए आवेदन'), tr(s.name)],
    [L('Applicant', 'आवेदक'), [p.name, `${tr(p.city)}, ${tr(p.state)}`, `${L('Age', 'उम्र')}: ${p.age}`].join('\n')],
    [L('Business', 'व्यवसाय'), [`${p.bizName}, ${secName(p.sector)}`, tr(p.idea)].join('\n')],
    [L('Problem we solve', 'हम कौन सी समस्या हल करते हैं'), p.problem],
    [L('Customers', 'ग्राहक'), g.customer],
    [L('Money needed and how it will be used', 'कितना पैसा चाहिए और कहाँ लगेगा'), [inr(p.loan), g.use, p.savings ? `${L('Money I can put in', 'मैं ख़ुद लगा सकता हूँ')}: ${inr(p.savings)}` : ''].filter(Boolean).join('\n')]];
  const nums = [];
  if (p.monthlySales) nums.push(`${L('Sales in one month', 'एक महीने की बिक्री')}: ${inr(p.monthlySales)}`);
  if (mine) { const r = calc(); nums.push(L(`Price ${inr(S.numbers.price)}, cost ${inr(S.numbers.cost)}, ${S.numbers.units} units planned a month.`, `दाम ${inr(S.numbers.price)}, लागत ${inr(S.numbers.cost)}, महीने में ${S.numbers.units} यूनिट की योजना।`), `${L('Estimated profit a month', 'अनुमानित मासिक लाभ')}: ${inr(r.profit)}`); }
  if (sold) nums.push(`${L('Sales recorded in my books', 'बही में दर्ज बिक्री')}: ${inr(sold)}`);
  if (nums.length) out.push([L('Sales and numbers', 'बिक्री और आँकड़े'), nums.join('\n')]);
  if (regs) out.push([L('Registrations I have', 'मेरे पंजीकरण'), regs]);
  return out;
}
const grantLangs = () => S.lang === 'en' ? ['en'] : [S.lang, 'en'];
function draftGrant() { const g = GR(); g.doc = {}; for (const l of grantLangs()) g.doc[l] = inLang(l, grantSections); g.view = S.lang; save(); render(); }
const grantView = () => { const g = GR(); return g.doc[g.view] ? g.view : grantLangs().find(l => g.doc[l]) || ''; };
const grantName = l => (LANGS.find(x => x[0] === l) || ['', l])[1];
const grantText = () => grantLangs().filter(l => GR().doc[l]).map(l => `${grantName(l)}\n\n` + GR().doc[l].map(([h, b]) => `${h}\n${b}`).join('\n\n')).join('\n\n----------\n\n');
const grantPage = () => `<!doctype html><meta charset="utf-8"><title>${esc(P().bizName)}</title><body style="font:14px/1.6 'Nirmala UI',sans-serif">${grantLangs().filter(l => GR().doc[l]).map(l => `<div lang="${l}">${GR().doc[l].map(([h, b]) => `<h3>${esc(h)}</h3><p>${esc(b).replace(/\n/g, '<br>')}</p>`).join('')}</div>`).join('<hr>')}</body>`;

V.grant = () => {
  const g = GR(), p = P(), list = SCHEMES.map(evalScheme).sort((a, b) => b.ok - a.ok), s = list.find(x => x.id === g.scheme);
  const top = head(L('Grant application', 'अनुदान आवेदन'), esc(L('Written only from what you tell Saathi.', 'सिर्फ़ आपकी बताई बातों से लिखा जाता है।')));
  const pick = `<section class="card grid"><label for="gr-s">${L('Choose a scheme', 'योजना चुनें')}<select id="gr-s" data-gr="scheme"><option value="">${L('Choose…', 'चुनें…')}</option>${list.map(x => `<option value="${x.id}" ${x.id === g.scheme ? 'selected' : ''}>${esc(tr(x.name))}${x.ok ? ' ✓' : ''}</option>`).join('')}</select></label>
  ${s ? `<div><p class="sm"><b>${L('Why it may fit:', 'यह क्यों मेल खा सकती है:')}</b></p>${s.r.map(x => `<div class="sm">${x.ok ? '✓' : '✗'} ${esc(ledT(x.t))}</div>`).join('')}${schemeTrust(s.id)}<a class="btn ghost sm" href="${s.url}" target="_blank" rel="noopener">${L('Official site', 'आधिकारिक साइट')}</a><p class="note">${NO_PROMISE()}</p></div>` : ''}</section>`;
  if (!s) return top + pick;
  const miss = LG.missingFacts(p, factsIn()), names = FACT();
  if (miss.length || g.asking) {
    const ask = g.asking || (g.asking = miss);
    return top + pick + `<form class="card grid topgap" data-co-form="facts"><h2>${L('I need a few facts', 'मुझे कुछ जानकारी चाहिए')}</h2>${ask.map(k => {
      const v = k === 'customer' || k === 'use' ? g[k] : p[k];
      const ctl = k === 'state' ? `<select id="gf-${k}" name="${k}" required><option value="">${L('Choose…', 'चुनें…')}</option>${STATES.map(x => `<option value="${x}" ${x === v ? 'selected' : ''}>${esc(tr(x))}</option>`).join('')}</select>`
        : k === 'loan' || k === 'age' ? `<input id="gf-${k}" name="${k}" type="number" min="1" inputmode="numeric" required value="${esc(v || '')}">`
          : `<textarea id="gf-${k}" name="${k}" rows="2" required maxlength="600">${esc(v || '')}</textarea>`;
      return `<div><label for="gf-${k}">${esc(names[k])}${ctl}</label>${micFor('gf-' + k)}</div>`;
    }).join('')}<button class="btn alt">${L('Save and continue', 'सहेजें और आगे बढ़ें')}</button></form>`;
  }
  const view = grantView();
  if (!view) return top + pick + `<section class="card topgap"><button class="btn alt" data-co="draft">${L('Write my draft', 'मेरा ड्राफ़्ट लिखें')}</button></section>`;
  return top + pick + `<section class="card topgap grid"><div class="row between"><h2>${L('Your draft', 'आपका ड्राफ़्ट')}</h2><div class="seg">${grantLangs().filter(l => g.doc[l]).map(l => `<button data-co="glang" data-l="${l}" aria-pressed="${l === view}">${grantName(l)}</button>`).join('')}</div></div>
  <p class="note">${L('Edit any box. Your own words are copied as you typed them, so check the English copy.', 'किसी भी खाने को बदलें। आपके शब्द वैसे ही रखे गए हैं, इसलिए अंग्रेज़ी प्रति जाँच लें।')}</p>
  ${g.doc[view].map(([h, b], i) => `<label for="gd-${i}">${esc(h)}<textarea id="gd-${i}" data-gd="${i}" rows="${Math.min(7, b.split('\n').length + 1)}">${esc(b)}</textarea></label>`).join('')}
  <div class="row"><button class="btn" data-co="download">${L('Download', 'डाउनलोड')}</button><button class="btn" data-co="print">${L('Print or save as PDF', 'प्रिंट करें या PDF सहेजें')}</button><button class="btn ghost" data-co="draft">${L('Write again', 'फिर से लिखें')}</button>
  ${API && !API.offline ? `<button class="btn ghost" data-co="claude" ${busy.grant ? 'disabled' : ''}>${busy.grant ? L('Claude is writing…', 'Claude लिख रहा है…') : L('Improve with Claude', 'Claude से सुधारें')}</button>` : `<span class="chip">${L('Basic draft (AI not connected)', 'सामान्य ड्राफ़्ट (AI जुड़ा नहीं)')}</span>`}</div></section>`;
};

async function improveGrant() {
  const g = GR(), l = grantView();
  await run('grant', async () => {
    const facts = g.doc[l].map(([h, b]) => `${h}: ${b}`).join('\n').slice(0, 6000);
    const r = await api('plan', { ...ctx(), lang: l, kind: 'grant', scheme: g.scheme, facts });
    g.doc[l] = r.sections.map(x => [x.heading, x.body]);
  });
}

/* ================= actions prepared from chat ================= */
const itemNames = () => S.inv.map(x => x.n).filter(Boolean);
async function prepareAction(q) {
  let a = LG.parseAction(q, itemNames()), source = 'rules';
  if (API && !API.offline && LG.looksLikeRequest(q)) {
    try {
      const r = await api('action', { text: q, lang: S.lang, items: itemNames().slice(0, 40), today: today() });
      if (r.action !== 'none') { a = r; source = 'claude'; }
    } catch (e) { /* the basic rules above already answered */ }
  }
  return a && { role: 'act', id: Date.now(), a: a.action === 'message' ? { ...a, text: a.text || tplText(a.template || 'batch') } : a, source, status: 'preview' };
}

const ACT_NAME = () => ({ invoice: L('Invoice', 'बिल'), price: L('New price', 'नया दाम'), stock: L('Stock update', 'स्टॉक अपडेट'), message: L('Customer message', 'ग्राहक संदेश'), reminder: L('Due-date reminder', 'तारीख़ का रिमाइंडर') });
function actHTML(m) {
  const a = m.a, f = (k, l, type = 'text') => `<label>${esc(l)}<input type="${type}" ${type === 'number' ? 'min="0" inputmode="decimal"' : ''} ${k === 'item' ? 'list="actItems"' : ''} value="${esc(a[k] ?? '')}" data-af="${m.id}:${k}"></label>`;
  const label = `<div class="ag">Saathi<span class="chip ${m.source === 'claude' ? 'b' : ''}">${m.source === 'claude' ? 'Claude' : L('Basic rules', 'सामान्य नियम')}</span></div>`;
  const items = `<datalist id="actItems">${itemNames().map(x => `<option value="${esc(x)}">`).join('')}</datalist>`;
  if (m.status === 'cancelled') return `<div class="msg">${label}${L('Cancelled. Nothing was saved.', 'रद्द किया। कुछ नहीं सहेजा गया।')}</div>`;
  if (m.status === 'saved') {
    const go = { invoice: ['paperwork', 'invoice'], price: ['grow', 'inventory'], stock: ['grow', 'inventory'], reminder: ['paperwork', 'dates'] }[a.action];
    return `<div class="msg">${label}<b>${esc(ACT_NAME()[a.action])}: ${a.action === 'message' ? L('ready to send', 'भेजने के लिए तैयार') : L('saved', 'सहेज लिया')} ✓</b>${go ? `<div><a class="btn sm" href="#${go[0]}" data-act="tab" data-v="${go[0]}" data-k="${go[1]}">${L('Open', 'खोलें')}</a></div>`
      : `<p>${esc(a.text)}</p><div class="row">${waBtn(a.text)}<button class="btn sm" data-co="copy" data-id="${m.id}">${L('Copy', 'कॉपी')}</button></div>`}</div>`;
  }
  const body = a.action === 'invoice' ? f('buyer', L('Bill to', 'किसको')) + f('item', L('Item', 'सामान')) + f('qty', L('Qty', 'मात्रा'), 'number') + f('rate', L('Rate ₹', 'दर ₹'), 'number')
    : a.action === 'price' ? f('item', L('Item', 'सामान')) + f('price', L('Selling price ₹', 'बेचने का दाम ₹'), 'number')
      : a.action === 'stock' ? f('item', L('Item', 'सामान')) + `<label>${L('Change', 'बदलाव')}<select data-af="${m.id}:mode">${[['add', L('Add', 'जोड़ें')], ['remove', L('Take away', 'घटाएँ')], ['set', L('Set total to', 'कुल रखें')]].map(([v, l]) => `<option value="${v}" ${a.mode === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` + f('qty', L('Qty', 'मात्रा'), 'number')
        : a.action === 'reminder' ? f('note', L('Remind me about', 'किस बात की याद')) + f('date', L('Date', 'तारीख़'), 'date')
          : `<label>${L('Message', 'संदेश')}<textarea rows="4" data-af="${m.id}:text">${esc(a.text)}</textarea></label>`;
  return `<div class="msg act">${label}<b>${esc(ACT_NAME()[a.action])}: ${L('check before saving', 'सहेजने से पहले जाँचें')}</b>${body}${items}${a.action === 'invoice' ? `<p class="note">${L('This replaces your current invoice draft.', 'यह आपके मौजूदा बिल ड्राफ़्ट की जगह लेगा।')}</p>` : ''}
  <div class="row"><button class="btn sm alt" data-co="actOk" data-id="${m.id}">${a.action === 'message' ? L('Confirm', 'पुष्टि करें') : L('Confirm and save', 'पुष्टि करें और सहेजें')}</button><button class="btn sm ghost" data-co="actNo" data-id="${m.id}">${L('Cancel', 'रद्द करें')}</button></div></div>`;
}

function applyAction(a) {
  const n = v => v === '' || v === null || v === undefined || isNaN(+v) || +v < 0 ? null : +v;
  const name = String(a.item || '').trim(), row = S.inv.find(x => x.n === name || tr(x.n) === name);
  if (a.action === 'invoice') {
    if (!name || !n(a.qty) || n(a.rate) === null) return false;
    S.invoice.buyer = String(a.buyer || '').trim(); S.invoice.items = [{ n: row ? row.n : name, q: n(a.qty), r: n(a.rate) }]; S.tab.paperwork = 'invoice';
  } else if (a.action === 'price') {
    if (!n(a.price)) return false;
    if (row) row.p = n(a.price); else if (name) S.inv.push({ n: name, q: 0, r: 5, p: n(a.price) }); else S.numbers.price = n(a.price);
  } else if (a.action === 'stock') {
    if (!name || n(a.qty) === null) return false;
    const x = row || S.inv[S.inv.push({ n: name, q: 0, r: 5 }) - 1];
    x.q = Math.max(0, a.mode === 'add' ? x.q + n(a.qty) : a.mode === 'remove' ? x.q - n(a.qty) : n(a.qty));
  } else if (a.action === 'reminder') {
    if (!String(a.note || '').trim() || !/^\d{4}-\d{2}-\d{2}$/.test(a.date || '')) return false;
    (S.reminders || (S.reminders = [])).push({ d: a.date, t: String(a.note).trim() });
  } else if (!String(a.text || '').trim()) return false;
  return true;
}

/* ================= events ================= */
document.addEventListener('click', e => {
  const mic = e.target.closest('[data-mic]'); if (mic) { mic.dataset.for = mic.dataset.mic; micTo(mic); return; }
  const b = e.target.closest('[data-co]'); if (!b) return; const d = b.dataset, act = () => S.chat.find(m => m.id === +d.id);
  if (d.co === 'start') startTalk(d.path);
  else if (d.co === 'pick') { IV().a.stage = d.v; save(); render(); }
  else if (d.co === 'step') {
    const iv = IV(), key = iv.step < 6 ? QS6()[iv.step][0] : '';
    if (+d.d > 0 && key && !String(iv.a[key] || '').trim()) { toast(L('Please answer, or say "do not know".', 'कृपया जवाब दें, या "पता नहीं" कहें।')); return; }
    if (REC) REC.stop();
    iv.step = Math.max(0, iv.step + +d.d); delete iv.fix; save(); render(); scrollTo(0, 0);
  }
  else if (d.co === 'confirm') saveTalk();
  else if (d.co === 'kind') { S.p.supType = d.v; save(); render(); }
  else if (d.co === 'sv') {
    const i = S.sv || 0;
    if (!i && +d.d > 0 && !P().supType) { toast(L('Please choose one.', 'कृपया एक चुनें।')); return; }
    S.sv = Math.max(0, Math.min(2, i + +d.d)); save(); render(); scrollTo(0, 0);
  }
  else if (d.co === 'skip') { e.preventDefault(); b.disabled = true; if (role() === 'supporter' && hashRoute().r === 'start') { delete S.sv; const p = P(); if (p.max && p.min > p.max) [p.min, p.max] = [p.max, p.min]; save(); } finishSetup().then(() => { if (hashRoute().r === 'home') { render(); scrollTo(0, 0); } else location.hash = 'home'; }); }
  else if (d.co === 'draft') draftGrant();
  else if (d.co === 'glang') { GR().view = d.l; save(); render(); }
  else if (d.co === 'claude') improveGrant();
  else if (d.co === 'download') {
    const u = URL.createObjectURL(new Blob(['﻿', grantPage()], { type: 'application/msword' })), a = document.createElement('a');
    a.href = u; a.download = 'saathi-grant-application.doc'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
  else if (d.co === 'print') { const w = open('', '_blank'); if (!w) { toast(L('Allow pop-ups to print this page.', 'प्रिंट करने के लिए पॉप-अप की अनुमति दें।')); return; } w.document.write(grantPage()); w.document.close(); w.print(); }
  else if (d.co === 'copy') copy(act().a.text);
  else if (d.co === 'actNo') { act().status = 'cancelled'; save(); paintChat(true); }
  else if (d.co === 'actOk') {
    const m = act();
    if (!applyAction(m.a)) { toast(L('Fill in the empty boxes first.', 'पहले ख़ाली खाने भरें।')); return; }
    m.status = 'saved'; save(); render(); paintChat(true);
  }
});
document.addEventListener('input', e => {
  const el = e.target, d = el.dataset;
  if (d.iv6) { IV().a[d.iv6] = el.value; save(); }
  else if (d.fix) { IV().fix[d.fix] = el.type === 'number' ? (el.value === '' ? null : +el.value) : el.value; save(); }
  else if (d.gd !== undefined) { GR().doc[grantView()][+d.gd][1] = el.value; save(); }
  else if (d.af) { const [id, k] = d.af.split(':'), m = S.chat.find(x => x.id === +id); if (m) { m.a[k] = el.value; save(); } }
});
document.addEventListener('change', e => { if (e.target.dataset.gr) { const g = GR(); g.scheme = e.target.value; g.doc = {}; delete g.asking; save(); render(); } });
document.addEventListener('submit', e => {
  if (e.target.dataset.coForm !== 'facts') return; e.preventDefault();
  const g = GR();
  for (const [k, v] of new FormData(e.target)) { if (k === 'customer' || k === 'use') g[k] = v.trim(); else S.p[k] = k === 'loan' || k === 'age' ? +v : v.trim(); }
  delete g.asking; g.doc = {}; save(); render();
});
