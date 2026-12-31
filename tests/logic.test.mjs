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
