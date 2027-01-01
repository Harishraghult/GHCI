// Run from the project folder:  node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const LG = createRequire(import.meta.url)('../frontend/js/logic.js');

const ITEMS = ['Mango pickle 400 g', 'Lime pickle 400 g', 'Empty glass jars'];
const NOW = new Date(2026, 11, 30);

test('amounts in English and Hindi', () => {
  for (const [said, value] of [['50000', 50000], ['₹1,50,000', 150000], ['2 lakh', 200000], ['50 हज़ार', 50000], ['५० हजार', 50000],
    ['दो लाख', 200000], ['fifty thousand rupees', 50000], ['डेढ़ लाख', 150000], ['1 lakh 50 thousand', 150000], ['कुछ नहीं', 0], ['nothing yet', 0]])
    assert.equal(LG.parseAmount(said), value, said);
});

test('an amount that was not said is never guessed', () => {
  for (const said of ['', 'thoda bahut', 'some money', 'पता नहीं']) assert.equal(LG.parseAmount(said), null, said);
});

test('location', () => {
  assert.deepEqual(LG.parseLocation('Gorakhpur, Uttar Pradesh'), { city: 'Gorakhpur', state: 'Uttar Pradesh', area: '' });
  assert.equal(LG.parseLocation('मैं पटना में रहती हूँ').city, 'पटना');
  assert.equal(LG.parseLocation('मैं पटना में रहती हूँ').state, 'Bihar');
  assert.equal(LG.parseLocation('a village near Madurai').area, 'rural');
  assert.equal(LG.parseLocation('Shimla').state, '');
});

test('line of work', () => {
  assert.equal(LG.parseSector('I make mango pickles'), 'food');
  assert.equal(LG.parseSector('मैं साड़ी बेचती हूँ'), 'crafts');
  assert.equal(LG.parseSector('tailoring'), 'crafts');
  assert.equal(LG.parseSector('something else'), '');
});

test('questions are not treated as requests', () => {
  for (const q of ['How should I price my product?', 'क्या मुझे GST लेना होगा?', 'Which loan can I get?', 'अपने सामान का सही दाम कैसे रखूँ?', 'Do I need a bill book?'])
    assert.equal(LG.parseAction(q, ITEMS, NOW), null, q);
});

test('invoice request', () => {
  assert.deepEqual(LG.parseAction('Make a bill to Gupta Store for 20 mango pickle at 150', ITEMS, NOW),
    { action: 'invoice', buyer: 'Gupta Store', item: 'Mango pickle 400 g', qty: 20, rate: 150 });
  const hi = LG.parseAction('गुप्ता स्टोर को 10 नींबू अचार का बिल बनाओ 140 रुपये', ITEMS, NOW);
  assert.deepEqual(hi, { action: 'invoice', buyer: 'गुप्ता स्टोर', item: 'Lime pickle 400 g', qty: 10, rate: 140 });
});

test('price and stock requests', () => {
  assert.deepEqual(LG.parseAction('set the price of mango pickle to 200', ITEMS, NOW), { action: 'price', item: 'Mango pickle 400 g', price: 200 });
  assert.deepEqual(LG.parseAction('आम अचार का दाम 200 रुपये कर दो', ITEMS, NOW), { action: 'price', item: 'Mango pickle 400 g', price: 200 });
  assert.deepEqual(LG.parseAction('add 30 glass jars to stock', ITEMS, NOW), { action: 'stock', item: 'Empty glass jars', qty: 30, mode: 'add' });
  assert.equal(LG.parseAction('आज 5 आम अचार बेचे', ITEMS, NOW).mode, 'remove');
});

test('message and reminder requests', () => {
  assert.equal(LG.parseAction('write a festival offer message', ITEMS, NOW).template, 'festival');
  assert.equal(LG.parseAction('भुगतान का संदेश लिखो', ITEMS, NOW).template, 'remind');
  const r = LG.parseAction('remind me on 5 January to renew FSSAI', ITEMS, NOW);
  assert.equal(r.action, 'reminder');
  assert.equal(r.date, '2027-01-05');
  assert.equal(LG.parseAction('कल मुझे बिजली बिल भरना याद दिलाओ', ITEMS, NOW).date, '2026-12-31');
});

test('grant application asks for what is missing', () => {
  const p = { name: 'Asha', bizName: 'Asha Tiffin', idea: 'Tiffin for students', city: 'Patna', state: 'Bihar', problem: 'No home food near college', loan: 50000, age: 30 };
  assert.deepEqual(LG.missingFacts(p, {}), ['customer', 'use']);
  assert.deepEqual(LG.missingFacts(p, { customer: 'Students', use: 'Vessels' }), []);
  assert.equal(LG.missingFacts({}, {}).length, 10);
});

test('pressure-test keeps three flaws and gives go, change or stop', () => {
  const c = s => ({ s });
  assert.equal(LG.topFlaws([c('amb'), c('red'), c('amb'), c('amb'), c('ok')]).length, 3);
  assert.equal(LG.topFlaws([c('amb'), c('red')])[0].s, 'red');
  assert.equal(LG.verdictOf([c('ok')]), 'go');
  assert.equal(LG.verdictOf([c('amb')]), 'change');
  assert.equal(LG.verdictOf([c('amb'), c('red')]), 'stop');
});

test('amounts said in every app language', () => {
  const said = { '20 thousand': 20000, '20 ஆயிரம் ரூபாய்': 20000, 'இருபதாயிரம்': 20000, 'ఇరవై వేలు': 20000, '20 వేల రూపాయలు': 20000, 'ಇಪ್ಪತ್ತು ಸಾವಿರ': 20000, 'वीस हजार': 20000, 'વીસ હજાર': 20000,
    'पच्चीस हज़ार': 25000, 'दो लाख': 200000, '2 லட்சம்': 200000, 'రెండు లక్షలు': 200000, 'ಎರಡು ಲಕ್ಷ': 200000, 'બે લાખ': 200000, 'हज़ार रुपये': 1000, 'వెయ్యి రూపాయలు': 1000, '௫௦௦': 500, '೫೦೦ ರೂಪಾಯಿ': 500,
    'எதுவும் இல்லை': 0, 'ఏమీ లేదు': 0, 'ಏನೂ ಇಲ್ಲ': 0, 'काही नाही': 0, 'કંઈ નથી': 0 };
  for (const [t, n] of Object.entries(said)) assert.equal(LG.parseAmount(t), n, t);
  for (const t of ['पता नहीं', 'माहीत नाही', 'ખબર નથી', 'தெரியாது', 'some money']) assert.equal(LG.parseAmount(t), null, t);
});

test('trade and state in every app language', () => {
  for (const t of ['நான் ஊறுகாய் செய்கிறேன்', 'నేను టిఫిన్ సెంటర్ నడుపుతాను', 'ನಾನು ಉಪ್ಪಿನಕಾಯಿ ಮಾಡುತ್ತೇನೆ', 'मी लोणची बनवते', 'હું અથાણાં બનાવું છું']) assert.equal(LG.parseSector(t), 'food', t);
  for (const t of ['நான் தையல் வேலை செய்கிறேன்', 'చీరలు అమ్ముతాను', 'मी साड्या विकते']) assert.equal(LG.parseSector(t), 'crafts', t);
  assert.equal(LG.parseLocation('ಮೈಸೂರು').state, 'Karnataka');
  assert.equal(LG.parseLocation('నేను వరంగల్ లో ఉంటాను').state, 'Telangana');
});

test('spoken yes and no', () => {
  for (const t of ['yes', 'हाँ जी', 'हाँ ना', 'ஆமாம்', 'సరే', 'ಹೌದು', 'होय', 'હા']) assert.equal(LG.yesNo(t), 'yes', t);
  for (const t of ['no', 'no that is not right', 'जी नहीं', 'ठीक नहीं है', 'வேண்டாம்', 'కాదు', 'ಸರಿ ಇಲ್ಲ', 'नको', 'ના']) assert.equal(LG.yesNo(t), 'no', t);
  for (const t of ['', 'mango pickle', 'I know']) assert.equal(LG.yesNo(t), '', t);
  for (const t of ['Nothing', 'nothing to do', 'I have nothing to do right now.', 'No, thanks', 'I don’t want anything', 'कुछ नहीं', 'मुझे अभी कुछ नहीं करना है', 'अभी कोई काम नहीं है', 'ज़रूरत नहीं', 'எதுவும் இல்லை', 'இப்போது எதுவும் செய்ய வேண்டாம்', 'ఇప్పుడు ఏమీ లేదు', 'ఏమీ చేయాల్సింది లేదు', 'ಈಗ ಏನೂ ಬೇಡ', 'मला आता काही करायचं नाही', 'અત્યારે કંઈ કરવું નથી']) assert.equal(LG.idleSaid(t), 'none', t);
  for (const t of ['wait', 'one minute please', 'I will tell you later', 'let me think', 'एक मिनट रुको', 'बाद में बताऊँगी', 'கொஞ்சம் இருங்க', 'ఒక్క నిమిషం ఆగండి', 'ಸ್ವಲ್ಪ ತಾಳಿ', 'जरा थांबा', 'એક મિનિટ']) assert.equal(LG.idleSaid(t), 'wait', t);
  for (const t of ['', 'yes', 'no', 'nothing is selling in my shop', 'how long should I wait for a loan', 'I want to do tailoring', 'मेरी दुकान में कुछ नहीं बिकता', 'mango pickle', 'எனக்கு வேலை வேண்டும்', 'two', 'my money']) assert.equal(LG.idleSaid(t), '', t);
});

test('choosing a picture by saying it', () => {
  const names = ['Food', 'Sewing and crafts', 'Shop'];
  assert.equal(LG.pickSaid('two', names), 1);
  assert.equal(LG.pickSaid('sewing', names), 1);
  assert.equal(LG.pickSaid('my shop please', names), 2);
  assert.equal(LG.pickSaid('something else', names), -1);
  assert.equal(LG.pickSaid('3', ['பால்', 'கடை']), -1);
});

test('a phone number said aloud', () => {
  assert.equal(LG.parsePhone('98765 43210'), '9876543210');
  assert.equal(LG.parsePhone('+91 98765 43210'), '9876543210');
  assert.equal(LG.parsePhone('nine eight seven six five four three two one zero'), '9876543210');
  assert.equal(LG.parsePhone('नौ आठ सात छह पाँच चार तीन दो एक शून्य'), '9876543210');
  assert.equal(LG.parsePhone('९८७६५४३२१०'), '9876543210');
  for (const t of ['12345', '1234567890', '', 'hello']) assert.equal(LG.parsePhone(t), '', t);
});

test('the practice interviewer follows up once on a weak answer, then moves on', () => {
  assert.deepEqual(LG.nextAsk('bank', []), { t: 'what', fu: '' });
  const ok = 'I make mango pickle at home and sell it in jars';
  assert.deepEqual(LG.nextAsk('bank', [{ t: 'what', a: 'pickle' }]), { t: 'what', fu: 'short' });
  assert.deepEqual(LG.nextAsk('bank', [{ t: 'what', a: ok }]), { t: 'sales', fu: '' });
  const weak = [{ t: 'what', a: ok }, { t: 'sales', a: 'I sold to many people in the market' }];
  assert.deepEqual(LG.nextAsk('bank', weak), { t: 'sales', fu: 'number' });
  assert.deepEqual(LG.nextAsk('bank', [...weak, { t: 'sales', a: 'I do not know', fu: 'number' }]), { t: 'money', fu: '' });
  assert.equal(LG.nextAsk('bank', Array(7).fill({ t: 'what', a: ok })), null);
  const seen = []; for (let x; (x = LG.nextAsk('investor', seen)); ) seen.push({ ...x, a: ok + ' for 180 rupees' });
  assert.equal(new Set(seen.map(x => x.t)).size, 7);
});

test('interview result is counted in code, on the last answer to each question', () => {
  const r = LG.interviewScore([{ t: 'what', a: 'pickle' }, { t: 'what', a: 'I make mango pickle at home in jars', fu: 'short' }, { t: 'sales', a: 'no idea' }]);
  assert.deepEqual([r.n, r.good, r.list[1].k], [2, 1, 'unsure']);
  assert.equal(LG.answerKind(true, '8000 rupees monthly'), 'ok');
  assert.equal(LG.answerKind(false, ''), 'empty');
  assert.equal(LG.answerKind(false, 'mango pickle'), 'short');
  assert.equal(LG.answerKind(false, '60 jars to 20 people'), 'ok');
  assert.equal(LG.answerKind(false, 'நான் வீட்டில் ஊறுகாய் செய்கிறேன்'), 'ok');
});

test('only the place is kept from a spoken address', () => {
  const at = t => { const x = LG.parseLocation(t); return [x.city, x.state, x.area]; };
  assert.deepEqual(at('నేను వరంగల్ లో ఉంటాను'), ['వరంగల్', 'Telangana', '']);
  assert.deepEqual(at('मी नाशिक मध्ये राहते, महाराष्ट्र'), ['नाशिक', 'Maharashtra', '']);
  assert.deepEqual(at('હું ભાવનગર ગામ માં રહું છું'), ['ભાવનગર', 'Gujarat', 'rural']);
});
