/* Voice assistance for investors and reviewers. Uses the screens, speaking and listening of voicemode.js, and the same server
   requests as the written pages, so every rule (verification, blind review, a reason for each "no") stays the same.
   Nothing is promised, sent or decided before the person has heard it back and said yes. */

/* ================= shared ================= */
const vFetch = (...keys) => Promise.all(keys.map(k => req('GET', EP[k]).then(r => { C[k] = r; return ''; }, e => e.message)));
/* fresh data for a screen; a failure is said aloud and leads home */
async function vNeed(tok, ...keys) {
  const on = vTurn(tok); vFoot('think');
  const bad = (await vFetch(...keys)).find(Boolean); if (!on()) return false;
  if (!bad) return true;
  await vTell(tok, bad); if (live(tok)) vGo('home'); return false;
}
/* what someone wrote, in the listener's language when it can be translated; otherwise read in its own */
async function vMine(text) {
  const s = String(text || '').trim(), known = tx(s);
  if (!s || known !== s || !API || API.offline || scriptOf(s, S.lang) === S.lang) return known;
  try { return XL[S.lang + s] = (await req('POST', 'translate', { text: s, lang: S.lang })).text; } catch (e) { return s; }
}
const vMineAll = (...xs) => Promise.all(xs.map(vMine));
const vLine = (...xs) => xs.filter(Boolean).map(x => /[.!?।:]$/.test(String(x).trim()) ? String(x).trim() : String(x).trim() + DANDA()).join(' ');
const vWho = d => [nm(tr(d.label)), d.city ? nm(tr(d.city)) : ''].filter(Boolean).join(', ');
const vNote = (...xs) => `<div class="vm-ans">${xs.filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('')}</div>`;
const vReach = c => !c ? '' : c[0] === '+' ? `${L('Their phone number', 'उनका फ़ोन नंबर')}: ${spaced(c.slice(3))}` : `${L('Their email', 'उनका ईमेल')}: ${c}`;
const vCallTile = c => c && c[0] === '+' ? [['call', '📞', L('Call', 'फ़ोन करें', 'அழை')]] : [];
const vCall = c => { const a = document.createElement('a'); a.href = 'tel:' + c; a.click(); };
const HOME = () => ['home', '🏠', L('Home', 'होम', 'முகப்பு')], LATER = () => ['later', '➡️', L('Later', 'बाद में')];
const sampleLine = d => d.sample ? L('This is a sample profile for the demo.', 'यह डेमो के लिए एक नमूना प्रोफ़ाइल है।') : '';
/* "yes" and "no" work on a screen whose first two pictures are a yes and a no */
const ynMatch = opts => x => { const i = LG.pickSaid(x, opts.map(o => o[2])); return i >= 0 ? i : ({ yes: 0, no: 1 })[LG.yesNo(x)] ?? -1; };
const vYesNo = (tok, q, opts, more) => vPick(tok, q, opts, { match: ynMatch(opts), ...more });

/* ---------- someone asks to meet: entrepreneurs and investors ---------- */
const vAsks = () => ((C.intros && C.intros.items) || []).filter(x => x.incoming && x.status === 'sent');
const vAskTile = () => ['asks', '🙋', L('Someone wants to meet you', 'कोई आपसे मिलना चाहते हैं'), `${L('People waiting for your answer', 'आपके जवाब का इंतज़ार करने वाले')}: ${vAsks().length}. ${L('Tap the raised hand.', 'उठे हुए हाथ को दबाएँ।')}`];
const verifiedMe = () => !!(C.me && C.me.verification && C.me.verification.status === 'approved');

Object.assign(SCREEN, {
  async asks(tok, n) {
    if (!(await vNeed(tok, 'intros'))) return;
    const x = vAsks()[n]; if (!x) { await vTell(tok, L('Nobody else is waiting for your answer.', 'अब कोई आपके जवाब का इंतज़ार नहीं कर रहा।')); if (live(tok)) vGo('home'); return; }
    const on = vTurn(tok), note = await vMine(x.note); if (!on()) return;
    const what = vLine(vWho(x.other), sampleLine(x.other), `${L('They say', 'वे कहते हैं')}: ${note}`), opts = [['yes', '✅', L('Accept', 'स्वीकार करें')], ['no', '❌', L('Decline', 'मना करें')], LATER()];
    const r = await vYesNo(tok, L('Do you want to talk to them?', 'क्या आप उनसे बात करना चाहते हैं?'), opts, { cls: 'three', start: what, note: vNote(vWho(x.other), note) });
    if (r === 'later') return vGo('asks', n + 1);
    const sure = r === 'yes' ? L('If you accept, you both see how to contact each other. Shall I say yes?', 'स्वीकार करने पर आप दोनों को एक-दूसरे का संपर्क दिखेगा। क्या हाँ कह दूँ?') : L('Shall I tell them you cannot meet now?', 'क्या उन्हें बता दूँ कि आप अभी नहीं मिल सकते?');
    if (!(await vYes(tok, sure))) return vGo('asks', n);
    const d = await vTry(tok, () => req('POST', `intros/${x.id}/answer`, { accept: r === 'yes' })); if (!live(tok)) return;
    if (!d.ok) return vGo('home');
    if (r === 'no') { await vTell(tok, L('All right. I told them.', 'ठीक है। मैंने उन्हें बता दिया।')); return live(tok) && vGo('asks', n); }
    const on2 = vTurn(tok); await vFetch('intros'); if (!on2()) return;
    const c = ((C.intros.items || []).find(y => y.id === x.id) || { other: {} }).other.contact;
    await vContact(tok, L('You are connected.', 'आप जुड़ गए।'), c);
  }
});
/* how to reach someone, with a call button when it is a phone number */
async function vContact(tok, first, c) {
  for (;;) {
    const r = await vPick(tok, L('What now?', 'अब क्या करें?'), [...vCallTile(c), HOME()], { cls: 'two', start: vLine(first, vReach(c)), note: c ? vNote(vReach(c)) : '' });
    if (r !== 'call') return vGo('home');
    vCall(c); first = '';
  }
}

/* ================= investors ================= */
async function vHomeSup(tok) {
  if (isNew() && !P().supType && !VM.skip) return vGo('give', 0);
  const on = vTurn(tok); vFoot('think'); if (API) await vFetch('intros', 'help', 'me'); if (!on()) return;
  const told = vAnswers().length, v = C.me && C.me.verification;
  const news = vAsks().length ? vAskTile()[3] : told ? L('A person at Saathi has answered you. Tap the letter.', 'साथी के एक व्यक्ति ने आपको जवाब दिया है। चिट्ठी को दबाएँ।') : '';
  await vHome(tok, [...(vAsks().length ? [vAskTile()] : []),
    ...(told ? [['told', '💌', L('An answer for you', 'आपके लिए जवाब'), L('A person at Saathi has answered you. Tap the letter.', 'साथी के एक व्यक्ति ने आपको जवाब दिया है। चिट्ठी को दबाएँ।')]] : []),
    ['fits', '🤝', L('Businesses for you', 'आपके लिए व्यवसाय', 'உங்களுக்கான தொழில்கள்'), L('To hear which businesses fit what you can give, tap the hands.', 'कौन से व्यवसाय आपकी मदद से मेल खाते हैं, यह सुनने के लिए हाथ दबाएँ।')],
    ['funds', '🌱', L('Raising money now', 'अभी पैसा जुटा रहे', 'இப்போது நிதி திரட்டுபவர்கள்'), L('To hear who is raising money, and to promise some, tap the small plant.', 'कौन पैसा जुटा रहा है यह सुनने, और पैसे का वादा करने के लिए छोटा पौधा दबाएँ।')],
    ['mymoney', '📒', L('My promises', 'मेरे वादे'), L('To hear what you promised and how those businesses are doing, tap the notebook.', 'आपने क्या वादा किया और वे व्यवसाय कैसे चल रहे हैं, यह सुनने के लिए कॉपी दबाएँ।')],
    ['news', '📣', L('News for you', 'आपके लिए ख़बर'), L('To hear what is new, tap the loudspeaker.', 'नई ख़बर सुनने के लिए लाउडस्पीकर दबाएँ।')],
    ...(v && ['approved', 'pending'].includes(v.status) ? [] : [['proof', '🪪', L('Show who you are', 'अपनी पहचान दिखाएँ'), L('A reviewer must check you before you can promise money or meet a founder. Tap the card.', 'पैसे का वादा करने या संस्थापक से मिलने से पहले समीक्षक आपकी जाँच करते हैं। कार्ड दबाएँ।')]]),
    ['ask', '💬', L('Ask a question', 'सवाल पूछें'), L('To ask me anything, tap the speech bubble.', 'मुझसे कुछ भी पूछने के लिए बातचीत वाली तस्वीर दबाएँ।')],
    ['person', '🧑‍🤝‍🧑', L('Talk to a person', 'इंसान से बात करें'), L('To get help from a real person, tap the two people.', 'किसी असली इंसान से मदद के लिए दो लोगों वाली तस्वीर दबाएँ।')],
    ['give', '🎁', L('What I can give', 'मैं क्या दे सकता हूँ'), L('To hear or change what you can give, tap the gift.', 'आप क्या दे सकते हैं, यह सुनने या बदलने के लिए उपहार दबाएँ।')],
    ['out', '🔒', L('Lock Saathi', 'साथी बंद करें'), L('When you are finished on a shared phone, tap the lock.', 'दूसरों के साथ बाँटे जाने वाले फ़ोन पर काम पूरा होने पर ताला दबाएँ।')]], news);
}
const GIVE = { sales: '🛒', pricing: '🏷️', loans: '🏦', accounting: '🧮', packaging: '📦', production: '🏭', 'digital marketing': '📱' };
const vGives = p => vLine(`${L('You are', 'आप हैं')}: ${p.supType ? SUPT[p.supType]() : investorName()}`,
  `${L('Businesses you want to see', 'जो व्यवसाय आप देखना चाहते हैं')}: ${p.sectors && p.sectors.length ? p.sectors.map(k => tr(SECTORS[k])).join(', ') : L('all kinds', 'सभी तरह के')}`,
  p.offers && p.offers.length ? `${L('You help with', 'आप इनमें मदद करते हैं')}: ${p.offers.map(tr).join(', ')}` : '',
  +p.max ? `${L('Money for one business, at most', 'एक व्यवसाय के लिए ज़्यादा से ज़्यादा पैसा')}: ${inr(+p.max)}` : L('You give time, not money.', 'आप पैसा नहीं, समय देते हैं।'),
  p.state ? `${L('State', 'राज्य')}: ${tr(p.state)}` : '');
/* picks several things, one tap or word at a time */
async function vSeveral(tok, q, again, list, none) {
  const got = [];
  for (;;) {
    const left = list.filter(x => !got.includes(x[0])); if (!left.length) return got;
    const k = await vPick(tok, got.length ? again : q, [got.length ? ['', '✅', L('That is all', 'बस इतना ही')] : none, ...left], { read: !got.length, start: got.length ? list.find(x => x[0] === got[got.length - 1])[2] + DANDA() : '' });
    if (!k) return got; got.push(k);
  }
}
const COVER = () => L('You can help with', 'आप इनमें मदद कर सकते हैं');

Object.assign(SCREEN, {
  /* who they are and what they can give: saved only after a yes */
  async give(tok, n) {
    const p = P(); if (!n && p.supType && !(VM.g && VM.g.again)) {
      if (!(await vYes(tok, vGives(p) + ' ' + L('Do you want to change anything?', 'क्या कुछ बदलना है?'), { none: 1 }))) return vGo('home');
    }
    if (n && !VM.g) return vGo('give', 0);
    const g = VM.g = n ? VM.g : {};
    if (!n) { g.supType = await vPick(tok, L('Who are you?', 'आप कौन हैं?'), Object.keys(SUPT).map(k => [k, { investor: '💰', mentor: '🎓', buyer: '🛍️', ngo: '🤲' }[k], SUPT[k]()]), { start: p.supType ? '' : L('I will ask a few short questions, to find businesses for you.', 'मैं कुछ छोटे सवाल पूछूँगा, ताकि आपके लिए व्यवसाय ढूँढ सकूँ।') }); return vGo('give', 1); }
    if (n === 1) { g.sectors = await vSeveral(tok, L('Which businesses do you want to see?', 'आप किस तरह के व्यवसाय देखना चाहते हैं?'), L('Any other kind?', 'कोई और तरह का?'), Object.entries(SECTORS).map(([v, l]) => [v, { food: '🍲', crafts: '🧵', retail: '🏪', services: '🔧', agri: '🌾', beauty: '💄', tech: '📱' }[v], tr(l)]), ['', '🌈', L('All kinds', 'सभी तरह के')]); return vGo('give', 2); }
    if (n === 2) { g.offers = await vSeveral(tok, L('What can you help a founder with?', 'आप संस्थापक की किस बात में मदद कर सकते हैं?'), L('Anything else?', 'और कुछ?'), Object.entries(GIVE).map(([k, pic]) => [k, pic, tr(k)]), ['', '💵', L('Only money', 'सिर्फ़ पैसा')]); return vGo('give', 3); }
    if (n === 3) {
      const money = await vYes(tok, L('Can you also give money?', 'क्या आप पैसा भी दे सकते हैं?'));
      g.max = money ? await vMoney(tok, L('How many rupees can you give one business, at most?', 'एक व्यवसाय को ज़्यादा से ज़्यादा कितने रुपये दे सकते हैं?')) : 0; return vGo('give', 4);
    }
    if (n === 4) { const s = stateOf(await vAsk(tok, L('Which state do you live in?', 'आप किस राज्य में रहते हैं?'), { pic: '🗺️' })); if (!live(tok)) return; if (s) g.state = s; else await vTell(tok, L('I do not know that state yet. We will go on.', 'मैं इस राज्य को नहीं पहचान पाया। हम आगे बढ़ते हैं।')); return live(tok) && vGo('give', 5); }
    const next = { ...g, state: g.state || p.state };
    if (!(await vYes(tok, vGives(next) + ' ' + L('Is everything right?', 'क्या सब सही है?')))) { VM.g = { again: 1 }; return vGo('give', 0); }
    /* help already ticked on the written page that has no picture here is kept */
    const kept = (p.offers || []).filter(k => !GIVE[k]);
    Object.assign(p, { supType: g.supType, sectors: g.sectors, offers: [...kept, ...g.offers], min: 0, max: g.max, state: next.state, langs: [...new Set([...(p.langs || []), S.lang])] });
    VM.g = null; save();
    const d = await vTry(tok, async () => { if (API) await req('PUT', 'state', { state: S }); await finishSetup(); }); if (!live(tok)) return;
    if (d.ok) await vTell(tok, L('Saved. Thank you.', 'सहेज लिया। धन्यवाद।')); if (live(tok)) vGo('home');
  },

  /* ---------- businesses raising money, one at a time ---------- */
  async funds(tok, n) {
    if (!(await vNeed(tok, 'funds', 'me'))) return;
    const like = P().sectors || [], list = C.funds.items.filter(f => f.status === 'live').sort((a, b) => like.includes(b.sector) - like.includes(a.sector)), f = list[n];
    if (!f) { await vTell(tok, list.length ? L('That was the last one.', 'यह आख़िरी थी।') : L('Nobody is raising money right now.', 'अभी कोई पैसा नहीं जुटा रहा।')); if (live(tok)) vGo('home'); return; }
    const on = vTurn(tok), [title, story, use] = await vMineAll(f.title, f.story, f.use); if (!on()) return;
    const sum = `${L('They need', 'उन्हें चाहिए')}: ${inr(f.goal)}. ${L('Promised so far', 'अब तक का वादा')}: ${inr(f.raised)}`;
    for (let start = vLine(title, vWho(f.owner), sampleLine(f.owner), f.owner.verified ? L('A reviewer has checked this business.', 'समीक्षक ने इस व्यवसाय की जाँच की है।') : '', KIND[f.kind](), sum, story, `${L('How it will be spent', 'पैसा कैसे ख़र्च होगा', 'எப்படிச் செலவாகும்')}: ${use}`); ;) {
      const r = await vPick(tok, L('What do you want to do with this business?', 'इस व्यवसाय के लिए क्या करना है?'), [['promise', '🤝', L('Promise money', 'पैसे का वादा करें')], ['save', f.saved ? '⭐' : '☆', f.saved ? L('Take it off my list', 'मेरी सूची से हटाएँ') : L('Keep it on my list', 'मेरी सूची में रखें')], ['next', '➡️', L('Next business', 'अगला व्यवसाय')], HOME()], { start, note: vNote(title, vWho(f.owner), sum) });
      if (r === 'promise') return vGo('promise', f.id);
      if (r === 'next') return vGo('funds', n + 1);
      if (r === 'home') return vGo('home');
      const d = await vTry(tok, () => req('POST', `fundraisers/${f.id}/save`)); if (!live(tok)) return;
      if (d.ok) f.saved = d.v.saved;
      start = !d.ok ? '' : f.saved ? L('I put it on your list. Only you can hear this list.', 'मैंने इसे आपकी सूची में रख दिया। यह सूची सिर्फ़ आप सुन सकते हैं।') : L('I took it off your list.', 'मैंने इसे आपकी सूची से हटा दिया।');
    }
  },
  async promise(tok, id) {
    if (!(await vNeed(tok, 'funds', 'me'))) return;
    const f = C.funds.items.find(x => x.id === id && x.status === 'live'); if (!f) return vGo('funds', 0);
    if (!verifiedMe()) return vNotYet(tok);
    const left = Math.max(0, f.goal - f.raised);
    let amount = 0;
    for (let miss = vLine(vWho(f.owner), `${L('They still need', 'उन्हें अभी और चाहिए')}: ${inr(left)}`); ;) {
      amount = await vMoney(tok, L('How many rupees do you want to promise?', 'आप कितने रुपये का वादा करना चाहते हैं?'), miss);
      if (!amount) return vGo('home');
      if (amount >= 100 && amount <= 25000000) break;
      miss = L('The smallest promise is ₹100.', 'सबसे छोटा वादा ₹100 का है।');
    }
    const ask = vLine(`${L('You promise', 'आप वादा करते हैं')}: ${inr(amount)}`, `${L('To', 'किसे')}: ${vWho(f.owner)}`, amount > left ? L('This is more than they still need.', 'यह उनकी बाक़ी ज़रूरत से ज़्यादा है।') : '',
      L('A promise is not a payment. Everyone can see it on Saathi, and you and the founder can contact each other.', 'वादा भुगतान नहीं है। यह साथी पर सबको दिखता है, और आप और संस्थापक एक-दूसरे से संपर्क कर सकते हैं।'));
    if (!(await vYes(tok, ask + ' ' + L('Shall I make this promise?', 'क्या यह वादा कर दूँ?')))) { await vTell(tok, L('All right. Nothing was promised.', 'ठीक है। कोई वादा नहीं किया गया।')); return live(tok) && vGo('home'); }
    const d = await vTry(tok, () => req('POST', `fundraisers/${f.id}/pledge`, { amount, note: '' })); if (!live(tok)) return;
    if (!d.ok) return vGo('home');
    await vContact(tok, L('Thank you. Your promise is recorded. Now talk to the founder and settle it directly.', 'धन्यवाद। आपका वादा दर्ज हो गया। अब संस्थापक से बात करें और सीधे लेन-देन करें।'), (d.v.pledges.find(x => x.contact) || {}).contact);
  },

  /* ---------- businesses that fit, best first. The score is worked out by the server ---------- */
  async fits(tok, n) {
    if (!(await vNeed(tok, 'matches'))) return;
    const list = C.matches.items, x = list[n];
    if (!x) { await vTell(tok, list.length ? L('That was the last one.', 'यह आख़िरी थी।') : L('There is no checked business to show yet.', 'अभी दिखाने के लिए कोई जाँचा हुआ व्यवसाय नहीं है।')); if (live(tok)) vGo('home'); return; }
    const on = vTurn(tok), about = await vMine(x.about); if (!on()) return;
    const fit = `${L('How well it fits, out of 100', '100 में से मेल')}: ${x.score}`, need = x.loan ? `${L('They need', 'उन्हें चाहिए')}: ${inr(x.loan)}` : '';
    const what = vLine(vWho(x), sampleLine(x), x.sector ? secName(x.sector) : '', about, need, x.covers.length ? `${COVER()}: ${x.covers.map(tr).join(', ')}` : '', fit, x.intro ? istat(x.intro.status) : '');
    const r = await vPick(tok, L('What now?', 'अब क्या करें?'), [...(x.intro ? [] : [['meet', '👋', L('Ask to meet', 'मिलने का अनुरोध', 'சந்திக்கக் கேளுங்கள்')]]), ['next', '➡️', L('Next business', 'अगला व्यवसाय')], HOME()], { cls: 'three', start: what, note: vNote(vWho(x), about, fit) });
    if (r === 'next') return vGo('fits', n + 1);
    if (r !== 'meet') return vGo('home');
    if (!C.matches.verified) return vNotYet(tok);
    let note = L(`Namaste. I read about ${x.label} and would like to help. Could we talk for 20 minutes this week?`, `नमस्ते। मैंने ${x.label} के बारे में पढ़ा और मदद करना चाहता/चाहती हूँ। क्या इस हफ़्ते 20 मिनट बात हो सकती है?`, `வணக்கம். ${x.label} பற்றிப் படித்தேன்; உதவ விரும்புகிறேன். இந்த வாரம் 20 நிமிடம் பேசலாமா?`);
    for (;;) {
      const k = await vPick(tok, L('Shall I send this? A reviewer reads it first.', 'क्या इसे भेज दूँ? पहले समीक्षक इसे पढ़ते हैं।'), [['send', '✅', L('Yes', 'हाँ', 'ஆம்')], ['no', '❌', L('No', 'नहीं')], ['own', '🎙️', L('Say it in my words', 'अपने शब्दों में बोलूँ')]], { cls: 'three', start: vLine(`${L('Your message', 'आपका संदेश')}: ${note}`), note: vNote(note), match: z => { const i = LG.yesNo(z); return i ? +(i === 'no') : LG.pickSaid(z, ['-', '-', L('Say it in my words', 'अपने शब्दों में बोलूँ')]); } });
      if (k === 'no') return vGo('fits', n);
      if (k === 'send') break;
      note = '';
      for (let start = ''; note.length < 20; start = L('That was very short. Say a little more.', 'यह बहुत छोटा था। थोड़ा और बोलिए।')) note = (await vAsk(tok, L('Say your message.', 'अपना संदेश बोलिए।'), { start, pic: '🎙️' })).slice(0, 500);
    }
    const d = await vTry(tok, () => req('POST', 'intros', { other_id: x.id, note })); if (!live(tok)) return;
    if (d.ok) await vTell(tok, L('Sent. I will tell you here when they answer.', 'भेज दिया। जवाब आने पर मैं आपको यहीं बताऊँगा।')); if (live(tok)) vGo('fits', n + 1);
  },

  /* ---------- promises made and businesses on the list; the server adds up the money ---------- */
  async mymoney(tok, n) {
    if (!(await vNeed(tok, 'portfolio'))) return;
    const d = C.portfolio, list = [...d.items.map(q => ({ q, f: q.fund })), ...d.saved.map(f => ({ f }))], x = list[n];
    const sum = n ? '' : vLine(`${L('You promised', 'आपने वादा किया')}: ${inr(d.promised)}`, `${L('Founders say they received', 'संस्थापकों को मिला')}: ${inr(d.received)}`, `${L('Businesses you backed', 'जिन व्यवसायों का आपने साथ दिया')}: ${d.businesses}`);
    if (!x) { await vTell(tok, vLine(sum, list.length ? L('That was the last one.', 'यह आख़िरी थी।') : L('You have not promised money to anyone yet.', 'आपने अभी किसी को पैसे का वादा नहीं किया है।'))); if (live(tok)) vGo('home'); return; }
    const on = vTurn(tok), up = x.f.updates[0], [title, news] = await vMineAll(x.f.title, up ? up.text : ''); if (!on()) return;
    const mine = x.q ? `${x.q.received ? L('They received your money', 'उन्हें आपका पैसा मिल गया') : L('You promised', 'आपने वादा किया')}: ${inr(x.q.amount)}` : L('This is on your list.', 'यह आपकी सूची में है।'), c = x.q && x.q.contact;
    for (let start = vLine(sum, vWho(x.f.owner), title, mine, news ? `${L('Their latest news', 'उनकी ताज़ा ख़बर')}: ${news}` : '', vReach(c)); ;) {
      const r = await vPick(tok, L('What now?', 'अब क्या करें?'), [...vCallTile(c), ...(!x.q && x.f.status === 'live' ? [['promise', '🤝', L('Promise money', 'पैसे का वादा करें')]] : []), ['next', '➡️', L('Next business', 'अगला व्यवसाय')], HOME()], { cls: 'three', start, note: vNote(vWho(x.f.owner), mine, news, vReach(c)) });
      if (r === 'call') { vCall(c); start = ''; continue; }
      return r === 'next' ? vGo('mymoney', n + 1) : r === 'promise' ? vGo('promise', x.f.id) : vGo('home');
    }
  },
  async news(tok) {
    if (!(await vNeed(tok, 'feed', 'portfolio'))) return;
    const ids = new Set([...C.portfolio.items.map(q => q.fund.id), ...C.portfolio.saved.map(f => f.id)]);
    const rows = [...(C.feed.mine || []), ...C.feed.public.filter(e => ['fund_update', 'funded'].includes(e.kind) && ids.has(e.id))].sort((a, b) => b.created - a.created).slice(0, 5);
    const on = vTurn(tok), lines = await Promise.all(rows.map(async e => { if (e.kind === 'fund_update') await vMine(e.text); return `${evText(e)}, ${ago(e.created)}`; })); if (!on()) return;
    await vTell(tok, lines.length ? vLine(...lines) : L('Nothing new for you yet.', 'अभी आपके लिए कुछ नया नहीं है।'), lines.length ? vNote(...lines) : '');
    if (!live(tok)) return;
    req('POST', 'feed/seen').catch(() => {}); vGo('home');
  },

  /* ---------- proof, checked by a reviewer ---------- */
  async proof(tok) {
    if (!(await vNeed(tok, 'me'))) return;
    const v = C.me.verification;
    if (v && ['approved', 'pending'].includes(v.status)) { await vTell(tok, v.status === 'approved' ? L('A reviewer has already checked you.', 'समीक्षक आपकी जाँच कर चुके हैं।') : L('Your proof is with a reviewer.', 'आपका प्रमाण समीक्षक के पास है।', 'உங்கள் சான்று மதிப்பாய்வாளரிடம் உள்ளது.')); return live(tok) && vGo('home'); }
    const on = vTurn(tok), why = v && v.decision_note ? `${L('The reviewer said', 'समीक्षक ने कहा')}: ${await vMine(v.decision_note)}` : ''; if (!on()) return;
    const type = await vPick(tok, L('Which proof do you have?', 'आपके पास कौन सा प्रमाण है?'), [...PROOFS.supporter.map(k => [k, { gstin: '🧾', cin: '🏢', darpan: '🤲', sebi: '🏦', employer: '💼' }[k], DOCT[k]()]), HOME()], { start: why });
    if (type === 'home') return vGo('home');
    const ref = tidyRef(type, await vAsk(tok, type === 'employer' ? L('Say where you work, or your work email.', 'बताइए आप कहाँ काम करते हैं, या अपना कार्यालय ईमेल।') : L('Say or type the number. Never say an Aadhaar number.', 'नंबर बोलें या टाइप करें। आधार नंबर कभी न बताएँ।'), { pic: '🪪' }));
    if (!(await vYes(tok, vLine(DOCT[type](), type === 'employer' ? ref : spaced(ref)) + ' ' + L('Shall I send this to a reviewer?', 'क्या इसे समीक्षक को भेज दूँ?')))) return vGo('proof');
    const d = await vTry(tok, () => req('POST', 'verification', { doc_type: type, doc_ref: ref })); if (!live(tok)) return;
    if (!d.ok) return vGo('proof');
    await vTell(tok, L('Sent. A reviewer will check it.', 'भेज दिया। समीक्षक जाँचेंगे।', 'அனுப்பப்பட்டது. மதிப்பாய்வாளர் சரிபார்ப்பார்.')); if (live(tok)) vGo('home');
  }
});
async function vNotYet(tok) {
  const s = C.me && C.me.verification && C.me.verification.status;
  await vTell(tok, s === 'pending' ? L('Your proof is with a reviewer. You can do this after they check it.', 'आपका प्रमाण समीक्षक के पास है। जाँच के बाद आप यह कर सकते हैं।') : L('First a reviewer must check who you are. This keeps both sides safe.', 'पहले समीक्षक को आपकी पहचान जाँचनी होगी। इससे दोनों पक्ष सुरक्षित रहते हैं।'));
  if (live(tok)) vGo(s === 'pending' ? 'home' : 'proof');
}
/* a registration number as it was heard: spaces go, letters become capitals, and an NGO number gets its slashes back */
function tidyRef(type, said) {
  if (type === 'employer' || type === 'sebi') return said.trim().slice(0, 160);
  const s = said.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return type === 'darpan' ? s.replace(/^([A-Z]{2})(\d{4})(\d{6,7})$/, '$1/$2/$3') : s || said.trim().slice(0, 160);
}

/* ================= reviewers ================= */
const DESK = ['verify', 'apps', 'funds', 'intros', 'help', 'posts'], DESKPIC = { verify: '🪪', apps: '📝', funds: '🌱', intros: '🤝', help: '❓', posts: '🚩' };
async function vHomeDesk(tok) {
  const on = vTurn(tok); vFoot('think'); const [bad] = await vFetch('queue'); if (!on()) return;
  if (bad && !C.queue) { await vTell(tok, bad); return; }
  const q = C.queue, total = DESK.reduce((a, k) => a + q[k].length, 0);
  const tiles = DESK.filter(k => q[k].length).map(k => ['r-' + k, `${DESKPIC[k]}<i class="vm-n">${q[k].length}</i>`, DT[k](), `${DT[k]()}: ${q[k].length}.`]);
  await vHome(tok, [...tiles, ['log', '📜', DT.log(), L('To hear the last decisions, tap the scroll.', 'पिछले फ़ैसले सुनने के लिए काग़ज़ दबाएँ।')], ['out', '🔒', L('Lock Saathi', 'साथी बंद करें'), L('When you are finished on a shared phone, tap the lock.', 'दूसरों के साथ बाँटे जाने वाले फ़ोन पर काम पूरा होने पर ताला दबाएँ।')]],
    total ? `${L('Waiting for your decision', 'आपके फ़ैसले के इंतज़ार में')}: ${total}.` : L('Nothing is waiting for you.', 'आपके लिए कुछ बाक़ी नहीं है।'),
    { free: false, start: S.vh ? '' : L('I read private details aloud, so use earphones when others are near.', 'मैं निजी जानकारी बोलकर पढ़ता हूँ, इसलिए आसपास लोग हों तो ईयरफ़ोन लगाएँ।') });
}
const SUGGEST = { accept: () => L('accept', 'स्वीकार करें', 'ஏற்கலாம்'), talk: () => L('talk to the founder first', 'पहले संस्थापक से बात करें', 'முதலில் நிறுவனரிடம் பேசுங்கள்'), changes: () => L('ask for changes', 'बदलाव माँगें', 'மாற்றங்கள் கேளுங்கள்') };
/* what is read out for each kind of item, and what yes and no are called; path is the same request the review desk sends */
const DESKV = {
  verify: { yes: () => L('Verify', 'सत्यापित करें', 'சரிபார்'), no: () => L('Ask again', 'दोबारा माँगें', 'மீண்டும் கேள்'), path: x => 'verify/' + x.user_id, more: () => [['num', '🔢', L('Hear the proof', 'प्रमाण सुनें')]],
    async lines(x) { return [[vWho(x.who), sampleLine(x.who), roleOf(x.who.role), await vMine(x.about), `${L('Proof', 'प्रमाण', 'சான்று')}: ${DOCT[x.doc_type] ? DOCT[x.doc_type]() : x.doc_type}`, x.format_ok ? L('The number has the right format. Check it on the official portal.', 'नंबर का प्रारूप सही है। आधिकारिक पोर्टल पर जाँचें।', 'எண்ணின் வடிவம் சரி. அதிகாரப்பூர்வ தளத்தில் சரிபாருங்கள்.') : L('This cannot be checked by format. Call or write to confirm.', 'इसे प्रारूप से नहीं जाँचा जा सकता। फ़ोन या पत्र से पुष्टि करें।', 'இதை வடிவத்தால் சரிபார்க்க இயலாது. அழைத்தோ எழுதியோ உறுதிசெய்யுங்கள்.')], [x.doc_ref]]; } },
  apps: { yes: () => L('Accept', 'स्वीकार करें'), no: () => L('Ask for changes', 'बदलाव माँगें', 'மாற்றங்கள் கேள்'), path: x => 'apps/' + x.user_id, more: () => [['answers', '📖', L('Read the answers', 'जवाब पढ़ें', 'பதில்களைப் படியுங்கள்')]],
    async lines(x) { return [[`${L('Application', 'आवेदन')} ${x.user_id}`, L('Name and contact are hidden for a fair first review.', 'निष्पक्ष पहली समीक्षा के लिए नाम और संपर्क छिपे हैं।', 'நியாயமான முதல் மதிப்பாய்வுக்காகப் பெயர், தொடர்பு மறைக்கப்பட்டுள்ளன.'), await vMine(x.answers.oneliner), `${L('Score, out of 100', '100 में से अंक')}: ${x.score.total}`, `${L('Suggestion', 'सुझाव', 'பரிந்துரை')}: ${SUGGEST[x.suggest]()}`]]; } },
  funds: { yes: () => L('Approve', 'मंज़ूर करें', 'ஒப்புதல்'), no: () => L('Refuse', 'नामंज़ूर करें', 'மறு'), path: x => 'funds/' + x.id,
    async lines(x) { const [t1, story, use] = await vMineAll(x.title, x.story, x.use); return [[t1, vWho(x.owner), sampleLine(x.owner), KIND[x.kind](), `${L('They need', 'उन्हें चाहिए')}: ${inr(x.goal)}`, story, `${L('How it will be spent', 'पैसा कैसे ख़र्च होगा', 'எப்படிச் செலவாகும்')}: ${use}`, ...x.flags.map(f => f === 'promise' ? L('Check the wording: it may promise returns or sell shares.', 'शब्द जाँचें: शायद मुनाफ़े का वादा या शेयर बेचने की बात है।', 'சொற்களைச் சரிபாருங்கள்: லாப உறுதி அல்லது பங்கு விற்பனை இருக்கலாம்.') : L('The goal is large for this business. Ask how it will be repaid or used.', 'इस व्यवसाय के लिए लक्ष्य बड़ा है। पूछें कि पैसा कैसे चुकाया या ख़र्च होगा।', 'இத்தொழிலுக்கு இலக்கு பெரியது. எப்படித் திருப்பப்படும் / பயன்படும் என்று கேளுங்கள்.'))]]; } },
  intros: { yes: () => L('Pass it on', 'आगे भेजें', 'அனுப்பு'), no: () => L('Stop', 'रोकें', 'நிறுத்து'), path: x => 'intros/' + x.id,
    async lines(x) { return [[`${L('From', 'किससे')}: ${vWho(x.from)}`, `${L('To', 'किसे')}: ${vWho(x.to)}`, `${L('How well it fits, out of 100', '100 में से मेल')}: ${x.score}`, `${L('The message', 'संदेश')}: ${await vMine(x.note)}`]]; } },
  posts: { yes: () => L('Keep the post', 'पोस्ट रहने दें', 'பதிவை வை'), no: () => L('Remove it', 'हटाएँ', 'நீக்கு'), path: x => 'posts/' + x.id,
    async lines(x) { const [t1, body, ...why] = await vMineAll(x.title, x.body, ...x.reasons); return [[`${L('Written by', 'किसने लिखा')}: ${nm(tr(x.by.name))}`, t1, body, `${L('Reports', 'रिपोर्ट')}: ${x.count}`, why.length ? `${L('What people said about it', 'लोगों ने क्या कहा')}: ${why.join('; ')}` : '']]; } },
  help: { yes: () => L('Answer', 'जवाब दें'), path: x => 'help/' + x.id, more: () => API && !API.offline ? [['draft', '✨', L('Draft with Ask Saathi', 'साथी से मसौदा लें', 'சாத்தியிடம் வரைவு பெறு')]] : [],
    async lines(x) { return [[`${L('Question from', 'सवाल पूछने वाले')}: ${nm(tr(x.who.name))}`, ago(x.created), await vMine(x.question)]]; } }
};
async function vReview(tok, k, n) {
  if (!(await vNeed(tok, 'queue'))) return;
  const x = C.queue[k][n], D = DESKV[k];
  if (!x) { await vTell(tok, L('There is nothing more here.', 'यहाँ और कुछ नहीं है।')); if (live(tok)) vGo('home'); return; }
  const on = vTurn(tok), [lines, seen = []] = await D.lines(x); if (!on()) return;
  const pri = x.priority ? L('Priority founder', 'प्राथमिकता संस्थापक', 'முன்னுரிமை நிறுவனர்') : '', note = vNote(...lines.slice(0, 1), pri, ...lines.slice(1), ...seen);
  for (let start = vLine(lines[0], pri, ...lines.slice(1)); ;) {
    const opts = [['yes', k === 'help' ? '🎙️' : '✅', D.yes()], ...(D.no ? [['no', '❌', D.no()]] : []), ...(D.more ? D.more() : []), LATER()];
    const r = await vPick(tok, k === 'help' ? L('What do you want to do?', 'आप क्या करना चाहते हैं?') : L('What do you decide?', 'आपका फ़ैसला क्या है?'), opts, { cls: opts.length === 3 ? 'three' : '', start, note, match: D.no ? ynMatch(opts) : undefined });
    start = '';
    if (r === 'later') return vGo('r-' + k, n + 1);
    if (r === 'num') { vFoot('talk'); stopSpeaking(); const on1 = vTurn(tok); await phoneSay(x.format_ok ? spaced(x.doc_ref) : x.doc_ref, x.format_ok ? 'en' : langOf(x.doc_ref, S.lang), on1); if (!live(tok)) return; continue; } /* read by the phone itself, never sent out for a voice */
    if (r === 'answers') {
      const on1 = vTurn(tok); vFoot('think'); const qa = await Promise.all(Object.entries(x.answers).filter(([, v]) => v !== '' && v != null).map(async ([a, v]) => [AQ_ALL[a] ? tl(AQ_ALL[a].q) : a, await vMine(ansTxt(a, v))])); if (!on1()) return;
      await vTell(tok, vLine(...qa.map(([a, b]) => `${a} ${b}`)), `<div class="vm-ans">${qa.map(([a, b]) => `<p><b>${esc(a)}</b><br>${esc(b)}</p>`).join('')}</div>`); if (!live(tok)) return; continue;
    }
    const done = k === 'help' ? await vReply(tok, x, r) : await vDecide(tok, D, x, r === 'yes'); if (!live(tok)) return;
    if (done) return vGo('r-' + k, n);
  }
}
/* a reason is asked for before every "no", and everything is heard back before it is saved */
async function vDecide(tok, D, x, ok) {
  let why = '';
  for (let miss = ''; !ok && why.length < 5; miss = L('Say a little more.', 'थोड़ा और बताइए।')) why = (await vAsk(tok, L('Say why, so the person knows what to fix.', 'कारण बताइए, ताकि व्यक्ति जान सके कि क्या सुधारना है।', 'எதைச் சரிசெய்ய வேண்டும் என்று தெரிய, காரணத்தைச் சொல்லுங்கள்.'), { start: miss, pic: '🎙️' })).slice(0, 600);
  if (!(await vYes(tok, vLine(`${L('Your decision', 'आपका फ़ैसला')}: ${ok ? D.yes() : D.no()}`, why ? `${L('Your reason', 'आपका कारण')}: ${why}` : '') + ' ' + L('It is saved with your name. Shall I save it?', 'यह आपके नाम के साथ दर्ज होगा। क्या सहेज दूँ?')))) return false;
  const d = await vTry(tok, () => req('POST', 'admin/' + D.path(x), { ok, note: why })); if (!live(tok)) return false;
  if (d.ok) await vTell(tok, L('Decision saved', 'फ़ैसला सहेजा', 'முடிவு சேமிக்கப்பட்டது')); return true;
}
/* an answer to someone's question: in the reviewer's own words, or a draft the reviewer has heard and accepted */
async function vReply(tok, x, how) {
  let text = '';
  if (how === 'draft') {
    const d = await vTry(tok, () => req('POST', `admin/help/${x.id}/draft`)); if (!live(tok) || !d.ok) return false;
    text = (d.v.draft || '').trim().slice(0, 3000);
    if (!text) { await vTell(tok, L('I have no reliable draft for this. Please answer in your own words.', 'इसके लिए मेरे पास भरोसेमंद मसौदा नहीं है। कृपया अपने शब्दों में जवाब दें।')); if (!live(tok)) return false; }
    else if (!(await vYes(tok, vLine(d.v.confident ? '' : L('I am not sure about this draft. Check it carefully.', 'इस मसौदे पर मुझे पूरा भरोसा नहीं है। ध्यान से जाँचें।'), text) + ' ' + L('Shall I send this answer?', 'क्या यह जवाब भेज दूँ?')))) return false;
  }
  if (!text) {
    text = (await vAsk(tok, L('Say your answer.', 'अपना जवाब बोलिए।'), { pic: '🎙️' })).slice(0, 3000);
    if (text.length < 3 || !(await vYes(tok, vLine(text) + ' ' + L('Shall I send this answer?', 'क्या यह जवाब भेज दूँ?')))) return false;
  }
  const d = await vTry(tok, () => req('POST', `admin/help/${x.id}`, { answer: text })); if (!live(tok)) return false;
  if (d.ok) await vTell(tok, L('Answer sent', 'जवाब भेजा', 'பதில் அனுப்பப்பட்டது')); return true;
}
for (const k of DESK) SCREEN['r-' + k] = (tok, n) => vReview(tok, k, n);
SCREEN.log = async tok => {
  if (!(await vNeed(tok, 'queue'))) return;
  const on = vTurn(tok), lines = await Promise.all(C.queue.log.slice(0, 5).map(async x => `${LOGT[x.action] ? LOGT[x.action]() : x.action}: ${await vMine(x.target)}, ${ago(x.created)}`)); if (!on()) return;
  await vTell(tok, lines.length ? vLine(...lines) : L('No decisions have been made yet.', 'अभी कोई फ़ैसला नहीं लिया गया है।'), lines.length ? vNote(...lines) : ''); if (live(tok)) vGo('home');
};
