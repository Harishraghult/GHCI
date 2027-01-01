/* Mock interview: a conversation with a practice interviewer who listens, reacts and asks follow-ups.
   Claude plays the interviewer when the server has a key. Otherwise the built-in questions in logic.js do, and the page says so.
   The same conversation runs on this page and in the voice version (voicemode.js). Counts are worked out in code. */

const MOCK_WHO = () => ({
  bank: { n: L('Bank officer', 'बैंक अधिकारी'), s: L('Wants to know if you can pay back a loan', 'जानना चाहते हैं कि आप कर्ज़ लौटा पाएँगे या नहीं'), img: 'paperwork', pos: '60% 30%' },
  investor: { n: L('Investor', 'निवेशक'), s: L('Wants to know if your business can grow', 'जानना चाहते हैं कि आपका व्यवसाय बढ़ सकता है या नहीं'), img: 'team-2', pos: '85% 40%' },
  panel: { n: L('Program panel', 'कार्यक्रम पैनल'), s: L('Wants to know what you have learned so far', 'जानना चाहते हैं कि आपने अब तक क्या सीखा'), img: 'team-1', pos: '40% 40%' } });

/* what the built-in interviewer asks; the plain wording is shared with the one-by-one practice */
function mockQ(t) {
  const own = { money: () => +P().loan > 0 && L(`You want ${inr(P().loan)}. What exactly will you buy with it?`, `आपको ${inr(P().loan)} चाहिए। उससे ठीक-ठीक क्या ख़रीदेंगे?`, `உங்களுக்கு ${inr(P().loan)} வேண்டும். அதில் சரியாக என்ன வாங்குவீர்கள்?`),
    repay: () => L('A part of the loan must be paid back every month. How much can you pay, and from what money?', 'कर्ज़ का एक हिस्सा हर महीने लौटाना होता है। आप कितना दे सकते हैं, और किस पैसे से?'),
    papers: () => L('Which papers do you have ready today?', 'आज आपके पास कौन से काग़ज़ तैयार हैं?'),
    learned: () => L('What is one thing your customers taught you?', 'आपके ग्राहकों ने आपको कौन सी एक बात सिखाई?') }[t];
  return (own && own()) || (ITV().find(x => x[0] === t) || ITV()[0])[2];
}
const MOCK_MORE = k => ({ empty: L('Take your time. Say anything that comes to mind.', 'आराम से सोचें। जो मन में आए, कहें।'), unsure: L('That is all right. What is your best guess?', 'कोई बात नहीं। आपका सबसे अच्छा अंदाज़ा क्या है?'),
  short: L('Tell me a little more. Give me one real example.', 'थोड़ा और बताइए। एक असली उदाहरण दीजिए।'), number: L('I need a number here. About how much, or how many?', 'मुझे यहाँ एक आँकड़ा चाहिए। लगभग कितना?') })[k];
/* the reaction to an answer that was clear; each fits the question just answered */
const MOCK_OK = t => ({ what: L('Good, now I know what you do.', 'अच्छा, अब मैं समझ गया कि आप क्या करते हैं।', 'நல்லது, நீங்கள் என்ன செய்கிறீர்கள் என்று இப்போது புரிந்தது.'), sales: L('Thank you. A real number helps me trust you.', 'धन्यवाद। असली आँकड़े से मेरा भरोसा बढ़ता है।'), unit: L('Good, you know your own costs.', 'अच्छा, आपको अपनी लागत पता है।'),
  money: L('I see. You have thought about how to use it.', 'अच्छा। आपने इसके इस्तेमाल के बारे में सोचा है।'), repay: L('Thank you for telling me plainly.', 'साफ़-साफ़ बताने के लिए धन्यवाद।'), risk: L('It is good that you have a plan for bad days.', 'अच्छा है कि बुरे दिनों के लिए आपके पास योजना है।'),
  who: L('So you know your buyers.', 'तो आप अपने ख़रीदारों को जानते हैं।') })[t] || L('Thank you. Let us go on.', 'धन्यवाद। आगे बढ़ते हैं।');
const MOCK_HELLO = who => ({ bank: L('Namaste. I am the bank officer for this practice.', 'नमस्ते। इस अभ्यास में मैं बैंक अधिकारी हूँ।'), investor: L('Namaste. I am the investor for this practice.', 'नमस्ते। इस अभ्यास में मैं निवेशक हूँ।'), panel: L('Namaste. I am from the program panel for this practice.', 'नमस्ते। इस अभ्यास में मैं कार्यक्रम पैनल से हूँ।') })[who];
const MOCK_TIP = k => ({ empty: L('You did not answer this one. Even a short answer is better than none.', 'आपने इसका जवाब नहीं दिया। छोटा जवाब भी चुप रहने से बेहतर है।'), unsure: L('Find this out before the real interview.', 'असली इंटरव्यू से पहले यह पता कर लें।'),
  short: L('Too short. Add one real example: a buyer, a place or a day.', 'बहुत छोटा है। एक असली उदाहरण जोड़ें: कोई ग्राहक, जगह या दिन।', 'மிகச் சிறியது. ஒரு உண்மையான உதாரணம் சேருங்கள்: ஒரு வாடிக்கையாளர், இடம் அல்லது நாள்.'), number: L('Add a number. People who give money trust numbers more than promises.', 'एक आँकड़ा जोड़ें। पैसा देने वाले वादों से ज़्यादा आँकड़ों पर भरोसा करते हैं।', 'ஒரு எண்ணைச் சேருங்கள். பணம் தருபவர்கள் வாக்குறுதிகளை விட எண்களை நம்புவார்கள்.'),
  long: L('Good detail, but long. Say the most important sentence first and stop within 30 seconds.', 'जानकारी अच्छी है, पर लंबी है। सबसे ज़रूरी वाक्य पहले कहें और 30 सेकंड में रुकें।', 'நல்ல விவரம், ஆனால் நீளம். மிக முக்கியமான வாக்கியத்தை முதலில் சொல்லி 30 வினாடிகளில் நிறுத்துங்கள்.') })[k] || '';
const mockClear = r => L(`${r.good} of ${r.n} answers are clear`, `${r.n} में से ${r.good} जवाब साफ़ हैं`, `${r.n}-இல் ${r.good} பதில்கள் தெளிவாக உள்ளன`);

/* ---------- the conversation, without any screen ----------
   S.mock = {who, lang, ai, turns:[{q, reply, a, t, fu}], cur:{q, reply, t, fu}, over, review}. Only the last one is kept in full. */
const mockBody = m => ({ ...ctx(), ...(sampleNumbers() ? { numbers: undefined } : {}), who: m.who, sales_recorded: ownLedger().filter(x => x.a > 0).reduce((a, x) => a + x.a, 0), turns: m.turns.map(x => ({ q: x.q.slice(0, 800), a: x.a.slice(0, 1200) })) });
function mockStart(who) { S.mock = { who, lang: S.lang, ai: !!API, turns: [], cur: null, over: false, review: null }; save(); return S.mock; }
/* the interviewer's next words, or null when the interview is over */
async function mockNext(m) {
  if (m.cur || m.over) return m.cur;
  const last = m.turns[m.turns.length - 1];
  if (m.turns.length >= LG.MOST) { m.over = true; save(); return null; }
  if (m.ai) {
    try {
      const r = await api('interview', mockBody(m));
      if (r.done) { m.over = true; save(); return null; }
      if (r.question) { m.cur = { reply: String(r.reply || ''), q: String(r.question), t: '', fu: '' }; save(); return m.cur; }
    } catch (e) { console.warn(e); }
    m.ai = false; /* carry on with the built-in questions rather than stop half way */
  }
  const x = LG.nextAsk(m.who, m.turns);
  if (!x) { m.over = true; save(); return null; }
  m.cur = { t: x.t, fu: x.fu, q: x.fu ? MOCK_MORE(x.fu) : mockQ(x.t), reply: x.fu ? '' : !last ? MOCK_HELLO(m.who) : last.t && LG.interviewScore([last]).good ? MOCK_OK(last.t) : L('All right. Let us go on.', 'ठीक है। आगे बढ़ते हैं।') };
  save(); return m.cur;
}
function mockAnswer(m, text) { if (!m.cur) return; m.turns.push({ ...m.cur, a: text.trim() }); m.cur = null; save(); }
/* what went well and what to do better */
async function mockReview(m) {
  if (m.review) return m.review;
  m.over = true; m.cur = null;
  if (!m.turns.length) { save(); return null; }
  const r = LG.interviewScore(m.turns);
  let out = null;
  if (m.ai) try { out = await api('interview/review', mockBody(m)); } catch (e) { console.warn(e); }
  if (out) out = { good: out.good.map(String), improve: out.improve.map(String), better: String(out.better || ''), betterQ: (m.turns[out.better_for - 1] || {}).q || '', ai: true };
  else {
    const facts = Object.fromEntries(sampleNumbers() ? ITV().filter(x => x[0] !== 'unit').map(x => [x[0], x[3]]) : ITV().map(x => [x[0], x[3]]));
    const weak = r.list.filter(x => x.k !== 'ok'), one = weak.find(x => facts[x.t]), main = x => x.fu ? mockQ(x.t) : x.q;
    out = { good: r.list.filter(x => x.k === 'ok').slice(0, 3).map(x => L('You answered this clearly:', 'आपने इसका साफ़ जवाब दिया:') + ' ' + main(x)),
      improve: weak.slice(0, 3).map(x => main(x) + ' ' + MOCK_TIP(x.k)), better: one ? L('From your records: ', 'आपके रिकॉर्ड से: ', 'உங்கள் பதிவிலிருந்து: ') + facts[one.t] : '', betterQ: one ? main(one) : '', ai: false };
  }
  m.review = { ...out, n: r.n, clear: r.good };
  S.mocks = [{ d: today(), who: m.who, clear: r.good, n: r.n }, ...(S.mocks || [])].slice(0, 5);
  save(); return m.review;
}
/* the feedback as one piece of speech */
const mockSpoken = v => [mockClear({ good: v.clear, n: v.n }) + DANDA(), ...v.good, ...(v.improve.length ? [L('What to do better:', 'क्या बेहतर करें:'), ...v.improve] : []), v.better && v.betterQ ? L('You could say:', 'आप ऐसे कह सकते हैं:') + ' ' + v.better : ''].filter(Boolean).join(' ');

/* ---------- the page ---------- */
let MT = 0, mockBusy = false, mockEar = '', mockText = '';
const mockHere = () => hashRoute().r === 'mock';
const mockFace = (w, cls = '') => `<img class="mface ${cls}" src="img/${w.img}.jpg" alt="" style="object-position:${w.pos}">`;
V.mock = () => {
  const m = S.mock, who = MOCK_WHO(), top = head(L('Mock interview', 'अभ्यास इंटरव्यू'), esc(L('Practise a real conversation. Nothing here is sent to a bank or an investor.', 'असली बातचीत का अभ्यास करें। यहाँ से कुछ भी बैंक या निवेशक को नहीं भेजा जाता।')));
  if (!m) {
    const past = (S.mocks || [])[0];
    return top + `<section class="card mwho"><h2>${L('Who do you want to practise with?', 'आप किसके साथ अभ्यास करना चाहते हैं?')}</h2>${past ? `<p class="note">${L('Last time:', 'पिछली बार:')} ${esc(who[past.who].n)}, ${esc(mockClear({ good: past.clear, n: past.n }))}</p>` : ''}
    <div class="mpick">${Object.entries(who).map(([k, w]) => `<button type="button" data-mk="go" data-who="${k}">${mockFace(w)}<b>${esc(w.n)}</b><span>${esc(w.s)}</span></button>`).join('')}</div>
    <label class="mtalk"><input type="checkbox" data-mk="talk" ${mockTalk() ? 'checked' : ''}><span>${L('Speak with me: questions are read aloud and the microphone opens by itself', 'मुझसे बोलकर बात करें: सवाल सुनाए जाएँगे और माइक अपने-आप खुलेगा')}</span></label></section>`;
  }
  const w = who[m.who] || who.bank, n = m.turns.length, you = L('You', 'आप');
  const bot = (x, i) => `<div class="msg"><div class="ag">${esc(w.n)}</div>${x.reply ? `<p>${esc(x.reply)}</p>` : ''}<p><b>${esc(x.q)}</b></p>${speakBtn([x.reply, x.q].filter(Boolean).join(' '))}</div>`;
  const talk = `<div class="chat mchat" id="mchat" aria-live="polite">${m.turns.map(x => bot(x) + `<div class="msg me"><div class="ag">${you}</div>${esc(x.a || '–')}</div>`).join('')}${m.cur ? bot(m.cur) : ''}${mockBusy ? `<div class="msg"><span class="mute dots">${L('Thinking…', 'सोच रहा हूँ…')}</span></div>` : ''}</div>`;
  return top + `<section class="card mock"><div class="mtop">${mockFace(w, 'sm')}<div><b>${esc(w.n)}</b><small>${m.ai ? L('Practice, played by AI', 'अभ्यास, AI के साथ') : L('Practice, with built-in questions', 'अभ्यास, तैयार सवालों के साथ')}</small></div>${m.over ? '' : `<span class="chip b">${Math.min(n + 1, LG.MOST)} / ${LG.MOST}</span><button class="btn ghost sm" data-mk="end">${L('End', 'समाप्त करें')}</button>`}</div>
  ${m.over && m.review ? mockResult(m) + `<details class="topgap"><summary>${L('Read the whole conversation', 'पूरी बातचीत पढ़ें')}</summary>${talk}</details>` : talk}
  ${m.over ? '' : `<div class="mask"><textarea id="mockIn" rows="2" maxlength="1200" aria-label="${L('Your answer. Speak or type.', 'आपका जवाब। बोलें या लिखें।', 'உங்கள் பதில். பேசுங்கள் அல்லது எழுதுங்கள்.')}" placeholder="${esc(mockEar === 'on' ? L('Listening…', 'सुन रहा हूँ…') : L('Your answer. Speak or type.', 'आपका जवाब। बोलें या लिखें।', 'உங்கள் பதில். பேசுங்கள் அல்லது எழுதுங்கள்.'))}">${esc(mockText)}</textarea>
  ${canListen() ? `<button type="button" class="mic mbig ${mockEar}" data-mk="mic" aria-pressed="${mockEar === 'on'}" aria-label="${L('Speak', 'बोलें', 'பேசுங்கள்')}">${MIC}</button>` : ''}<button class="btn" data-mk="send" ${mockBusy ? 'disabled' : ''}>${t('send')}</button></div>`}</section>`;
};
function mockResult(m) {
  const v = m.review, list = a => `<ul class="mlist">${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`, log = m.turns.map(x => '• ' + x.q + ' ' + (x.a || '–')).join('\n');
  return `<div class="mres"><h2>${esc(mockClear({ good: v.clear, n: v.n }))}</h2>${bar(v.n ? v.clear / v.n : 0)}${speakBtn(mockSpoken(v))}
  ${v.good.length ? `<h3>${L('What went well', 'क्या अच्छा रहा')}</h3>${list(v.good)}` : ''}${v.improve.length ? `<h3>${L('What to do better', 'क्या बेहतर करें')}</h3>${list(v.improve)}` : ''}
  ${v.better && v.betterQ ? `<div class="tipcard"><h3>${L('A stronger answer', 'एक बेहतर जवाब')}</h3><p class="note">${esc(v.betterQ)}</p><p>${esc(v.better)}</p></div>` : ''}
  <p class="note">${L('This is practice. It does not decide any loan or investment.', 'यह अभ्यास है। इससे किसी कर्ज़ या निवेश का फ़ैसला नहीं होता।')}</p>
  <div class="row"><button class="btn alt" data-mk="again">${L('Practise again', 'फिर से अभ्यास करें')}</button><button class="btn ghost" data-act="askPerson" data-q="${esc((L('Please check my interview answers:', 'कृपया मेरे इंटरव्यू के जवाब जाँचें:', 'என் நேர்காணல் பதில்களைச் சரிபாருங்கள்:') + '\n' + log).slice(0, 1400))}">${L('Ask a person to review', 'किसी इंसान से जाँच करवाएँ', 'ஒருவரிடம் சரிபார்க்கக் கேளுங்கள்')}</button></div></div>`;
}
const mockTalk = () => S.mockTalk !== false && canListen();
/* the newest words and the answer box stay in view, on phones too */
const mockDown = () => { const c = $('#mchat'), m = S.mock; if (c) c.scrollTop = c.scrollHeight; const e = m && $(m.over ? '.mock' : '.mock .mask'); if (e) e.scrollIntoView({ block: m.over ? 'start' : 'nearest' }); };
const mockDraw = () => { if (mockHere()) { render(); mockDown(); } };
/* the interviewer's turn: think, speak, then listen */
async function mockTurn() {
  const m = S.mock, my = ++MT, on = () => my === MT && mockHere() && S.mock === m;
  mockBusy = true; mockText = ''; mockDraw();
  const c = await mockNext(m);
  if (!c) await mockReview(m);
  if (my !== MT) return;
  mockBusy = false; mockDraw();
  if (!on() || !mockTalk()) return;
  if (!c) { if (m.review) say(mockSpoken(m.review)); return; }
  await say([c.reply, c.q].filter(Boolean).join(' '));
  if (on() && !mockText && !document.hidden) mockListen(true);
}
async function mockListen(auto) {
  if (mockEar) { stopHear(); return; }
  const my = MT, el = () => $('#mockIn'), before = mockText ? mockText.trim() + ' ' : '';
  mockEar = 'on'; mockDraw();
  const r = await hear(x => { mockText = before + x; if (el()) el().value = mockText; });
  mockEar = '';
  if (my !== MT || !mockHere()) return;
  if (r.text) { mockText = before + r.text; if (auto || mockTalk()) { mockSend(); return; } }
  else if (r.err === 'mic') toast(L('The microphone is blocked or unavailable.', 'माइक्रोफ़ोन उपलब्ध नहीं है।'));
  mockDraw();
}
function mockSend() { const m = S.mock, a = (mockText || '').trim(); if (!m || !m.cur || mockBusy) return; if (!a) { toast(MOCK_MORE('empty')); return; } cancelHear(); mockEar = ''; stopSpeaking(); mockAnswer(m, a); mockTurn(); }
document.addEventListener('click', e => {
  const a = e.target.closest('[data-mk]'); if (!a) return;
  ({ go: () => { mockStart(a.dataset.who); mockTurn(); }, send: mockSend, mic: () => { stopSpeaking(); mockListen(false); }, talk: () => { S.mockTalk = a.checked; save(); },
    end: () => { cancelHear(); mockEar = ''; stopSpeaking(); if (!S.mock.turns.length) { MT++; mockBusy = false; S.mock = null; save(); render(); } else { S.mock.over = true; mockTurn(); } },
    again: () => { stopSpeaking(); MT++; S.mock = null; save(); render(); } })[a.dataset.mk]?.();
});
document.addEventListener('input', e => { if (e.target.id === 'mockIn') mockText = e.target.value; });
document.addEventListener('keydown', e => { if (e.target.id === 'mockIn' && e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); mockSend(); } });
/* coming back to an interview that was left in the middle of a turn */
addEventListener('hashchange', () => { cancelHear(); mockEar = ''; MT++; mockBusy = false; if (mockHere() && S.mock && !S.mock.over && !S.mock.cur) mockTurn(); });

PH.mock = ['team-2', '45%']; MOT.mock = MOT.forum; USES.mock = ['program'];
SUB.mock = () => L('Mock interview', 'अभ्यास इंटरव्यू');
{ const nav = NAV.entrepreneur; NAV.entrepreneur = () => nav().map(g => g[0] === 'more' ? [...g.slice(0, 3), [...g[3].slice(0, 5), ['mock'], ...g[3].slice(5)]] : g); }
