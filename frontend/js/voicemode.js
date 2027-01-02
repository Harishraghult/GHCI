/* The voice version, for people who do not read or write. One question fills the screen; Saathi says it aloud, names every picture,
   and listens for the answer. Nothing has to be read or typed. Route: #voice?s=<screen>&n=<step>, so the phone's Back button works.
   It uses the same account data, the same rules (logic.js) and the same six questions as the rest of the app. */

/* ================= speaking ================= */
const pieces = (text, most) => {
  const out = [''];
  for (const s of String(text).split(/(?<=[.!?।;:,])\s+|\n+/)) { if ((out[out.length - 1] + ' ' + s).length > most && out[out.length - 1]) out.push(''); out[out.length - 1] = (out[out.length - 1] + ' ' + s).trim(); }
  return out.flatMap(x => x.length <= most ? [x] : x.match(new RegExp(`[\\s\\S]{1,${most}}`, 'g'))).filter(Boolean);
};
/* Marathi can be read by a Hindi voice when the phone has no Marathi one: the script is the same */
function phoneVoice(lang) { const all = window.speechSynthesis ? speechSynthesis.getVoices() : [], of = l => all.find(v => v.lang.replace('_', '-').toLowerCase().startsWith(l)); return { all, v: of(lang) || (lang === 'mr' && of('hi')) || null }; }
const noVoice = lang => { if (API && API.voice) return false; const { all, v } = phoneVoice(lang); return !window.speechSynthesis || (all.length > 0 && !v); };
async function phoneSay(text, lang, on) {
  if (!window.speechSynthesis) return;
  for (const part of pieces(text, 170)) {
    if (!on()) return;
    await new Promise(ok => {
      const u = new SpeechSynthesisUtterance(part), { v } = phoneVoice(lang); u.lang = v ? v.lang : lang + '-IN'; if (v) u.voice = v; u.rate = .92;
      /* some phones never say when they finish, or stay silent: go on after a fair time */
      let w = setTimeout(ok, 3500); const end = () => { clearTimeout(w); ok(); };
      u.onstart = () => { clearTimeout(w); w = setTimeout(ok, 4000 + part.length * 160); }; u.onend = u.onerror = end;
      say.now = u; /* kept, or some browsers drop it before it ends */
      speechSynthesis.speak(u);
    });
  }
}
/* What other people wrote may be in another language: each sentence is read by a voice that knows its script. */
const SCRIPTS = [['hi', /[\u0900-\u097F]/g], ['gu', /[\u0A80-\u0AFF]/g], ['ta', /[\u0B80-\u0BFF]/g], ['te', /[\u0C00-\u0C7F]/g], ['kn', /[\u0C80-\u0CFF]/g], ['en', /[A-Za-z]/g]];
function scriptOf(text, lang) {
  const [n, best] = SCRIPTS.map(([l, re]) => [(text.match(re) || []).length, l]).sort((a, b) => b[0] - a[0])[0];
  if (!n || best === (lang === 'mr' ? 'hi' : lang) || (best === 'en' && n < 25)) return lang; /* a name or GSTIN in English letters is no reason to switch */
  return best;
}
const langOf = (text, lang) => { const l = scriptOf(text, lang); return l !== lang && noVoice(l) ? lang : l; };
const speechRuns = (text, lang) => {
  const out = [];
  for (const s of text.split(/(?<=[.!?।])\s+|\n+/)) { const l = langOf(s, lang), z = out[out.length - 1]; if (z && z.l === l) z.t += ' ' + s; else out.push({ t: s, l }); }
  return out;
};
/* Says the text and resolves when it is finished or stopped. */
let sayN = 0;
async function say(text, lang = S.lang) {
  stopSpeaking(); text = String(text || '').trim(); if (!text) return;
  const my = playing = 'say|' + (++sayN), on = () => playing === my;
  for (const run of speechRuns(text, lang)) { if (!on()) return; await sayRun(run.t, run.l, on); }
  if (on()) playing = '';
}
async function sayRun(text, lang, on) {
  if (API && API.voice) {
    const parts = pieces(text, 1400);
    for (let i = 0; i < parts.length; i++) {
      let url = ''; try { url = await clipOf(parts[i], lang); } catch (e) { if (on()) await phoneSay(parts.slice(i).join(' '), lang, on); break; }
      if (!on()) return;
      const played = await new Promise(ok => {
        const end = e => { if (e && e.type === 'pause' && !player.paused) return; player.onended = player.onpause = player.onerror = null; ok(!(e && e.type === 'error')); };
        player.onended = player.onpause = player.onerror = end; player.src = url; player.play().catch(() => end({ type: 'error' }));
      });
      if (!on()) return;
      if (!played) { await phoneSay(parts.slice(i).join(' '), lang, on); break; }
    }
  } else await phoneSay(text, lang, on);
}

/* ================= listening ================= */
let EAR = null, earBad = false;
const canRecord = () => !!(API && API.voice && window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
const canListen = () => canHear() || canRecord();
const stopHear = () => EAR && EAR.stop(), cancelHear = () => EAR && EAR.cancel();
/* Resolves with {text, err}. err is 'mic' when the microphone is blocked and 'none' when this browser cannot listen at all. */
async function hear(onText, waiting) {
  cancelHear(); stopSpeaking();
  if (canHear() && !earBad) { const r = await hearBrowser(onText); if (r.err !== 'other') return r; earBad = true; }
  return canRecord() ? hearServer(waiting) : { text: '', err: 'none' };
}
function hearBrowser(onText) {
  return new Promise(ok => {
    const r = new (window.SpeechRecognition || window.webkitSpeechRecognition)(); let text = '', err = '', t = 0, last = 0, over = false;
    const fin = x => { if (over) return; over = true; clearTimeout(t); clearTimeout(last); if (EAR === me) EAR = null; ok(x); };
    const stop = () => { try { r.stop(); } catch (e) { /* already ended */ } setTimeout(() => fin({ text, err: '' }), 2500); };
    const me = EAR = { stop, cancel: () => { r.onresult = null; try { r.abort(); } catch (e) { /* already ended */ } fin({ text: '', err: 'off' }); } };
    const quiet = ms => { clearTimeout(t); t = setTimeout(stop, ms); };
    r.lang = VOICE(); r.interimResults = true; r.continuous = !/Android/i.test(navigator.userAgent); /* Android repeats words when it listens without a break */
    r.onresult = e => { text = [...e.results].map(x => x[0].transcript.trim()).join(' ').trim(); if (onText) onText(text); quiet(2600); };
    r.onerror = e => { err = { 'not-allowed': 'mic', 'audio-capture': 'mic', 'service-not-allowed': 'other', network: 'other', 'language-not-supported': 'other' }[e.error] || ''; };
    r.onend = () => fin({ text, err: text ? '' : err });
    quiet(9000); last = setTimeout(stop, 60000);
    try { r.start(); } catch (e) { fin({ text: '', err: 'other' }); }
  });
}
/* for browsers that cannot write speech down: record, notice the silence, and let the server's voice service do it */
/* waiting: a stretch of silence is dropped here instead of being sent */
async function hearServer(waiting) {
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) { return { text: '', err: 'mic' }; }
  return new Promise(ok => {
    const kind = ['audio/webm', 'audio/mp4', 'audio/ogg'].find(x => MediaRecorder.isTypeSupported(x)) || '', rec = new MediaRecorder(stream, { ...(kind ? { mimeType: kind } : {}), audioBitsPerSecond: 32000 }), parts = [];
    let off = false, heard = 0, timer = 0, ac = null; const t0 = Date.now();
    const close = () => { clearInterval(timer); stream.getTracks().forEach(x => x.stop()); if (ac) ac.close().catch(() => {}); if (EAR === me) EAR = null; };
    const me = EAR = { stop: () => { if (rec.state !== 'inactive') rec.stop(); }, cancel: () => { off = true; if (rec.state !== 'inactive') rec.stop(); close(); ok({ text: '', err: 'off' }); } };
    rec.ondataavailable = e => parts.push(e.data);
    rec.onstop = async () => {
      if (off) return; close(); if (waiting && ac && !heard) { ok({ text: '', err: '' }); return; }
      try {
        const r = await fetch('/api/hear?lang=' + S.lang, { method: 'POST', headers: { 'Content-Type': rec.mimeType || kind || 'audio/webm' }, body: new Blob(parts) });
        ok(r.ok ? { text: (await r.json()).text, err: '' } : { text: '', err: 'none' });
      } catch (e) { ok({ text: '', err: 'none' }); }
    };
    rec.start();
    try {
      ac = new AudioContext(); const an = ac.createAnalyser(), b = new Uint8Array(an.fftSize); ac.createMediaStreamSource(stream).connect(an);
      timer = setInterval(() => { an.getByteTimeDomainData(b); const loud = b.reduce((m, x) => Math.max(m, Math.abs(x - 128)), 0) > 10, now = Date.now(); if (loud) heard = now; if (now - (heard || t0) > (heard ? 2400 : 9000) || now - t0 > 60000) me.stop(); }, 120);
    } catch (e) { timer = setTimeout(me.stop, 15000); }
  });
}
addEventListener('visibilitychange', () => { if (document.hidden) { cancelHear(); stopSpeaking(); } }); /* never listen in the background */
function beep() { try { const c = beep.c || (beep.c = new AudioContext()), o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; g.gain.value = .08; o.connect(g); g.connect(c.destination); o.start(); o.stop(c.currentTime + .13); } catch (e) { /* no sound, the picture still changes */ } }

/* ================= the screen ================= */
const VM = { on: false, waiting: false, rest: 60000, tok: 0, run: 0, key: '', skip: false, j: {}, tap: null, mic: null, again: null };
const VI = { // drawn at one weight so the top row reads as one set
  back: '<path d="M15 5l-7 7 7 7"/>', home: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', again: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  exit: '<path d="M4 6h16M4 11h16M4 16h9"/>', mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>', keys: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M8 14h8"/>' };
const vIcon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${VI[k]}</svg>`;
const vEl = () => document.getElementById('vm');
const live = t => VM.on && t === VM.tok;
const vGo = (s, n) => { const h = 'voice?s=' + s + (n !== undefined ? '&n=' + n : ''); if (location.hash === '#' + h) { VM.key = ''; render(); } else location.hash = h; };
function voiceOn() { LS.set('saathi.voice', 1); unlockSound(); vGo(USER ? 'home' : 'lang'); }
function voiceExit() { LS.del('saathi.voice'); location.hash = USER ? 'home' : ''; }
/* browsers allow sound only after a tap; the first tap plays a moment of silence through the same player */
let tapped = false;
function unlockSound() { tapped = true; player.src = silent || (silent = SILENT()); player.play().catch(() => {}); if (window.speechSynthesis) speechSynthesis.getVoices(); }
addEventListener('pointerdown', () => { tapped = true; }, true);

/* which screens each kind of person has. The server checks every request again. */
const VOPEN = ['lang', 'who', 'side', 'name', 'phone', 'in', 'pics', 'agree', 'key', 'forgot'], VROLES = {
  entrepreneur: ['talk', 'mine', 'ask', 'money', 'schemes', 'person', 'told', 'orders', 'interview', 'asks'],
  supporter: ['give', 'asks', 'funds', 'promise', 'fits', 'mymoney', 'news', 'proof', 'ask', 'person', 'told'],
  admin: ['r-verify', 'r-apps', 'r-funds', 'r-intros', 'r-help', 'r-posts', 'log'] };
const vMay = s => !!SCREEN[s] && (USER ? ['lang', 'home', 'out', ...VROLES[role()]] : VOPEN).includes(s);
/* called by render() in index.html for every redraw; only a new screen, person or language starts anything */
function voiceRender(p) {
  $('#app').hidden = true; $('#site').hidden = true; $('#site').innerHTML = ''; document.body.className = 'voice-mode'; vEl().hidden = false;
  const key = [location.hash, S.lang, USER ? USER.id || USER.email : ''].join('|');
  if (VM.on && VM.key === key) return;
  VM.on = true; VM.key = key; const tok = ++VM.tok; VM.run++; VM.tap = VM.mic = VM.again = null; cancelHear();
  const s = vMay(p.s) ? p.s : USER ? 'home' : 'lang';
  vEl().innerHTML = `<header><button data-vm="back" aria-label="${L('Back', 'पीछे')}">${vIcon('back')}</button>${USER ? `<button data-vm="home" aria-label="${L('Home', 'होम', 'முகப்பு')}">${vIcon('home')}</button>` : ''}<span class="vm-logo">${LOGO(34)}</span><button data-vm="again" aria-label="${L('Listen again', 'फिर से सुनें')}">${vIcon('again')}</button><button data-vm="exit" class="vm-x">${vIcon('exit')}<small>${L('Reading version', 'पढ़ने वाला रूप')}</small></button></header><p id="vmw" role="alert" hidden>${L('This phone has no voice for your language yet. You can add one in its text-to-speech settings.', 'इस फ़ोन में आपकी भाषा की आवाज़ नहीं है। इसे टेक्स्ट-टू-स्पीच सेटिंग में जोड़ सकते हैं।', 'இந்தக் கருவியில் உங்கள் மொழிக் குரல் இல்லை. உரை-பேச்சு அமைப்பில் சேர்க்கலாம்.')}</p><main id="vmb"></main><footer id="vmf"></footer>`;
  /* after this redraw: the page's own hashchange handlers stop any sound */
  setTimeout(() => { if (!live(tok)) return;
    if (!tapped && !(navigator.userActivation && navigator.userActivation.hasBeenActive)) { vTapFirst(() => { if (live(tok)) SCREEN[s](tok, +p.n || 0); }); return; }
    SCREEN[s](tok, +p.n || 0); }, 30);
}
function voiceOff() { if (!VM.on) return; VM.on = false; VM.tok++; VM.key = ''; cancelHear(); stopSpeaking(); vEl().hidden = true; vEl().innerHTML = ''; }
function vTapFirst(next) { vBody(`<button class="vm-start" data-vm="go" aria-label="${L('Tap to start', 'शुरू करने के लिए दबाएँ')}">${vIcon('again')}</button>`); vFoot(''); VM.first = () => { unlockSound(); next(); }; }
const vBody = h => { const b = $('#vmb'); if (b) { b.innerHTML = h; b.scrollTop = 0; } };
/* the round button: amber and moving while it listens, calm while Saathi talks */
function vFoot(state) {
  const f = $('#vmf'); if (!f) return;
  const lab = { ear: L('Listening…', 'सुन रहा हूँ…'), wait: L('Waiting for you. Speak any time.', 'आपका इंतज़ार है। कभी भी बोलिए।'), talk: L('Saathi is speaking', 'साथी बोल रहा है'), idle: L('Tap and speak', 'दबाएँ और बोलें'), think: L('Thinking…', 'सोच रहा हूँ…') }[state];
  f.innerHTML = !state ? '' : state === 'think' ? `<span class="vm-mic think"><i></i><i></i><i></i></span><small>${lab}</small>` : canListen() && VM.mic ? `<button class="vm-mic ${state}" data-vm="mic" aria-label="${lab}">${vIcon(state === 'ear' ? 'stop' : 'mic')}</button><small>${lab}</small>` : '';
}
/* says something only while this screen and this turn are still current */
const vSay = async (on, text, lang) => {
  if (!on()) return false;
  const w = $('#vmw'); if (w) w.hidden = !!lang || !noVoice(S.lang); /* silence would be a mystery: a helper can read why */
  vFoot('talk'); await say(text, lang); return on();
};
const vTurn = tok => { const run = ++VM.run; return () => live(tok) && run === VM.run; };
async function vHear(on, show) {
  if (!on() || !canListen()) return { text: '', err: 'none' };
  if (!VM.asked) { /* the browser's own question is written text, so Saathi says what to do first */
    VM.asked = true; let st = ''; try { st = (await navigator.permissions.query({ name: 'microphone' })).state; } catch (e) { st = 'prompt'; }
    if (st === 'prompt' && !(await vSay(on, L('Your phone will ask to use the microphone. Tap Allow, so that I can hear you.', 'फ़ोन माइक इस्तेमाल करने की इजाज़त माँगेगा। "अनुमति दें" दबाएँ, ताकि मैं आपको सुन सकूँ।')))) return { text: '', err: 'off' };
  }
  if (!on()) return { text: '', err: 'off' };
  VM.stopped = false; beep(); vFoot('ear'); const r = await hear(show); if (on()) vFoot('idle'); return r;
}
/* Someone who says "nothing to do" or "wait", or says nothing at all, is not making a mistake: Saathi says it will wait, and keeps
   listening quietly for a minute. After that the microphone rests until the round button is tapped. */
async function vWait(on, show, said) {
  if (!(await vSay(on, (said ? '' : L('I did not hear anything.', 'मुझे कुछ सुनाई नहीं दिया।') + ' ') + L('It’s okay, I’ll wait for your command. Speak when you are ready.', 'कोई बात नहीं, मैं आपके कहने का इंतज़ार करूँगा। जब तैयार हों, तब बोलिए।')))) return { text: '', err: 'off' };
  for (const end = Date.now() + VM.rest; Date.now() < end;) {
    const t0 = Date.now(); VM.waiting = true; vFoot('wait');
    const r = await hear(show, true); VM.waiting = false;
    if (!on() || r.text || r.err) { if (on()) vFoot('idle'); return r; }
    if (Date.now() - t0 < 1500) await new Promise(ok => setTimeout(ok, 1000)); /* some browsers stop listening at once */
    if (!on()) return { text: '', err: 'off' };
  }
  if (await vSay(on, L('I am still here. Tap the round button when you want to talk.', 'मैं यहीं हूँ। जब बात करनी हो, गोल बटन दबाएँ।'))) vFoot('idle');
  return { text: '', err: 'off' };
}
/* listens until there is something to act on. idle(text) decides whether the words mean "not now" */
async function vListen(on, show, idle) {
  let r = await vHear(on, show);
  while (on() && (r.text ? idle(r.text) : !r.err && !VM.stopped)) { if (show) show(''); r = await vWait(on, show, r.text); }
  return r;
}
const vErr = r => r.err === 'mic' ? L('I cannot hear you because the microphone is blocked. Ask someone to allow it, or tap the pictures.', 'माइक बंद है, इसलिए मैं सुन नहीं पा रहा। किसी से चालू करवाएँ, या तस्वीरें दबाएँ।') : '';

/* ---------- three ways to ask ---------- */
/* Pictures. opts: [value, picture, name, what to say about it]. Resolves with the value, or ['say', text] when free speech is allowed. */
function vPick(tok, q, opts, { read = true, listen = true, free = false, cls = '', note = '', lang = '', match, start = '', idle } = {}) {
  return new Promise(ok => {
    let over = false;
    const done = v => { if (over || !live(tok)) return; over = true; VM.run++; cancelHear(); stopSpeaking(); ok(v); };
    vBody(`<h1 class="vm-q">${esc(q)}</h1>${note}<div class="vm-tiles ${cls}">${opts.map((o, i) => `<button data-vi="${i}"><span class="vm-pic" aria-hidden="true">${o[1]}</span><b>${esc(o[2])}</b></button>`).join('')}</div>`);
    VM.tap = i => done(opts[i][0]);
    const ear = async () => {
      if (!listen) { vFoot(''); return; }
      const on = vTurn(tok), r = await vListen(on, null, idle || (x => LG.idleSaid(x) && !opts.some(o => o[2].toLowerCase() === x.toLowerCase().replace(/[.।!]+$/, '')))); if (!on()) return;
      if (r.text) {
        const i = match ? match(r.text) : LG.pickSaid(r.text, opts.map(o => o[2])), few = r.text.split(/\s+/).length <= 3;
        if (i >= 0 && (few || !free)) return done(opts[i][0]);
        if (free) return done(['say', r.text]);
        await vSay(on, L('I did not understand. Tap a picture, or tap the round button and say it again.', 'मैं समझ नहीं पाया। तस्वीर दबाएँ, या गोल बटन दबाकर फिर से बोलें।'));
      } else if (r.err !== 'off') await vSay(on, vErr(r) || (r.err === 'none' ? '' : L('Tap a picture, or tap the round button and speak.', 'तस्वीर दबाएँ, या गोल बटन दबाकर बोलें।')));
      if (on()) vFoot('idle');
    };
    const tell = async full => {
      cancelHear(); const on = vTurn(tok);
      if (!(await vSay(on, (start ? start + ' ' : '') + q, lang || undefined))) return; start = '';
      if (full) for (let i = 0; i < opts.length; i++) {
        document.querySelectorAll('.vm-tiles [data-vi]').forEach((b, j) => { b.classList.toggle('on', i === j); if (i === j) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
        if (!(await vSay(on, opts[i][3] || opts[i][2], opts[i][4]))) { document.querySelectorAll('.vm-tiles .on').forEach(b => b.classList.remove('on')); return; }
      }
      document.querySelectorAll('.vm-tiles .on').forEach(b => b.classList.remove('on'));
      if (full && $('#vmb')) $('#vmb').scrollTo({ top: 0, behavior: 'smooth' });
      ear();
    };
    VM.mic = ear; VM.again = () => tell(true); tell(read);
  });
}
/* a clear yes or no comes first: "no, not now" is an answer. none: what a plain "nothing" means here */
const vYes = (tok, q, { yes, no, none = -1 } = {}) => vPick(tok, q, [[true, '✅', yes || L('Yes', 'हाँ', 'ஆம்')], [false, '❌', no || L('No', 'नहीं')]], { cls: 'two', read: false, idle: x => { const k = LG.idleSaid(x); return k === 'wait' || (k === 'none' && !LG.yesNo(x) && none < 0); }, match: x => ({ yes: 0, no: 1 })[LG.yesNo(x)] ?? (LG.idleSaid(x) ? none : -1) });
/* Anything that is said. keys: also show big number keys ('money' or 'phone'). A helper can type instead. */
/* plain: here "nothing" is a real answer (no problem, no savings), so only "wait" makes Saathi wait */
function vAsk(tok, q, { keys = '', start = '', picture = '', pic = '', plain = false } = {}) {
  return new Promise(ok => {
    let over = false, num = '';
    const done = v => { if (over || !live(tok) || !String(v).trim()) return; over = true; VM.run++; cancelHear(); stopSpeaking(); ok(String(v).trim()); };
    vBody(`${picture || (pic ? `<span class="vm-big" aria-hidden="true">${pic}</span>` : '')}<h1 class="vm-q">${esc(q)}</h1><p class="vm-said" id="vmSaid" aria-live="polite"></p>${keys ? `<div class="vm-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button data-vk="${n}">${n}</button>`).join('')}<button data-vk="del" aria-label="${L('Remove the last number', 'आख़िरी अंक हटाएँ')}">⌫</button><button data-vk="0">0</button><button data-vk="ok" class="ok" aria-label="${L('Done', 'हो गया')}">✓</button></div>` : `<form class="vm-type" data-vm="type" ${canListen() ? 'hidden' : ''}><textarea rows="2" maxlength="600" aria-label="${esc(q)}"></textarea><button class="btn alt" aria-label="${L('Done', 'हो गया')}">✓</button></form>${canListen() ? `<button class="vm-help" data-vm="keys" aria-label="${L('Type instead', 'टाइप करें')}">${vIcon('keys')}</button>` : ''}`}`);
    const show = x => { const s = $('#vmSaid'); if (s) s.textContent = x; };
    VM.keys = k => {
      cancelHear(); VM.run++; vFoot('idle');
      if (k === 'ok') { if (num) done(num); return; }
      num = k === 'del' ? num.slice(0, -1) : (num + k).slice(0, keys === 'phone' ? 10 : 9);
      show(keys === 'money' && num ? inr(+num) : num.replace(/(\d{5})(?=\d)/, '$1 ')); if (k !== 'del') say(k);
      if (keys === 'phone' && num.length === 10) done(num);
    };
    VM.typed = done;
    const idle = x => { const k = LG.idleSaid(x); return k === 'wait' || (k === 'none' && !plain && !(keys === 'money' && LG.spokenPrice(x) !== null)); };
    const ear = async () => {
      const on = vTurn(tok), r = await vListen(on, show, idle); if (!on()) return;
      if (r.text) return done(r.text);
      if (r.err === 'off') return;
      const msg = vErr(r) || (r.err === 'none' ? L('This phone cannot listen here. Ask someone to type for you.', 'यह फ़ोन यहाँ सुन नहीं सकता। किसी से टाइप करवाएँ।') : L('I did not hear you. Tap the round button and speak.', 'मुझे सुनाई नहीं दिया। गोल बटन दबाकर बोलें।'));
      if (!keys || r.err !== 'none') await vSay(on, msg);
      if (on()) { vFoot('idle'); const f = $('.vm-type'); if (f && r.err) f.hidden = false; }
    };
    const tell = async () => { cancelHear(); const on = vTurn(tok); if (await vSay(on, (start ? start + ' ' : '') + q)) { start = ''; ear(); } };
    VM.mic = ear; VM.again = tell; tell();
  });
}
/* an amount is always said back and agreed before it is used */
async function vMoney(tok, q, start = '') {
  for (let miss = ''; ;) {
    const n = LG.spokenPrice(await vAsk(tok, q, { keys: 'money', start: miss || start }));
    if (n === null) { miss = L('I need the amount in rupees.', 'मुझे रकम रुपये में चाहिए।'); continue; }
    if (await vYes(tok, `${n ? inr(n) : L('Nothing', 'कुछ नहीं')}. ${L('Is that right?', 'क्या यह सही है?')}`)) return n;
    miss = L('All right, say it again.', 'ठीक है, फिर से बोलें।');
  }
}
/* something to hear, with nothing to answer */
async function vTell(tok, text, html = '') { vBody(html || `<h1 class="vm-q">${esc(text)}</h1>`); VM.mic = VM.tap = null; const tell = async () => vSay(vTurn(tok), text); VM.again = tell; await tell(); }
/* server work with a moving picture; a failure is said aloud */
async function vTry(tok, fn) {
  const on = vTurn(tok); stopSpeaking(); vFoot('think');
  try { return { ok: true, v: await fn() }; } catch (e) { if (on()) await vTell(tok, e.message || tr('Something went wrong. Please try again.')); return { ok: false }; }
}

/* ================= signing in ================= */
/* each language introduces itself, so nobody has to read its name */
const VL = { hi: 'हिन्दी के लिए यहाँ दबाएँ।', en: 'For English, tap here.', ta: 'தமிழுக்கு இங்கே தொடுங்கள்.', te: 'తెలుగు కోసం ఇక్కడ నొక్కండి.', kn: 'ಕನ್ನಡಕ್ಕಾಗಿ ಇಲ್ಲಿ ಒತ್ತಿ.', mr: 'मराठीसाठी इथे दाबा.', gu: 'ગુજરાતી માટે અહીં દબાવો.' };
const KEYPICS = () => [['🌸', L('Flower', 'फूल')], ['🐄', L('Cow', 'गाय')], ['🐘', L('Elephant', 'हाथी')], ['🥭', L('Mango', 'आम')], ['🏠', L('House', 'घर')], ['☀️', L('Sun', 'सूरज')],
  ['🌙', L('Moon', 'चाँद')], ['🚲', L('Cycle', 'साइकिल')], ['🐟', L('Fish', 'मछली')], ['🦚', L('Peacock', 'मोर')], ['🔔', L('Bell', 'घंटी')], ['🌳', L('Tree', 'पेड़')]];
/* four pictures in order, like a key */
function vPictures(tok, q) {
  return new Promise(ok => {
    const pics = KEYPICS(), got = [];
    vBody(`<h1 class="vm-q">${esc(q)}</h1><div class="vm-got">${'<i></i>'.repeat(4)}</div><div class="vm-tiles three small">${pics.map((p, i) => `<button data-vi="${i}"><span class="vm-pic" aria-hidden="true">${p[0]}</span><b>${esc(p[1])}</b></button>`).join('')}</div>`);
    VM.mic = null; VM.again = () => vSay(vTurn(tok), q); VM.again();
    VM.tap = i => {
      if (got.length === 4 || !live(tok)) return;
      VM.run++; got.push(i); document.querySelectorAll('.vm-got i').forEach((e, j) => e.classList.toggle('on', j < got.length)); /* dots, not pictures: someone may be looking */
      if (got.length < 4) { say(pics[i][1]); return; }
      setTimeout(() => live(tok) && ok(got), 350);
    };
  });
}
const vAfterLogin = async u => { await startSession(u); LS.set('saathi.voice', 1); VM.j = {}; vGo('home'); };
const PHONE_MAIL = p => p + '@phone.invalid';
/* without a server the account lives in this browser, as it does for email accounts */
const vSignup = j => API ? req('POST', 'auth/voice-signup', { name: j.name, phone: j.phone, pictures: j.pics, lang: S.lang, role: j.role || 'entrepreneur' }).then(r => r.user) : AUTH.signup(j.name, PHONE_MAIL(j.phone), 'pictures:' + j.pics.join('-'), j.role);
const vLogin = (phone, pics) => API ? req('POST', 'auth/voice-login', { phone, pictures: pics }).then(r => r.user) : AUTH.login(PHONE_MAIL(phone), 'pictures:' + pics.join('-'));
const spaced = p => [...p].join(' ');

const SCREEN = {
  async lang(tok) {
    const l = await vPick(tok, L('Choose your language', 'अपनी भाषा चुनें'), LANGS.map(([v, n]) => [v, `<em>${esc([...new Intl.Segmenter(v).segment(n)][0].segment)}</em>`, n, VL[v], v]), { listen: false, cls: 'langs' });
    try { await loadLang(l); S.lang = l; LS.set('saathi.lang', l); save(); } catch (e) { toast(tr('Something went wrong. Please try again.')); }
    vGo(USER ? 'home' : 'who');
  },
  async who(tok) {
    const w = await vPick(tok, L('Have you used Saathi before?', 'क्या आपने पहले साथी का इस्तेमाल किया है?'), [['side', '🌱', L('I am new', 'पहली बार आए हैं'), L('If you are new, tap the small plant.', 'अगर आप नए हैं, तो छोटे पौधे को दबाएँ।')], ['in', '🔑', L('I have used it', 'पहले इस्तेमाल किया है'), L('If you have used it before, tap the key.', 'अगर पहले इस्तेमाल किया है, तो चाबी को दबाएँ।')]],
      { cls: 'two', start: VM.hi ? '' : L('Namaste. I am Saathi. I help you start or grow your business. You do not have to read or write. Just listen, speak, and tap the pictures.', 'नमस्ते। मैं साथी हूँ। मैं व्यवसाय शुरू करने और बढ़ाने में मदद करता हूँ। आपको पढ़ने या लिखने की ज़रूरत नहीं। बस सुनिए, बोलिए, और तस्वीरें दबाइए।') });
    VM.hi = true; vGo(w);
  },
  async side(tok) {
    VM.j.role = await vPick(tok, L('What brings you to Saathi?', 'आप साथी पर किसलिए आए हैं?'), [['entrepreneur', '🧵', L('My own business', 'मेरा अपना काम'), L('To start or grow your own business, tap the thread.', 'अपना काम शुरू करने या बढ़ाने के लिए धागा दबाएँ।')], ['supporter', '🤝', L('To help businesses', 'दूसरों के काम में मदद'), L('To help other people’s businesses with money, advice or orders, tap the hands.', 'दूसरों के व्यवसाय में पैसे, सलाह या ऑर्डर से मदद करने के लिए हाथ दबाएँ।')]], { cls: 'two' });
    vGo('name');
  },
  async name(tok) {
    let miss = '';
    for (;;) {
      const n = (await vAsk(tok, L('What is your name?', 'आपका नाम क्या है?'), { start: miss, pic: '🙂' })).replace(/[.।]+$/, '').slice(0, 80);
      if (await vYes(tok, L(`Your name is ${n}. Is that right?`, `आपका नाम ${n} है। क्या यह सही है?`, `உங்கள் பெயர் ${n}. இது சரியா?`))) { VM.j.name = n; vGo('phone'); return; }
      miss = L('All right, say it again.', 'ठीक है, फिर से बोलें।');
    }
  },
  phone: tok => vPhone(tok, p => { VM.j.phone = p; vGo('pics'); }),
  in: tok => vPhone(tok, p => { VM.j.phone = p; vGo('key'); }),
  async pics(tok) {
    if (!VM.j.phone) return vGo('name');
    let first = L('Now choose four pictures. They are your key to open Saathi next time. Do not show them to anyone.', 'अब चार तस्वीरें चुनें। अगली बार साथी खोलने के लिए यही आपकी चाबी है। इन्हें किसी को न दिखाएँ।');
    for (;;) {
      const a = await vPictures(tok, first);
      if (new Set(a).size < 3) { first = L('Those pictures are too easy to guess. Choose different pictures.', 'इन तस्वीरों का अंदाज़ा लगाना आसान है। अलग-अलग तस्वीरें चुनें।'); continue; }
      const b = await vPictures(tok, L('Tap the same four pictures again, in the same order.', 'वही चार तस्वीरें उसी क्रम में फिर से दबाएँ।'));
      if (a.join() === b.join()) { VM.j.pics = a; vGo('agree'); return; }
      first = L('They were not the same. Choose four pictures again, slowly.', 'वे एक जैसी नहीं थीं। चार तस्वीरें फिर से, धीरे-धीरे चुनें।');
    }
  },
  async agree(tok) {
    if (!VM.j.pics) return vGo('name');
    const yes = await vYes(tok, VM.j.role === 'supporter' ? L('Saathi keeps your name, your phone number and your answers, to find businesses for you. A founder sees your phone number only when you promise them money, or when you both agree to talk. What you say is written down by a speech service; Saathi does not keep the sound. Is that all right?', 'साथी आपका नाम, फ़ोन नंबर और जवाब रखता है, ताकि आपके लिए व्यवसाय ढूँढ सके। किसी संस्थापक को आपका नंबर तभी दिखता है जब आप उन्हें पैसे देने का वादा करें, या जब आप दोनों बात करने को हाँ कहें। आपकी बात एक स्पीच सेवा लिखती है; साथी आवाज़ नहीं रखता। क्या यह ठीक है?') : L('Saathi keeps your name, your phone number and your answers, to help you with your business. Others see your phone number only when they support you with money, or when you agree to talk to them. What you say is written down by a speech service; Saathi does not keep the sound. Is that all right?', 'साथी आपका नाम, फ़ोन नंबर और जवाब रखता है, ताकि आपके व्यवसाय में मदद कर सके। दूसरों को आपका नंबर तभी दिखता है जब वे पैसे से आपका साथ दें, या जब आप उनसे बात करने को हाँ कहें। आपकी बात एक स्पीच सेवा लिखती है; साथी आवाज़ नहीं रखता। क्या यह ठीक है?'));
    if (!yes) { await vTell(tok, L('All right. Nothing was saved.', 'ठीक है। कुछ भी सहेजा नहीं गया।')); VM.j = {}; if (live(tok)) vGo('who'); return; }
    const r = await vTry(tok, () => vSignup(VM.j));
    if (!live(tok)) return;
    if (r.ok) return vAfterLogin(r.v);
    VM.j.pics = null; vGo('who');
  },
  async key(tok) {
    if (!VM.j.phone) return vGo('in');
    const pics = await vPictures(tok, L('Tap your four pictures, in the same order as before.', 'अपनी चार तस्वीरें उसी क्रम में दबाएँ।')), r = await vTry(tok, () => vLogin(VM.j.phone, pics));
    if (!live(tok)) return;
    if (r.ok) return vAfterLogin(r.v);
    vGo(await vPick(tok, L('What do you want to do?', 'आप क्या करना चाहते हैं?'), [['in', '🔁', L('Try again', 'फिर से कोशिश करें')], ['forgot', '🤷', L('I forgot my pictures', 'तस्वीरें याद नहीं')]], { cls: 'two' }));
  },
  async forgot(tok) { await vTell(tok, L('Only a person at Saathi can open your account again. Ask someone you trust to write to Saathi for you. Until then you can start again with another phone number.', 'आपका खाता साथी का कोई व्यक्ति ही दोबारा खोल सकता है। किसी भरोसेमंद से साथी को लिखवाएँ। तब तक आप दूसरे नंबर से फिर शुरू कर सकते हैं।')); if (live(tok)) vGo('who'); },

  /* ================= home ================= */
  async home(tok) {
    if (!USER) return vGo('lang');
    if (role() === 'supporter') return vHomeSup(tok);
    if (role() === 'admin') return vHomeDesk(tok);
    if (!P().idea && !VM.skip) return vGo('talk', 0);
    vFoot('think'); const on = vTurn(tok);
    if (API) await Promise.all([['shop', 'shop'], ['help', 'help'], ['intros', 'intros']].map(([k, u]) => req('GET', u).then(r => { C[k] = r; }).catch(() => {})));
    if (!on()) return;
    const orders = vOrders().length, told = vAnswers().length;
    const opts = [...(orders ? [['orders', '📦', L('New orders', 'नए ऑर्डर'), L(`You have ${orders} new orders. Tap the box.`, `आपके ${orders} नए ऑर्डर हैं। डिब्बे को दबाएँ।`, `உங்களுக்கு ${orders} புதிய ஆர்டர்கள் உள்ளன. பெட்டியைத் தொடுங்கள்.`)]] : []),
      ...(told ? [['told', '💌', L('An answer for you', 'आपके लिए जवाब'), L('A person at Saathi has answered you. Tap the letter.', 'साथी के एक व्यक्ति ने आपको जवाब दिया है। चिट्ठी को दबाएँ।')]] : []),
      ['ask', '💬', L('Ask a question', 'सवाल पूछें'), L('To ask anything about your business, tap the speech bubble.', 'अपने व्यवसाय के बारे में कुछ भी पूछने के लिए बातचीत वाली तस्वीर दबाएँ।')],
      ['money', '💰', L('My money', 'मेरा पैसा'), L('To write down what you sold or spent, tap the money bag.', 'बिक्री या ख़र्च लिखवाने के लिए पैसों की थैली दबाएँ।')],
      ['schemes', '🏛️', L('Government schemes', 'सरकारी योजनाएँ'), L('To hear which government schemes may fit you, tap the building.', 'कौन सी सरकारी योजनाएँ आपके काम की हो सकती हैं, यह सुनने के लिए इमारत दबाएँ।')],
      ['interview', '🎤', L('Practise an interview', 'इंटरव्यू का अभ्यास'), L('To practise talking to a bank officer, tap the microphone.', 'बैंक अधिकारी से बात करने के अभ्यास के लिए माइक वाली तस्वीर दबाएँ।')],
      ['person', '🧑‍🤝‍🧑', L('Talk to a person', 'इंसान से बात करें'), L('To get help from a real person, tap the two people.', 'किसी असली इंसान से मदद के लिए दो लोगों वाली तस्वीर दबाएँ।')],
      ['mine', '📒', L('My answers', 'मेरे जवाब'), L('To hear or change what you told me, tap the notebook.', 'आपने जो बताया उसे सुनने या बदलने के लिए कॉपी दबाएँ।')],
      ['out', '🔒', L('Lock Saathi', 'साथी बंद करें'), L('When you are finished on a shared phone, tap the lock.', 'दूसरों के साथ बाँटे जाने वाले फ़ोन पर काम पूरा होने पर ताला दबाएँ।')]];
    if (vAsks().length) opts.unshift(vAskTile());
    await vHome(tok, opts, orders || told || vAsks().length ? opts[0][3] : '');
  },
  /* ---------- the six questions ---------- */
  async talk(tok, n) {
    if (!USER) return vGo('lang');
    const iv = IV(), a = iv.a, q = Object.fromEntries(QS6().map(x => [x[0], x[1]])), put = (k, v) => { a[k] = v; delete iv.fix; save(); };
    const idea = () => iv.path === 'idea';
    const steps = ['path', 'business', 'sector', 'location', 'state', 'stage', 'money', 'sales', 'problem', 'sum'];
    const needless = { sector: () => !!LG.parseSector(a.business || ''), state: () => !!stateOf(a.location || ''), stage: idea, sales: idea };
    const next = () => { if (iv.one) { iv.one = 0; save(); return vGo('talk', 9); } let i = n + 1; while (needless[steps[i]] && needless[steps[i]]()) i++; vGo('talk', i); };
    const k = steps[n] || 'path';
    if (k === 'path') {
      const p = await vPick(tok, L('Do you already run a business, or do you have an idea?', 'क्या आपका व्यवसाय चल रहा है, या अभी एक विचार है?'), [['idea', '💡', L('I have an idea', 'मेरे पास एक विचार है'), L('If you have an idea, tap the bulb.', 'अगर अभी विचार है, तो बल्ब दबाएँ।')], ['business', '🏪', L('I already run a business', 'मेरा व्यवसाय पहले से है'), L('If you already run a business, tap the shop.', 'अगर व्यवसाय चल रहा है, तो दुकान दबाएँ।')]],
        { cls: 'two', start: P().idea ? '' : L('I will ask a few short questions, to know how I can help you.', 'मैं कुछ छोटे सवाल पूछूँगा, ताकि जान सकूँ कि कैसे मदद करूँ।') });
      iv.path = p; if (p === 'idea') { a.stage = 'idea'; a.sales = '0'; } else if (a.stage === 'idea') { delete a.stage; delete a.sales; } put('path', p); return next();
    }
    if (k === 'sector') { put('sector', await vPick(tok, L('What kind of work is it?', 'यह किस तरह का काम है?'), Object.entries(SECTORS).map(([v, l]) => [v, { food: '🍲', crafts: '🧵', retail: '🏪', services: '🔧', agri: '🌾', beauty: '💄', tech: '📱' }[v], tr(l)]))); return next(); }
    if (k === 'stage') { put('stage', await vPick(tok, q.stage, STAGE_PICK().slice(1).map(([v, l], i) => [v, ['🌱', '🌿', '🌳'][i], l]), { cls: 'three' })); return next(); }
    if (k === 'money' || k === 'sales') { put(k, String(await vMoney(tok, q[k]))); return next(); }
    if (k === 'state') { const s = stateOf(await vAsk(tok, L('Which state is that in?', 'वह किस राज्य में है?'), { pic: '🗺️' })); if (s) put('state', s); else await vTell(tok, L('I do not know that state yet. We will go on.', 'मैं इस राज्य को नहीं पहचान पाया। हम आगे बढ़ते हैं।')); return live(tok) && next(); }
    if (k !== 'sum') { put(k, await vAsk(tok, q[k], { plain: k === 'problem', pic: { business: '🛍️', location: '📍', problem: '😟' }[k] })); if (k === 'business') delete a.sector; if (k === 'location') delete a.state; return next(); }
    /* everything is read back, and saved only after a yes */
    const u = iv.fix = understood();
    if (await vYes(tok, vSummary(u) + ' ' + L('Is everything right?', 'क्या सब सही है?'))) {
      saveTalk(true); await vTell(tok, L('Saved. Thank you.', 'सहेज लिया। धन्यवाद।')); if (live(tok)) vGo('home'); return;
    }
    const fix = await vPick(tok, L('What should I change?', 'क्या बदलूँ?'), [[1, '🛍️', L('Your work', 'आपका काम')], [3, '📍', L('Where you live', 'आप कहाँ रहते हैं')], [6, '💰', L('Your money', 'आपका पैसा')], ...(idea() ? [] : [[7, '📈', L('Your sales', 'आपकी बिक्री')]]), [8, '😟', L('Your problem', 'आपकी परेशानी')]]);
    iv.one = fix === 1 || fix === 3 ? 0 : 1; save(); vGo('talk', fix);
  },
  async mine(tok) {
    if (!P().idea) return vGo('talk', 0);
    const p = P(), ch = await vYes(tok, vSummary({ idea: tr(p.idea), city: tr(p.city || ''), state: p.state, savings: p.savings === '' ? null : +p.savings || 0, monthlySales: p.stage === 'idea' || p.monthlySales === '' ? null : +p.monthlySales || 0, problem: tr(p.problem || '') }) + ' ' + L('Do you want to change anything?', 'क्या कुछ बदलना है?'), { none: 1 });
    if (!ch) return vGo('home');
    S.iv = { path: p.track === 'new' ? 'idea' : 'business', step: 0, a: {} }; save(); vGo('talk', 0);
  },

  /* ---------- questions ---------- */
  async ask(tok) {
    let q = VM.q; VM.q = '';
    for (;;) {
      q = q || await vAsk(tok, L('What do you want to know?', 'आप क्या जानना चाहते हैं?'), { pic: '💬' });
      const on = vTurn(tok); vBody(`<p class="vm-said">${esc(q)}</p>`); vFoot('think');
      const m = await askSaathi(q); if (!on()) return;
      const a = answerWords(m);
      const r = await vPick(tok, L('Do you want to ask something else?', 'क्या कुछ और पूछना है?'), [['more', '💬', L('Another question', 'एक और सवाल')], ['person', '🧑‍🤝‍🧑', L('Ask a person', 'किसी इंसान से पूछें', 'ஒரு மனிதரிடம் கேளுங்கள்')], ['home', '🏠', L('Home', 'होम', 'முகப்பு')]],
        { cls: 'three', free: true, start: a.text, note: `<p class="vm-ans">${esc(a.text)}</p>${a.src ? `<p class="note">${esc(a.src)}</p>` : ''}` });
      if (Array.isArray(r)) { q = r[1]; continue; }
      if (r === 'more') { q = ''; continue; }
      if (r === 'person') VM.help = q;
      return vGo(r);
    }
  },

  /* ---------- money in and out; totals are added up in code ---------- */
  async money(tok) {
    const k = await vPick(tok, L('What do you want to do with your money book?', 'हिसाब में क्या करना है?'), [[1, '🟢', L('Money came in', 'पैसा आया'), L('If you sold something, tap the green circle.', 'अगर कुछ बेचा है, तो हरा गोला दबाएँ।')], [-1, '🔴', L('Money went out', 'पैसा गया'), L('If you spent money, tap the red circle.', 'अगर ख़र्च किया है, तो लाल गोला दबाएँ।')], [0, '🧮', L('Hear my total', 'मेरा हिसाब सुनें'), L('To hear this month’s total, tap the counting frame.', 'इस महीने का हिसाब सुनने के लिए गिनतारा दबाएँ।')]], { cls: 'three' });
    if (k) {
      const what = (await vAsk(tok, k > 0 ? L('What did you sell, and for how much?', 'क्या बेचा, और कितने में?') : L('What did you buy, and for how much?', 'क्या ख़रीदा, और कितने में?'), { pic: k > 0 ? '🟢' : '🔴' })).slice(0, 120);
      let n = LG.spokenPrice(what);
      if (!n) n = await vMoney(tok, L('How many rupees in all?', 'कुल कितने रुपये?'));
      if (!live(tok)) return;
      if (!n) return vGo('money');
      if (!(await vYes(tok, `${what}. ${k > 0 ? L(`Money in: ${inr(n)}.`, `आया: ${inr(n)}।`, `வரவு: ${inr(n)}.`) : L(`Money out: ${inr(n)}.`, `गया: ${inr(n)}।`, `செலவு: ${inr(n)}.`)} ${L('Shall I write this down?', 'क्या इसे लिख दूँ?')}`))) return vGo('money');
      S.ledger.push({ d: today(), t: what, a: k * n }); setTask('ledger', true); save();
    }
    await vTell(tok, (k ? L('Written down.', 'लिख दिया।') + ' ' : '') + vTotals());
    if (live(tok)) vGo('home');
  },

  /* ---------- schemes, one at a time ---------- */
  async schemes(tok, n) {
    const p = P(); if (!p.sector || !p.state) { await vTell(tok, L('First tell me about your work and where you live. Then I can find schemes.', 'पहले अपने काम और रहने की जगह के बारे में बताएँ। फिर मैं योजनाएँ ढूँढ सकता हूँ।')); if (live(tok)) { S.iv = null; VM.skip = false; save(); vGo('talk', 0); } return; }
    const list = matchedSchemes(), s = list[n];
    if (!s) { await vTell(tok, list.length ? L('That was the last one.', 'यह आख़िरी थी।') : L('I did not find a scheme that fits yet. A person at Saathi can look with you.', 'अभी कोई मेल खाती योजना नहीं मिली। साथी का कोई व्यक्ति आपके साथ देख सकता है।')); if (live(tok)) vGo(list.length ? 'home' : 'person'); return; }
    const say1 = `${tr(s.name)}. ${tr(s.kind)}. ${L('Papers usually asked:', 'आम तौर पर माँगे जाने वाले काग़ज़:')} ${(SDOCS[s.id] || docSet.id)()}. ${L('Next step:', 'अगला कदम:')} ${schemeNext(s.id)} ${NO_PROMISE()}`;
    const r = await vPick(tok, L('What now?', 'अब क्या करें?'), [['help', '🙋', L('Help me with this', 'इसमें मेरी मदद करें')], ['next', '➡️', L('Next scheme', 'अगली योजना')], ['home', '🏠', L('Home', 'होम', 'முகப்பு')]],
      { cls: 'three', start: (n ? '' : L(`I found ${list.length} schemes that may fit you.`, `मुझे ${list.length} योजनाएँ मिलीं जो आपके काम की हो सकती हैं।`, `உங்களுக்குப் பொருந்தக்கூடிய ${list.length} திட்டங்கள் கிடைத்தன.`) + ' ') + say1, note: `<div class="vm-ans"><b>${esc(tr(s.name))}</b><br>${esc(tr(s.kind))}</div><p class="note">${esc(NO_PROMISE())}</p>` });
    if (r === 'help') { VM.help = L('I want help with this scheme:', 'मुझे इस योजना में मदद चाहिए:') + ' ' + tr(s.name); return vGo('person'); }
    vGo(r === 'next' ? 'schemes' : 'home', r === 'next' ? n + 1 : undefined);
  },

  /* ---------- a person ---------- */
  async person(tok) {
    let q = VM.help; VM.help = '';
    if (!q) q = await vAsk(tok, L('Tell me what you need help with. A person at Saathi will answer. Do not say your Aadhaar, PAN or bank number.', 'बताइए किस बात में मदद चाहिए। साथी का एक व्यक्ति जवाब देगा। आधार, पैन या बैंक नंबर न बताएँ।'), { pic: '🧑‍🤝‍🧑' });
    if (!(await vYes(tok, `${q}. ${L('Shall I send this to a person at Saathi?', 'क्या इसे साथी के एक व्यक्ति को भेज दूँ?')}`))) return vGo('home');
    const r = await vTry(tok, () => req('POST', 'help', { question: (q.length < 8 ? L('Help:', 'मदद:') + ' ' + q : q).slice(0, 1500) }));
    if (!live(tok)) return;
    if (r.ok) await vTell(tok, L('Sent. When the answer comes, I will tell you here.', 'भेज दिया। जवाब आने पर मैं आपको यहीं बताऊँगा।'));
    if (live(tok)) vGo('home');
  },
  async told(tok) {
    const x = vAnswers()[0]; if (!x) return vGo('home');
    await vTell(tok, `${L('You asked:', 'आपने पूछा था:')} ${x.question}. ${L('The answer:', 'जवाब:')} ${x.answer}`, `<p class="vm-said">${esc(x.question)}</p><p class="vm-ans">${esc(x.answer)}</p>`);
    if (!live(tok)) return;
    S.vheard = [...(S.vheard || []), x.id].slice(-50); save(); vGo(vAnswers().length ? 'told' : 'home');
  },

  /* ---------- orders from the shop page ---------- */
  async orders(tok, n) {
    const o = vOrders()[n]; if (!o) { await vTell(tok, L('There are no more new orders.', 'अब कोई नया ऑर्डर नहीं है।')); if (live(tok)) vGo('home'); return; }
    const what = `${nm(tr(o.name))}, ${nm(tr(o.place))}. ${o.items.map(i => `${tr(i.n)}: ${i.q}`).join(', ')}. ${L('Total', 'कुल')}: ${inr(o.total)}.`;
    const r = await vPick(tok, L('Will you take this order?', 'क्या यह ऑर्डर लेंगे?'), [['yes', '✅', L('Accept', 'स्वीकार करें')], ['call', '📞', L('Call', 'फ़ोन करें', 'அழை')], ['later', '➡️', L('Later', 'बाद में')]], { cls: 'three', start: what, note: `<p class="vm-ans">${esc(what)}</p>` });
    if (r === 'call') { const a = document.createElement('a'); a.href = 'tel:' + o.phone; a.click(); return vGo('orders', n); }
    if (r === 'later') return vGo('orders', n + 1);
    if (!(await vYes(tok, L('Accept this order? The items are taken out of your stock.', 'यह ऑर्डर स्वीकार करें? सामान आपके स्टॉक से घट जाएगा।')))) return vGo('orders', n);
    const d = await vTry(tok, () => setOrder(o.id, 'accepted')); if (!live(tok)) return;
    if (d.ok) { o.status = 'accepted'; await vTell(tok, L('Accepted.', 'स्वीकार कर लिया।')); }
    if (live(tok)) vGo('orders', n);
  },

  /* ---------- practice interview, the same one as on the page ---------- */
  async interview(tok) {
    const who = MOCK_WHO(), k = await vPick(tok, L('Who do you want to practise with?', 'आप किसके साथ अभ्यास करना चाहते हैं?'), Object.entries(who).map(([k, w]) => [k, `<img src="img/${w.img}.jpg" alt="" style="object-position:${w.pos}">`, w.n, w.n + '. ' + w.s]), { cls: 'three photos', start: L('This is only practice. It is not sent to any bank or investor.', 'यह सिर्फ़ अभ्यास है। यह किसी बैंक या निवेशक को नहीं भेजा जाता।') });
    const m = mockStart(k), w = who[k];
    for (;;) {
      const on = vTurn(tok); vFoot('think'); const c = await mockNext(m); if (!on()) return;
      if (!c) break;
      const said = await vAsk(tok, c.q, { plain: true, start: c.reply, picture: `<div class="vm-face">${mockFace(w)}<span>${m.turns.length + 1} / ${LG.MOST}</span></div>` });
      mockAnswer(m, said);
    }
    const on = vTurn(tok); vFoot('think'); const v = await mockReview(m); if (!on()) return;
    const r = await vPick(tok, L('Do you want to practise again?', 'क्या फिर से अभ्यास करना है?'), [['interview', '🔁', L('Practise again', 'फिर से अभ्यास करें')], ['home', '🏠', L('Home', 'होम', 'முகப்பு')]], { cls: 'two', start: L('The practice is over.', 'अभ्यास पूरा हुआ।') + ' ' + mockSpoken(v), note: `<p class="vm-ans">${esc(mockClear({ good: v.clear, n: v.n }))}</p>` });
    vGo(r);
  },
  async out(tok) {
    const byPics = !!USER && (!!USER.phone || /@phone\.invalid$/.test(USER.email || ''));
    if (!(await vYes(tok, byPics ? L('Shall I close Saathi on this phone? Your pictures open it again.', 'क्या इस फ़ोन पर साथी बंद कर दूँ? आपकी तस्वीरों से यह फिर खुलेगा।') : L('Shall I log you out on this phone? Your email and password open it again.', 'क्या इस फ़ोन पर लॉग आउट कर दूँ? ईमेल और पासवर्ड से यह फिर खुलेगा।')))) return vGo('home');
    VM.greeted = VM.skip = false; VM.tok++; await logout();
    if (byPics) vGo('who'); else { LS.del('saathi.voice'); location.hash = 'login'; }
  }
};
/* the first screen for everyone: greeting, what is waiting, and the pictures */
async function vHome(tok, opts, news, { free = true, start = '' } = {}) {
  const first = !S.vh; if (first) { S.vh = 1; save(); }
  const n = nm(P().name).split(' ')[0];
  const r = await vPick(tok, L('What do you want to do? Say it, or tap a picture.', 'आप क्या करना चाहते हैं? बोलिए, या तस्वीर दबाइए।'), opts, { free, read: first || VM.skip === 'read', start: VM.greeted === USER.id ? '' : L(`Namaste ${n}.`, `नमस्ते ${n}।`, `வணக்கம் ${n}.`) + (start ? ' ' + start : '') + (news ? ' ' + news : '') + (first ? '' : ' ' + L('Tap the speaker to hear all the pictures.', 'सभी तस्वीरों के बारे में सुनने के लिए स्पीकर दबाएँ।')) });
  VM.greeted = USER.id;
  if (Array.isArray(r)) { VM.q = r[1]; vGo('ask'); } else vGo(r);
}
async function vPhone(tok, next) {
  let miss = '';
  for (;;) {
    const p = LG.parsePhone(await vAsk(tok, L('What is your mobile number? Say it slowly, or tap the numbers.', 'आपका मोबाइल नंबर क्या है? धीरे-धीरे बोलें, या नंबर दबाएँ।'), { keys: 'phone', start: miss }));
    if (!p) { miss = L('That was not ten numbers.', 'वह दस अंक नहीं थे।'); continue; }
    if (await vYes(tok, `${spaced(p)}. ${L('Is that right?', 'क्या यह सही है?')}`)) return next(p);
    miss = L('All right, say it again.', 'ठीक है, फिर से बोलें।');
  }
}
/* a state named in any of the app's languages */
const stateOf = text => LG.parseLocation(text).state || STATES.find(s => s !== 'Other' && text.toLowerCase().includes(tr(s).toLowerCase())) || '';
const vSummary = u => [[L('Your work', 'आपका काम'), u.idea], [L('Where you live', 'आप कहाँ रहते हैं'), [u.city, u.state ? tr(u.state) : ''].filter(Boolean).join(', ')], [L('Money you can put in (₹)', 'आप कितना लगा सकते हैं (₹)').replace(/ ?\(₹\)/, ''), u.savings === null || u.savings === undefined ? '' : inr(u.savings)],
  [L('Sales in one month (₹)', 'एक महीने की बिक्री (₹)').replace(/ ?\(₹\)/, ''), !u.monthlySales ? '' : inr(u.monthlySales)], [L('Biggest problem', 'सबसे बड़ी परेशानी'), u.problem]].filter(x => x[1]).map(x => x[0] + ': ' + x[1] + DANDA()).join(' ');
const vOrders = () => ((C.shop && C.shop.orders) || []).filter(x => x.status === 'new');
const vAnswers = () => ((C.help && C.help.items) || []).filter(x => x.answer && !(S.vheard || []).includes(x.id));
function vTotals() {
  const m = ownLedger().filter(x => x.d.startsWith(today().slice(0, 7))), sum = f => m.filter(f).reduce((a, x) => a + x.a, 0), i = sum(x => x.a > 0), o = -sum(x => x.a < 0);
  return [L(`This month ${inr(i)} came in and ${inr(o)} went out.`, `इस महीने ${inr(i)} आया और ${inr(o)} गया।`, `இந்த மாதம் ${inr(i)} வந்தது, ${inr(o)} சென்றது.`), i >= o ? L(`${inr(i - o)} is left.`, `${inr(i - o)} बचा है।`, `${inr(i - o)} மீதம் உள்ளது.`) : L(`You spent ${inr(o - i)} more than you earned.`, `आपने कमाई से ${inr(o - i)} ज़्यादा ख़र्च किया।`, `வருமானத்தை விட ${inr(o - i)} அதிகமாகச் செலவிட்டீர்கள்.`)].join(' ');
}
/* the words of a chat answer, and where they come from */
function answerWords(m) {
  const low = L('I don’t have a reliable source for this, so I won’t guess. A human mentor can help.', 'इसका भरोसेमंद स्रोत नहीं मिला, इसलिए अनुमान नहीं लगाऊँगा। कोई मार्गदर्शक मदद कर सकता है।'), from = s => s ? L('From:', 'स्रोत:') + ' ' + tr(s) : '';
  if (m.role === 'llm') { const kb = KB.find(k => k.en === m.answer || k.hi === m.answer), c = (m.citations || [])[0]; return { text: [kb ? pr(kb) : tr(m.answer), m.for_you].filter(Boolean).join(' '), src: from(c && c.source) }; }
  const d = (m.ids || []).map(id => KB.find(k => k.id === id)).filter(Boolean)[0];
  return !d || m.conf < 25 ? { text: low, src: '' } : { text: [L(d.en, d.hi), d.you ? d.you(P()) : ''].filter(Boolean).join(' '), src: from(d.src) };
}

/* ================= taps ================= */
document.addEventListener('click', e => {
  const o = e.target.closest('[data-voice]'); if (o) { voiceOn(); return; }
  const a = e.target.closest('#vm button'); if (!a) return; const d = a.dataset;
  if (d.vi !== undefined) { if (VM.tap) VM.tap(+d.vi); return; }
  if (d.vk !== undefined) { if (VM.keys) VM.keys(d.vk); return; }
  ({ go: () => VM.first && VM.first(), back: () => history.length > 1 && !(/s=(home|lang)\b/.test(location.hash)) ? history.back() : vGo(USER ? 'home' : 'lang'), home: () => { VM.skip = true; vGo('home'); }, again: () => VM.again && VM.again(), exit: voiceExit,
    mic: () => { if (EAR && !VM.waiting) { VM.stopped = true; stopHear(); } else if (VM.mic) { stopSpeaking(); VM.mic(); } }, keys: () => { const f = $('.vm-type'); cancelHear(); VM.run++; stopSpeaking(); vFoot('idle'); f.hidden = false; f.firstElementChild.focus(); } })[d.vm]?.();
});
document.addEventListener('submit', e => { if (e.target.matches('.vm-type')) { e.preventDefault(); if (VM.typed) VM.typed(e.target.firstElementChild.value); } });

/* ================= ways in ================= */
const earIcon = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${VI.again}</svg>`;
const voiceBtn = name => `<button class="vfab" data-voice aria-label="${L('Voice assistance: use Saathi without reading', 'आवाज़ से सहायता: बिना पढ़े साथी')}">${earIcon}<span>${name || L('Voice assistance', 'आवाज़ से सहायता')}</span></button>`;

/* ================= the front page section about the voice version ================= */
/* It can be heard as well as read: the people it is for cannot read it. */
const landVoice = () => `<section class="s-sec dark g-dark vad" id="sec-voice"><div class="s-wrap vad-in">
 <div class="vad-copy"><p class="s-eyebrow">${L('Voice assistance', 'आवाज़ से सहायता')}</p><h2 class="s-h2">${L('No reading. No writing. <em>Just talk.</em>', 'न पढ़ना, न लिखना। <em>बस बोलिए।</em>')}</h2>
  <p class="s-lead">${L('Saathi reads every screen aloud, shows pictures to tap and listens to the answer. If you know someone who runs a business but does not read, open this for them.', 'साथी हर स्क्रीन बोलकर सुनाता है, दबाने के लिए तस्वीरें दिखाता है और जवाब सुनता है। अगर आप किसी ऐसे को जानते हैं जो व्यवसाय करते हैं पर पढ़ते नहीं, तो उनके लिए इसे खोलें।')}</p>
  <p class="vad-who">${L('For entrepreneurs, investors and reviewers', 'उद्यमी, निवेशक और समीक्षक, सबके लिए')}</p>
  <div class="vad-ctas">${voiceBtn(L('Listen and speak', 'सुनें और बोलें'))}<button class="g-ghost" data-vad aria-pressed="false">${vadLabel(false)}</button></div>
  <ul class="vad-pts">${[['🔊', L('It talks to you', 'यह आपसे बात करता है'), L('Every question and every picture is spoken.', 'हर सवाल और हर तस्वीर बोलकर बताई जाती है।')], ['🎙️', L('You answer by voice', 'आप बोलकर जवाब देते हैं'), L('Speak in your own words, or tap a picture.', 'अपने शब्दों में बोलें, या तस्वीर दबाएँ।')],
    ['🖼️', L('Pictures open your account', 'तस्वीरों से खाता खुलता है'), L('A phone number and four pictures. No password to spell.', 'फ़ोन नंबर और चार तस्वीरें। कोई पासवर्ड नहीं लिखना।')], ['🤲', L('It waits for you', 'यह आपका इंतज़ार करता है'), L('Nothing to say yet? That is okay, it waits.', 'अभी कुछ नहीं कहना? कोई बात नहीं, यह रुककर इंतज़ार करता है।')]]
    .map(([p, h, t]) => `<li><span aria-hidden="true">${p}</span><div><b>${h}</b><small>${t}</small></div></li>`).join('')}</ul></div>
 <div class="vad-phone" aria-hidden="true"><div class="vad-scr"><p class="vad-b">${L('What do you want to do? Say it, or tap a picture.', 'आप क्या करना चाहते हैं? बोलिए, या तस्वीर दबाइए।')}</p><div class="vad-tiles"><i>💬</i><i>💰</i><i>🏛️</i><i>🎤</i></div>
  <p class="vad-b me">${L('Nothing to do right now.', 'अभी कुछ नहीं करना है।')}</p><p class="vad-b">${L('It’s okay, I’ll wait for your command. Speak when you are ready.', 'कोई बात नहीं, मैं आपके कहने का इंतज़ार करूँगा। जब तैयार हों, तब बोलिए।')}</p><span class="vm-mic wait">${vIcon('mic')}</span></div></div>
</div></section>`;
const vadLabel = on => on ? L('Stop the sound', 'आवाज़ रोकें') : L('Hear what it does', 'सुनिए, यह क्या करता है');
let vadN = 0;
async function vadPlay() {
  const show = on => { const b = $('[data-vad]'); if (b) { b.textContent = vadLabel(on); b.setAttribute('aria-pressed', on); } }, my = ++vadN;
  if (playing.startsWith('say|')) { stopSpeaking(); show(false); return; }
  if (noVoice(S.lang)) { toast(L('This phone has no voice for your language yet. You can add one in its text-to-speech settings.', 'इस फ़ोन में आपकी भाषा की आवाज़ नहीं है। इसे टेक्स्ट-टू-स्पीच सेटिंग में जोड़ सकते हैं।')); return; }
  show(true);
  await say(L('Namaste. I am Saathi. You do not have to read or write. I speak, and you listen. You answer by speaking, or by tapping a picture. I can write down your money, tell you about government schemes, and answer your questions. It is free. To start, tap the big yellow button with the speaker on it.', 'नमस्ते। मैं साथी हूँ। आपको पढ़ने या लिखने की ज़रूरत नहीं। मैं बोलता हूँ, आप सुनिए। आप बोलकर या तस्वीर दबाकर जवाब दीजिए। मैं आपके पैसे का हिसाब लिख सकता हूँ, सरकारी योजनाएँ बता सकता हूँ, और आपके सवालों के जवाब दे सकता हूँ। यह मुफ़्त है। शुरू करने के लिए स्पीकर वाला बड़ा पीला बटन दबाएँ।'));
  if (my === vadN) show(false);
}
document.addEventListener('click', e => { if (e.target.closest('[data-vad]')) vadPlay(); });
/* the section has the same big button, so the floating one steps aside while it is on screen */
let vadEye = null;
function vadWatch() {
  if (vadEye) vadEye.disconnect(); $('#vfab').classList.remove('away');
  const b = $('#sec-voice .vfab'); if (!b || !window.IntersectionObserver) return;
  vadEye = new IntersectionObserver(x => $('#vfab').classList.toggle('away', x[x.length - 1].isIntersecting)); vadEye.observe(b);
}
